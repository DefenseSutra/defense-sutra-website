interface Env {
  STORE_API_URL?: string;
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
}): Promise<Response> => {
  const { request, env } = context;
  if (!env.STORE_API_URL) {
    return Response.json({ error: "Store API is not configured." }, { status: 503 });
  }

  const incoming = new URL(request.url);
  const prefix = "/api/store";
  const suffix = incoming.pathname.slice(prefix.length);
  const upstreamPath = suffix.startsWith("/admin/")
    ? "/api/v1/admin" + suffix.slice("/admin".length)
    : "/api/v1/store" + suffix;

  const upstream = new URL(upstreamPath, env.STORE_API_URL);
  upstream.search = incoming.search;

  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""));

  // Reuse the incoming Request as the init source so streamed POST bodies
  // are forwarded without dropping the body or triggering a duplex error.
  const forwardedRequest = new Request(upstream.toString(), request);
  const forwardedHeaders = new Headers(forwardedRequest.headers);
  forwardedHeaders.set("x-forwarded-host", incoming.host);
  forwardedHeaders.set("x-forwarded-proto", incoming.protocol.replace(":", ""));
  const proxyRequest = new Request(forwardedRequest, {
    headers: forwardedHeaders,
    redirect: "manual",
  });

  try {
    const response = await fetch(proxyRequest);
    const responseHeaders = new Headers(response.headers);
    responseHeaders.set("cache-control", "no-store");
    responseHeaders.set("x-content-type-options", "nosniff");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  } catch {
    return Response.json({ error: "Store API is temporarily unavailable." }, { status: 502 });
  }
};
