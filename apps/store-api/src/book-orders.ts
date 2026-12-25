import { handleBookCommerce } from "./book-commerce";

type OrderEnv = { DB: D1Database };

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export async function handleBookOrders(request: Request, env: OrderEnv, pathname: string): Promise<Response | null> {
  if (pathname !== "/api/v1/store/book-orders" || request.method !== "POST") return null;

  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  if (!record(body)) return json({ error: "Invalid book order request." }, 400);

  const email = validEmail(body.email);
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  if (!email) return json({ error: "A valid purchase email address is required." }, 400);
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    return json({ error: "A valid idempotency key is required for this order request." }, 400);
  }

  try {
    const prior = await env.DB.prepare(
      "SELECT s.order_id, o.order_number, o.total_minor, o.payment_status, o.guest_access_token_hash FROM store_book_order_snapshots s JOIN store_orders o ON o.id = s.order_id WHERE s.idempotency_key = ?"
    ).bind(idempotencyKey).first<Record<string, unknown>>();
    if (prior) {
      const retryToken = typeof body.guestAccessToken === "string" ? body.guestAccessToken : "";
      const retryDigest = retryToken ? await crypto.subtle.digest("SHA-256", new TextEncoder().encode(retryToken)) : null;
      const retryHash = retryDigest ? [...new Uint8Array(retryDigest)].map((byte) => byte.toString(16).padStart(2, "0")).join("") : "";
      const tokenMatches = retryHash.length > 0 && retryHash === prior.guest_access_token_hash;
      return json({ data: { orderId: prior.order_id, orderNumber: prior.order_number, totalMinor: prior.total_minor,
        paymentStatus: prior.payment_status, ...(tokenMatches ? { guestAccessToken: retryToken } : {}),
        reused: true, checkoutEnabled: true } }, 200);
    }

    if (typeof body.bundleId === "string" || !Array.isArray(body.items) || body.items.length !== 1 || !body.items[0] || typeof body.items[0] !== "object" || body.items[0].quantity !== 1 || body.promoCode) {
      return json({ error: "The initial launch is limited to one English book at ₹99, with no bundle or promotional code." }, 403);
    }
    const quoteBody: Record<string, unknown> = {};
    if (typeof body.bundleId === "string") {
      quoteBody.bundleId = body.bundleId;
      quoteBody.languageCode = body.languageCode;
    } else {
      quoteBody.items = body.items;
      quoteBody.promoCode = body.promoCode;
    }
    const quoteResponse = await handleBookCommerce(
      new Request("https://internal.invalid/api/v1/store/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(quoteBody) }),
      env.DB,
      "/api/v1/store/quote"
    );
    if (!quoteResponse) return json({ error: "Book quote service is unavailable." }, 503);
    const quotePayload = await quoteResponse.json() as { data?: Record<string, unknown>; error?: string };
    if (!quoteResponse.ok || !quotePayload.data) return json({ error: quotePayload.error || "Unable to validate this book order." }, quoteResponse.status);
    const quote = quotePayload.data;

    const orderId = crypto.randomUUID();
    const guestAccessToken = Array.from(crypto.getRandomValues(new Uint8Array(48)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const guestTokenDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(guestAccessToken));
    const guestAccessTokenHash = [...new Uint8Array(guestTokenDigest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const orderNumber = "DS-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + crypto.randomUUID().slice(0, 8).toUpperCase();
    const isBundle = quote.type === "bundle";
    const languageCode = quote.languageCode === "hi" ? "hi" : quote.languageCode === "en" ? "en" : null;
    if (!languageCode || !Number.isSafeInteger(quote.totalMinor) || Number(quote.totalMinor) < 1) {
      return json({ error: "The server returned an invalid order quote." }, 500);
    }

    let bundle: Record<string, unknown> | null = null;
    let lines: Array<Record<string, unknown>> = [];
    let couponId: string | null = null;
    if (isBundle) {
      bundle = await env.DB.prepare(
        "SELECT id, title, price_minor, currency FROM store_bundles WHERE id = ? AND language_code = ? AND status = 'published'"
      ).bind(String(body.bundleId), languageCode).first<Record<string, unknown>>();
      if (!bundle || Number(bundle.price_minor) !== 19900 || bundle.currency !== "INR") {
        return json({ error: "The selected catalogue bundle is no longer available." }, 409);
      }
      const members = await env.DB.prepare(
        "SELECT b.id AS book_id, b.title, b.publication_version, e.id AS edition_id, e.product_id, e.digital_asset_id, e.edition_version, v.price_minor FROM store_bundle_books bb JOIN store_books b ON b.id = bb.book_id AND b.status = 'published' JOIN store_book_editions e ON e.book_id = b.id AND e.language_code = ? AND e.status = 'published' JOIN store_products p ON p.id = e.product_id AND p.status = 'published' AND p.product_type = 'digital' JOIN store_digital_assets a ON a.id = e.digital_asset_id AND a.product_id = p.id AND a.is_active = 1 JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1 AND v.currency = 'INR' AND v.price_minor = 9900 WHERE bb.bundle_id = ? ORDER BY bb.sort_order, b.title"
      ).bind(languageCode, String(body.bundleId)).all();
      lines = (members.results ?? []) as Array<Record<string, unknown>>;
      if (!lines.length || lines.length !== Number(quote.bookCount)) return json({ error: "The bundle contents changed. Refresh and request a new quote." }, 409);
    } else {
      if (!Array.isArray(quote.lines) || quote.lines.length < 1) return json({ error: "The individual book quote is incomplete." }, 500);
      for (const quoted of quote.lines as Array<Record<string, unknown>>) {
        const row = await env.DB.prepare(
          "SELECT b.id AS book_id, b.title, b.publication_version, e.id AS edition_id, e.product_id, e.digital_asset_id, e.edition_version, e.language_code, v.id AS variant_id, v.price_minor, v.currency FROM store_book_editions e JOIN store_books b ON b.id = e.book_id JOIN store_products p ON p.id = e.product_id JOIN store_digital_assets a ON a.id = e.digital_asset_id AND a.product_id = p.id AND a.is_active = 1 JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1 WHERE e.id = ? AND b.status = 'published' AND e.status = 'published' AND p.status = 'published' AND p.product_type = 'digital'"
        ).bind(String(quoted.editionId)).first<Record<string, unknown>>();
        if (!row || Number(row.price_minor) !== 9900 || row.currency !== "INR") return json({ error: "A selected book edition changed. Refresh your cart." }, 409);
        lines.push({ ...row, quantity: Number(quoted.quantity), unit_price_minor: 9900, line_total_minor: 9900 * Number(quoted.quantity) });
      }
      if (typeof body.promoCode === "string" && body.promoCode.trim()) {
        const coupon = await env.DB.prepare(
          "SELECT id FROM store_coupons WHERE code_normalized = ? AND campaign_label = 'BOOK_11' AND discount_type = 'fixed_amount' AND discount_value = 8800 AND currency = 'INR' AND is_active = 1 AND (starts_at IS NULL OR starts_at <= CURRENT_TIMESTAMP) AND (ends_at IS NULL OR ends_at >= CURRENT_TIMESTAMP) AND (max_redemptions IS NULL OR redemption_count < max_redemptions)"
        ).bind(body.promoCode.trim().toUpperCase()).first<{id:string}>();
        if (!coupon) return json({ error: "The promotional code is no longer valid." }, 409);
        couponId = coupon.id;
      }
    }

    const subtotalMinor = Number(quote.subtotalMinor);
    const discountMinor = Number(quote.discountMinor);
    const totalMinor = Number(quote.totalMinor);
    if (![subtotalMinor, discountMinor, totalMinor].every(Number.isSafeInteger) ||
        subtotalMinor < 0 || discountMinor < 0 || totalMinor !== subtotalMinor - discountMinor) {
      return json({ error: "The order quote totals are invalid." }, 500);
    }

    const statements: D1PreparedStatement[] = [
      env.DB.prepare(
        "INSERT INTO store_orders (id, order_number, guest_email, guest_access_token_hash, guest_access_expires_at, currency, subtotal_minor, discount_minor, tax_minor, shipping_minor, total_minor, order_status, payment_status, fulfilment_status) VALUES (?, ?, ?, ?, NULL, 'INR', ?, ?, 0, 0, ?, 'pending_payment', 'pending', 'pending')"
      ).bind(orderId, orderNumber, email, guestAccessTokenHash, subtotalMinor, discountMinor, totalMinor),
      env.DB.prepare(
        "INSERT INTO store_book_order_snapshots (order_id, purchase_type, language_code, bundle_id, bundle_title_snapshot, bundle_price_minor, coupon_id, promo_code_snapshot, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(orderId, isBundle ? "bundle" : "individual", languageCode, isBundle ? String(bundle!.id) : null,
        isBundle ? String(bundle!.title) : null, isBundle ? 19900 : null, couponId,
        !isBundle && typeof body.promoCode === "string" && body.promoCode.trim() ? body.promoCode.trim().toUpperCase() : null,
        idempotencyKey)
    ];

    for (const line of lines) {
      const quantity = isBundle ? 1 : Number(line.quantity);
      const unitPrice = isBundle ? 0 : Number(line.unit_price_minor);
      const grossLineTotal = isBundle ? 0 : Number(line.line_total_minor);
      const lineDiscount = !isBundle && couponId && Number(quote.discountedBookCount) === 1 && lines.indexOf(line) === 0 ? discountMinor : 0;
      const lineTotal = Math.max(0, grossLineTotal - lineDiscount);
      statements.push(env.DB.prepare(
        "INSERT INTO store_book_order_snapshot_items (id, order_id, book_id, edition_id, product_id, digital_asset_id, book_title_snapshot, language_code, publication_version_snapshot, edition_version_snapshot, unit_price_minor, quantity, line_discount_minor, line_total_minor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(crypto.randomUUID(), orderId, String(line.book_id), String(line.edition_id), String(line.product_id),
        line.digital_asset_id ?? null, String(line.title), languageCode, String(line.publication_version),
        String(line.edition_version), unitPrice, quantity, lineDiscount, lineTotal));
      {
        statements.push(env.DB.prepare(
          "INSERT INTO store_order_items (id, order_id, product_id, variant_id, product_title_snapshot, variant_title_snapshot, sku_snapshot, product_type_snapshot, brand_owner_snapshot, unit_price_minor, quantity, line_discount_minor, line_total_minor) SELECT ?, ?, p.id, v.id, p.title, v.title, v.sku, 'digital', p.brand_owner, ?, ?, ?, ? FROM store_products p JOIN store_product_variants v ON v.product_id = p.id WHERE p.id = ? AND v.is_active = 1 ORDER BY v.created_at ASC, v.id ASC LIMIT 1"
        ).bind(crypto.randomUUID(), orderId, isBundle && lines.indexOf(line) === 0 ? 19900 : unitPrice, quantity,
          couponId && Number(quote.discountedBookCount) === 1 && lines.indexOf(line) === 0 ? discountMinor : 0,
          isBundle && lines.indexOf(line) === 0 ? 19900 : lineTotal,
          String(line.product_id)));
      }
    }

    const result = await env.DB.batch(statements);
    if (!result || result.length !== statements.length) return json({ error: "Unable to persist the pending book order." }, 503);
    return json({ data: { orderId, orderNumber, currency: "INR", subtotalMinor, discountMinor, totalMinor,
      purchaseType: isBundle ? "bundle" : "individual", languageCode, itemCount: lines.length,
      guestAccessToken,
      paymentStatus: "pending", orderStatus: "pending_payment", checkoutEnabled: true } }, 201);
  } catch {
    // A simultaneous retry can win the unique idempotency-key insert. Re-read
    // the committed order so clients receive the same durable result.
    try {
      const prior = await env.DB.prepare(
        "SELECT s.order_id, o.order_number, o.total_minor, o.payment_status FROM store_book_order_snapshots s JOIN store_orders o ON o.id = s.order_id WHERE s.idempotency_key = ?"
      ).bind(idempotencyKey).first<Record<string, unknown>>();
      if (prior) {
        return json({ data: { orderId: prior.order_id, orderNumber: prior.order_number, totalMinor: prior.total_minor,
          paymentStatus: prior.payment_status, orderStatus: "pending_payment", reused: true, checkoutEnabled: true } }, 200);
      }
    } catch {
      // Preserve the generic retry response if the database is unavailable.
    }
    return json({ error: "Unable to create this pending book order. Please retry with the same idempotency key." }, 503);
  }
}
