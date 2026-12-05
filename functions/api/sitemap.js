// This endpoint used to serve a hand-maintained, hardcoded sitemap that fell
// stale (198 URLs, last updated months ago) while the real sitemap at
// /sitemap.xml grew to thousands of entries as new games shipped. A plain
// redirect here used to work for browsers and normal crawling, but Google
// Search Console's sitemap submission fetcher wants a direct 200 response
// with the XML body, not a redirect -- so this proxies the real, current
// sitemap's content instead of bouncing elsewhere.
export async function onRequestGet(context) {
  const sitemap = await context.env.ASSETS.fetch(new URL('/sitemap.xml', context.request.url));
  const headers = new Headers(sitemap.headers);
  headers.set('Content-Type', 'application/xml; charset=utf-8');
  return new Response(sitemap.body, { status: sitemap.status, headers });
}
