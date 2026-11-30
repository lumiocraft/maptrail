import assert from "node:assert/strict";
import { test } from "node:test";

import { parseSitemap, validateEntries } from "../src/parse.js";

const URLSET = `<?xml version="1.0"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/a</loc><lastmod>2026-11-01</lastmod><priority>0.5</priority></url>
  <url><loc><![CDATA[https://example.com/b?x=1&y=2]]></loc></url>
</urlset>`;

test("parses a urlset", () => {
  const parsed = parseSitemap(URLSET);
  assert.equal(parsed.isIndex, false);
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.entries[0].loc, "https://example.com/a");
  assert.equal(parsed.entries[0].lastmod, "2026-11-01");
  assert.equal(parsed.entries[1].loc, "https://example.com/b?x=1&y=2");
});

test("parses a sitemap index", () => {
  const parsed = parseSitemap(
    '<sitemapindex><sitemap><loc>https://example.com/one.xml</loc></sitemap></sitemapindex>'
  );
  assert.equal(parsed.isIndex, true);
  assert.equal(parsed.entries[0].loc, "https://example.com/one.xml");
});

test("decodes XML entities in a loc", () => {
  const parsed = parseSitemap('<urlset><url><loc>https://e.com/?a=1&amp;b=2</loc></url></urlset>');
  assert.equal(parsed.entries[0].loc, "https://e.com/?a=1&b=2");
});

test("validateEntries reports duplicates, bad dates, bad priorities and relative locs", () => {
  const { problems, duplicates } = validateEntries(
    [
      { loc: "https://example.com/a", lastmod: "2026-11-01", priority: "0.5" },
      { loc: "https://example.com/a", lastmod: "2026-13-01", priority: "1.5" },
      { loc: "/relative", lastmod: "", priority: "" },
      { loc: "", lastmod: "", priority: "" },
      { loc: "https://other.example/b", lastmod: "", priority: "" },
    ],
    "https://example.com/sitemap.xml"
  );
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].count, 2);
  const kinds = problems.map((problem) => problem.kind);
  assert.ok(kinds.includes("invalid lastmod"));
  assert.ok(kinds.includes("invalid priority"));
  assert.ok(kinds.includes("invalid loc"));
  assert.ok(kinds.includes("empty loc"));
  assert.ok(kinds.includes("other origin"));
});
