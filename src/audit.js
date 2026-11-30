import fs from "node:fs";
import path from "node:path";

import { parseSitemap, validateEntries } from "./parse.js";

const MAX_URLS = 50000;
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_SITEMAPS = 20;

async function fetchText(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "sitemap-audit/0.1 (+https://github.com/botyoiu852/lumio-sitemap-audit)" },
    });
    const text = await response.text();
    return { status: response.status, text, finalUrl: response.url || url, bytes: Buffer.byteLength(text) };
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
      headers: { "user-agent": "sitemap-audit/0.1 (+https://github.com/botyoiu852/lumio-sitemap-audit)" },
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

  if (urls.length > maxUrls) {
    problems.push({ kind: "over URL limit", detail: `${urls.length} URLs, the sitemap protocol allows 50000 per file` });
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
    broken,
    redirects,
    duplicates,
    problems,
  };
}
