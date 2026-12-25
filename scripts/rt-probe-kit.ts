import { spawn, type ChildProcess } from "node:child_process";

import { databaseEnvSchema, loadEnv, s3EnvSchema } from "@hamboom/config";
import { createS3ObjectStore, type ObjectStore } from "@hamboom/storage";
import { boardRoots, decodeMessage, encodeMessage, MSG_TYPES } from "@hamboom/ydoc-schema";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import pg from "pg";
import * as syncProtocol from "y-protocols/sync";
import { WebSocket } from "ws";
import type * as Y from "yjs";

import { cleanupSeed, gaugeChildEnv, type SeededBoard } from "./rt-seed.ts";

/**
 * ابزارِ مشترکِ دو probeِ M7 فاز ۲ (بازگردانی و «بوردِ نو از سند»): نودِ واقعیِ `main.ts`، یک کلاینتِ
 * واقعی، و دسترسیِ مستقیم به Postgres و باکتِ snapshots برای ساختنِ حالت‌هایی که محصول هنوز نمی‌سازد.
 */

const REMOTE = Symbol("remote");

export function openInfra(): { pool: pg.Pool; snapshots: ObjectStore } {
  const env = loadEnv(databaseEnvSchema.and(s3EnvSchema));
  return {
    pool: new pg.Pool({
      connectionString: env.DATABASE_URL,
      ssl: env.DATABASE_SSL ? { rejectUnauthorized: false } : undefined,
      max: 2,
    }),
    snapshots: createS3ObjectStore({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      bucket: env.S3_BUCKET_SNAPSHOTS,
      defaultPresignTtl: env.S3_PRESIGN_TTL_SECONDS,
    }),
  };
}

/** ردیف‌ها و شیءهای همین اجرا را پاک می‌کند، حتی وقتی probe وسطِ کار شکسته باشد. */
export async function closeInfra(
  { pool, snapshots }: ReturnType<typeof openInfra>,
  seeds: SeededBoard[],
): Promise<void> {
  for (const seed of seeds) {
    for (const key of await snapshots.listPrefix(`${seed.boardId}/`)) {
      await snapshots.deleteObject(key);
    }
    await cleanupSeed(pool, seed);
  }
  await pool.end();
}

/** نودهایی که هنوز بالا هستند؛ probeِ شکسته نباید سرورِ یتیم روی پورت جا بگذارد. */
const running = new Set<ChildProcess>();
process.once("exit", () => {
  for (const child of running) child.kill("SIGKILL");
});

export async function startNode(port: number, everyUpdates: number): Promise<ChildProcess> {
  const child = spawn(
    process.execPath,
    ["--env-file-if-exists=.env", "apps/realtime/src/main.ts"],
    {
      env: gaugeChildEnv(port, {
        RT_SNAPSHOT_EVERY_UPDATES: String(everyUpdates),
        RT_SNAPSHOT_EVERY_MS: "3600000",
      }),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  running.add(child);
  child.once("exit", () => running.delete(child));
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("سرور در ۲۰ ثانیه بالا نیامد")), 20_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      for (const line of chunk.toString().split("\n")) {
        // هر خطا یا قرنطینه‌ی نود دیده شود؛ probeِ ساکت روی سرورِ خطادار سبزِ دروغین است.
        if (/"level":"?(error|50)|قرنطینه/.test(line)) process.stdout.write(`  │ ${line.trim()}\n`);
        if (line.includes("realtime آماده است")) {
          clearTimeout(timer);
          resolve();
        }
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(chunk));
    child.once("exit", (code) => reject(new Error(`سرور با کد ${String(code)} بسته شد`)));
  });
  return child;
}

export async function killNode(child: ChildProcess): Promise<void> {
  const gone = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGKILL");
  await gone;
}

export interface ProbeClient {
  doc: Y.Doc;
  /** بایت‌هایی که این کلاینت برای تغییرهای **خودش** روی سیم فرستاده. */
  sentBytes(): number;
  seq(): number;
  close(): Promise<void>;
}

/** یک تبِ باز: هر تغییرِ محلیِ `doc` روی سیم می‌رود و هر پیامِ سرور روی `doc` می‌نشیند. */
export async function connectClient(
  port: number,
  boardId: string,
  token: string,
  doc: Y.Doc,
): Promise<ProbeClient> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/rt?board=${boardId}&token=${token}`);
  let latestSeq = 0;
  let sent = 0;
  let synced = false;

  const forward = (update: Uint8Array, origin: unknown): void => {
    if (origin === REMOTE || socket.readyState !== WebSocket.OPEN) return;
    const encoder = encoding.createEncoder();
    syncProtocol.writeUpdate(encoder, update);
    const message = encodeMessage({
      type: MSG_TYPES.SYNC,
      payload: encoding.toUint8Array(encoder),
    });
    sent += message.byteLength;
    socket.send(message);
  };
  doc.on("update", forward);

  socket.on("message", (data: Buffer) => {
    const message = decodeMessage(new Uint8Array(data));
    if (message?.type === MSG_TYPES.HB_ROOM_INFO) latestSeq = message.seq;
    if (message?.type !== MSG_TYPES.SYNC) return;
    const reply = encoding.createEncoder();
    syncProtocol.readSyncMessage(
      decoding.createDecoder(message.payload),
      reply,
      doc,
      REMOTE,
      () => {},
    );
    synced = true;
    if (encoding.length(reply) > 0) {
      socket.send(encodeMessage({ type: MSG_TYPES.SYNC, payload: encoding.toUint8Array(reply) }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject);
    socket.once("open", () => resolve());
  });

  if (!(await reaches(() => synced))) throw new Error("هیچ پیامِ همگام‌سازی نرسید");
  await settle();

  return {
    doc,
    sentBytes: () => sent,
    seq: () => latestSeq,
    close: async () => {
      doc.off("update", forward);
      const closed = new Promise((resolve) => socket.once("close", resolve));
      socket.close();
      await closed;
    },
  };
}

/** `false` یعنی در مهلت نرسید؛ سنجه باید گزارش بدهد، نه crash کند. */
export async function reaches(check: () => boolean, timeoutMs = 10_000): Promise<boolean> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) return false;
    await new Promise((r) => setTimeout(r, 10));
  }
  return true;
}

/** تبادلِ step1/step2 دو رفت‌وبرگشت است؛ مبدأِ هر شمارش باید بعد از آرام‌گرفتنش باشد. */
export function settle(ms = 300): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sticky(id: string, index: number, text = `یادداشتِ ${index}`): never {
  return {
    id,
    type: "rectangle",
    x: index * 3,
    y: index * 5,
    width: 100,
    height: 100,
    angle: 0,
    index: "a1",
    frameId: null,
    groupIds: [],
    locked: false,
    strokeColor: "#1a1a1a",
    backgroundColor: "#FFF9B1",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: 1,
    version: 1,
    versionNonce: 1,
    updated: 0,
    isDeleted: false,
    boundElements: null,
    link: null,
    text,
    originalText: text,
    customData: {
      hb: { schema: 1, kind: "sticky", createdBy: "u", lastEditedBy: "u", createdAt: 0 },
    },
  } as never;
}

/** محتوای دیدنیِ بورد، مرتب و قابلِ مقایسه؛ عنصرِ حذفِ نرم دیده نمی‌شود. */
/** کلیدها در **همه‌ی** سطح‌ها مرتب: آرایه‌ی `replacer` کلیدهای تودرتو را هم فیلتر می‌کرد و سرِ اتصالِ خط‌ها دیده نمی‌شد. */
export const canonicalJson = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    typeof v === "object" && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

export function visible(doc: Y.Doc): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, map] of [...boardRoots(doc).elements.entries()].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const element = map.toJSON() as { isDeleted?: boolean };
    if (element.isDeleted !== true) {
      out.set(id, canonicalJson(element));
    }
  }
  return out;
}

export function sameBoard(a: Map<string, string>, b: Map<string, string>): boolean {
  return a.size === b.size && [...a].every(([id, json]) => b.get(id) === json);
}

export function createReporter(): {
  check(label: string, ok: boolean, detail: string): void;
  finish(title: string): never;
} {
  let failures = 0;
  return {
    check(label, ok, detail) {
      if (!ok) failures++;
      process.stdout.write(`${ok ? "✔" : "✖"} ${label} — ${detail}\n`);
    },
    finish(title) {
      process.stdout.write(
        failures === 0 ? `\n✔ ${title}\n` : `\n✖ ${title}: ${failures} انتظار برآورده نشد\n`,
      );
      process.exit(failures === 0 ? 0 : 1);
    },
  };
}
