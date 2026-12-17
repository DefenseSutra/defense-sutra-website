type DownloadEnv = {
  DB: D1Database;
  PRIVATE_ASSETS: R2Bucket;
};

type AccessContext = {
  customerId: string | null;
  guestOrderId: string | null;
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer ([A-Za-z0-9_-]{32,160})$/);
  return match?.[1] ?? null;
}

async function resolveAccess(request: Request, env: DownloadEnv): Promise<AccessContext | null> {
  const token = bearerToken(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = new Date().toISOString();

  const session = await env.DB.prepare(
    "SELECT customer_id FROM store_customer_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?"
  ).bind(tokenHash, now).first<{ customer_id: string }>();
  if (session) return { customerId: session.customer_id, guestOrderId: null };

  const guestOrder = await env.DB.prepare(
    "SELECT id FROM store_orders WHERE guest_access_token_hash = ? AND (guest_access_expires_at IS NULL OR guest_access_expires_at > ?) AND payment_status = 'paid' AND order_status NOT IN ('cancelled')"
  ).bind(tokenHash, now).first<{ id: string }>();
  if (guestOrder) return { customerId: null, guestOrderId: guestOrder.id };

  return null;
}

function canAccess(context: AccessContext, row: {
  entitlement_customer_id: string | null;
  order_customer_id: string | null;
  order_id: string;
}): boolean {
  if (context.customerId && row.order_customer_id === context.customerId &&
      (row.entitlement_customer_id === null || row.entitlement_customer_id === context.customerId)) return true;
  return Boolean(context.guestOrderId && context.guestOrderId === row.order_id);
}

function safeDownloadName(value: string): string {
  const clean = value.normalize("NFKC").replace(/[^A-Za-z0-9._ -]/g, "").trim();
  return (clean || "defense-sutra-book.pdf").slice(0, 150);
}

export async function handleDigitalDownloads(
  request: Request,
  env: DownloadEnv,
  pathname: string,
): Promise<Response | null> {
  const orderMatch = pathname.match(/^\/api\/v1\/store\/orders\/([0-9a-f-]{36})\/downloads$/i);
  const downloadMatch = pathname.match(/^\/api\/v1\/store\/downloads\/([0-9a-f-]{36})$/i);
  if (!orderMatch && !downloadMatch) return null;
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);

  const context = await resolveAccess(request, env);
  if (!context) return json({ error: "A valid customer session or guest order access token is required." }, 401);

  if (orderMatch) {
    const orderId = orderMatch[1];
    if (context.guestOrderId && context.guestOrderId !== orderId) {
      return json({ error: "This access token does not belong to the requested order." }, 403);
    }
    const order = await env.DB.prepare(
      "SELECT id, customer_id, payment_status, order_status FROM store_orders WHERE id = ?"
    ).bind(orderId).first<{ id: string; customer_id: string | null; payment_status: string; order_status: string }>();
    if (!order || (context.customerId && order.customer_id !== context.customerId) ||
        order.payment_status !== "paid" || order.order_status === "cancelled") {
      return json({ error: "No paid order was found for this account." }, 404);
    }
    const rows = await env.DB.prepare(`
      SELECT en.id AS entitlement_id, oi.product_title_snapshot AS title,
        a.file_name, a.file_size_bytes, en.download_count, en.max_downloads, en.expires_at
      FROM store_entitlements en
      JOIN store_order_items oi ON oi.id = en.order_item_id
      JOIN store_digital_assets a ON a.id = en.digital_asset_id
      JOIN store_orders o ON o.id = oi.order_id
      WHERE o.id = ? AND en.status = 'active'
        AND (en.expires_at IS NULL OR en.expires_at > CURRENT_TIMESTAMP)
        AND o.payment_status = 'paid' AND o.order_status <> 'cancelled'
      ORDER BY oi.created_at ASC, oi.product_title_snapshot ASC
    `).bind(orderId).all();
    return json({ data: rows.results ?? [] });
  }

  const entitlementId = downloadMatch![1];
  const entitlement = await env.DB.prepare(`
    SELECT en.id, en.order_item_id, en.digital_asset_id, en.customer_id,
      en.guest_email, en.status, en.max_downloads, en.download_count, en.expires_at,
      oi.order_id, oi.product_title_snapshot, o.customer_id AS order_customer_id,
      o.payment_status, o.order_status, a.r2_object_key, a.file_name, a.content_type
    FROM store_entitlements en
    JOIN store_order_items oi ON oi.id = en.order_item_id
    JOIN store_orders o ON o.id = oi.order_id
    JOIN store_digital_assets a ON a.id = en.digital_asset_id
    WHERE en.id = ?
  `).bind(entitlementId).first<{
    id: string; order_item_id: string; digital_asset_id: string; customer_id: string | null;
    guest_email: string | null; status: string; max_downloads: number | null; download_count: number;
    expires_at: string | null; order_id: string; product_title_snapshot: string;
    order_customer_id: string | null; payment_status: string; order_status: string;
    r2_object_key: string; file_name: string; content_type: string;
  }>();

  if (!entitlement || !canAccess(context, { entitlement_customer_id: entitlement.customer_id, order_customer_id: entitlement.order_customer_id, order_id: entitlement.order_id }) ||
      entitlement.status !== "active" || entitlement.payment_status !== "paid" ||
      entitlement.order_status === "cancelled" ||
      (entitlement.expires_at !== null && entitlement.expires_at <= new Date().toISOString())) {
    return json({ error: "This download is not available to the current account." }, 404);
  }

  const object = await env.PRIVATE_ASSETS.get(entitlement.r2_object_key);
  if (!object) return json({ error: "The purchased file is temporarily unavailable. Please contact support." }, 503);

  const eventId = crypto.randomUUID();
  const update = await env.DB.batch([
    env.DB.prepare(`
      UPDATE store_entitlements SET download_count = download_count + 1
      WHERE id = ? AND status = 'active'
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
        AND (max_downloads IS NULL OR download_count < max_downloads)
        AND EXISTS (
          SELECT 1 FROM store_order_items oi JOIN store_orders o ON o.id = oi.order_id
          WHERE oi.id = store_entitlements.order_item_id
            AND o.payment_status = 'paid' AND o.order_status <> 'cancelled'
        )
    `).bind(entitlement.id),
    env.DB.prepare(
      "INSERT INTO store_download_events (id, entitlement_id, result, user_agent) SELECT ?, ?, 'completed', ? WHERE changes() = 1"
    ).bind(eventId, entitlement.id, (request.headers.get("user-agent") ?? "").slice(0, 500)),
  ]);
  if (!update || (update[0]?.meta?.changes ?? 0) !== 1) {
    return json({ error: "The download limit has been reached or this entitlement is no longer active." }, 403);
  }

  const headers = new Headers({
    "content-type": "application/pdf",
    "content-disposition": 'attachment; filename="' + safeDownloadName(entitlement.file_name) + '"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-length": String(object.size),
  });
  return new Response(object.body, { status: 200, headers });
}
