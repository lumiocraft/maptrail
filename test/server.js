import http from "node:http";

export const SITEMAP_INDEX = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>{base}/sitemap-pages.xml</loc></sitemap>
  <sitemap><loc>{base}/sitemap-news.xml</loc></sitemap>
</sitemapindex>`;

export const SITEMAP_PAGES = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>{base}/ok</loc><lastmod>2026-11-01</lastmod><priority>0.8</priority></url>
  <url><loc>{base}/gone</loc></url>
  <url><loc>{base}/old</loc></url>
  <url><loc>{base}/about</loc><lastmod>2026-11-02T10:00:00Z</lastmod></url>
  <url><loc>{base}/about</loc><lastmod>2026-11-02</lastmod></url>
  <url><loc>{base}/bad-date</loc><lastmod>2026-13-01</lastmod><priority>1.5</priority></url>
  <url><loc>not a url</loc></url>
</urlset>`;

export const SITEMAP_NEWS = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc><![CDATA[{base}/news?a=1&amp;b=2]]></loc></url>
</urlset>`;

export const ROBOTS = `User-agent: *
Disallow: /gone
Disallow: /news
Allow: /news/open
Sitemap: {base}/sitemap.xml
Sitemap: {base}/sitemap-extra.xml
`;

export async function startServer() {
  let base = "";
  const server = http.createServer((request, response) => {
    const url = request.url || "/";
    const send = (status, body, type = "application/xml") => {
      response.writeHead(status, { "content-type": type });
      response.end(body);
    };
    if (url === "/robots.txt") return send(200, ROBOTS.replaceAll("{base}", base), "text/plain");
    if (url === "/sitemap.xml") return send(200, SITEMAP_INDEX.replaceAll("{base}", base));
    if (url === "/sitemap-pages.xml") return send(200, SITEMAP_PAGES.replaceAll("{base}", base));
    if (url === "/sitemap-news.xml") return send(200, SITEMAP_NEWS.replaceAll("{base}", base));
    if (url === "/ok" || url === "/about" || url === "/new" || url === "/bad-date" || url.startsWith("/news")) {
      return send(200, "ok", "text/plain");
    }
    if (url === "/old") {
      response.writeHead(301, { location: `${base}/new` });
      return response.end();
    }
    if (url === "/gone") return send(404, "gone", "text/plain");
    return send(404, "no route", "text/plain");
  });

  server.keepAliveTimeout = 1;
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
  return {
    url: base,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}
