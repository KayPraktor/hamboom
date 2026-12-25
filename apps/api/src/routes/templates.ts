import type { Template } from "@hamboom/shared-types";
import type { FastifyInstance } from "fastify";
import type pg from "pg";

/** فهرستِ قالب‌ها — عمومی، مثلِ فهرستِ پلن‌ها. ساختِ بورد از قالب در `POST /boards` است. */
export function registerTemplateRoutes(app: FastifyInstance, deps: { pool: pg.Pool }): void {
  app.get("/templates", async () => {
    const { rows } = await deps.pool.query<Template>(
      `SELECT id, slug, title, COALESCE(description, '') AS description, category
         FROM templates WHERE is_public AND deleted_at IS NULL
        ORDER BY sort_order, slug`,
    );
    return { templates: rows };
  });
}
