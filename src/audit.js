import fs from "node:fs";
import path from "node:path";

import { parseSitemap, validateEntries } from "./parse.js";
import { isDisallowed, originOf, parseRobots } from "./robots.js";

const MAX_URLS = 50000;
const PROTOCOL_URL_LIMIT = 50000;
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_SITEMAPS = 20;

async function fetchText(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "maptrail/0.1 (+https://github.com/lumiocraft/maptrail)" },
    });
    const text = await response.text();
    return { status: response.status, text, finalUrl: response.url || url, bytes: Buffer.byteLength(text) };
  } catch (error) {
    if (error && error.name === "AbortError") throw new Error(`timed out after ${timeoutMs} ms: ${url}`);
    const cause = error && error.cause && (error.cause.code || error.cause.message);
    throw new Error(`could not fetch ${url}${cause ? ` (${cause})` : ""}`);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStatus(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "maptrail/0.1 (+https://github.com/lumiocraft/maptrail)" },
    });
    return { status: response.status, location: response.headers.get("location") || "" };
  } catch (error) {
    return { status: 0, location: "", error: error.name === "AbortError" ? "timed out" : error.message };
  } finally {
    clearTimeout(timer);
  }
}

async function loadSitemaps(source, options) {
  const timeoutMs = options.timeoutMs ?? 15000;
  const files = [];
  const queue = [source];
  const seen = new Set();

  while (queue.length && files.length < MAX_SITEMAPS) {
    const current = queue.shift();
    if (seen.has(current)) continue;
    seen.add(current);

    let text;
    let bytes;
    if (fs.existsSync(current)) {
      text = fs.readFileSync(current, "utf8");
      bytes = Buffer.byteLength(text);
    } else {
      const response = await fetchText(current, timeoutMs);
      if (response.status !== 200) {
        files.push({ url: current, status: response.status, entries: [], bytes: 0, error: `HTTP ${response.status}` });
        continue;
      }
      text = response.text;
      bytes = response.bytes;
    }

    const parsed = parseSitemap(text);
    files.push({ url: current, status: 200, entries: parsed.entries, bytes, isIndex: parsed.isIndex });
    if (parsed.isIndex) {
      for (const entry of parsed.entries) {
        if (entry.loc) queue.push(entry.loc);
      }
    }
  }

  return files;
}

export async function audit(source, options = {}) {
  const timeoutMs = options.timeoutMs ?? 15000;
  const concurrency = Math.max(1, options.concurrency ?? 6);
  const maxUrls = options.maxUrls ?? MAX_URLS;

  const files = await loadSitemaps(source, options);
  const problems = [];
  const duplicates = [];
  const urls = [];

  for (const file of files) {
    if (file.error) {
      problems.push({ kind: "sitemap unavailable", detail: `${file.url}: ${file.error}` });
      continue;
    }
    if (file.bytes > MAX_BYTES) {
      problems.push({ kind: "over size limit", detail: `${file.url} is ${(file.bytes / 1024 / 1024).toFixed(1)} MB, the limit is 50 MB` });
    }
    const validated = validateEntries(file.entries, file.url);
    problems.push(...validated.problems);
    duplicates.push(...validated.duplicates.map((entry) => ({ ...entry, file: file.url })));
    if (!file.isIndex) {
      for (const entry of file.entries) {
        if (!entry.loc) continue;
        // Only absolute http(s) URLs are worth requesting; anything else was
        // already reported as an invalid loc.
        try {
          const parsed = new URL(entry.loc);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
        } catch {
          continue;
        }
        urls.push({ url: entry.loc, file: file.url, lastmod: entry.lastmod });
      }
    }
  }

  if (urls.length > PROTOCOL_URL_LIMIT) {
    problems.push({ kind: "over URL limit", detail: `${urls.length} URLs, the sitemap protocol allows 50000 per file` });
  }

  let robots = { found: false, status: 0, sitemaps: [], disallowed: [] };
  const origin = originOf(source);
  if (origin && options.robots !== false) {
    const response = await fetchText(`${origin}/robots.txt`, timeoutMs);
    if (response.status === 200) {
      const parsed = parseRobots(response.text);
      const audited = new Set(files.map((file) => file.url));
      robots = { found: true, status: 200, sitemaps: parsed.sitemaps, disallowed: [] };
      for (const declared of parsed.sitemaps) {
        if (!audited.has(declared)) {
          problems.push({ kind: "robots sitemap", detail: `${declared} is declared in robots.txt but was not audited` });
        }
      }
      for (const entry of urls) {
        if (isDisallowed(entry.url, parsed.rules)) robots.disallowed.push(entry.url);
      }
      if (robots.disallowed.length) {
        problems.push({
          kind: "disallowed URL",
          detail: `${robots.disallowed.length} sitemap URL${robots.disallowed.length === 1 ? " is" : "s are"} blocked by robots.txt, first: ${robots.disallowed[0]}`,
        });
      }
    } else {
      problems.push({ kind: "robots missing", detail: `${origin}/robots.txt answered ${response.status || "no response"}` });
    }
  }

  const checked = options.check === false ? [] : urls.slice(0, maxUrls);
  const results = [];
  const worker = async () => {
    while (checked.length) {
      const item = checked.shift();
      const response = await fetchStatus(item.url, timeoutMs);
      results.push({
        url: item.url,
        status: response.status,
        redirect: response.status >= 300 && response.status < 400 ? response.location : "",
        error: response.error || "",
      });
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));

  const broken = results.filter((entry) => entry.error || entry.status === 0 || entry.status >= 400);
  const redirects = results.filter((entry) => entry.redirect);

  return {
    source,
    files: files.map((file) => ({ url: file.url, status: file.status, entries: file.entries.length, bytes: file.bytes, error: file.error || "" })),
    urlCount: urls.length,
    checked: results.length,
    truncated: results.length < urls.length,
    broken,
    redirects,
    duplicates,
    problems,
    robots,
  };
}
