import catalogue from "../../../data/books.json";

// This endpoint is emitted as a static JSON asset by Astro at build time.
export const prerender = true;

export async function GET() {
  return new Response(JSON.stringify({ data: catalogue.books.filter((book) => book.status === "published") }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
