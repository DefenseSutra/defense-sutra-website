-- Reader discussion for Defense Sutra articles.
-- Comments are public immediately in the initial release; moderation can be added later.
CREATE TABLE IF NOT EXISTS reader_comments (
  id TEXT PRIMARY KEY,
  article_slug TEXT NOT NULL,
  parent_id TEXT REFERENCES reader_comments(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  body TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  like_count INTEGER NOT NULL DEFAULT 0 CHECK (like_count >= 0),
  report_count INTEGER NOT NULL DEFAULT 0 CHECK (report_count >= 0),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reader_comments_article_created
  ON reader_comments(article_slug, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_reader_comments_parent
  ON reader_comments(parent_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_reader_comments_rate_limit
  ON reader_comments(ip_hash, created_at DESC);
CREATE TABLE IF NOT EXISTS reader_comment_likes (
  comment_id TEXT NOT NULL REFERENCES reader_comments(id) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(comment_id, visitor_hash)
);
CREATE TABLE IF NOT EXISTS reader_comment_reports (
  comment_id TEXT NOT NULL REFERENCES reader_comments(id) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'other',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(comment_id, visitor_hash)
);
