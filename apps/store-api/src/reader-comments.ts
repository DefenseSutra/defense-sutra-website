interface CommentsEnv { DB: D1Database; }
const MAX_COMMENT_LENGTH = 2000;
const MAX_NAME_LENGTH = 60;
const MAX_EMAIL_LENGTH = 254;
const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: jsonHeaders });
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length > 0 && result.length <= max ? result : null;
}
async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function validSlug(value: string) { return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value); }

export async function handleReaderComments(request: Request, env: CommentsEnv, pathname: string): Promise<Response | null> {
  const collection = pathname.match(/^\/api\/v1\/public\/comments\/([a-z0-9-]+)$/);
  const action = pathname.match(/^\/api\/v1\/public\/comments\/([0-9a-f-]{36})\/(like|report)$/i);

  if (collection && !validSlug(collection[1])) return response({ error: "Invalid article." }, 400);
  if (collection && request.method === "GET") {
    const slug = collection[1];
    const visitorToken = text(new URL(request.url).searchParams.get("visitorToken"), 100);
    const visitorHash = visitorToken ? await digest("defense-sutra-reader:" + visitorToken) : "";
    try {
      const result = await env.DB.prepare(`
        SELECT c.id, c.parent_id, c.author_name, c.body, c.like_count, c.report_count, c.created_at,
          EXISTS(SELECT 1 FROM reader_comment_likes l WHERE l.comment_id = c.id AND l.visitor_hash = ?) AS liked
        FROM reader_comments c
        WHERE c.article_slug = ? AND c.status = 'published'
        ORDER BY c.created_at ASC
        LIMIT 300
      `).bind(visitorHash, slug).all();
      const rows = (result.results ?? []) as Array<Record<string, unknown>>;
      const byId = new Map<string, Record<string, unknown>>();
      const roots: Array<Record<string, unknown>> = [];
      for (const row of rows) byId.set(String(row.id), { ...row, replies: [] });
      for (const row of rows) {
        const item = byId.get(String(row.id))!;
        const parent = row.parent_id ? byId.get(String(row.parent_id)) : null;
        if (parent) (parent.replies as Array<Record<string, unknown>>).push(item);
        else roots.push(item);
      }
      return response({ data: roots, meta: { total: rows.length } });
    } catch {
      return response({ error: "Comments are temporarily unavailable. Please try again later." }, 503);
    }
  }

  if (collection && request.method === "POST") {
    const slug = collection[1];
    let body: unknown;
    try { body = await request.json(); } catch { return response({ error: "Invalid request body." }, 400); }
    if (!record(body)) return response({ error: "Invalid request body." }, 400);
    if (typeof body.website === "string" && body.website.trim()) return response({ data: { accepted: true } }, 202);
    const anonymous = body.anonymous === true;
    const submittedName = text(body.name, MAX_NAME_LENGTH);
    const submittedEmail = text(body.email, MAX_EMAIL_LENGTH)?.toLowerCase();
    const name = anonymous ? "Anonymous" : submittedName;
    const email = anonymous ? "" : submittedEmail;
    const comment = text(body.comment, MAX_COMMENT_LENGTH);
    const parentId = body.parentId === null || body.parentId === undefined || body.parentId === "" ? null : text(body.parentId, 36);
    if (!name || (!anonymous && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) || !comment) {
      return response({ error: "Choose anonymous posting or enter your name and a valid email address, along with your comment." }, 400);
    }
    if (parentId && !/^[0-9a-f-]{36}$/i.test(parentId)) return response({ error: "Invalid reply target." }, 400);
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const ipHash = await digest("defense-sutra-comments:" + ip);
    try {
      const recent = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM reader_comments WHERE ip_hash = ? AND created_at >= datetime('now', '-1 hour')"
      ).bind(ipHash).first<{ total: number }>();
      if ((recent?.total ?? 0) >= 5) return response({ error: "You have reached the comment limit. Please try again later." }, 429);
      if (parentId) {
        const parent = await env.DB.prepare("SELECT id FROM reader_comments WHERE id = ? AND article_slug = ? AND status = 'published'")
          .bind(parentId, slug).first();
        if (!parent) return response({ error: "The comment you are replying to could not be found." }, 404);
      }
      const id = crypto.randomUUID();
      await env.DB.prepare(`
        INSERT INTO reader_comments (id, article_slug, parent_id, author_name, author_email, body, ip_hash, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'published')
      `).bind(id, slug, parentId, name, email, comment, ipHash).run();
      return response({ data: { id, name, comment, parentId, createdAt: new Date().toISOString(), likeCount: 0, replies: [] } }, 201);
    } catch {
      return response({ error: "Unable to post your comment right now. Please try again." }, 503);
    }
  }

  if (action && request.method === "POST") {
    const id = action[1];
    let body: unknown = {};
    try { body = await request.json(); } catch { /* optional visitor token */ }
    const visitorToken = record(body) ? text(body.visitorToken, 100) : null;
    if (!visitorToken) return response({ error: "Refresh the page and try again." }, 400);
    const visitorHash = await digest("defense-sutra-reader:" + visitorToken);
    try {
      const exists = await env.DB.prepare("SELECT id FROM reader_comments WHERE id = ? AND status = 'published'").bind(id).first();
      if (!exists) return response({ error: "Comment not found." }, 404);
      if (action[2] === "like") {
        const prior = await env.DB.prepare("SELECT comment_id FROM reader_comment_likes WHERE comment_id = ? AND visitor_hash = ?").bind(id, visitorHash).first();
        if (prior) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM reader_comment_likes WHERE comment_id = ? AND visitor_hash = ?").bind(id, visitorHash),
            env.DB.prepare("UPDATE reader_comments SET like_count = MAX(0, like_count - 1) WHERE id = ?").bind(id)
          ]);
          return response({ data: { liked: false } });
        }
        await env.DB.batch([
          env.DB.prepare("INSERT OR IGNORE INTO reader_comment_likes (comment_id, visitor_hash) VALUES (?, ?)").bind(id, visitorHash),
          env.DB.prepare("UPDATE reader_comments SET like_count = like_count + 1 WHERE id = ?").bind(id)
        ]);
        return response({ data: { liked: true } });
      }
      const reason = text(record(body) ? body.reason : null, 40) ?? "other";
      await env.DB.prepare("INSERT OR IGNORE INTO reader_comment_reports (comment_id, visitor_hash, reason) VALUES (?, ?, ?)")
        .bind(id, visitorHash, reason).run();
      await env.DB.prepare("UPDATE reader_comments SET report_count = (SELECT COUNT(*) FROM reader_comment_reports WHERE comment_id = ?) WHERE id = ?")
        .bind(id, id).run();
      return response({ data: { reported: true } });
    } catch {
      return response({ error: "Unable to process that action right now." }, 503);
    }
  }
  return null;
}
