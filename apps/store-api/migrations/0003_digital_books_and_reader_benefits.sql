-- Defense Sutra digital-first book catalogue, language editions, bundles and reader benefits.
-- Data model only. Payment and fulfilment remain disabled until separately implemented and tested.

CREATE TABLE IF NOT EXISTS store_books (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  contents_markdown TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'review', 'published', 'archived')),
  published_at TEXT,
  publication_version TEXT NOT NULL DEFAULT '1.0',
  is_eligible_for_reader_benefit INTEGER NOT NULL DEFAULT 1
    CHECK (is_eligible_for_reader_benefit IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_book_editions (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES store_books(id) ON DELETE CASCADE,
  language_code TEXT NOT NULL CHECK (language_code IN ('en', 'hi')),
  product_id TEXT NOT NULL UNIQUE REFERENCES store_products(id),
  digital_asset_id TEXT REFERENCES store_digital_assets(id),
  edition_version TEXT NOT NULL DEFAULT '1.0',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'review', 'published', 'archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(book_id, language_code)
);

CREATE INDEX IF NOT EXISTS idx_store_book_editions_language_status
  ON store_book_editions(language_code, status);

CREATE TABLE IF NOT EXISTS store_book_previews (
  id TEXT PRIMARY KEY,
  book_edition_id TEXT NOT NULL REFERENCES store_book_editions(id) ON DELETE CASCADE,
  preview_order INTEGER NOT NULL,
  r2_object_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/pdf',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(book_edition_id, preview_order)
);

CREATE TABLE IF NOT EXISTS store_bundle_campaigns (
  id TEXT PRIMARY KEY,
  campaign_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  max_successful_orders INTEGER NOT NULL DEFAULT 500
    CHECK (max_successful_orders > 0),
  successful_orders INTEGER NOT NULL DEFAULT 0
    CHECK (successful_orders >= 0 AND successful_orders <= max_successful_orders),
  starts_at TEXT,
  ends_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_bundles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_minor INTEGER NOT NULL DEFAULT 19900 CHECK (price_minor = 19900),
  currency TEXT NOT NULL DEFAULT 'INR',
  language_code TEXT NOT NULL CHECK (language_code IN ('en', 'hi')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  campaign_id TEXT REFERENCES store_bundle_campaigns(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_bundle_books (
  bundle_id TEXT NOT NULL REFERENCES store_bundles(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES store_books(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(bundle_id, book_id)
);

CREATE INDEX IF NOT EXISTS idx_store_bundle_books_order
  ON store_bundle_books(bundle_id, sort_order);

CREATE TABLE IF NOT EXISTS store_bundle_campaign_orders (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES store_bundle_campaigns(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES store_orders(id),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'qualified', 'cancelled', 'refunded')),
  qualified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_bundle_campaign_orders_status
  ON store_bundle_campaign_orders(campaign_id, status);

CREATE TABLE IF NOT EXISTS store_reader_benefits (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES store_customers(id) ON DELETE CASCADE,
  email_normalized TEXT NOT NULL,
  first_qualifying_order_id TEXT NOT NULL REFERENCES store_orders(id),
  latest_qualifying_order_id TEXT NOT NULL REFERENCES store_orders(id),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'revoked')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_reader_benefits_email_unique
  ON store_reader_benefits(email_normalized);

CREATE INDEX IF NOT EXISTS idx_store_reader_benefits_email_status
  ON store_reader_benefits(email_normalized, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_store_reader_benefits_customer_status
  ON store_reader_benefits(customer_id, status, expires_at);

CREATE TABLE IF NOT EXISTS store_reader_benefit_books (
  id TEXT PRIMARY KEY,
  benefit_id TEXT NOT NULL REFERENCES store_reader_benefits(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES store_books(id),
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(benefit_id, book_id)
);

-- Extend coupon metadata so campaigns can explicitly limit the number of discounted
-- individual book units in one order. Existing coupons remain unchanged by default.
ALTER TABLE store_coupons ADD COLUMN max_discounted_units_per_order INTEGER
  NOT NULL DEFAULT 1 CHECK (max_discounted_units_per_order > 0);
ALTER TABLE store_coupons ADD COLUMN campaign_label TEXT;
