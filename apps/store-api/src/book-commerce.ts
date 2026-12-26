type BookQuoteInput = {
  items: Array<{ editionId: string; quantity: number }>;
  promoCode?: string;
  bundleId?: string;
  languageCode?: "en" | "hi";
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function handleBookCommerce(request: Request, db: D1Database, pathname: string): Promise<Response | null> {
  if (pathname === "/api/v1/store/books" && request.method === "GET") {
    try {
      const rows = await db.prepare(`
        SELECT b.id AS book_id, b.slug, b.title, b.summary, b.publication_version,
          e.id AS edition_id, e.language_code, e.edition_version,
          v.price_minor, v.currency
        FROM store_books b
        JOIN store_book_editions e ON e.book_id = b.id
        JOIN store_products p ON p.id = e.product_id
        JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1
        WHERE b.status = 'published' AND e.status = 'published' AND p.status = 'published' AND lower(replace(replace(b.title, '’', char(39)), '‘', char(39))) = 'understanding india''s defence forces' AND e.language_code = 'en'
        ORDER BY b.published_at DESC, b.title ASC, e.language_code ASC
      `).all();
      const grouped = new Map<string, Record<string, unknown>>();
      for (const row of rows.results ?? []) {
        const item = row as Record<string, unknown>;
        const id = String(item.book_id);
        if (!grouped.has(id)) grouped.set(id, {
          id, slug: item.slug, title: item.title, summary: item.summary,
          coverUrl: "/api/store/books/" + String(item.slug) + "/previews/1",
          publicationVersion: item.publication_version, editions: [],
        });
        (grouped.get(id)!.editions as unknown[]).push({
          editionId: item.edition_id, languageCode: item.language_code,
          editionVersion: item.edition_version, priceMinor: item.price_minor, currency: item.currency,
        });
      }
      return response({ data: [...grouped.values()] });
    } catch {
      return response({ error: "Book catalogue is not configured yet." }, 503);
    }
  }

  const bookMatch = pathname.match(/^\/api\/v1\/store\/books\/([a-z0-9-]+)$/);
  if (bookMatch && request.method === "GET") {
    try {
      const book = await db.prepare(`
        SELECT id, slug, title, summary, contents_markdown, publication_version, published_at
        FROM store_books WHERE slug = ? AND status = 'published'
      `).bind(bookMatch[1]).first<Record<string, unknown>>();
      if (!book) return response({ error: "Book not found." }, 404);
      const editions = await db.prepare(`
        SELECT e.id AS edition_id, e.language_code, e.edition_version,
          v.price_minor, v.currency
        FROM store_book_editions e
        JOIN store_products p ON p.id = e.product_id
        JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1
        WHERE e.book_id = ? AND e.status = 'published' AND p.status = 'published'
        ORDER BY e.language_code
      `).bind(book.id).all();
      const previews = await db.prepare(`
        SELECT e.language_code, pv.preview_order, pv.file_name
        FROM store_book_previews pv
        JOIN store_book_editions e ON e.id = pv.book_edition_id
        WHERE e.book_id = ? AND e.status = 'published'
        ORDER BY e.language_code, pv.preview_order
      `).bind(book.id).all();
      return response({ data: { ...book, editions: editions.results ?? [], previews: previews.results ?? [] } });
    } catch {
      return response({ error: "Book details are temporarily unavailable." }, 503);
    }
  }

  if (pathname === "/api/v1/store/bundles" && request.method === "GET") {
    try {
      const bundles = await db.prepare(`
        SELECT b.id, b.slug, b.title, b.description, b.price_minor, b.currency,
          b.language_code, COUNT(DISTINCT bb.book_id) AS book_count
        FROM store_bundles b
        JOIN store_bundle_campaigns c ON c.id = b.campaign_id
        JOIN store_bundle_books bb ON bb.bundle_id = b.id
        JOIN store_books book ON book.id = bb.book_id AND book.status = 'published'
        JOIN store_book_editions e ON e.book_id = book.id
          AND e.language_code = b.language_code AND e.status = 'published'
        JOIN store_products p ON p.id = e.product_id AND p.status = 'published'
          AND p.product_type = 'digital'
        JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1
        WHERE b.status = 'published' AND b.currency = 'INR'
          AND c.is_active = 1
          AND (c.starts_at IS NULL OR c.starts_at <= CURRENT_TIMESTAMP)
          AND (c.ends_at IS NULL OR c.ends_at >= CURRENT_TIMESTAMP)
          AND c.successful_orders < c.max_successful_orders
        GROUP BY b.id
        HAVING COUNT(DISTINCT bb.book_id) > 0
        ORDER BY b.language_code
      `).all();
      return response({ data: bundles.results ?? [] });
    } catch {
      return response({ error: "Bundle catalogue is not configured yet." }, 503);
    }
  }

  if (pathname === "/api/v1/store/quote" && request.method === "POST") {
    let body: unknown;
    try { body = await request.json(); } catch { return response({ error: "Invalid JSON body." }, 400); }
    if (!isObject(body)) return response({ error: "Invalid quote request." }, 400);

    // A bundle is a complete catalogue purchase. Promo codes never stack with it.
    if (typeof body.bundleId === "string") {
      return response({ error: "The initial launch is limited to one English book at ₹99." }, 403);
      if (body.promoCode) return response({ error: "Promo codes cannot be combined with the catalogue bundle." }, 400);
      if (body.languageCode !== "en" && body.languageCode !== "hi") return response({ error: "Choose English or Hindi for the bundle." }, 400);
      try {
        const bundle = await db.prepare(`
          SELECT b.id, b.title, b.price_minor, b.currency, b.language_code,
            c.max_successful_orders, c.successful_orders, c.starts_at, c.ends_at, c.is_active
          FROM store_bundles b
          JOIN store_bundle_campaigns c ON c.id = b.campaign_id
          WHERE b.id = ? AND b.language_code = ? AND b.status = 'published'
            AND c.is_active = 1
            AND (c.starts_at IS NULL OR c.starts_at <= CURRENT_TIMESTAMP)
            AND (c.ends_at IS NULL OR c.ends_at >= CURRENT_TIMESTAMP)
            AND c.successful_orders < c.max_successful_orders
        `).bind(body.bundleId, body.languageCode).first<Record<string, unknown>>();
        if (!bundle) return response({ error: "This bundle is not available in the selected language or the first-500 campaign has ended." }, 404);
        const count = await db.prepare(`
          SELECT COUNT(*) AS book_count FROM store_bundle_books bb
          JOIN store_books b ON b.id = bb.book_id AND b.status = 'published'
          JOIN store_book_editions e ON e.book_id = b.id AND e.language_code = ? AND e.status = 'published'
          JOIN store_products p ON p.id = e.product_id AND p.status = 'published' AND p.product_type = 'digital'
          JOIN store_digital_assets a ON a.id = e.digital_asset_id AND a.product_id = p.id AND a.is_active = 1
          JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1 AND v.currency = 'INR' AND v.price_minor = 9900
          WHERE bb.bundle_id = ?
        `).bind(body.languageCode, body.bundleId).first<{book_count:number}>();
        if (!count || count.book_count < 1) return response({ error: "The bundle has no published books in this language." }, 409);
        return response({ data: { type: "bundle", title: bundle.title, languageCode: bundle.language_code,
          bookCount: count.book_count, subtotalMinor: bundle.price_minor, discountMinor: 0,
          totalMinor: bundle.price_minor, currency: bundle.currency, promoApplied: false } });
      } catch {
        return response({ error: "Unable to calculate the bundle price." }, 503);
      }
    }

    if (!Array.isArray(body.items) || body.items.length !== 1) {
      return response({ error: "Choose between 1 and 20 book editions." }, 400);
    }
    const requested = new Map<string, number>();
    for (const item of body.items) {
      if (!isObject(item) || typeof item.editionId !== "string" || item.editionId.length > 80 ||
          !Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 10) {
        return response({ error: "Each book needs a valid edition and quantity from 1 to 10." }, 400);
      }
      requested.set(item.editionId, (requested.get(item.editionId) ?? 0) + Number(item.quantity));
    }
    if ([...requested.values()].some(q => q > 10)) return response({ error: "Maximum quantity per edition is 10." }, 400);

    try {
      const lines: Array<{editionId:string;bookTitle:string;languageCode:string;quantity:number;unitPriceMinor:number;lineTotalMinor:number}> = [];
      let subtotalMinor = 0;
      for (const [editionId, quantity] of [...requested.entries()].sort(([a],[b]) => a.localeCompare(b))) {
        const row = await db.prepare(`
          SELECT e.id AS edition_id, e.language_code, b.title AS book_title, v.price_minor, v.currency
          FROM store_book_editions e
          JOIN store_books b ON b.id = e.book_id AND b.status = 'published'
          JOIN store_products p ON p.id = e.product_id AND p.status = 'published' AND p.product_type = 'digital'
          JOIN store_product_variants v ON v.product_id = p.id AND v.is_active = 1
          WHERE e.id = ? AND e.status = 'published'
        `).bind(editionId).first<Record<string, unknown>>();
        if (!row || String(row.book_title).trim().toLowerCase() !== "understanding india's defence forces" || row.language_code !== "en" || quantity !== 1 || Number(row.price_minor) !== 9900 || row.currency !== "INR") {
          return response({ error: "A selected book edition is unavailable or has an invalid configured price." }, 409);
        }
        const lineTotalMinor = 9900 * quantity;
        subtotalMinor += lineTotalMinor;
        lines.push({ editionId, bookTitle: String(row.book_title), languageCode: String(row.language_code),
          quantity, unitPriceMinor: 9900, lineTotalMinor });
      }
      const languages = new Set(lines.map(line => line.languageCode));
      if (languages.size > 1) return response({ error: "Choose one language for all books in this order." }, 400);

      let discountMinor = 0;
      if (body.promoCode) return response({ error: "Promotional codes are not enabled for this first-release book." }, 403);
      let promoApplied = false;
      if (typeof body.promoCode === "string" && body.promoCode.trim()) {
        const code = body.promoCode.trim().toUpperCase();
        const coupon = await db.prepare(`
          SELECT id, discount_value, max_discounted_units_per_order, max_redemptions, redemption_count
          FROM store_coupons
          WHERE code_normalized = ? AND campaign_label = 'BOOK_11'
            AND discount_type = 'fixed_amount' AND discount_value = 8800
            AND currency = 'INR' AND is_active = 1
            AND (starts_at IS NULL OR starts_at <= CURRENT_TIMESTAMP)
            AND (ends_at IS NULL OR ends_at >= CURRENT_TIMESTAMP)
            AND (max_redemptions IS NULL OR redemption_count < max_redemptions)
        `).bind(code).first<Record<string, unknown>>();
        if (!coupon) return response({ error: "This promotional code is invalid or no longer active." }, 400);
        if (Number(coupon.max_discounted_units_per_order) !== 1) return response({ error: "This promotional code is not configured for the book campaign." }, 409);
        discountMinor = 8800;
        promoApplied = true;
      }
      const totalMinor = Math.max(0, subtotalMinor - discountMinor);
      return response({ data: { type: "individual", lines, languageCode: [...languages][0],
        subtotalMinor, discountMinor, totalMinor, currency: "INR", promoApplied,
        discountedBookCount: promoApplied ? 1 : 0,
        bundleUpgradeEligible: lines.reduce((sum,line)=>sum+line.quantity,0) >= 2 } });
    } catch {
      return response({ error: "Unable to calculate this book order." }, 503);
    }
  }

  return null;
}
