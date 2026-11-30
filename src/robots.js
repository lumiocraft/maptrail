// robots.txt reading, enough to answer two questions a sitemap audit needs:
// which sitemaps does the site declare, and does robots.txt block anything
// the sitemap advertises?

export function parseRobots(text) {
  const sitemaps = [];
  const rules = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (!value) continue;
    if (key === "sitemap") sitemaps.push(value);
    else if (key === "allow" || key === "disallow") rules.push({ type: key, path: value });
  }
  return { sitemaps, rules };
}

// A pattern without * is a plain prefix. A pattern with * matches the pieces
// in order, so /*.pdf catches /docs/report.pdf. Longest matching rule wins and
// Allow beats Disallow on a tie.
function matches(pattern, pathname) {
  if (!pattern.includes("*")) return pathname.startsWith(pattern);
  const parts = pattern.split("*");
  if (!pathname.startsWith(parts[0])) return false;
  let index = parts[0].length;
  for (let part = 1; part < parts.length; part += 1) {
    const piece = parts[part];
    if (part === parts.length - 1 && piece === "") return true;
    const found = pathname.indexOf(piece, index);
    if (found === -1) return false;
    index = found + piece.length;
  }
  return true;
}

export function isDisallowed(url, rules) {
  let pathname;
  try {
    const parsed = new URL(url);
    pathname = parsed.pathname + parsed.search;
  } catch {
    return false;
  }
  let best = null;
  for (const rule of rules) {
    const pattern = rule.path;
    if (!matches(pattern, pathname)) continue;
    if (
      best === null ||
      pattern.length > best.path.length ||
      (pattern.length === best.path.length && rule.type === "allow")
    ) {
      best = rule;
    }
  }
  return best ? best.type === "disallow" : false;
}

export function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}
