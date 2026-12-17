-- Defense Sutra Store: commerce, payment and digital fulfilment primitives.
-- This migration defines data structures only. It does not enable checkout or payments.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS store_customers (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL UNIQUE,
  display_name TEXT,
  email_verified_at TEXT,
  marketing_consent_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_customer_login_tokens (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_login_tokens_email_expiry
  ON store_customer_login_tokens(email_normalized, expires_at);

CREATE TABLE IF NOT EXISTS store_customer_sessions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES store_customers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_customer_sessions_customer
  ON store_customer_sessions(customer_id, expires_at);

CREATE TABLE IF NOT EXISTS store_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES store_customers(id),
  guest_email TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal_minor INTEGER NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  shipping_minor INTEGER NOT NULL DEFAULT 0 CHECK (shipping_minor >= 0),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  order_status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (order_status IN ('pending_payment', 'confirmed', 'processing', 'partially_fulfilled', 'fulfilled', 'cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'authorized', 'paid', 'failed', 'partially_refunded', 'refunded')),
  fulfilment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (fulfilment_status IN ('not_required', 'pending', 'processing', 'partially_fulfilled', 'fulfilled', 'returned')),
  guest_access_token_hash TEXT UNIQUE,
  guest_access_expires_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_orders_customer_created
  ON store_orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_orders_guest_email_created
  ON store_orders(guest_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_orders_status_created
  ON store_orders(order_status, created_at DESC);

CREATE TABLE IF NOT EXISTS store_order_addresses (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE,
  address_type TEXT NOT NULL CHECK (address_type IN ('billing', 'shipping')),
  recipient_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address_line_1 TEXT NOT NULL,
  address_line_2 TEXT,
  locality TEXT,
  city TEXT NOT NULL,
  state_region TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'IN',
  tax_registration_number TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_order_addresses_order
  ON store_order_addresses(order_id, address_type);

CREATE TABLE IF NOT EXISTS store_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES store_products(id),
  variant_id TEXT REFERENCES store_product_variants(id),
  product_title_snapshot TEXT NOT NULL,
  variant_title_snapshot TEXT NOT NULL DEFAULT 'Default',
  sku_snapshot TEXT,
  product_type_snapshot TEXT NOT NULL CHECK (product_type_snapshot IN ('digital', 'physical')),
  brand_owner_snapshot TEXT NOT NULL CHECK (brand_owner_snapshot IN ('defense_sutra', 'third_party')),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  tax_rate_basis_points INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_basis_points >= 0),
  line_discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (line_discount_minor >= 0),
  line_tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (line_tax_minor >= 0),
  line_total_minor INTEGER NOT NULL CHECK (line_total_minor >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_order_items_order
  ON store_order_items(order_id);

CREATE TABLE IF NOT EXISTS store_payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES store_orders(id),
  provider TEXT NOT NULL DEFAULT 'razorpay',
  provider_order_id TEXT UNIQUE,
  provider_payment_id TEXT UNIQUE,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'cancelled', 'partially_refunded', 'refunded')),
  signature_verified_at TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  failure_code TEXT,
  failure_description TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_payments_order
  ON store_payments(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS store_payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  UNIQUE(provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS store_digital_assets (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES store_products(id) ON DELETE CASCADE,
  r2_object_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes >= 0),
  version_label TEXT NOT NULL DEFAULT '1',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_digital_assets_product_active
  ON store_digital_assets(product_id, is_active);

CREATE TABLE IF NOT EXISTS store_entitlements (
  id TEXT PRIMARY KEY,
  order_item_id TEXT NOT NULL REFERENCES store_order_items(id) ON DELETE CASCADE,
  digital_asset_id TEXT NOT NULL REFERENCES store_digital_assets(id),
  customer_id TEXT REFERENCES store_customers(id),
  guest_email TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'revoked')),
  max_downloads INTEGER CHECK (max_downloads IS NULL OR max_downloads > 0),
  download_count INTEGER NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(order_item_id, digital_asset_id)
);

CREATE INDEX IF NOT EXISTS idx_store_entitlements_customer
  ON store_entitlements(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_store_entitlements_guest
  ON store_entitlements(guest_email, status);

CREATE TABLE IF NOT EXISTS store_download_events (
  id TEXT PRIMARY KEY,
  entitlement_id TEXT NOT NULL REFERENCES store_entitlements(id),
  result TEXT NOT NULL CHECK (result IN ('authorized', 'denied', 'completed')),
  ip_hash TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_download_events_entitlement
  ON store_download_events(entitlement_id, created_at DESC);

CREATE TABLE IF NOT EXISTS store_refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES store_payments(id),
  provider_refund_id TEXT UNIQUE,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'pending', 'processed', 'failed', 'cancelled')),
  reason TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_coupons (
  id TEXT PRIMARY KEY,
  code_normalized TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  minimum_order_minor INTEGER NOT NULL DEFAULT 0 CHECK (minimum_order_minor >= 0),
  maximum_discount_minor INTEGER CHECK (maximum_discount_minor IS NULL OR maximum_discount_minor >= 0),
  starts_at TEXT,
  ends_at TEXT,
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redemption_count INTEGER NOT NULL DEFAULT 0 CHECK (redemption_count >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_coupon_redemptions (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL REFERENCES store_coupons(id),
  order_id TEXT NOT NULL REFERENCES store_orders(id),
  customer_id TEXT REFERENCES store_customers(id),
  guest_email TEXT,
  discount_minor INTEGER NOT NULL CHECK (discount_minor >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(coupon_id, order_id)
);

CREATE TABLE IF NOT EXISTS store_shipments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES store_orders(id),
  carrier_name TEXT,
  tracking_number TEXT,
  tracking_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'label_created', 'dispatched', 'in_transit', 'delivered', 'exception', 'returned')),
  dispatched_at TEXT,
  delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_inventory_reservations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES store_orders(id),
  variant_id TEXT NOT NULL REFERENCES store_product_variants(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'committed', 'released', 'expired')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_inventory_reservations_expiry
  ON store_inventory_reservations(status, expires_at);

CREATE TABLE IF NOT EXISTS store_admin_audit_logs (
  id TEXT PRIMARY KEY,
  admin_subject TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_store_admin_audit_created
  ON store_admin_audit_logs(created_at DESC);
