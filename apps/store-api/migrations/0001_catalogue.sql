-- Defense Sutra Store: catalogue foundation
-- Prices are stored as integer minor units (paise for INR).
-- Never store private digital file URLs in this public catalogue schema.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS store_categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES store_categories(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  description_markdown TEXT NOT NULL DEFAULT '',
  product_type TEXT NOT NULL CHECK (product_type IN ('digital', 'physical')),
  brand_owner TEXT NOT NULL CHECK (brand_owner IN ('defense_sutra', 'third_party')),
  brand_name TEXT NOT NULL DEFAULT 'Defense Sutra',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'archived')),
  currency TEXT NOT NULL DEFAULT 'INR',
  tax_code TEXT,
  seo_title TEXT,
  seo_description TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES store_products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT 'Default',
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  compare_at_price_minor INTEGER CHECK (compare_at_price_minor IS NULL OR compare_at_price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  weight_grams INTEGER CHECK (weight_grams IS NULL OR weight_grams >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_product_media (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES store_products(id) ON DELETE CASCADE,
  r2_object_key TEXT,
  public_url TEXT,
  alt_text TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (r2_object_key IS NOT NULL OR public_url IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS store_inventory (
  variant_id TEXT PRIMARY KEY REFERENCES store_product_variants(id) ON DELETE CASCADE,
  quantity_available INTEGER NOT NULL DEFAULT 0 CHECK (quantity_available >= 0),
  quantity_reserved INTEGER NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_products_status_category
  ON store_products(status, category_id);
CREATE INDEX IF NOT EXISTS idx_store_products_created
  ON store_products(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_variants_product_active
  ON store_product_variants(product_id, is_active);
CREATE INDEX IF NOT EXISTS idx_store_media_product_primary
  ON store_product_media(product_id, is_primary, sort_order);

-- Seed the approved store departments. They are catalogue taxonomy only;
-- products remain unpublished until the owner has approved real listings.
INSERT OR IGNORE INTO store_categories (id, slug, name, description, sort_order)
VALUES
  ('cat_digital', 'digital-products', 'Digital Products', 'Guides, templates, reports and digital learning resources.', 1),
  ('cat_camping', 'camping-outdoor', 'Camping & Outdoor', 'Curated camping, trekking and outdoor essentials.', 2),
  ('cat_adventure', 'adventure-safety', 'Adventure Safety', 'Equipment and resources for safer outdoor activities.', 3),
  ('cat_women', 'women-safety', 'Women Safety', 'Personal-safety products and travel-preparedness resources.', 4),
  ('cat_emergency', 'emergency-preparedness', 'Emergency Preparedness', 'Preparedness essentials for home, travel and emergencies.', 5);
