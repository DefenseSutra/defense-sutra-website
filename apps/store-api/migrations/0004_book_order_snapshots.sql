-- Immutable purchase-time snapshots for digital book orders.
-- This migration does not enable payment or fulfilment.

CREATE TABLE IF NOT EXISTS store_book_order_snapshots (
  order_id TEXT PRIMARY KEY REFERENCES store_orders(id) ON DELETE CASCADE,
  purchase_type TEXT NOT NULL CHECK (purchase_type IN ('individual', 'bundle')),
  language_code TEXT NOT NULL CHECK (language_code IN ('en', 'hi')),
  bundle_id TEXT REFERENCES store_bundles(id),
  bundle_title_snapshot TEXT,
  bundle_price_minor INTEGER,
  coupon_id TEXT REFERENCES store_coupons(id),
  promo_code_snapshot TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((purchase_type = 'individual' AND bundle_id IS NULL AND bundle_title_snapshot IS NULL AND bundle_price_minor IS NULL) OR (purchase_type = 'bundle' AND bundle_id IS NOT NULL AND bundle_title_snapshot IS NOT NULL AND bundle_price_minor = 19900))
);

CREATE TABLE IF NOT EXISTS store_book_order_snapshot_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES store_book_order_snapshots(order_id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES store_books(id),
  edition_id TEXT NOT NULL REFERENCES store_book_editions(id),
  product_id TEXT NOT NULL REFERENCES store_products(id),
  digital_asset_id TEXT REFERENCES store_digital_assets(id),
  book_title_snapshot TEXT NOT NULL,
  language_code TEXT NOT NULL CHECK (language_code IN ('en', 'hi')),
  publication_version_snapshot TEXT NOT NULL,
  edition_version_snapshot TEXT NOT NULL,
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (line_discount_minor >= 0),
  line_total_minor INTEGER NOT NULL CHECK (line_total_minor >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(order_id, edition_id)
);

CREATE INDEX IF NOT EXISTS idx_book_order_snapshot_items_order
  ON store_book_order_snapshot_items(order_id);
