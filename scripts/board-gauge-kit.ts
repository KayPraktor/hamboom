/**
 * ابزارِ مشترکِ سنجه‌هایی که `buildApp()`ِ واقعی را روی دیتابیس و انبارِ زنده می‌سنجند (`boards:copy`، `boards:versions`).
 *
 * هرچه می‌سازد در `close()` پاک می‌شود.
 */
import { randomUUID } from "node:crypto";

import { signAccessToken } from "@hamboom/auth-core";
import { createS3ObjectStore, type ObjectStore } from "@hamboom/storage";
import type { BoardRole } from "../packages/shared-types/src/index.ts";
import type pg from "pg";
import * as Y from "yjs";

import { buildApp } from "../apps/api/src/app.ts";
import { loadApiConfig } from "../apps/api/src/config.ts";
import { createDbPool } from "../apps/api/src/plugins/db.ts";
import { VERSION_PREFIX } from "../apps/api/src/services/board-versions.ts";
import { sticky } from "./rt-probe-kit.ts";

export interface GaugeUser {
  id: string;
  auth: string;
}

export interface GaugeResponse {
  statusCode: number;
  headers: Record<string, unknown>;
  rawPayload: Buffer;
  json<T>(): T;
}

export async function openBoardGauge(
  logLevel: "silent" | "debug" = "silent",
  overrides: Partial<ReturnType<typeof loadApiConfig>> = {},
) {
  const config = { ...loadApiConfig(), LOG_LEVEL: logLevel as never, ...overrides };
  const secret = new TextEncoder().encode(config.JWT_SECRET);
  const pool = createDbPool({
    connectionString: config.DATABASE_URL,
    ssl: config.DATABASE_SSL,
    poolMax: 6,
  });
  const s3 = (bucket: string): ObjectStore =>
    createS3ObjectStore({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      accessKeyId: config.S3_ACCESS_KEY_ID,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      defaultPresignTtl: config.S3_PRESIGN_TTL_SECONDS,
      bucket,
    });
  const snapshots = s3(config.S3_BUCKET_SNAPSHOTS);
  const assets = s3(config.S3_BUCKET_ASSETS);

  /** نقطه‌های شکستِ عمدی: یک دستورِ SQL، و بلابی که فشرده‌سازی همین حالا پاکش کرده. */
  const faults: { failOn: string | null; missingReads: number; blobReads: number } = {
    failOn: null,
    missingReads: 0,
    blobReads: 0,
  };
  const runQuery = (target: pg.Pool | pg.PoolClient) => (sql: string, params?: unknown[]) =>
    faults.failOn !== null && sql.includes(faults.failOn)
      ? Promise.reject(new Error(`شکستِ عمدی روی «${faults.failOn}»`))
      : target.query(sql, params);
  const failingPool = new Proxy(pool, {
    get(target, prop) {
      if (prop === "query") return runQuery(target);
      if (prop !== "connect") {
        const value: unknown = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
      return async () => {
        const client = await target.connect();
        return new Proxy(client, {
          get(c, key) {
            if (key === "query") return runQuery(c);
            const value: unknown = Reflect.get(c, key, c);
            return typeof value === "function" ? value.bind(c) : value;
          },
        });
      };
    },
  }) as pg.Pool;
  const racingSnapshots: ObjectStore = {
    ...snapshots,
    getObject: (key) => {
      faults.blobReads += 1;
      if (faults.missingReads > 0) {
        faults.missingReads -= 1;
        return Promise.resolve(null);
      }
      return snapshots.getObject(key);
    },
  };

  const app = await buildApp({ config, db: failingPool, snapshots: racingSnapshots, assets });

  const users: string[] = [];
  const teams: string[] = [];
  const blobs: { store: ObjectStore; key: string }[] = [];

  return {
    config,
    pool,
    snapshots,
    assets,
    faults,
    /** شیئی که `close()` از انبار پاک کند. */
    trackBlob(store: ObjectStore, key: string): void {
      blobs.push({ store, key });
    },

    async user(name: string, phone: string | null = null): Promise<GaugeUser> {
      const id = randomUUID();
      await pool.query(
        "INSERT INTO users (id, display_name, presence_color, phone) VALUES ($1, $2, '#4c8bf5', $3)",
        [id, name, phone],
      );
      users.push(id);
      return { id, auth: `Bearer ${await signAccessToken(secret, id, 900)}` };
    },

    /** فضای شخصی سقفِ بورد ندارد؛ تیمِ عادی روی پلنِ رایگان است. */
    async team(owner: string, personal: boolean): Promise<string> {
      const id = randomUUID();
      await pool.query(
        "INSERT INTO teams (id, slug, name, owner_user_id, is_personal) VALUES ($1, $2, 'سنجه', $3, $4)",
        [id, `probe-${id.slice(0, 8)}`, owner, personal],
      );
      await pool.query(
        "INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'owner')",
        [id, owner],
      );
      teams.push(id);
      return id;
    },

    async board(teamId: string, owner: string, title: string, access = "private") {
      const id = randomUUID();
      await pool.query(
        "INSERT INTO boards (id, team_id, created_by, title, access_mode) VALUES ($1, $2, $3, $4, $5)",
        [id, teamId, owner, title, access],
      );
      return id;
    },

    async member(boardId: string, userId: string, role: BoardRole): Promise<void> {
      await pool.query("INSERT INTO board_members (board_id, user_id, role) VALUES ($1, $2, $3)", [
        boardId,
        userId,
        role,
      ]);
    },

    async file(teamId: string, boardId: string, uploader: string, bytes: Uint8Array) {
      const id = randomUUID();
      const key = `${teamId}/${boardId}/${id}.png`;
      await assets.putObject(key, bytes, { contentType: "image/png" });
      blobs.push({ store: assets, key });
      await pool.query(
        `INSERT INTO files (id, team_id, board_id, uploader_id, bucket, storage_key, mime_type, size_bytes, width, height, sha256, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'image/png', $7, 10, 10, $8, 'ready')`,
        [
          id,
          teamId,
          boardId,
          uploader,
          config.S3_BUCKET_ASSETS,
          key,
          bytes.byteLength,
          "a".repeat(64),
        ],
      );
      return { id, key };
    },

    /** `auth = null` یعنی بدونِ ورود. */
    call: (
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
      url: string,
      auth: string | null,
      payload?: object,
    ): Promise<GaugeResponse> =>
      app.inject({
        method,
        url,
        headers: auth === null ? {} : { authorization: auth },
        ...(payload ? { payload } : {}),
      }),

    /** یک ردیف در لاگِ بورد، همان‌طور که realtime می‌نویسد. */
    async appendUpdate(boardId: string, seq: number, payload: Uint8Array): Promise<void> {
      await pool.query(
        "INSERT INTO board_updates (board_id, seq, payload, byte_size) VALUES ($1, $2, $3, $4)",
        [boardId, seq, Buffer.from(payload), payload.byteLength],
      );
    },

    /** سندِ بورد از روی لاگش، برای بوردی که هنوز فشرده نشده. */
    async content(boardId: string): Promise<{ doc: Y.Doc; bytes: Buffer }> {
      const { rows } = await pool.query<{ payload: Buffer }>(
        "SELECT payload FROM board_updates WHERE board_id = $1 ORDER BY seq",
        [boardId],
      );
      const doc = new Y.Doc();
      for (const row of rows) Y.applyUpdate(doc, row.payload);
      return { doc, bytes: Buffer.concat(rows.map((r) => r.payload)) };
    },

    async close(): Promise<void> {
      for (const { store, key } of blobs) await store.deleteObject(key).catch(() => undefined);
      if (teams.length > 0) {
        const made = await pool.query<{ id: string }>(
          "SELECT id FROM boards WHERE team_id = ANY($1)",
          [teams],
        );
        for (const { id } of made.rows) {
          for (const prefix of [`${id}/`, `${VERSION_PREFIX}${id}/`]) {
            for (const key of await snapshots.listPrefix(prefix)) await snapshots.deleteObject(key);
          }
        }
        await pool.query("DELETE FROM boards WHERE team_id = ANY($1)", [teams]);
        await pool.query("DELETE FROM teams WHERE id = ANY($1)", [teams]);
      }
      if (users.length > 0) await pool.query("DELETE FROM users WHERE id = ANY($1)", [users]);
      await app.close();
      await pool.end().catch(() => undefined);
    },
  };
}

export const imageElement = (id: string, fileId: string): never =>
  ({
    ...(sticky(id, 1) as Record<string, unknown>),
    type: "image",
    fileId,
    scale: [1, 1],
    status: "saved",
    crop: null,
    customData: {
      hb: { schema: 1, kind: "image", createdBy: "u", lastEditedBy: "u", createdAt: 0 },
    },
  }) as never;
