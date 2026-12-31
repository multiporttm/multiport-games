-- People who ticked "Subscribe to the newsletter" on the Multiport sign-in site.
-- user_id is users.id. The code also creates this table on first use.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  user_id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  subscribed_at INTEGER NOT NULL,
  unsubscribed_at INTEGER,
  last_issue TEXT
);
