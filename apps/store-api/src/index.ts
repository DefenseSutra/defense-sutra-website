import { handleBookCommerce } from "./book-commerce";
import { handleBookAdmin } from "./book-admin";
import { handleBookOrders } from "./book-orders";
import { handleDigitalAssets } from "./digital-assets";
import { handleDigitalDownloads } from "./digital-downloads";
import { handleRazorpay } from "./razorpay";
import { handleReaderComments } from "./reader-comments";

export interface Env {
  DB: D1Database;
  PRIVATE_ASSETS: R2Bucket;
  STOREFRONT_ORIGIN: string;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ADMIN_EMAILS: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
}

type ProductInput = {
  categoryId: string;
  slug: string;
  title: string;
  shortDescription: string;
  descriptionMarkdown: string;
  productType: "digital" | "physical";
  brandOwner: "defense_sutra" | "third_party";
  brandName: string;
  status: "draft" | "review" | "published" | "archived";
  pricePaise: number;
  compareAtPricePaise?: number | null;
  sku: string;
  variantTitle?: string;
  weightGrams?: number | null;
};

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function json(data: unknown, status = 200, origin?: string) {
  const headers = new Headers(jsonHeaders);
  if (origin) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
    headers.set("access-control-allow-headers", "content-type");
    headers.set("access-control-allow-credentials", "true");
    headers.set("vary", "Origin");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function allowedOrigin(request: Request, env: Env) {
  const origin = request.headers.get("Origin");
  return origin && origin === env.STOREFRONT_ORIGIN ? origin : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}

function validSlug(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function parseProduct(value: unknown): ProductInput | null {
  if (!isRecord(value)) return null;
  const categoryId = cleanText(value.categoryId, 80);
  const slug = cleanText(value.slug, 100);
  const title = cleanText(value.title, 160);
  const shortDescription = typeof value.shortDescription === "string" ? value.shortDescription.trim().slice(0, 320) : "";
  const descriptionMarkdown = typeof value.descriptionMarkdown === "string" ? value.descriptionMarkdown.slice(0, 20000) : "";
  const brandName = cleanText(value.brandName, 120);
  const sku = cleanText(value.sku, 80);
  const productType = value.productType;
  const brandOwner = value.brandOwner;
  const status = value.status;
  const pricePaise = value.pricePaise;
  const compareAtPricePaise = value.compareAtPricePaise;
  const weightGrams = value.weightGrams;

  if (!categoryId || !slug || !validSlug(slug) || !title || !brandName || !sku) return null;
  if (productType !== "digital" && productType !== "physical") return null;
  if (brandOwner !== "defense_sutra" && brandOwner !== "third_party") return null;
  if (!["draft", "review", "published", "archived"].includes(String(status))) return null;
  if (!Number.isSafeInteger(pricePaise) || Number(pricePaise) < 0 || Number(pricePaise) > 1000000000) return null;
  if (compareAtPricePaise !== undefined && compareAtPricePaise !== null &&
      (!Number.isSafeInteger(compareAtPricePaise) || Number(compareAtPricePaise) < 0 || Number(compareAtPricePaise) > 1000000000)) return null;
  if (weightGrams !== undefined && weightGrams !== null &&
      (!Number.isSafeInteger(weightGrams) || Number(weightGrams) < 0 || Number(weightGrams) > 1000000)) return null;

  return {
    categoryId, slug, title, shortDescription, descriptionMarkdown,
    productType, brandOwner, brandName, status: status as ProductInput["status"],
    pricePaise: Number(pricePaise),
    compareAtPricePaise: compareAtPricePaise === undefined ? null : compareAtPricePaise as number | null,
    sku,
    variantTitle: cleanText(value.variantTitle, 100) ?? "Default",
    weightGrams: weightGrams === undefined ? null : weightGrams as number | null,
  };
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function verifyAccessJwt(request: Request, env: Env): Promise<string | null> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;

  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0]))) as { kid?: string; alg?: string };
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1]))) as {
      iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string; sub?: string;
    };
    const issuer = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, "");
    if (claims.iss !== issuer || !claims.email || !claims.sub) return null;
    if (typeof claims.exp !== "number" || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    if (typeof claims.nbf === "number" && claims.nbf > Math.floor(Date.now() / 1000)) return null;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(env.ACCESS_AUD) || header.alg !== "RS256" || !header.kid) return null;

    const jwksResponse = await fetch(`${issuer}/cdn-cgi/access/certs`);
    if (!jwksResponse.ok) return null;
    const jwks = await jwksResponse.json() as { keys?: JsonWebKey[] };
    const jwk = jwks.keys?.find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid);
    if (!jwk) return null;

    const publicKey = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const signature = base64UrlToBytes(parts[2]);
    const signedContent = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, signature, signedContent);
    return valid ? claims.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function requireAdmin(request: Request, env: Env): Promise<string | null> {
  const email = await verifyAccessJwt(request, env);
  if (!email) return null;
  const allowed = env.ADMIN_EMAILS.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email) ? email : null;
}

async function writeAudit(env: Env, admin: string, action: string, resourceId: string) {
  await env.DB.prepare(
    "INSERT INTO store_admin_audit_logs (id, admin_subject, action, resource_type, resource_id) VALUES (?, ?, ?, 'product', ?)"
  ).bind(crypto.randomUUID(), admin, action, resourceId).run();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = allowedOrigin(request, env);

    const readerCommentsResponse = await handleReaderComments(request, env, url.pathname);
    if (readerCommentsResponse) return readerCommentsResponse;

    if (request.method === "OPTIONS") {
      if (!origin) return json({ error: "Origin not allowed" }, 403);
      const headers = new Headers({
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-allow-credentials": "true",
        "access-control-max-age": "86400",
        vary: "Origin",
      });
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ status: "ok", service: "defense-sutra-store-api" }, 200, origin);
    }

    const razorpayResponse = await handleRazorpay(request, env, url.pathname);
    if (razorpayResponse) {
      const headers = new Headers(razorpayResponse.headers);
      if (origin) {
        headers.set("access-control-allow-origin", origin);
        headers.set("access-control-allow-methods", "POST, OPTIONS");
        headers.set("access-control-allow-headers", "authorization, content-type, x-razorpay-signature, x-razorpay-event-id");
        headers.set("access-control-allow-credentials", "true");
        headers.set("vary", "Origin");
      }
      return new Response(razorpayResponse.body, { status: razorpayResponse.status, headers });
    }

    const digitalDownloadResponse = await handleDigitalDownloads(request, env, url.pathname);
    if (digitalDownloadResponse) {
      const headers = new Headers(digitalDownloadResponse.headers);
      if (origin) {
        headers.set("access-control-allow-origin", origin);
        headers.set("access-control-allow-methods", "GET, OPTIONS");
        headers.set("access-control-allow-headers", "authorization, content-type");
        headers.set("access-control-allow-credentials", "true");
        headers.set("vary", "Origin");
      }
      return new Response(digitalDownloadResponse.body, { status: digitalDownloadResponse.status, headers });
    }

    const bookOrderResponse = await handleBookOrders(request, env, url.pathname);
    if (bookOrderResponse) {
      const headers = new Headers(bookOrderResponse.headers);
      if (origin) {
        headers.set("access-control-allow-origin", origin);
        headers.set("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
        headers.set("access-control-allow-headers", "content-type");
        headers.set("access-control-allow-credentials", "true");
        headers.set("vary", "Origin");
      }
      return new Response(bookOrderResponse.body, { status: bookOrderResponse.status, headers });
    }

    // All publishing operations must pass the same Cloudflare Access admin check.
    // PDF uploads live under /admin/products/:productId/assets, while draft,
    // thumbnail and publish operations live under /admin/books.
    if (url.pathname.startsWith("/api/v1/admin/books") ||
        url.pathname.startsWith("/api/v1/admin/products/")) {
      const admin = await requireAdmin(request, env);
      if (!admin) return json({ error: "Administrator authentication required" }, 401, origin);

      const adminResponse = url.pathname.startsWith("/api/v1/admin/products/")
        ? await handleDigitalAssets(request, env, url.pathname, admin)
        : await handleBookAdmin(request, env, url.pathname, admin);

      if (adminResponse) {
        const headers = new Headers(adminResponse.headers);
        if (origin) {
          headers.set("access-control-allow-origin", origin);
          headers.set("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
          headers.set("access-control-allow-headers", "content-type, x-file-name, cf-access-jwt-assertion");
          headers.set("access-control-allow-credentials", "true");
          headers.set("vary", "Origin");
        }
        return new Response(adminResponse.body, { status: adminResponse.status, headers });
      }
    }
    if (url.pathname.startsWith("/api/v1/store/books/") && url.pathname.includes("/previews/")) {
      const previewResponse = await handleBookAdmin(request, env, url.pathname, "");
      if (previewResponse) return previewResponse;
    }

    const bookCommerceResponse = await handleBookCommerce(request, env.DB, url.pathname);
    if (bookCommerceResponse) {
      const headers = new Headers(bookCommerceResponse.headers);
      if (origin) {
        headers.set("access-control-allow-origin", origin);
        headers.set("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
        headers.set("access-control-allow-headers", "content-type");
        headers.set("access-control-allow-credentials", "true");
        headers.set("vary", "Origin");
      }
      return new Response(bookCommerceResponse.body, { status: bookCommerceResponse.status, headers });
    }

    if (url.pathname === "/api/v1/store/categories" && request.method === "GET") {
      try {
        const result = await env.DB.prepare(
          "SELECT id, slug, name, description FROM store_categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC"
        ).all();
        return json({ data: result.results ?? [] }, 200, origin);
      } catch {
        return json({ error: "Store catalogue is not configured yet" }, 503, origin);
      }
    }

    if (url.pathname === "/api/v1/store/products" && request.method === "GET") {      const rawLimit = Number(url.searchParams.get("limit") ?? 24);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 48) : 24;
      const category = url.searchParams.get("category");
      const search = url.searchParams.get("q")?.trim().slice(0, 100);

      try {
        let query = `
          SELECT p.id, p.slug, p.title, p.short_description, p.product_type,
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
        if (category) { query += " AND c.slug = ?"; bindings.push(category); }
        if (search) {
          query += " AND (p.title LIKE ? OR p.short_description LIKE ?)";
          const term = `%${search}%`;
          bindings.push(term, term);
        }
        query += " GROUP BY p.id ORDER BY p.created_at DESC LIMIT ?";
        bindings.push(limit);
        const result = await env.DB.prepare(query).bind(...bindings).all();
        return json({ data: result.results ?? [], meta: { limit } }, 200, origin);
      } catch {
        return json({ error: "Store catalogue is not configured yet" }, 503, origin);
      }
    }

    const productMatch = url.pathname.match(/^\/api\/v1\/store\/products\/([a-z0-9-]+)$/);
    if (productMatch && request.method === "GET") {
      try {
        const product = await env.DB.prepare(`
          SELECT p.id, p.slug, p.title, p.short_description, p.description_markdown,
            p.product_type, p.brand_owner, p.brand_name, p.currency,
            c.slug AS category_slug, c.name AS category_name,
            (SELECT pm.public_url FROM store_product_media pm WHERE pm.product_id = p.id AND pm.is_primary = 1 LIMIT 1) AS primary_image
          FROM store_products p JOIN store_categories c ON c.id = p.category_id
          WHERE p.slug = ? AND p.status = 'published' AND c.is_active = 1
        `).bind(productMatch[1]).first();
        if (!product) return json({ error: "Product not found" }, 404, origin);
        const variants = await env.DB.prepare(
          "SELECT id, sku, title, price_minor, compare_at_price_minor, currency FROM store_product_variants WHERE product_id = ? AND is_active = 1 ORDER BY created_at ASC"
        ).bind(product.id).all();
        return json({ data: { ...product, variants: variants.results ?? [] } }, 200, origin);
      } catch {
        return json({ error: "Store catalogue is not configured yet" }, 503, origin);
      }
    }


    if (url.pathname === "/api/v1/store/orders" && request.method === "POST") {
      let body: unknown;
      try { body = await request.json(); } catch {
        return json({ error: "Invalid JSON body" }, 400, origin);
      }
      if (!isRecord(body) || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
        return json({ error: "Provide between 1 and 30 cart items." }, 400, origin);
      }
      const email = cleanText(body.email, 254)?.toLowerCase();
      const name = cleanText(body.name, 120);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
        return json({ error: "A valid email address and customer name are required." }, 400, origin);
      }
      const requested = new Map<string, number>();
      for (const item of body.items) {
        if (!isRecord(item) || typeof item.variantId !== "string" || !/^[0-9a-f-]{36}$/i.test(item.variantId) ||
            !Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 10) {
          return json({ error: "Each cart item must have a valid variant ID and quantity from 1 to 10." }, 400, origin);
        }
        requested.set(item.variantId, (requested.get(item.variantId) ?? 0) + Number(item.quantity));
      }
      if ([...requested.values()].some(quantity => quantity > 10)) {
        return json({ error: "Maximum quantity per product variant is 10." }, 400, origin);
      }

      const address = isRecord(body.shippingAddress) ? body.shippingAddress : null;
      const orderId = crypto.randomUUID();
      const orderNumber = "DS-" + new Date().toISOString().slice(0,10).replace(/-/g,"") + "-" + crypto.randomUUID().slice(0,8).toUpperCase();
      const reserved: Array<{variantId:string;quantity:number}> = [];
      try {
        // Expired holds are released before checking availability. The inventory
        // counter and reservation state are updated together in one D1 batch.
        await env.DB.batch([
          env.DB.prepare(`
            UPDATE store_inventory
            SET quantity_reserved = MAX(0, quantity_reserved - COALESCE((
              SELECT SUM(r.quantity) FROM store_inventory_reservations r
              WHERE r.variant_id = store_inventory.variant_id
                AND r.status = 'reserved' AND r.expires_at <= CURRENT_TIMESTAMP
            ), 0)), updated_at = CURRENT_TIMESTAMP
            WHERE variant_id IN (
              SELECT variant_id FROM store_inventory_reservations
              WHERE status = 'reserved' AND expires_at <= CURRENT_TIMESTAMP
            )
          `),
          env.DB.prepare(`
            UPDATE store_inventory_reservations SET status = 'expired'
            WHERE status = 'reserved' AND expires_at <= CURRENT_TIMESTAMP
          `)
        ]);

        const lines: Array<{productId:string;variantId:string;title:string;variantTitle:string;sku:string;productType:"digital"|"physical";brandOwner:string;unitPrice:number;quantity:number;lineTotal:number}> = [];
        let subtotal = 0;
        let containsPhysical = false;
        for (const [variantId, quantity] of [...requested.entries()].sort(([a],[b]) => a.localeCompare(b))) {
          const row = await env.DB.prepare(`
            SELECT v.id AS variant_id, v.product_id, v.sku, v.title AS variant_title, v.price_minor,
              p.title AS product_title, p.product_type, p.brand_owner
            FROM store_product_variants v JOIN store_products p ON p.id = v.product_id
            JOIN store_categories c ON c.id = p.category_id
            WHERE v.id = ? AND v.is_active = 1 AND p.status = 'published' AND c.is_active = 1
          `).bind(variantId).first<{
            variant_id:string;product_id:string;sku:string;variant_title:string;price_minor:number;
            product_title:string;product_type:"digital"|"physical";brand_owner:string
          }>();
          if (!row) return json({ error: "One or more cart items are no longer available. Refresh your cart." }, 409, origin);
          if (row.product_type === "physical") containsPhysical = true;
          const lineTotal = Number(row.price_minor) * quantity;
          if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(subtotal + lineTotal)) {
            return json({ error: "Cart total is outside the supported range." }, 400, origin);
          }
          subtotal += lineTotal;
          lines.push({productId:row.product_id,variantId:row.variant_id,title:row.product_title,variantTitle:row.variant_title,sku:row.sku,productType:row.product_type,brandOwner:row.brand_owner,unitPrice:Number(row.price_minor),quantity,lineTotal});
        }
        if (containsPhysical) {
          const required = ["recipientName","phone","addressLine1","city","stateRegion","postalCode"];
          if (!address || required.some(key => !cleanText(address[key], key === "addressLine1" ? 200 : 120))) {
            return json({ error: "A complete shipping address is required for physical products." }, 400, origin);
          }
        }

        // A conditional UPDATE is the stock gate: SQLite serializes the write,
        // so concurrent requests cannot reserve more than available quantity.
        // Holds expire after 15 minutes unless payment flow commits/releases them.
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        for (const line of lines.filter(item => item.productType === "physical")) {
          const result = await env.DB.prepare(`
            UPDATE store_inventory
            SET quantity_reserved = quantity_reserved + ?, updated_at = CURRENT_TIMESTAMP
            WHERE variant_id = ? AND quantity_available - quantity_reserved >= ?
          `).bind(line.quantity, line.variantId, line.quantity).run();
          if ((result.meta?.changes ?? 0) !== 1) {
            for (const hold of reserved) {
              await env.DB.prepare(`
                UPDATE store_inventory SET quantity_reserved = MAX(0, quantity_reserved - ?), updated_at = CURRENT_TIMESTAMP
                WHERE variant_id = ?
              `).bind(hold.quantity, hold.variantId).run();
            }
            return json({ error: "Stock changed while placing your order. Refresh your cart and try again." }, 409, origin);
          }
          reserved.push({variantId:line.variantId,quantity:line.quantity});
        }

        const total = subtotal;
        const statements = [
          env.DB.prepare(`INSERT INTO store_orders
            (id, order_number, guest_email, currency, subtotal_minor, discount_minor, tax_minor, shipping_minor, total_minor, order_status, payment_status, fulfilment_status)
            VALUES (?, ?, ?, 'INR', ?, 0, 0, 0, ?, 'pending_payment', 'pending', ?)`)
            .bind(orderId, orderNumber, email, subtotal, total, containsPhysical ? "pending" : "not_required"),
          ...lines.map(line => env.DB.prepare(`INSERT INTO store_order_items
            (id, order_id, product_id, variant_id, product_title_snapshot, variant_title_snapshot, sku_snapshot, product_type_snapshot, brand_owner_snapshot, unit_price_minor, quantity, line_total_minor)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
              crypto.randomUUID(),orderId,line.productId,line.variantId,line.title,line.variantTitle,line.sku,line.productType,line.brandOwner,line.unitPrice,line.quantity,line.lineTotal
            )),
          ...reserved.map(hold => env.DB.prepare(`
            INSERT INTO store_inventory_reservations (id, order_id, variant_id, quantity, status, expires_at)
            VALUES (?, ?, ?, ?, 'reserved', ?)
          `).bind(crypto.randomUUID(),orderId,hold.variantId,hold.quantity,expiresAt))
        ];
        if (containsPhysical && address) {
          statements.push(env.DB.prepare(`INSERT INTO store_order_addresses
            (id, order_id, address_type, recipient_name, phone, email, address_line_1, address_line_2, locality, city, state_region, postal_code, country_code)
            VALUES (?, ?, 'shipping', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
              crypto.randomUUID(),orderId,String(address.recipientName).trim(),String(address.phone).trim(),email,
              String(address.addressLine1).trim(),cleanText(address.addressLine2,200),cleanText(address.locality,120),
              String(address.city).trim(),String(address.stateRegion).trim(),String(address.postalCode).trim(),
              cleanText(address.countryCode,2)?.toUpperCase() ?? "IN"
            ));
        }
        await env.DB.batch(statements);
        return json({ data: { orderId, orderNumber, currency: "INR", subtotalMinor: subtotal, totalMinor: total, paymentStatus: "pending", orderStatus: "pending_payment", itemCount: lines.length, inventoryReserved: reserved.length > 0, reservationExpiresAt: reserved.length > 0 ? expiresAt : null, checkoutEnabled: false } }, 201, origin);
      } catch {
        // Compensate inventory counters if order persistence fails after a hold.
        for (const hold of reserved) {
          try {
            await env.DB.prepare(`
              UPDATE store_inventory SET quantity_reserved = MAX(0, quantity_reserved - ?), updated_at = CURRENT_TIMESTAMP
              WHERE variant_id = ?
            `).bind(hold.quantity, hold.variantId).run();
          } catch { /* Keep the original request failure; reconcile inventory operationally. */ }
        }
        return json({ error: "Unable to create the order. Please retry." }, 503, origin);
      }
    }

    const assetRoute = url.pathname.match(new RegExp("^/api/v1/admin/products/([0-9a-f-]{36})/assets$", "i"));
    if (assetRoute && (request.method === "GET" || request.method === "POST")) {
      const admin = await requireAdmin(request, env);
      if (!admin) return json({ error: "Administrator authentication required" }, 401, origin);
      const assetResponse = await handleDigitalAssets(request, env, url.pathname, admin);
      if (assetResponse) {
        const headers = new Headers(assetResponse.headers);
        if (origin) {
          headers.set("access-control-allow-origin", origin);
          headers.set("access-control-allow-methods", "GET, POST, PUT, OPTIONS");
          headers.set("access-control-allow-headers", "content-type, x-file-name, cf-access-jwt-assertion");
          headers.set("access-control-allow-credentials", "true");
          headers.set("vary", "Origin");
        }
        return new Response(assetResponse.body, { status: assetResponse.status, headers });
      }
    }

    if (url.pathname === "/api/v1/admin/products" && (request.method === "GET" || request.method === "POST")) {
      const admin = await requireAdmin(request, env);
      if (!admin) return json({ error: "Administrator authentication required" }, 401, origin);

      if (request.method === "GET") {
        try {
          const result = await env.DB.prepare(`
            SELECT p.id, p.slug, p.title, p.product_type, p.brand_owner, p.brand_name,
              p.status, p.created_at, c.name AS category_name,
              v.sku, v.price_minor
            FROM store_products p
            JOIN store_categories c ON c.id = p.category_id
            LEFT JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1
            ORDER BY p.created_at DESC LIMIT 200
          `).all();
          return json({ data: result.results ?? [] }, 200, origin);
        } catch {
          return json({ error: "Unable to load product catalogue" }, 503, origin);
        }
      }

      let input: ProductInput | null = null;
      try {
        const body = await request.json();
        input = parseProduct(body);
      } catch {
        return json({ error: "Invalid JSON body" }, 400, origin);
      }
      if (!input) return json({ error: "Product fields are invalid. Check required fields, price and SKU." }, 400, origin);

      const productId = crypto.randomUUID();
      const variantId = crypto.randomUUID();
      try {
        const category = await env.DB.prepare("SELECT id FROM store_categories WHERE id = ? AND is_active = 1").bind(input.categoryId).first();
        if (!category) return json({ error: "Select an active product category" }, 400, origin);
        await env.DB.batch([
          env.DB.prepare(`INSERT INTO store_products
            (id, category_id, slug, title, short_description, description_markdown, product_type, brand_owner, brand_name, status, currency)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR')`).bind(
              productId, input.categoryId, input.slug, input.title, input.shortDescription,
              input.descriptionMarkdown, input.productType, input.brandOwner, input.brandName, input.status
            ),
          env.DB.prepare(`INSERT INTO store_product_variants
            (id, product_id, sku, title, price_minor, compare_at_price_minor, currency, weight_grams)
            VALUES (?, ?, ?, ?, ?, ?, 'INR', ?)`).bind(
              variantId, productId, input.sku, input.variantTitle ?? "Default",
              input.pricePaise, input.compareAtPricePaise ?? null,
              input.productType === "physical" ? input.weightGrams ?? null : null
            ),
          ...(input.productType === "physical" ? [            env.DB.prepare("INSERT INTO store_inventory (variant_id, quantity_available) VALUES (?, 0)").bind(variantId)
          ] : []),
        ]);
        await writeAudit(env, admin, "product.created", productId);
        return json({ data: { id: productId, slug: input.slug, title: input.title, status: input.status } }, 201, origin);
      } catch (error) {
        const message = error instanceof Error && error.message.includes("UNIQUE") ? "A product with this slug or SKU already exists." : "Unable to create product.";
        return json({ error: message }, 400, origin);
      }
    }

    const adminProductMatch = url.pathname.match(/^\/api\/v1\/admin\/products\/([0-9a-f-]{36})$/i);
    if (adminProductMatch && request.method === "GET") {
      const admin = await requireAdmin(request, env);
      if (!admin) return json({ error: "Administrator authentication required" }, 401, origin);
      try {
        const product = await env.DB.prepare(`
          SELECT id, category_id, slug, title, short_description, description_markdown,
            product_type, brand_owner, brand_name, status
          FROM store_products WHERE id = ?
        `).bind(adminProductMatch[1]).first();
        if (!product) return json({ error: "Product not found" }, 404, origin);
        const variant = await env.DB.prepare(
          "SELECT sku, title, price_minor, compare_at_price_minor, weight_grams FROM store_product_variants WHERE product_id = ? ORDER BY created_at ASC LIMIT 1"
        ).bind(adminProductMatch[1]).first();
        return json({ data: { ...product, variant } }, 200, origin);
      } catch {
        return json({ error: "Unable to load product details" }, 503, origin);
      }
    }

    if (adminProductMatch && request.method === "PUT") {
      const admin = await requireAdmin(request, env);
      if (!admin) return json({ error: "Administrator authentication required" }, 401, origin);
      let input: ProductInput | null = null;
      try { input = parseProduct(await request.json()); } catch {
        return json({ error: "Invalid JSON body" }, 400, origin);
      }
      if (!input) return json({ error: "Product fields are invalid." }, 400, origin);
      const productId = adminProductMatch[1];
      try {
        const existing = await env.DB.prepare("SELECT id FROM store_products WHERE id = ?").bind(productId).first();
        const category = await env.DB.prepare("SELECT id FROM store_categories WHERE id = ? AND is_active = 1").bind(input.categoryId).first();
        if (!existing) return json({ error: "Product not found" }, 404, origin);
        if (!category) return json({ error: "Select an active product category" }, 400, origin);
        const variant = await env.DB.prepare("SELECT id FROM store_product_variants WHERE product_id = ? ORDER BY created_at ASC LIMIT 1").bind(productId).first<{id:string}>();
        if (!variant) return json({ error: "Product variant is missing" }, 409, origin);
        await env.DB.batch([
          env.DB.prepare(`UPDATE store_products SET category_id=?, slug=?, title=?, short_description=?, description_markdown=?, product_type=?, brand_owner=?, brand_name=?, status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(
            input.categoryId, input.slug, input.title, input.shortDescription, input.descriptionMarkdown,
            input.productType, input.brandOwner, input.brandName, input.status, productId
          ),
          env.DB.prepare(`UPDATE store_product_variants SET sku=?, title=?, price_minor=?, compare_at_price_minor=?, weight_grams=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(
            input.sku, input.variantTitle ?? "Default", input.pricePaise, input.compareAtPricePaise ?? null,
            input.productType === "physical" ? input.weightGrams ?? null : null, variant.id
          ),
        ]);
        await writeAudit(env, admin, "product.updated", productId);
        return json({ data: { id: productId, slug: input.slug, title: input.title, status: input.status } }, 200, origin);
      } catch {
        return json({ error: "Unable to update product. Check for duplicate slug or SKU." }, 400, origin);
      }
    }

    return json({ error: "Not found" }, 404, origin);
  },
};