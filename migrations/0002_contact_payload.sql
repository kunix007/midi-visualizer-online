-- shipsite_contact_messages follows the platform contract (owner-accounts.md):
-- one row per contact-form message as (id "msg_" + 16 hex, path, payload JSON
-- with name, email and message, created_at ISO). The 0001 shape (autoincrement
-- id with flat columns) never matched it. Contact messages are not kept beyond
-- the operator answering them, so the table is recreated in place; the `ip`
-- column stays beside the contract columns for the hourly per-sender rate limit.
DROP TABLE IF EXISTS shipsite_contact_messages;
CREATE TABLE shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  ip TEXT,
  created_at TEXT NOT NULL
);
