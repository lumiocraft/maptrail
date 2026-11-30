// A sitemap is a small, regular XML document. Parsing it with a dependency is
// not worth the install, but the regexes here only look inside <url> and
// <sitemap> blocks, never across the whole file, so a stray tag in a URL does
// not break the parse.

function blocks(xml, tag) {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gi");
  const found = [];
  let match;
  while ((match = pattern.exec(xml)) !== null) found.push(match[1]);
  return found;
}

function tagValue(block, tag) {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const match = block.match(pattern);
  if (!match) return "";
  return match[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

// W3C datetime, with real month, day, hour and minute ranges: "2026-13-01"
// is well formed XML but not a date, and search engines reject it.
export const W3C_DATE =
  /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?)?)?)?$/;

export function parseSitemap(xml) {
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  const kind = isIndex ? "sitemap" : "url";
  const entries = blocks(xml, kind).map((block) => ({
    loc: tagValue(block, "loc"),
    lastmod: tagValue(block, "lastmod"),
    changefreq: tagValue(block, "changefreq"),
    priority: tagValue(block, "priority"),
  }));
  return { isIndex, entries };
}

export function validateEntries(entries, sitemapUrl) {
  const problems = [];
  const seen = new Map();
  const origin = (() => {
    try {
      return new URL(sitemapUrl).origin;
    } catch {
      return "";
    }
  })();

  for (const entry of entries) {
    const label = entry.loc || "(empty loc)";
    if (!entry.loc) {
      problems.push({ kind: "empty loc", detail: "a <url> block has no <loc>" });
      continue;
    }
    let parsed;
    try {
      parsed = new URL(entry.loc);
    } catch {
      problems.push({ kind: "invalid loc", detail: `${label} is not an absolute URL` });
      continue;
    }
    if (origin && parsed.origin !== origin) {
      problems.push({ kind: "other origin", detail: `${label} is not on ${origin}` });
    }
    seen.set(entry.loc, (seen.get(entry.loc) || 0) + 1);
    if (entry.lastmod && !W3C_DATE.test(entry.lastmod)) {
      problems.push({ kind: "invalid lastmod", detail: `${label} has lastmod "${entry.lastmod}"` });
    }
    if (entry.priority && !/^(0(\.\d+)?|1(\.0+)?)$/.test(entry.priority)) {
      problems.push({ kind: "invalid priority", detail: `${label} has priority "${entry.priority}"` });
    }
  }

  const duplicates = [...seen.entries()].filter(([, count]) => count > 1).map(([loc, count]) => ({ loc, count }));
  return { problems, duplicates };
}
