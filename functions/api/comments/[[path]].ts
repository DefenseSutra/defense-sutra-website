interface Env { STORE_API_URL?: string; }

export const onRequest = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  if (!env.STORE_API_URL) return Response.json({ error: "Comments API is not configured." }, { status: 503 });
  const incoming = new URL(request.url);
  const prefix = "/api/comments";
  const suffix = incoming.pathname.slice(prefix.length);
  const upstream = new URL("/api/v1/public/comments" + suffix, env.STORE_API_URL);
  upstream.search = incoming.search;
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""));
  const init: RequestInit = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;
  try {
    const result = await fetch(new Request(upstream.toString(), init));
    const responseHeaders = new Headers(result.headers);
    responseHeaders.set("cache-control", "no-store");
    responseHeaders.set("x-content-type-options", "nosniff");
    return new Response(result.body, { status: result.status, statusText: result.statusText, headers: responseHeaders });
  } catch {
    return Response.json({ error: "Comments service is temporarily unavailable." }, { status: 502 });
  }
};
