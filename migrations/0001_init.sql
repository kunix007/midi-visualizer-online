-- MIDI Visualizer Online — D1 tables the site's Worker reads and writes.
-- shipsite_auth_attempts and shipsite_auth_identities are created by
-- lib/shipsite-auth.mjs on first use; shipsite_sessions is listed here so the
-- site's own /api/auth/me and entitlement checks can rely on it from the
-- first deploy (same columns the kit writes).

CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsites_sessions_email ON shipsite_sessions(user_email);

-- One row per checkout: persisted before the provider redirect so the return
-- route can verify the exact original checkout server-side.
CREATE TABLE IF NOT EXISTS shipsite_pay_orders (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  email TEXT,
  tier TEXT NOT NULL,
  period TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_order_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  mode TEXT NOT NULL,
  store_id TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsites_pay_orders_email ON shipsite_pay_orders(email);
CREATE INDEX IF NOT EXISTS idx_shipsites_pay_orders_provider ON shipsite_pay_orders(provider_order_id);

-- Local mirror of the pricing contract's limits (price ids live in the store,
-- never here).
CREATE TABLE IF NOT EXISTS shipsite_pay_plans (
  tier TEXT PRIMARY KEY,
  exports_per_month INTEGER NOT NULL,
  max_export_minutes INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

-- Video exports per creator per calendar month.
CREATE TABLE IF NOT EXISTS export_counts (
  email TEXT NOT NULL,
  month TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, month)
);

-- Contact form messages, written by POST /api/_site/contact.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  ip TEXT,
  created_at TEXT NOT NULL
);

-- Aggregate analytics events from the page's event kit (POST /api/_site/events).
-- sid stays null unless the visitor consented to a session; checkoutStarted and
-- paidProductSet tag the funnel without naming a checkout reference.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  sid TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events(name, created_at);

INSERT OR IGNORE INTO shipsite_pay_plans (tier, exports_per_month, max_export_minutes, active)
VALUES ('free', 0, 0, 1), ('creator', 60, 20, 1);
