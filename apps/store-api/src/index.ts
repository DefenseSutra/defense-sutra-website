export interface Env {
  DB: D1Database;
  PRIVATE_ASSETS: R2Bucket;
  STOREFRONT_ORIGIN: string;
}

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(data: unknown, status = 200, origin?: string) {
  const headers = new Headers(jsonHeaders);
  if (origin) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-methods", "GET, OPTIONS");
    headers.set("access-control-allow-headers", "content-type");
    headers.set("vary", "Origin");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function allowedOrigin(request: Request, env: Env) {
  const origin = request.headers.get("Origin");
  return origin && origin === env.STOREFRONT_ORIGIN ? origin : undefined;
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = allowedOrigin(request, env);

    if (request.method === "OPTIONS") {
      if (!origin) return json({ error: "Origin not allowed" }, 403);
      const headers = new Headers({
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "86400",
        vary: "Origin",
      });
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405, origin);
    }

    if (url.pathname === "/health") {
      return json({ status: "ok", service: "defense-sutra-store-api" }, 200, origin);
    }

    if (url.pathname === "/api/v1/store/categories") {
      try {
        const result = await env.DB.prepare(
          "SELECT id, slug, name, description FROM store_categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC"
        ).all();
        return json({ data: result.results ?? [] }, 200, origin);
      } catch {
        return json({ error: "Store catalogue is not configured yet" }, 503, origin);
      }
    }

    if (url.pathname === "/api/v1/store/products") {
      const rawLimit = Number(url.searchParams.get("limit") ?? 24);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 48) : 24;
      const category = url.searchParams.get("category");
      const search = url.searchParams.get("q")?.trim().slice(0, 100);

      try {
        let query = `
          SELECT
            p.id, p.slug, p.title, p.short_description, p.product_type,
            p.brand_owner, p.brand_name, p.currency, p.created_at,
            c.slug AS category_slug, c.name AS category_name,
            MIN(v.price_minor) AS starting_price_minor,
            MIN(v.compare_at_price_minor) AS compare_at_price_minor,
            (SELECT pm.public_url FROM store_product_media pm
              WHERE pm.product_id = p.id AND pm.is_primary = 1 LIMIT 1) AS primary_image
          FROM store_products p
          JOIN store_categories c ON c.id = p.category_id
          LEFT JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1
          WHERE p.status = 'published' AND c.is_active = 1
        `;
        const bindings: (string | number)[] = [];

        if (category) {
          query += " AND c.slug = ?";
          bindings.push(category);
        }
        if (search) {
          query += " AND (p.title LIKE ? ESCAPE '\\\\' OR p.short_description LIKE ? ESCAPE '\\\\')";
          const term = `%${escapeLike(search)}%`;
          bindings.push(term, term);
        }

        query += " GROUP BY p.id ORDER BY p.created_at DESC LIMIT ?";
        bindings.push(limit);

        const statement = env.DB.prepare(query).bind(...bindings);
        const result = await statement.all();
        return json({ data: result.results ?? [], meta: { limit } }, 200, origin);
      } catch {
        return json({ error: "Store catalogue is not configured yet" }, 503, origin);
      }
    }

    return json({ error: "Not found" }, 404, origin);
  },
};
