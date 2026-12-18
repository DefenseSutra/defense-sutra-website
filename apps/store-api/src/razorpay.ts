type RazorpayEnv = {
  DB: D1Database;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

export async function handleRazorpay(request: Request, env: RazorpayEnv, pathname: string): Promise<Response | null> {
  const statusMatch = pathname.match(/^\/api\/v1\/store\/orders\/([0-9a-f-]{36})\/payment-status$/i);
  if (statusMatch && request.method === "POST") {
    let body: unknown;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid payment status request." }, 400);
    const input = body as Record<string, unknown>;
    const email = input.email;
    const guestAccessToken = input.guestAccessToken;
    if (typeof email !== "string" || email.trim().length > 254 ||
        !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email.trim()) ||
        typeof guestAccessToken !== "string" || !/^[a-f0-9]{96}$/i.test(guestAccessToken)) {
      return json({ error: "A valid order email and guest access token are required." }, 400);
    }
    const orderId = statusMatch[1];
    const order = await env.DB.prepare(
      "SELECT id, order_number, guest_email, guest_access_token_hash, payment_status, order_status, total_minor, currency FROM store_orders WHERE id = ?"
    ).bind(orderId).first<{ id: string; order_number: string; guest_email: string; guest_access_token_hash: string | null; payment_status: string; order_status: string; total_minor: number; currency: string }>();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(guestAccessToken));
    const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (!order || order.guest_email.toLowerCase() !== email.trim().toLowerCase() ||
        !order.guest_access_token_hash || !constantTimeEqual(order.guest_access_token_hash, tokenHash)) {
      return json({ error: "Order not found for this email and access token." }, 404);
    }
    const entitlements = order.payment_status === "paid" ? await env.DB.prepare(`
      SELECT en.id, oi.product_title_snapshot AS title, en.download_count, en.max_downloads, en.expires_at
      FROM store_entitlements en
      JOIN store_order_items oi ON oi.id = en.order_item_id
      WHERE oi.order_id = ? AND en.status = 'active'
        AND (en.expires_at IS NULL OR en.expires_at > CURRENT_TIMESTAMP)
      ORDER BY oi.created_at ASC, oi.product_title_snapshot ASC
    `).bind(orderId).all() : { results: [] };
    return json({ data: {
      orderId: order.id, orderNumber: order.order_number, paymentStatus: order.payment_status,
      orderStatus: order.order_status, totalMinor: order.total_minor, currency: order.currency,
      entitlements: entitlements.results ?? []
    } });
  }

  const orderMatch = pathname.match(/^\/api\/v1\/store\/orders\/([0-9a-f-]{36})\/razorpay$/i);
  if (pathname === "/api/v1/webhooks/razorpay" && request.method === "POST") {
    if (!env.RAZORPAY_WEBHOOK_SECRET) return json({ error: "Payment webhook is not configured." }, 503);
    const rawBody = await request.text();
    const supplied = request.headers.get("x-razorpay-signature") ?? "";
    const expected = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, rawBody);
    if (!/^[a-f0-9]{64}$/i.test(supplied) || !constantTimeEqual(expected, supplied.toLowerCase())) {
      return json({ error: "Invalid webhook signature." }, 401);
    }

    let event: Record<string, unknown>;
    try { event = JSON.parse(rawBody) as Record<string, unknown>; } catch { return json({ error: "Invalid webhook payload." }, 400); }
    const eventId = request.headers.get("x-razorpay-event-id");
    const eventType = typeof event.event === "string" ? event.event : "";
    if (!eventId || eventId.length > 160) return json({ error: "Missing Razorpay event identifier." }, 400);
    if (eventType !== "payment.captured") return json({ status: "ignored", event: eventType });

    const payload = event.payload as Record<string, unknown> | undefined;
    const paymentNode = payload?.payment as Record<string, unknown> | undefined;
    const entity = paymentNode?.entity as Record<string, unknown> | undefined;
    const providerOrderId = typeof entity?.order_id === "string" ? entity.order_id : "";
    const providerPaymentId = typeof entity?.id === "string" ? entity.id : "";
    const amount = Number(entity?.amount);
    const currency = typeof entity?.currency === "string" ? entity.currency : "";
    if (!providerOrderId || !providerPaymentId || !Number.isSafeInteger(amount) || amount < 1 || currency !== "INR") {
      return json({ error: "Captured payment payload is incomplete." }, 400);
    }

    const already = await env.DB.prepare(
      "SELECT id FROM store_payment_webhook_events WHERE provider = 'razorpay' AND provider_event_id = ?"
    ).bind(eventId).first();
    if (already) return json({ status: "duplicate_ignored" });

    const payment = await env.DB.prepare(
      "SELECT id, order_id, amount_minor FROM store_payments WHERE provider = 'razorpay' AND provider_order_id = ?"
    ).bind(providerOrderId).first<{ id: string; order_id: string; amount_minor: number }>();
    if (!payment || Number(payment.amount_minor) !== amount) {
      return json({ error: "Captured payment does not match a pending store payment." }, 409);
    }

    const payloadDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawBody));
    const payloadHash = [...new Uint8Array(payloadDigest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    try {
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO store_payment_webhook_events (id, provider, provider_event_id, event_type, payload_sha256, processing_status) VALUES (?, 'razorpay', ?, ?, ?, 'received')"
        ).bind(crypto.randomUUID(), eventId, eventType, payloadHash),
        env.DB.prepare(
          "UPDATE store_payments SET provider_payment_id = ?, status = 'captured', signature_verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND amount_minor = ? AND currency = 'INR' AND status IN ('created', 'authorized')"
        ).bind(providerPaymentId, payment.id, amount),
        env.DB.prepare(
          "UPDATE store_orders SET payment_status = 'paid', order_status = 'confirmed', fulfilment_status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND total_minor = ? AND currency = 'INR' AND payment_status IN ('pending', 'authorized') AND EXISTS (SELECT 1 FROM store_payments p WHERE p.order_id = store_orders.id AND p.id = ? AND p.status = 'captured')"
        ).bind(payment.order_id, amount, payment.id),
        env.DB.prepare(`
          INSERT OR IGNORE INTO store_entitlements
            (id, order_item_id, digital_asset_id, customer_id, guest_email, status)
          SELECT lower(hex(randomblob(16))), oi.id, snap.digital_asset_id, o.customer_id, o.guest_email, 'active'
          FROM store_orders o
          JOIN store_order_items oi ON oi.order_id = o.id AND oi.product_type_snapshot = 'digital'
          JOIN store_book_order_snapshots s ON s.order_id = o.id
          JOIN store_book_order_snapshot_items snap ON snap.order_id = s.order_id AND snap.product_id = oi.product_id
          JOIN store_digital_assets a ON a.id = snap.digital_asset_id AND a.product_id = oi.product_id
          WHERE o.id = ? AND o.payment_status = 'paid' AND o.order_status = 'confirmed'
        `).bind(payment.order_id),
        env.DB.prepare(`
          UPDATE store_orders SET fulfilment_status = 'fulfilled', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND payment_status = 'paid'
            AND (SELECT COUNT(*) FROM store_order_items oi WHERE oi.order_id = store_orders.id AND oi.product_type_snapshot = 'digital') =
                (SELECT COUNT(*) FROM store_entitlements en JOIN store_order_items oi ON oi.id = en.order_item_id
                 WHERE oi.order_id = store_orders.id AND oi.product_type_snapshot = 'digital' AND en.status = 'active')
        `).bind(payment.order_id),
        env.DB.prepare(
          "UPDATE store_payment_webhook_events SET processing_status = 'processed', processed_at = CURRENT_TIMESTAMP WHERE provider = 'razorpay' AND provider_event_id = ?"
        ).bind(eventId),
      ]);
      return json({ status: "processed" });
    } catch {
      return json({ error: "Webhook processing failed; Razorpay may retry this event." }, 503);
    }
  }

  if (!orderMatch || request.method !== "POST") return null;
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: "Online payment is not configured yet." }, 503);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid payment request." }, 400);
  const paymentBody = body as Record<string, unknown>;
  const email = paymentBody.email;
  const guestAccessToken = paymentBody.guestAccessToken;
  if (typeof email !== "string" || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof guestAccessToken !== "string" || !/^[a-f0-9]{96}$/i.test(guestAccessToken)) {
    return json({ error: "A valid order email and guest access token are required." }, 400);
  }

  const orderId = orderMatch[1];
  const order = await env.DB.prepare(
    "SELECT id, order_number, guest_email, guest_access_token_hash, total_minor, currency, payment_status FROM store_orders WHERE id = ?"
  ).bind(orderId).first<{ id: string; order_number: string; guest_email: string; guest_access_token_hash: string | null; total_minor: number; currency: string; payment_status: string }>();
  const tokenDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(guestAccessToken));
  const expectedTokenHash = [...new Uint8Array(tokenDigest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (!order || order.guest_email.toLowerCase() !== email.trim().toLowerCase() ||
      !order.guest_access_token_hash || !constantTimeEqual(order.guest_access_token_hash, expectedTokenHash)) {
    return json({ error: "Order not found for this email and access token." }, 404);
  }
  if (order.payment_status !== "pending" || order.currency !== "INR" || order.total_minor < 1) {
    return json({ error: "This order is not eligible for payment." }, 409);
  }

  const existing = await env.DB.prepare(
    "SELECT provider_order_id FROM store_payments WHERE order_id = ? AND provider = 'razorpay' AND status = 'created' ORDER BY created_at DESC LIMIT 1"
  ).bind(orderId).first<{ provider_order_id: string | null }>();
  if (existing?.provider_order_id) {
    return json({ data: { keyId: env.RAZORPAY_KEY_ID, razorpayOrderId: existing.provider_order_id, amount: order.total_minor, currency: "INR", orderId } });
  }

  const auth = btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET);
  let providerResponse: Response;
  try {
    providerResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { authorization: "Basic " + auth, "content-type": "application/json" },
      body: JSON.stringify({
        amount: order.total_minor,
        currency: "INR",
        receipt: order.order_number,
        notes: { defense_sutra_order_id: order.id },
      }),
    });
  } catch {
    return json({ error: "Unable to connect to the payment provider." }, 503);
  }
  const providerOrder = await providerResponse.json() as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
  if (!providerResponse.ok || !providerOrder.id || providerOrder.amount !== order.total_minor || providerOrder.currency !== "INR") {
    return json({ error: providerOrder.error?.description || "Payment provider did not create a valid order." }, 502);
  }

  try {
    await env.DB.prepare(
      "INSERT INTO store_payments (id, order_id, provider, provider_order_id, amount_minor, currency, status, idempotency_key) VALUES (?, ?, 'razorpay', ?, ?, 'INR', 'created', ?)"
    ).bind(crypto.randomUUID(), orderId, providerOrder.id, order.total_minor, orderId).run();
  } catch {
    const saved = await env.DB.prepare(
      "SELECT provider_order_id FROM store_payments WHERE order_id = ? AND provider = 'razorpay' ORDER BY created_at DESC LIMIT 1"
    ).bind(orderId).first<{ provider_order_id: string | null }>();
    if (!saved?.provider_order_id) return json({ error: "Payment order could not be saved. Retry safely." }, 503);
    return json({ data: { keyId: env.RAZORPAY_KEY_ID, razorpayOrderId: saved.provider_order_id, amount: order.total_minor, currency: "INR", orderId } });
  }
  return json({ data: { keyId: env.RAZORPAY_KEY_ID, razorpayOrderId: providerOrder.id, amount: order.total_minor, currency: "INR", orderId } }, 201);
}
