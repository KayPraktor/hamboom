import {
  createDrawTool,
  createImageTool,
  createPolygonTool,
  createStickyTool,
  type DrawStrokeOutbound,
  type DrawTool,
  fromExcalidraw,
  getKind,
  HamboomCanvas,
  type HbPen,
  type HbPolygonKind,
  HB_FRAME_DEFAULTS,
  HB_TOOLS,
  type ImageAssetOutbound,
  type ImageTool,
  PeerCursors,
  penInkWidth,
  type PolygonPreview,
  type PolygonTool,
  sceneToOverlayPixel,
  type StickyTool,
  type StrokePoint,
  Toolbar,
  type ToolId,
  viewportCoordsToSceneCoords,
  ZoomControl,
  zoomAroundCenter,
  zoomStep,
} from "@hamboom/canvas-core";
import type {
  CanvasOutbound,
  CanvasPermissions,
  ConnectionState,
  PeerState,
  SaveState,
  Viewport,
} from "@hamboom/canvas-core/sync";
import {
  bindUndoShortcuts,
  createCanvasBinding,
  createIndexeddbDocStore,
  createWebSocketTransport,
  YjsSyncAdapter,
} from "@hamboom/canvas-sync";
import { t } from "@hamboom/i18n";
import type { BoardVersion, CommentAnchor, HbElement, HbStickyColor } from "@hamboom/shared-types";
import { readDocument } from "@hamboom/ydoc-schema";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { type ChangeEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Y from "yjs";

import { api } from "../api/client.ts";
import { errorMessage } from "../api/error-message.ts";
import { useSession } from "../auth/session-context.ts";
import { useRenameBoard, useTrashBoard } from "../dashboard/boards-queries.ts";
import { MentionsLink } from "../mentions/MentionsLink.tsx";
import { createApiAssetTransport } from "./asset-transport.ts";
import { threadsKey, useBoardThreads } from "./board-comments.ts";
import { downloadBoard, renderBoardPreview } from "./board-export.ts";
import { INK_COLORS } from "./board-colors.ts";
import { rememberGrid, savedGrid } from "./board-grid.ts";
import { bindBoardKeys } from "./board-keys.ts";
import { boardPreviewKey, saveBoardPreview } from "./board-previews.ts";
import { setCorners, shapeInHand, type ShapeKind, startShape } from "./board-shapes.ts";
import { restoreChanges } from "./board-versions.ts";
import { BoardGrid } from "./BoardGrid.tsx";
import { BoardMenu } from "./BoardMenu.tsx";
import { anchorAt, anchorPoint, elementsById } from "./comment-anchor.ts";
import { type CommentNews, createCommentNews } from "./comment-news.ts";
import { CommentPanel } from "./CommentPanel.tsx";
import { CommentPins } from "./CommentPins.tsx";
import { dropSelection, toolShownFor } from "./engine-tool.ts";
import { ExportPanel, type ExportPanelProps } from "./ExportPanel.tsx";
import { createGestureTracker } from "./gesture-tracker.ts";
import { colorForId } from "./presence-color.ts";
import { createSceneSignal } from "./scene-signal.ts";
import { SelectionLayer } from "./SelectionLayer.tsx";
import { ShareButton } from "./ShareButton.tsx";
import { CONNECTOR_VARIANTS, type ConnectorKind, toolFlyout } from "./tool-flyout.tsx";
import { NOTHING_TO_UNDO, type UndoState, watchUndo } from "./undo-state.ts";
import { useBoard } from "./use-board.ts";
import type { CanvasApi } from "./use-canvas-selection.ts";
import { VersionPreview, type VersionPreviewProps } from "./VersionPreview.tsx";
import { VersionsPanel } from "./VersionsPanel.tsx";
import { watchBoardPreview } from "./watch-board-preview.ts";

/** دسته‌ی undoِ Yjs (از getterِ `adapter.undo`) — بدونِ importِ تایپِ جدا، از خودِ adapter مشتق می‌شود. */
type UndoScope = NonNullable<YjsSyncAdapter["undo"]>;

/**
 * جای کنترل‌های شناور، تا «نمایشِ همه» چیزی را زیرشان نبرد: خوشه‌ی بالا، نوار ابزار و کنترلِ زوم.
 * فیزیکی است نه منطقی، چون موتور همین را می‌خواهد؛ رابط همیشه راست‌به‌چپ است، پس نوار ابزار سمتِ راست است.
 */
const CONTROL_INSETS = { top: 72, right: 84, bottom: 72, left: 16 };
/** عرضِ پنلِ گفت‌وگو با فاصله‌اش (`.comment-panel`)؛ «نمایش روی بوم» سنجاق را زیرِ آن نمی‌بَرد. */
const COMMENT_PANEL_WIDTH = 344;
type SceneElement = ReturnType<CanvasApi["getSceneElementsIncludingDeleted"]>[number];

/**
 * نشانیِ سرورِ realtime.
 *
 * ★★ **پیش‌فرضِ production هم‌مبدأ است، نه یک دامنه‌ی پخته‌شده در ایمیج** (M5 گام ۲٫۲):
 * reverse proxy مسیرِ `/rt` را با upgradeِ WebSocket به `apps/realtime` می‌بَرد، پس یک
 * ایمیجِ **دامنه‌ناشناس** روی staging و production یکی کار می‌کند. اگر این‌جا
 * `VITE_RT_URL` را در build تزریق می‌کردیم، هر محیط ایمیجِ خودش را می‌خواست و آن‌وقت
 * چیزی که آزموده‌ایم دقیقاً همانی نیست که مستقر می‌شود.
 *
 * در dev هم‌مبدأ **نیست** — سرورِ Vite (۱۵۳۸۰) اصلاً WS را پروکسی نمی‌کند و کلاینت
 * مستقیم به `RT_PORT` وصل می‌شود. `VITE_RT_URL` هر دو را override می‌کند.
 */
const RT_URL =
  (import.meta.env.VITE_RT_URL as string | undefined) ??
  (import.meta.env.PROD
    ? `${globalThis.location.protocol === "https:" ? "wss" : "ws"}://${globalThis.location.host}`
    : "ws://127.0.0.1:3001");

/**
 * مرزِ ژست برای گروه‌بندیِ undo: onChangeهای ظرفِ این فاصله یک ژست‌اند (یک درگ)، پس
 * یک ورودیِ undo. **دیگر تاخیرِ emit نیست** — emit زنده روی هر فریم می‌رود؛ این فقط
 * می‌گوید کِی `gestureId` عوض شود.
 */
const GESTURE_IDLE_MS = 140;

/**
 * برچسبِ فارسیِ ابزارِ فعالِ همتا — از همان مدلِ i18nِ نوار ابزار می‌آید (منبعِ
 * واحد، ADR-024): `activeTool` روی سیم یک `ToolId` است، برچسبش از `HB_TOOLS`.
 */
function peerToolLabel(activeTool: string | null): string | null {
  if (!activeTool) return null;
  const meta = HB_TOOLS.find((tool) => tool.id === activeTool);
  return meta ? t(meta.labelKey) : null;
}

/** ابزارهایی که چیزی را عوض نمی‌کنند. */
const NAVIGATION: ReadonlySet<ToolId> = new Set(["select", "hand"]);

// ثابت‌های لیزر — بافرِ کوتاهِ دنباله، throttleِ emit، و مهلتِ پاک‌شدن پس از توقف.
const LASER_TRAIL_MAX = 16;
const LASER_EMIT_MS = 40;
const LASER_IDLE_MS = 320;

/** یک دنباله‌ی نقطه‌ای را روی لایه‌ی روکش می‌کشد (قلمِ محلی یا لیزرِ همتا). */
function drawTrail(
  ctx: CanvasRenderingContext2D,
  pts: readonly { x: number; y: number }[],
  color: string,
  width: number,
): void {
  if (pts.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
}

export function BoardPage() {
  const { boardId } = useParams({ from: "/b/$boardId" });
  const { thread: openThreadId = null } = useSearch({ from: "/b/$boardId" });
  const { user } = useSession();

  // عنوان + بررسیِ دسترسی (۴۰۳/۴۰۴ اینجا معلوم می‌شود، پیش از mountِ بوم).
  const { board, refused, recheck } = useBoard(boardId);

  const [canvasApi, setCanvasApi] = useState<CanvasApi | null>(null);
  const [connection, setConnection] = useState<ConnectionState | null>(null);
  const [save, setSave] = useState<SaveState | null>(null);
  const [permissions, setPermissions] = useState<CanvasPermissions | null>(null);
  // پیامِ کوتاهِ خطای پروتکل (مثلِ ردِ نوشتنِ viewer) — فارسیِ آماده از سرور/adapter — یا خبرِ یک کارِ انجام‌شده.
  const [notice, setNotice] = useState<{ message: string; tone: "error" | "info" } | null>(null);
  // ★ حضورِ همتاها (یافته‌ی ۳): مکان‌نمای زنده. `applyPeers` این را می‌دهد.
  const [peers, setPeers] = useState<PeerState[]>([]);
  // ★★ نما از `onScrollChange`، نه `getAppState()` (یک فریمْ کهنه بعد از pan — درسِ Q1/M1).
  const [viewport, setViewport] = useState<Viewport>({ scrollX: 0, scrollY: 0, zoom: 1 });
  // ★ نوار ابزار (گام ۹٫۱): ابزارِ فعال + رنگِ استیکیِ بعدی.
  const [activeToolId, setActiveToolId] = useState<ToolId>("select");
  const [palette, setPalette] = useState<HbStickyColor>("yellow");
  // ★ نوعِ شکل و خط، و قلم — فلای‌اوت انتخابشان می‌کند.
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rectangle");
  const [pen, setPen] = useState<HbPen>({ color: INK_COLORS[0]!.value, width: 1 });
  const [connectorKind, setConnectorKind] = useState<ConnectorKind>("arrow");
  const [undoState, setUndoState] = useState<UndoState>(NOTHING_TO_UNDO);
  // ★ منوی سه‌نقطه + تنظیم‌های نمایشِ **محلی** (با همتاها هم‌گام نمی‌شوند — مثلِ View منوی میرو).
  const [menuOpen, setMenuOpen] = useState(false);
  /** آنچه پنلِ خروجی از صحنه لازم دارد، در لحظه‌ی بازشدن؛ `null` یعنی پنل بسته است. */
  const [exportSource, setExportSource] = useState<Pick<
    ExportPanelProps,
    "isEmpty" | "selectedIds" | "frames"
  > | null>(null);
  // تاریخچه (M7 فاز ۵): پنل، نسخه‌ای که در پیش‌نمایش باز است، و پلِ بازگردانی که فقط در حالِ اتصال هست.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [previewed, setPreviewed] = useState<BoardVersion | null>(null);
  const [restoreBridge, setRestoreBridge] = useState<Pick<
    VersionPreviewProps,
    "changesTo" | "onRestore"
  > | null>(null);
  const [showGrid, setShowGrid] = useState(savedGrid);
  const [snapEnabled, setSnapEnabled] = useState(true); // objectsSnapModeEnabled — initialData روشن
  const [showPeerCursors, setShowPeerCursors] = useState(true); // گیتِ رندرِ PeerCursors
  // تغییرِ نامِ درجا (مثلِ «Click to rename» میرو) — از عنوان یا از منو باز می‌شود.
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  // کامنت (M7 فاز ۶): گفت‌وگوها از api، جای سنجاق از صحنه‌ی زنده. گفت‌وگوی باز در نشانی است، کامنتِ نفرستاده این‌جا.
  const queryClient = useQueryClient();
  const threads = useBoardThreads(boardId);
  const [commentDraft, setCommentDraft] = useState<CommentAnchor | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [sceneSignal] = useState(createSceneSignal);
  const commentNewsRef = useRef<CommentNews | null>(null);

  const navigate = useNavigate();
  const renameBoard = useRenameBoard();
  const trashBoard = useTrashBoard();

  const paneRef = useRef<HTMLDivElement | null>(null);
  // outbound را در ref نگه می‌داریم تا هندلرهای سطحِ render (مکان‌نما/ابزار) به آن برسند.
  const outboundRef = useRef<CanvasOutbound | null>(null);
  // apiِ موتور در ref تا selectTool/میانبرها (پایدار) بی‌وابستگی به state بخوانندش.
  const canvasApiRef = useRef<CanvasApi | null>(null);
  canvasApiRef.current = canvasApi;
  // ابزارهای سفارشیِ canvas-core — reuse، نه بازسازی (ADR-024).
  const stickyToolRef = useRef<StickyTool | null>(null);
  const imageToolRef = useRef<ImageTool | null>(null);
  const drawToolRef = useRef<DrawTool | null>(null);
  const polygonToolRef = useRef<PolygonTool | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  // پل‌های پایدار به توابعِ داخلِ افکتِ اتصال (میانبرها/selectTool از اینها می‌خوانند).
  const selectToolRef = useRef<((id: ToolId) => void) | null>(null);
  const flushLocalRef = useRef<(() => void) | null>(null);
  const showNoticeRef = useRef<((message: string, tone?: "info") => void) | null>(null);
  // دسته‌ی undoِ Yjs — بعد از اتصال ست می‌شود؛ منوی سه‌نقطه واگرد/ازنو را از همین می‌زند
  // (همان مسیرِ `Ctrl+Z`، چون `adapter.undo` خودش بعدِ undo/redo روی همتاها flush می‌کند).
  const undoScopeRef = useRef<UndoScope | null>(null);
  // لایه‌ی روکش: قلمِ محلی + دنباله‌ی لیزرِ همتاها. یک redraw برای هر دو (وگرنه با clearRect
  // همدیگر را پاک می‌کنند). refها تا redrawِ سطحِ effect/رویداد آخرین مقدار را ببیند.
  const penStrokeRef = useRef<{ points: StrokePoint[]; pen: HbPen } | null>(null);
  const polygonRef = useRef<PolygonPreview | null>(null);
  const peersRef = useRef<PeerState[]>([]);
  const redrawOverlayRef = useRef<(() => void) | null>(null);
  // لیزر: بافرِ دنباله + throttleِ emit + مهلتِ پاک‌شدن پس از توقف.
  const laserTrailRef = useRef<[number, number][]>([]);
  const lastLaserEmitRef = useRef(0);
  const laserIdleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // رنگِ لیزرِ **خودم** روی روکش (تا مستقل از رندرِ نیتیوِ موتور خودم هم ببینمش) —
  // همان رنگی که همتاها با آن می‌بینندم (colorForId)، برای هماهنگی.
  const myColorRef = useRef("#e5484d");
  myColorRef.current = user ? colorForId(user.id) : "#e5484d";

  const readOnly = permissions?.canEdit === false;
  // آخرین مقادیر در ref تا هندلرهای پایدار (بدونِ re-subscribe) بخوانند.
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const myRole = board.data?.myRole;
  // نقشِ زنده‌ی سرور مقدم است؛ تا نرسیده، نقشی که با خودِ بورد آمد.
  const canComment = permissions?.canComment ?? (myRole !== undefined && myRole !== "viewer");
  const canCommentRef = useRef(canComment);
  canCommentRef.current = canComment;
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const penRef = useRef(pen);
  penRef.current = pen;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const activeToolIdRef = useRef(activeToolId);
  activeToolIdRef.current = activeToolId;
  const shapeKindRef = useRef(shapeKind);
  shapeKindRef.current = shapeKind;
  const connectorKindRef = useRef(connectorKind);
  connectorKindRef.current = connectorKind;

  // مکان‌نمای محلی → همتاها. موتور `onPointerUpdate` را در مختصاتِ **صحنه** می‌دهد
  // (بی‌تبدیل، یافته‌ی ۳)؛ throttleِ ۴۰ms را خودِ آداپتور می‌زند (`HB_THROTTLE`).
  const handlePointerUpdate = useCallback((pointer: { x: number; y: number }) => {
    outboundRef.current?.emitPointer({ x: pointer.x, y: pointer.y, visible: true });
    // ★ لیزر: دنباله‌ی محلی را برای همتاها emit کن (ephemeral، بی‌ذخیره). لیزرِ **محلی**
    //   را خودِ موتور می‌کشد (`setActiveTool "laser"`)؛ اینجا فقط برای همتاهاست.
    if (activeToolIdRef.current !== "laser") return;
    const trail = laserTrailRef.current;
    trail.push([pointer.x, pointer.y]);
    if (trail.length > LASER_TRAIL_MAX) trail.shift();
    redrawOverlayRef.current?.(); // لیزرِ محلیِ خودم را همین‌جا بازکش
    const now = performance.now();
    if (now - lastLaserEmitRef.current >= LASER_EMIT_MS) {
      lastLaserEmitRef.current = now;
      outboundRef.current?.emitEphemeral({ kind: "laser", points: trail.slice() });
    }
    // پس از توقفِ حرکت، دنباله را (محلی و روی همتاها) پاک کن.
    if (laserIdleRef.current) clearTimeout(laserIdleRef.current);
    laserIdleRef.current = setTimeout(() => {
      laserTrailRef.current = [];
      outboundRef.current?.emitEphemeral(null);
      redrawOverlayRef.current?.();
    }, LASER_IDLE_MS);
  }, []);

  // نقطه‌ی صحنه → پیکسلِ لایه‌ی روکش، با تابعِ **مشترکِ** `sceneToOverlayPixel` (ADR-024،
  // صفر تکرارِ فرمول). وابسته به `viewport` تا با هر pan/zoom دوباره پروجکت شود.
  const projectPeer = useCallback(
    (sceneX: number, sceneY: number): { x: number; y: number } => {
      const host = paneRef.current;
      if (!canvasApi || !host) return { x: sceneX, y: sceneY };
      const state = canvasApi.getAppState();
      const rect = host.getBoundingClientRect();
      return sceneToOverlayPixel(
        { x: sceneX, y: sceneY },
        viewport,
        { offsetLeft: state.offsetLeft, offsetTop: state.offsetTop },
        { left: rect.left, top: rect.top },
      );
    },
    [canvasApi, viewport],
  );

  // ★ رندرِ لایه‌ی روکش — قلمِ محلی + دنباله‌ی لیزرِ همتاها **با هم** (یک `clearRect`،
  //   وگرنه یکی دیگری را پاک می‌کند). پروجکشنِ مشترکِ `sceneToOverlayPixel` (ADR-024).
  //   نمای معتبر از `viewportRef` (نه getAppState — درسِ Q1).
  const redrawOverlay = useCallback(() => {
    const overlay = overlayRef.current;
    const host = paneRef.current;
    const ctx = overlay?.getContext("2d");
    if (!overlay || !host || !canvasApi || !ctx) return;
    if (overlay.width !== overlay.clientWidth || overlay.height !== overlay.clientHeight) {
      overlay.width = overlay.clientWidth;
      overlay.height = overlay.clientHeight;
    }
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    const state = canvasApi.getAppState();
    const rect = host.getBoundingClientRect();
    const toPixel = (sceneX: number, sceneY: number) =>
      sceneToOverlayPixel(
        { x: sceneX, y: sceneY },
        viewportRef.current,
        { offsetLeft: state.offsetLeft, offsetTop: state.offsetTop },
        { left: rect.left, top: rect.top },
      );
    // ephemeralِ همتاها روی روکش: **لیزر** (رنگِ همتا) و **استروکِ زنده‌ی قلم** (رنگ/عرضِ
    // خودِ استروک). هر دو از همان کانالِ `peer.ephemeral` می‌آیند (ADR-036).
    for (const peer of peersRef.current) {
      const eph = peer.ephemeral;
      if (!eph) continue;
      if (eph.kind === "laser" && eph.points.length >= 2) {
        drawTrail(
          ctx,
          eph.points.map(([x, y]) => toPixel(x, y)),
          peer.user.color,
          3,
        );
      } else if (eph.kind === "draw-stroke" && eph.points.length >= 2) {
        // عرضِ استروک در واحدِ **صحنه** است؛ برای روکشِ پیکسلی به زوم مقیاس می‌شود.
        drawTrail(
          ctx,
          eph.points.map(([x, y]) => toPixel(x, y)),
          eph.color,
          Math.max(1, penInkWidth(eph.width) * viewportRef.current.zoom),
        );
      }
    }
    // لیزرِ **خودم** — تا مستقل از رندرِ نیتیوِ موتور (که با هر ابزار/رویداد رفتارش
    // فرق دارد) همیشه بازخوردِ محلی ببینم. همتاها همین را در رنگِ من می‌بینند.
    const myLaser = laserTrailRef.current;
    if (activeToolIdRef.current === "laser" && myLaser.length >= 2) {
      drawTrail(
        ctx,
        myLaser.map(([x, y]) => toPixel(x, y)),
        myColorRef.current,
        3,
      );
    }
    // استروکِ قلمِ محلیِ در حالِ کشیدن.
    const stroke = penStrokeRef.current;
    if (stroke) {
      drawTrail(
        ctx,
        stroke.points.map(([x, y]) => toPixel(x, y)),
        stroke.pen.color,
        penInkWidth(stroke.pen.width) * viewportRef.current.zoom,
      );
    }
    // چندضلعیِ در حالِ کشیدن؛ شکل‌های خودِ موتور پیش‌نمایشِ خودشان را دارند.
    const polygon = polygonRef.current;
    if (polygon) {
      drawTrail(
        ctx,
        polygon.path.map(([x, y]) => toPixel(x, y)),
        polygon.color,
        polygon.width * viewportRef.current.zoom,
      );
    }
  }, [canvasApi]);
  redrawOverlayRef.current = redrawOverlay;

  // روکش را با تغییرِ همتاها (لیزر) یا نما (pan/zoom → دوباره پروجکت) بازرسم کن.
  useEffect(() => {
    peersRef.current = peers;
    redrawOverlayRef.current?.();
  }, [peers, viewport]);

  /** این دکمه را در نوار روشن می‌کند، ابزارِ قبلی را جمع می‌کند و به همتاها خبر می‌دهد. خودِ موتور را عوض نمی‌کند. */
  const showTool = useCallback((id: ToolId) => {
    // خروج از لیزر → دنباله را روی همتاها پاک کن (وگرنه آخرین دنباله‌ات آنجا می‌ماند).
    if (activeToolIdRef.current === "laser" && id !== "laser") {
      if (laserIdleRef.current) clearTimeout(laserIdleRef.current);
      laserTrailRef.current = [];
      outboundRef.current?.emitEphemeral(null);
      redrawOverlayRef.current?.();
    }

    // ابزارهای سفارشی را خاموش کن مگر خودشان انتخاب شده باشند.
    if (id !== "sticky") stickyToolRef.current?.deactivate();
    if (id !== "pen") drawToolRef.current?.deactivate();
    if (id !== "shape") polygonToolRef.current?.deactivate();
    setActiveToolId(id);
    // ابزارِ فعال را به همتاها بگو — M2 از قبل awareness را relay می‌کند (بی‌تغییرِ قرارداد).
    outboundRef.current?.emitActiveTool(id);
  }, []);

  /**
   * انتخابِ ابزار (از نوار یا میانبر) — لایه‌ی سیم‌کشی. ابزارهای موتور با
   * `setActiveTool` (شکل/کانکتور/فریم/متن/پاک‌کن)، استیکی/قلمِ سفارشی با `activate`،
   * تصویر با انتخابگرِ فایل. ★ P6: نگاشتِ ابزار مختصاتِ بوم را **آینه نمی‌کند** —
   * فقط ابزار عوض می‌شود. ابزارِ فعال در کانالِ حضور بازتاب می‌یابد (`emitActiveTool`).
   */
  const selectTool = useCallback(
    (id: ToolId) => {
      const engine = canvasApiRef.current;
      if (!engine) return;
      // viewer: فقط ناوبری (select/hand)؛ ابزارهای ویرایش بی‌اثر می‌مانند (fail-closed). کامنت اجازه‌ی خودش را دارد.
      if (id === "comment" ? !canCommentRef.current : readOnlyRef.current && !NAVIGATION.has(id)) {
        return;
      }

      showTool(id);

      switch (id) {
        case "select":
          engine.setActiveTool({ type: "selection" });
          break;
        case "hand":
          engine.setActiveTool({ type: "hand" });
          break;
        case "text":
          engine.setActiveTool({ type: "text" });
          break;
        case "shape":
          startShape(engine, polygonToolRef.current, shapeKindRef.current);
          break;
        case "connector":
          // واریانتِ فعلی (پیکان/خط).
          engine.setActiveTool({ type: connectorKindRef.current });
          break;
        case "frame":
          engine.setActiveTool({ type: "frame" });
          break;
        case "eraser":
          engine.setActiveTool({ type: "eraser" });
          break;
        case "laser":
          // لیزرِ نیتیوِ موتور، محلی را می‌کشد؛ دنباله برای همتاها در handlePointerUpdate.
          engine.setActiveTool({ type: "laser" });
          break;
        case "sticky":
          engine.setActiveTool({ type: "selection" });
          dropSelection(engine);
          stickyToolRef.current?.activate();
          break;
        case "pen":
          engine.setActiveTool({ type: "selection" });
          dropSelection(engine);
          drawToolRef.current?.activate();
          break;
        case "image":
          // دکمه‌ای لحظه‌ای است؛ بدونِ این ابزارِ قبلی دوباره روشن می‌شد، انگار کلیک نشنیده شده.
          engine.setActiveTool({ type: "selection" });
          fileInputRef.current?.click();
          break;
        case "comment":
          // کلیکِ بعدی روی بوم را افکتِ «گذاشتنِ کامنت» می‌گیرد، نه موتور.
          engine.setActiveTool({ type: "selection" });
          dropSelection(engine);
          break;
      }
    },
    [showTool],
  );
  selectToolRef.current = selectTool;

  // ★ موتور ابزارش را خودش هم عوض می‌کند (مثلاً بعد از یک بار کشیدن)؛ نوار و فلای‌اوتش دنبالش می‌روند.
  useEffect(
    () =>
      canvasApi?.onChange((_elements, state) => {
        const { type } = state.activeTool;
        // مثلاً O وقتی مثلث در دست است: از این‌جا به بعد موتور می‌کشد، نه ما.
        if (type !== "selection" && polygonToolRef.current?.isActive()) {
          polygonToolRef.current.deactivate();
        }
        const polygonInHand = polygonToolRef.current?.isActive();
        const id = toolShownFor(activeToolIdRef.current, type, polygonInHand);
        if (id !== activeToolIdRef.current) showTool(id);
        const shape = shapeInHand(state);
        if (shape) setShapeKind(shape);
        // «گوشه‌تیز» فقط مالِ مستطیلی است که در دست است، وگرنه پیکان و لوزیِ بعدی هم تیز می‌شدند.
        if (state.currentItemRoundness === "sharp" && type !== "rectangle") {
          setCorners(canvasApi, "round");
        }
        const connector = CONNECTOR_VARIANTS.find(({ kind }) => kind === type);
        if (connector) setConnectorKind(connector.kind);
      }),
    [canvasApi, showTool],
  );

  // انتخابِ نوع از کنارِ نوار. شکل‌ها و خط‌ها یک انتخابگر دارند، پس خودِ ابزار هم ممکن است عوض شود، نه فقط نوعش.
  const pickShape = useCallback(
    (kind: ShapeKind) => {
      setShapeKind(kind);
      shapeKindRef.current = kind;
      selectTool("shape");
    },
    [selectTool],
  );
  const pickConnector = useCallback(
    (kind: ConnectorKind) => {
      setConnectorKind(kind);
      connectorKindRef.current = kind;
      selectTool("connector");
    },
    [selectTool],
  );

  // انتخابِ فایلِ تصویر از نوار → درج (آپلود از راهِ storageِ واقعی، فاز ۱۱٫۲)، سپس برگشت به
  // ابزارِ انتخاب. adapter حالا `assets` دارد، پس `requestAssetUpload` واقعاً presign→POST→commit
  // می‌زند و روی همتا هم resolve می‌شود؛ خطای واقعیِ آپلود (نه «به‌زودی») به کاربر نشان داده می‌شود.
  const onImageFilePicked = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // اجازه‌ی انتخابِ دوباره‌ی همان فایل
    if (!file) return;
    try {
      await imageToolRef.current?.ingestFile(file);
    } catch (error) {
      console.warn("HB_IMAGE", error);
      showNoticeRef.current?.("درجِ تصویر ناموفق بود؛ دوباره تلاش کنید.");
    }
    selectToolRef.current?.("select");
  }, []);

  // بزرگ/کوچک‌نماییِ حولِ مرکز (`zoom.ts`) و برازش با صفحه — چون chromeِ نیتیوِ زوم را
  // پنهان کردیم، `ZoomControl`ِ خودِ canvas-core جایش را می‌گیرد (reuse، ADR-024).
  // appState-only، بی‌ورودیِ undo. ★ گامِ بعدی از zoomِ فعلیِ **موتور** حساب می‌شود، نه state.
  const applyZoom = useCallback((direction: 1 | -1) => {
    const engine = canvasApiRef.current;
    if (!engine) return;
    const s = engine.getAppState();
    const next = zoomAroundCenter(
      {
        zoom: s.zoom.value,
        scrollX: s.scrollX,
        scrollY: s.scrollY,
        width: s.width,
        height: s.height,
      },
      zoomStep(s.zoom.value, direction),
    );
    engine.updateScene({
      appState: {
        zoom: { value: next.zoom },
        scrollX: next.scrollX,
        scrollY: next.scrollY,
      } as never,
      captureUpdate: "NEVER",
    });
    // updateSceneِ برنامه‌ای `onScrollChange` نمی‌دهد — نمای معتبر را خودمان می‌گذاریم.
    setViewport({ scrollX: next.scrollX, scrollY: next.scrollY, zoom: next.zoom });
  }, []);

  const fitToScreen = useCallback(() => {
    const engine = canvasApiRef.current;
    if (!engine) return;
    const live = engine.getSceneElements().filter((el) => !el.isDeleted);
    if (live.length === 0) {
      engine.updateScene({
        appState: { zoom: { value: 1 }, scrollX: 0, scrollY: 0 } as never,
        captureUpdate: "NEVER",
      });
      setViewport({ scrollX: 0, scrollY: 0, zoom: 1 });
      return;
    }
    engine.scrollToContent(live, { fitToContent: true, canvasOffsets: CONTROL_INSETS });
    // یک تیک صبر تا نما بنشیند، بعد نمای معتبرِ کامل (scroll + zoom) را بخوان.
    setTimeout(() => {
      const s = canvasApiRef.current?.getAppState();
      if (s) setViewport({ scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value });
    }, 0);
  }, []);

  // ── منوی سه‌نقطه ────────────────────────────────────────────────────────
  // هر سه **محلی**‌اند (با همتاها هم‌گام نمی‌شوند). شبکه مالِ خودمان است و روی همین دستگاه یادش می‌مانَد.
  const toggleGrid = useCallback(() => {
    rememberGrid(!showGrid);
    setShowGrid(!showGrid);
  }, [showGrid]);

  // چسبیدن روی `appState`ِ موتور است، با `captureUpdate:"NEVER"` تا ورودیِ undo نسازد. مرجعِ حقیقت خودِ getAppState است.
  const toggleSnap = useCallback(() => {
    const engine = canvasApiRef.current;
    if (!engine) return;
    const next = !engine.getAppState().objectsSnapModeEnabled;
    engine.updateScene({ appState: { objectsSnapModeEnabled: next }, captureUpdate: "NEVER" });
    setSnapEnabled(next);
  }, []);

  const toggleCursors = useCallback(() => setShowPeerCursors((v) => !v), []);

  // واگرد/ازنو از همان دسته‌ی Yjs که `Ctrl+Z` می‌زند (ADR-035)؛ بعد از اتصال موجود است.
  const doUndo = useCallback(() => undoScopeRef.current?.undo(), []);
  const doRedo = useCallback(() => undoScopeRef.current?.redo(), []);

  // تغییرِ نام — از کلیکِ عنوان یا از منو. mutation کشِ `["board"]`/`["boards"]` را باطل می‌کند.
  const openExport = useCallback(() => {
    const engine = canvasApiRef.current;
    if (!engine) return;
    const elements = engine.getSceneElements();
    const selected = engine.getAppState().selectedElementIds;
    setExportSource({
      isEmpty: elements.length === 0,
      selectedIds: elements.filter((element) => selected[element.id]).map(({ id }) => id),
      frames: elements
        .filter((element) => getKind(element) === "frame")
        .map((frame) => {
          const name = (frame as { name?: string | null }).name ?? HB_FRAME_DEFAULTS.name;
          return { id: frame.id, name: name === HB_FRAME_DEFAULTS.name ? null : name };
        }),
    });
  }, []);

  const openHistory = useCallback(() => {
    // ابزارِ نیمه‌کاره (استیکی، قلم) زیرِ پیش‌نمایش فعال نمانَد.
    selectTool("select");
    setHistoryOpen(true);
  }, [selectTool]);

  // ── کامنت ───────────────────────────────────────────────────────────────
  const openThread = useCallback(
    (thread: string | undefined) => {
      setCommentDraft(null);
      void navigate({
        to: "/b/$boardId",
        params: { boardId },
        search: thread === undefined ? {} : { thread },
        replace: true,
      });
    },
    [navigate, boardId],
  );

  const placing = activeToolId === "comment";
  useEffect(() => {
    const pane = paneRef.current;
    if (!placing || !canvasApi || !pane) return;
    const onPointerDown = (event: PointerEvent): void => {
      // فقط خودِ بوم، نه نوار ابزار و سنجاق‌ها. چرخِ ماوس دست نمی‌خورد، پس جابه‌جایی و بزرگ‌نمایی کار می‌کند.
      if (event.button !== 0 || !(event.target instanceof HTMLCanvasElement)) return;
      event.preventDefault();
      event.stopPropagation();
      const { x, y } = viewportCoordsToSceneCoords(event, canvasApi.getAppState());
      openThread(undefined);
      setCommentDraft(anchorAt(canvasApi.getSceneElements(), x, y));
      selectTool("select");
    };
    pane.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => pane.removeEventListener("pointerdown", onPointerDown, { capture: true });
  }, [placing, canvasApi, openThread, selectTool]);

  /** سنجاق را وسطِ جایی از بوم می‌آورد که پنل نپوشانده؛ بزرگ‌نمایی همان می‌مانَد. */
  const locateComment = useCallback((anchor: CommentAnchor) => {
    const engine = canvasApiRef.current;
    if (!engine) return;
    const { width, height, zoom } = engine.getAppState();
    const point = anchorPoint(anchor, elementsById(engine.getSceneElementsIncludingDeleted()));
    // پنل سمتِ چپ است (inline-end)؛ روی صفحه‌ی باریک تقریباً همه‌جا را می‌گیرد و جابه‌جایی فایده ندارد.
    const covered = width > 2 * COMMENT_PANEL_WIDTH ? COMMENT_PANEL_WIDTH : 0;
    const scrollX = (covered + width) / 2 / zoom.value - point.x;
    const scrollY = height / 2 / zoom.value - point.y;
    engine.updateScene({ appState: { scrollX, scrollY }, captureUpdate: "NEVER" });
    setViewport({ scrollX, scrollY, zoom: zoom.value });
  }, []);

  const startRename = useCallback(() => {
    setMenuOpen(false);
    setRenameValue(board.data?.title ?? "");
    setRenaming(true);
  }, [board.data?.title]);

  const submitRename = useCallback(() => {
    const title = renameValue.trim();
    setRenaming(false);
    if (title.length === 0 || title === board.data?.title) return;
    renameBoard.mutate({ id: boardId, title });
  }, [renameValue, board.data?.title, boardId, renameBoard]);

  // حذف → سطلِ بازیافت (فقط owner؛ api گیت می‌کند)، سپس بازگشت به داشبورد.
  const deleteBoard = useCallback(() => {
    const title = board.data?.title ?? "این بورد";
    if (!window.confirm(`«${title}» به سطلِ بازیافت منتقل شود؟ از داشبورد قابلِ بازیابی است.`))
      return;
    trashBoard.mutate(boardId, { onSuccess: () => void navigate({ to: "/dashboard" }) });
  }, [board.data?.title, boardId, trashBoard, navigate]);

  // نما را از `onScrollChange` نگه می‌داریم (مقدارِ اولیه از getAppState، بعد زنده)؛ و
  // تنظیمِ «چسبیدن»ِ منو را همان‌جا با حالتِ واقعیِ موتور هم‌تراز می‌کنیم.
  useEffect(() => {
    if (!canvasApi) return;
    const initial = canvasApi.getAppState();
    setViewport({ scrollX: initial.scrollX, scrollY: initial.scrollY, zoom: initial.zoom.value });
    setSnapEnabled(initial.objectsSnapModeEnabled);
    return canvasApi.onScrollChange((scrollX, scrollY, zoom) =>
      setViewport({ scrollX, scrollY, zoom: zoom.value }),
    );
  }, [canvasApi]);

  // میانبرهای صفحه‌کلید — از همان جدولِ نوار ابزار (`toolForShortcut`، یک منبع).
  useEffect(
    () =>
      bindBoardKeys((event, tool) => {
        // Tab هنگام فعال‌بودنِ استیکی → استیکیِ بعدی در امتداد آخری (رفتارِ استیکیِ M1).
        if (event.key === "Tab" && stickyToolRef.current?.isActive()) {
          stickyToolRef.current.createNext();
          flushLocalRef.current?.(); // نوشتنِ برنامه‌ای onChange نمی‌دهد — دستی flush
          return true;
        }
        const state = canvasApiRef.current?.getAppState();
        if (!tool || !state) return false;
        // وسطِ کشیدن ابزار عوض نمی‌شود؛ خودِ موتور هم در همین سه حالت کلید را نادیده می‌گیرد.
        if (state.newElement || state.selectionElement || state.selectedElementsAreBeingDragged) {
          return false;
        }
        // O و D و A مالِ موتورند (بیضی، لوزی، پیکان)، پس R همیشه مستطیل است نه آخرین نوع.
        if (tool === "shape") shapeKindRef.current = "rectangle";
        selectToolRef.current?.(tool);
        return true;
      }),
    [],
  );

  useEffect(() => {
    // ★ الگوی StrictMode-safe (ADR-032/ADR-028): api از onReady در **state** است و
    //   همه‌ی اشتراک‌ها اینجا در `useEffect([api])` با cleanup بسته می‌شوند.
    // `refused`: صفحه جایش را به «در دسترس نیست» داده، ولی `canvasApi` هنوز همان قبلی است؛ بدونِ این شرط اتصال پشتِ آن می‌مانْد و مدام توکن
    // می‌خواست.
    if (!canvasApi || !user || refused) return;

    // ★ §۲ handoff (ADR-047): پیام‌های پروتکلِ **کلاینت** در `canvas-sync` می‌مانند؛
    //   اپ فقط **نمایششان** می‌دهد. `error.message` از قبل فارسیِ آماده است.
    let noticeTimer: ReturnType<typeof setTimeout> | null = null;
    const showNotice = (message: string, tone: "error" | "info" = "error"): void => {
      setNotice({ message, tone });
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setNotice(null), 4000);
    };
    showNoticeRef.current = showNotice;

    // ★★ `Y.Doc`ِ ساده، نه `createBoardDoc` (یافته‌ی ۲ M2): مهرِ `schemaVersion` روی هر
    //    باز شدنِ تب یک opِ اضافی می‌ساخت. adapter آن را **تنبل** روی اولین نوشتن می‌زند.
    const doc = new Y.Doc();
    const localStore = createIndexeddbDocStore({ doc, name: `hamboom-${boardId}` });

    const transport = createWebSocketTransport({
      url: `${RT_URL}/rt?board=${encodeURIComponent(boardId)}`,
      // ★★ توکن برای **هر تلاش** تازه از api (ADR-039).
      token: async () => {
        try {
          return (await api.boards.rtToken(boardId)).token;
        } catch (error) {
          // شاید دسترسی را برداشته‌اند یا بورد حذف شده.
          recheck(error);
          throw error;
        }
      },
    });

    // ★ فاز ۱۱٫۲: پورتِ داراییِ **واقعی** (presign→POST→commit روی storage) — درجِ تصویر که در گام ۹٫۱
    //   به همین‌جا موکول شده بود. همان interfaceِ M2، backingِ واقعی. **یک نمونه، دو مصرف‌کننده:** adapter
    //   (آپلودِ محلی) و binding (resolveِ تصویرِ همتا/بارگذاریِ سند) — وگرنه تصویرِ remote/reload قابِ خالی می‌مانَد.
    const assetTransport = createApiAssetTransport({ boardId, uploadedBy: user.id });

    const adapter = new YjsSyncAdapter({
      doc,
      transport,
      localStore,
      assets: assetTransport,
      onProtocolError: (error) => {
        console.warn(`HB_ERROR ${error.code}: ${error.message}`);
        showNotice(error.message.length > 0 ? error.message : "تغییرِ شما اعمال نشد.");
      },
      user: {
        id: user.id,
        displayName: user.displayName,
        color: colorForId(user.id),
        avatarUrl: user.avatarUrl,
      },
    });

    // ── سمتِ **محلی**: onChange → دیف → emitِ زنده (درسِ 8.4) ──────────────────
    //
    // ★ نکته‌ی کلیدی (تله‌ی M1): `onChange` فقط برای ویرایشِ **واقعیِ کاربر** صدا
    //   زده می‌شود — updateSceneِ **برنامه‌ای** (اعمالِ remote **یا ابزارهای سفارشی**)
    //   آن را fire نمی‌کند. پس ابزارهای استیکی/قلم/تصویر که برنامه‌ای می‌نویسند در
    //   callbackِ پایانشان **دستی** `flushLocal` می‌کنند (پایین). ابزارهای موتور
    //   (شکل/کانکتور/فریم/متن/پاک‌کن) با درگِ واقعیِ کاربر onChange می‌دهند و خودکار
    //   emit می‌شوند.
    const known = new Map<string, number>(); // id → excalidraw version
    let outbound: Awaited<ReturnType<typeof adapter.connect>> | null = null;
    let cancelled = false;
    let flushScheduled = false;
    const gestures = createGestureTracker(user.id, GESTURE_IDLE_MS);

    const news = createCommentNews({
      refresh: () => void queryClient.invalidateQueries({ queryKey: threadsKey(boardId) }),
      announce: () => outbound?.emitEphemeral({ kind: "comments-changed" }),
    });
    commentNewsRef.current = news;

    const snapshotKnown = (): void => {
      known.clear();
      for (const element of canvasApi.getSceneElementsIncludingDeleted()) {
        known.set(element.id, (element as SceneElement & { version: number }).version);
      }
    };

    const flushLocal = (): void => {
      const scene = canvasApi.getSceneElementsIncludingDeleted() as (SceneElement & {
        version: number;
        isDeleted: boolean;
      })[];
      const upserted: HbElement[] = [];
      const deleted: string[] = [];
      const nextKnown = new Map<string, number>();

      for (const element of scene) {
        nextKnown.set(element.id, element.version);
        if (known.get(element.id) === element.version) continue; // بی‌تغییر
        if (element.isDeleted) {
          if (known.has(element.id)) deleted.push(element.id);
        } else {
          try {
            upserted.push(fromExcalidraw(element as never));
          } catch {
            // عنصری که به مدلِ سند نگاشت نمی‌شود (نوعِ پشتیبانی‌نشده) — رد شود.
          }
        }
      }

      known.clear();
      for (const [id, version] of nextKnown) known.set(id, version);

      if (upserted.length > 0 || deleted.length > 0) sceneSignal.notify();
      if (outbound && (upserted.length > 0 || deleted.length > 0)) {
        outbound.emitElementChanges({
          upserted,
          deleted,
          origin: "local-user",
          gestureId: gestures.idFor(performance.now()),
        });
      }
    };
    flushLocalRef.current = flushLocal;

    const offChange = canvasApi.onChange(() => {
      // coalesceِ یک‌تسکی: چند onChange در یک تسک → یک دیف. scheduler خودش throttle می‌کند.
      if (flushScheduled) return;
      flushScheduled = true;
      queueMicrotask(() => {
        flushScheduled = false;
        if (!cancelled) flushLocal();
      });
    });

    // استروکِ قلم و دنباله‌ی لیزرِ همتاها روی **یک** لایه‌ی روکش می‌روند، پس رندرشان
    // یک‌جا در `redrawOverlay`ِ سطحِ کامپوننت است (بالا) — draw-tool فقط بافرِ نقاط را
    // می‌گذارد و redraw می‌کند (وگرنه دو clearRect همدیگر را پاک می‌کنند).

    // binding را می‌پیچیم تا هر اعمالِ remote، `known` را هم‌روز نگه دارد (ضدِ اکو).
    const binding = createCanvasBinding({
      api: canvasApi,
      // ★ `applyPeers` (یافته‌ی ۳): حضورِ همتاها → state تا `PeerCursors` رندرشان کند.
      ui: {
        setConnectionState: (state) => {
          news.connection(state);
          setConnection(state);
        },
        setSaveState: setSave,
        setPermissions,
        applyPeers: (next) => {
          news.peers(next);
          setPeers(next);
        },
      },
      // ★★ فاز ۱۱٫۲: بدونِ این، `registerSceneAssets` صدا زده نمی‌شود و تصویرِ همتا/بارگذاریِ سند
      //    «قابِ خالی» می‌مانَد (کامنتِ خودِ canvas-binding). همان پورتِ adapter.
      assets: assetTransport,
      onAssetError: (asset, cause) => console.warn("HB_ASSET", asset.fileId, cause),
    });
    // ★ نمای اول: تا کاربر به بوم دست نزده، اولین محتوایی که می‌رسد کامل دیده می‌شود، نه از گوشه‌ی (۰،۰). محتوا دو راه دارد:
    //   نسخه‌ی همین مرورگر با `replaceDocument` می‌آید و بارِ اول از سرور با `applyRemoteChanges` (سوکت دیرتر باز می‌شود).
    const pane = paneRef.current;
    let viewUntouched = true;
    const onCanvasTouched = (event: Event): void => {
      if (event.target instanceof HTMLCanvasElement) viewUntouched = false;
    };
    pane?.addEventListener("pointerdown", onCanvasTouched, { capture: true });
    pane?.addEventListener("wheel", onCanvasTouched, { capture: true, passive: true });
    const showFirstContent = (): void => {
      if (!viewUntouched || canvasApi.getSceneElements().length === 0) return;
      viewUntouched = false;
      fitToScreen();
    };

    const wrappedBinding: typeof binding = {
      ...binding,
      applyRemoteChanges: (changes) => {
        binding.applyRemoteChanges(changes);
        snapshotKnown();
        sceneSignal.notify();
        showFirstContent();
      },
      replaceDocument: (document) => {
        binding.replaceDocument(document);
        snapshotKnown();
        sceneSignal.notify();
        showFirstContent();
      },
    };

    let unbindUndo: (() => void) | undefined;
    let unwatchUndo: (() => void) | undefined;

    void adapter
      .connect(wrappedBinding)
      .then((ob) => {
        if (cancelled) return;
        outbound = ob;
        outboundRef.current = ob; // هندلرهای سطحِ render از این می‌خوانند.
        // ★★ Ctrl+Z باید به UndoManager برسد، نه تاریخچه‌ی موتور (ADR-035، اجباری).
        //    همان دسته را در ref هم می‌گذاریم تا منوی سه‌نقطه واگرد/ازنو را از آن بزند.
        const undoScope = adapter.undo;
        if (paneRef.current && undoScope) {
          unbindUndo = bindUndoShortcuts(paneRef.current, undoScope);
        }
        undoScopeRef.current = undoScope;
        if (undoScope) unwatchUndo = watchUndo(doc, undoScope, setUndoState);

        setRestoreBridge({
          changesTo: (version) => restoreChanges(readDocument(doc), version),
          onRestore: (changes) => {
            ob.emitElementChanges(changes);
            // `emit` فقط سند را می‌نویسد؛ بومِ همین تب را هم باید خودمان برسانیم.
            wrappedBinding.applyRemoteChanges({ ...changes, origin: "remote" });
            fitToScreen();
          },
        });

        // ── ابزارهای سفارشی (گام ۹٫۱) — بعد از اتصال، چون image/pen به outbound
        //    نیاز دارند. هر سه برنامه‌ای به صحنه می‌نویسند، پس در callbackِ پایان
        //    `flushLocal` می‌کنند (همان مسیرِ تک‌emitِ 8.4 که `known` را هم درست
        //    نگه می‌دارد). ⚠️ StrictMode: اگر cancelled شده باشد، اصلاً ساخته نمی‌شوند.
        stickyToolRef.current = createStickyTool({
          api: canvasApi,
          authorId: user.id,
          getPalette: () => paletteRef.current,
          onCreated: () => {
            flushLocal();
            // ابزارِ استیکی پس از یک قراردهی خودش deactivate می‌شود (M1) — UI را
            // صادقانه به «انتخاب» برگردان (پالت هم بسته می‌شود). رنگِ بعدی را کاربر
            // پیش از قراردهیِ بعدی می‌چیند.
            setActiveToolId("select");
            ob.emitActiveTool("select");
          },
        });

        const imageOutbound: ImageAssetOutbound = {
          requestAssetUpload: (file) => ob.requestAssetUpload(file),
          resolveAssetUrl: (fileId) => ob.resolveAssetUrl(fileId),
        };
        imageToolRef.current = createImageTool({
          api: canvasApi,
          outbound: imageOutbound,
          authorId: user.id,
          onError: (message) => showNotice(message),
          onInserted: () => flushLocal(),
        });

        const drawOutbound: DrawStrokeOutbound = {
          // استروکِ در حالِ کشیدن → همتاها (ephemeral، بی‌ذخیره).
          emitEphemeral: (payload) => ob.emitEphemeral(payload),
          // ⚠️ ضدِ دو-emit: قلم عنصر را برنامه‌ای می‌نویسد و `onCommitted → flushLocal`
          //   تنها مسیرِ emit است؛ اینجا no-op تا استروکِ نهایی دوبار نرود.
          emitElementChanges: () => {},
        };
        drawToolRef.current = createDrawTool({
          api: canvasApi,
          outbound: drawOutbound,
          authorId: user.id,
          getPen: () => penRef.current,
          onLocalStroke: (points, strokePen) => {
            penStrokeRef.current = points && { points, pen: strokePen };
            redrawOverlayRef.current?.();
          },
          onCommitted: () => flushLocal(),
        });

        polygonToolRef.current = createPolygonTool({
          api: canvasApi,
          authorId: user.id,
          // ابزار فقط با یکی از همین‌ها روشن می‌شود (`startShape`).
          getPolygon: () => shapeKindRef.current as HbPolygonKind,
          onPreview: (preview) => {
            polygonRef.current = preview;
            redrawOverlayRef.current?.();
          },
          onCreated: () => {
            flushLocal();
            // مثلِ شکلِ خودِ موتور: بعد از یکی، «انتخاب».
            showTool("select");
          },
        });

        // ابزارِ اولیه‌ی حضور را اعلام کن (از ref، تا افکت به activeTool وابسته نشود).
        ob.emitActiveTool(activeToolIdRef.current);
      })
      .catch(() => {
        // ConnectionCancelledError زیر StrictMode طبیعی است.
      });

    return () => {
      cancelled = true; // microtaskِ در صف اگر بعد از این اجرا شود، flushLocal را رد می‌کند
      if (noticeTimer) clearTimeout(noticeTimer);
      if (laserIdleRef.current) clearTimeout(laserIdleRef.current);
      news.dispose();
      commentNewsRef.current = null;
      offChange();
      pane?.removeEventListener("pointerdown", onCanvasTouched, { capture: true });
      pane?.removeEventListener("wheel", onCanvasTouched, { capture: true });
      unbindUndo?.();
      unwatchUndo?.();
      undoScopeRef.current = null;
      // ابزارها listenerِ document دارند؛ باید نابود شوند (StrictMode: دو نمونه نماند).
      stickyToolRef.current?.destroy();
      stickyToolRef.current = null;
      imageToolRef.current?.destroy();
      imageToolRef.current = null;
      drawToolRef.current?.destroy();
      drawToolRef.current = null;
      polygonToolRef.current?.destroy();
      polygonToolRef.current = null;
      flushLocalRef.current = null;
      showNoticeRef.current = null;
      setRestoreBridge(null);
      adapter.disconnect();
      outboundRef.current = null;
      setPeers([]); // مکان‌نمای همتاها با قطع پاک شود
      // ⚠️ localStore بسته نمی‌شود — چرخه‌ی عمرش مالِ صفحه است، نه اتصال (StrictMode).
    };
  }, [canvasApi, user, refused, recheck, boardId, fitToScreen, queryClient, sceneSignal, showTool]);

  // تصویرِ کارتِ این بورد در صفحه‌ی اول. ⚠️ `useLayoutEffect`: پایانش پیش از برچیده‌شدنِ موتور اجرا می‌شود؛ پایانِ `useEffect` بعد از آن
  // است و صحنه را خالی می‌دید.
  useLayoutEffect(() => {
    if (!canvasApi || !user || refused) return;
    return watchBoardPreview({
      subscribe: sceneSignal.subscribe,
      read: () => ({ elements: canvasApi.getSceneElements(), files: canvasApi.getFiles() }),
      render: renderBoardPreview,
      save: (image) =>
        void saveBoardPreview(user.id, boardId, image).then(() =>
          queryClient.invalidateQueries({ queryKey: boardPreviewKey(user.id, boardId) }),
        ),
    });
  }, [canvasApi, user, refused, boardId, queryClient, sceneSignal]);

  if (board.isError) {
    return (
      <div className="card">
        <h1>بوم در دسترس نیست</h1>
        <p className="field-error">{errorMessage(board.error)}</p>
        <Link to="/dashboard" className="btn btn--ghost">
          بازگشت به داشبورد
        </Link>
      </div>
    );
  }

  const canEditBoard = myRole === "owner" || myRole === "editor";
  const isOwner = myRole === "owner";
  // نسخه را سرور از آنچه ذخیره شده می‌سازد؛ تا «ذخیره شد» نیامده، نه ثبت و نه بازگردانی.
  const historyReady = !readOnly && connection?.status === "connected" && save?.status === "saved";
  const openedThread = threads.data?.find(({ id }) => id === openThreadId);
  const commentAnchor = commentDraft ?? openedThread?.anchor ?? null;

  return (
    <div className="board-shell">
      {/* فوکوس‌پذیر تا بعد از بسته‌شدنِ پیش‌نمایش، Ctrl+Z دوباره به همین بورد برسد. */}
      <div
        className={`board-canvas${placing ? " board-canvas--commenting" : ""}`}
        ref={paneRef}
        tabIndex={-1}
      >
        {/* تا بوم آماده نشده زمینه‌ی خودِ صفحه می‌مانَد، چون متنِ «در حال آماده‌سازی» برای همان رنگ است. */}
        {canvasApi && <BoardGrid viewport={viewport} shown={showGrid} />}
        <HamboomCanvas
          onReady={setCanvasApi}
          viewModeEnabled={readOnly}
          onPointerUpdate={handlePointerUpdate}
          hideNativeUI
          transparent
        />
        {/* روکشِ استروکِ قلمِ محلی — pointer-events:none، پس کلیک به بوم می‌رسد. */}
        <canvas ref={overlayRef} className="board-draw-overlay" />
        {/* مکان‌نمای زنده‌ی همتاها — با تنظیمِ منو گیت می‌شود (فقط cursors، نوارِ حضور جداست). */}
        {showPeerCursors && <PeerCursors peers={peers} project={projectPeer} />}
        {canvasApi && threads.data && (
          <CommentPins
            threads={threads.data}
            openId={openThreadId}
            draft={commentDraft}
            showResolved={showResolved}
            scene={sceneSignal}
            getElements={() => canvasApi.getSceneElementsIncludingDeleted()}
            project={projectPeer}
            paneSize={() => paneRef.current?.getBoundingClientRect() ?? { width: 0, height: 0 }}
            onOpen={openThread}
          />
        )}
        {/* نوارِ رنگ و متنِ چیزِ انتخاب‌شده، و منوی راست‌کلیک (برای بیننده هم: کپی). */}
        {canvasApi && paneRef.current && (
          <SelectionLayer
            api={canvasApi}
            pane={paneRef.current}
            scene={sceneSignal}
            project={projectPeer}
            insets={CONTROL_INSETS}
            selecting={activeToolId === "select"}
            readOnly={readOnly}
            onEdited={() => flushLocalRef.current?.()}
            onFit={fitToScreen}
            onNotice={(message) => showNoticeRef.current?.(message, "info")}
          />
        )}
        {/* کنترلِ بزرگ‌نمایی — جای فوترِ نیتیوِ پنهان‌شده (برای viewer هم، ناوبری است). */}
        <ZoomControl
          zoom={viewport.zoom}
          onZoomIn={() => applyZoom(1)}
          onZoomOut={() => applyZoom(-1)}
          onFit={fitToScreen}
        />

        {/* ── خوشه‌ی کنترلِ شناورِ بالا-شروع (مثلِ میرو) — بوم کلِ صفحه، کنترل‌ها روی آن ── */}
        <div className="board-chrome">
          <Link
            to="/dashboard"
            className="board-chrome__back"
            aria-label="بازگشت به داشبورد"
            title="داشبورد"
          >
            ←
          </Link>
          {renaming ? (
            <form
              className="board-chrome__rename"
              onSubmit={(event) => {
                event.preventDefault();
                submitRename();
              }}
            >
              <input
                className="input input--sm"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                onBlur={submitRename}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setRenaming(false);
                }}
                aria-label="نامِ بورد"
                autoFocus
              />
            </form>
          ) : canEditBoard ? (
            <button
              type="button"
              className="board-chrome__title"
              onClick={startRename}
              title="کلیک برای تغییرِ نام"
            >
              {board.data?.title ?? "بوم"}
            </button>
          ) : (
            <span className="board-chrome__title board-chrome__title--static">
              {board.data?.title ?? "بوم"}
            </span>
          )}
          {readOnly && (
            <span className="role-badge">{canComment ? "فقط کامنت" : "فقط‌خواندنی"}</span>
          )}
          <span
            className="board-chrome__status"
            title={`${connectionLabel(connection)} · ${saveLabel(save)}`}
          >
            <span
              className="board-chrome__dot"
              style={{ background: connDotColor(connection) }}
              aria-hidden="true"
            />
            <span className="board-chrome__status-text">{statusText(connection, save)}</span>
          </span>
          <MentionsLink hideWhenZero />
          <div className="board-chrome__menu-wrap">
            <button
              type="button"
              className="board-chrome__menu-btn"
              aria-label="گزینه‌های بورد"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              ⋯
            </button>
            {menuOpen && (
              <BoardMenu
                canEdit={canEditBoard}
                isOwner={isOwner}
                showGrid={showGrid}
                snapEnabled={snapEnabled}
                showPeerCursors={showPeerCursors}
                showResolved={showResolved}
                onToggleGrid={toggleGrid}
                onToggleSnap={toggleSnap}
                onToggleCursors={toggleCursors}
                onToggleResolved={() => setShowResolved((value) => !value)}
                onUndo={doUndo}
                onRedo={doRedo}
                onRename={startRename}
                onDelete={deleteBoard}
                onExport={openExport}
                onHistory={openHistory}
                onClose={() => setMenuOpen(false)}
              />
            )}
            {exportSource && canvasApi && (
              <ExportPanel
                {...exportSource}
                onExport={(request) => downloadBoard(canvasApi, request, board.data?.title ?? "")}
                onClose={() => setExportSource(null)}
              />
            )}
            {historyOpen && canEditBoard && (
              <VersionsPanel
                boardId={boardId}
                ready={historyReady}
                onOpen={setPreviewed}
                onClose={() => setHistoryOpen(false)}
              />
            )}
          </div>
        </div>

        {/* نوتیسِ شناورِ خطای پروتکل — بالا-وسط، روی بوم (نه در جریانِ صفحه). */}
        {notice !== null && (
          <div
            className={`board-notice board-notice--float${notice.tone === "info" ? " board-notice--info" : ""}`}
            role="status"
          >
            {notice.message}
          </div>
        )}
        {/* گوشه‌ی بالا-انتها، روبه‌روی خوشه‌ی کنترل: همکارانِ حاضر با ابزارِ فعالشان (گام ۹٫۱)، و اشتراک‌گذاری. */}
        <div className="board-corner">
          {peers.length > 0 && (
            <div className="board-peers" aria-label="همکاران">
              {peers.map((peer) => {
                const label = peerToolLabel(peer.activeTool);
                return (
                  <span key={peer.clientId} className="board-peer">
                    <span
                      className="board-peer__dot"
                      style={{ background: peer.user.color }}
                      aria-hidden="true"
                    />
                    <span className="board-peer__name">{peer.user.displayName}</span>
                    {label !== null && <span className="board-peer__tool">{label}</span>}
                  </span>
                );
              })}
            </div>
          )}
          {isOwner && user && board.data && (
            <ShareButton boardId={boardId} teamId={board.data.teamId} userId={user.id} />
          )}
        </div>
        {/* کامنت‌گذار نوارِ ویرایش ندارد؛ تنها ابزارش همین یکی است. */}
        {readOnly && canComment && (
          <button
            type="button"
            className="btn btn--sm board-comment-tool"
            aria-pressed={placing}
            aria-keyshortcuts="K"
            title="کامنت · K"
            onClick={() => selectTool(placing ? "select" : "comment")}
          >
            کامنت
          </button>
        )}
        {placing && (
          <p className="board-hint" role="status">
            جایی از بورد را بزن تا کامنتت همان‌جا بنشیند.
          </p>
        )}
        {/* نوار ابزارِ عمودی — فقط برای ویرایشگر (viewer پوسته‌ی view-mode دارد). */}
        {!readOnly && (
          <>
            <Toolbar
              orientation="vertical"
              activeTool={activeToolId}
              onSelectTool={selectTool}
              history={{ ...undoState, onUndo: doUndo, onRedo: doRedo }}
              flyout={toolFlyout({
                activeTool: activeToolId,
                stickyColor: palette,
                shapeKind,
                connectorKind,
                pen,
                onPickSticky: setPalette,
                onPickShape: pickShape,
                onPickConnector: pickConnector,
                onPickPen: setPen,
                onSelectTool: selectTool,
              })}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              hidden
              onChange={(event) => void onImageFilePicked(event)}
            />
          </>
        )}
      </div>

      {/* بیرون از بومِ زنده، تا Ctrl+Z ِ داخلِ جعبه‌ی نوشتن متن را برگرداند، نه بورد را. */}
      {user && (commentDraft !== null || (openThreadId !== null && threads.data)) && (
        <CommentPanel
          key={commentDraft !== null ? "new" : openThreadId}
          boardId={boardId}
          userId={user.id}
          target={
            commentDraft !== null
              ? { kind: "new", anchor: commentDraft }
              : { kind: "thread", thread: openedThread }
          }
          canComment={canComment}
          isOwner={isOwner}
          onWrote={() => commentNewsRef.current?.wrote()}
          onCreated={openThread}
          onLocate={() => {
            if (commentAnchor !== null) locateComment(commentAnchor);
          }}
          onClose={() => openThread(undefined)}
        />
      )}

      {/* بیرون از بومِ زنده، تا کلیدها و Ctrl+Z ِ پیش‌نمایش به آن نرسد. */}
      {previewed !== null && (
        <VersionPreview
          boardId={boardId}
          version={previewed}
          ready={historyReady && restoreBridge !== null}
          changesTo={(document) => restoreBridge?.changesTo(document) ?? null}
          onRestore={(changes) => {
            restoreBridge?.onRestore(changes);
            setHistoryOpen(false);
            paneRef.current?.focus();
            showNoticeRef.current?.("نسخه بازگردانده شد. با Ctrl+Z برمی‌گردد.", "info");
          }}
          onClose={() => setPreviewed(null)}
        />
      )}
    </div>
  );
}

function connectionLabel(state: ConnectionState | null): string {
  if (!state) return "…";
  switch (state.status) {
    case "connecting":
      return "در حال اتصال…";
    case "connected":
      return state.peers > 0 ? `متصل · ${String(state.peers)} همکار` : "متصل";
    case "reconnecting":
      return "اتصالِ مجدد…";
    case "offline":
      return "آفلاین";
    case "error":
      return "خطا در اتصال";
  }
}

function saveLabel(state: SaveState | null): string {
  if (!state) return "";
  switch (state.status) {
    case "saved":
      return "ذخیره شد";
    case "saving":
      return "در حال ذخیره…";
    case "unsaved":
      return "ذخیره‌نشده";
  }
}

/** یک متنِ کوتاهِ وضعیت برای خوشه‌ی جمع‌وجور: مشکلِ اتصال مهم‌تر است، وگرنه وضعیتِ ذخیره. */
function statusText(conn: ConnectionState | null, save: SaveState | null): string {
  if (conn && conn.status !== "connected") return connectionLabel(conn);
  const label = saveLabel(save);
  return label.length > 0 ? label : connectionLabel(conn);
}

/** رنگِ نقطه‌ی وضعیت (سلامتِ اتصال در یک نگاه) — رنگ‌های معناییِ سازگار با روشن/تیره. */
function connDotColor(conn: ConnectionState | null): string {
  if (!conn) return "#9aa1ad";
  switch (conn.status) {
    case "connected":
      return "#3fb950";
    case "connecting":
    case "reconnecting":
      return "#d29922";
    case "offline":
    case "error":
      return "#d14343";
  }
}
