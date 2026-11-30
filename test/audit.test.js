import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { audit } from "../src/audit.js";
import { startServer } from "./server.js";

let server;

before(async () => {
  server = await startServer();
});

after(async () => {
  await server.close();
});

test("follows a sitemap index and checks every URL", async () => {
  const result = await audit(`${server.url}/sitemap.xml`);
  assert.equal(result.files.length, 3);
  assert.ok(result.urlCount >= 7);
  assert.ok(result.broken.some((entry) => entry.url.endsWith("/gone") && entry.status === 404));
  assert.ok(result.redirects.some((entry) => entry.url.endsWith("/old") && entry.redirect.endsWith("/new")));
  assert.ok(result.duplicates.some((entry) => entry.loc.endsWith("/about") && entry.count === 2));
  assert.ok(result.problems.some((problem) => problem.kind === "invalid lastmod"));
});

test("reads robots.txt and reports what it blocks", async () => {
  const result = await audit(`${server.url}/sitemap.xml`);
  assert.equal(result.robots.found, true);
  assert.equal(result.robots.sitemaps.length, 2);
  assert.ok(result.robots.disallowed.some((url) => url.endsWith("/gone")));
  assert.ok(!result.robots.disallowed.some((url) => url.endsWith("/news/open")));
  assert.ok(result.problems.some((problem) => problem.kind === "robots sitemap"));
  assert.ok(result.problems.some((problem) => problem.kind === "disallowed URL"));
});

test("--no-robots skips the robots.txt request", async () => {
  const result = await audit(`${server.url}/sitemap.xml`, { robots: false, check: false });
  assert.equal(result.robots.found, false);
  assert.ok(!result.problems.some((problem) => problem.kind.startsWith("robots")));
});

test("--max-urls truncates the check without claiming an oversized sitemap", async () => {
  const result = await audit(`${server.url}/sitemap.xml`, { maxUrls: 2 });
  assert.equal(result.checked, 2);
  assert.equal(result.truncated, true);
  assert.ok(!result.problems.some((problem) => problem.kind === "over URL limit"));
});

test("--no-check skips the URL requests", async () => {
  const result = await audit(`${server.url}/sitemap.xml`, { check: false });
  assert.equal(result.checked, 0);
  assert.ok(result.urlCount > 0);
});

test("audits a local sitemap file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sitemap-"));
  const file = path.join(dir, "sitemap.xml");
  fs.writeFileSync(
    file,
    `<?xml version="1.0"?><urlset><url><loc>https://example.com/a</loc></url><url><loc>https://example.com/a</loc></url></urlset>`
  );
  const result = await audit(file, { check: false });
  assert.equal(result.files.length, 1);
  assert.equal(result.duplicates.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a missing sitemap is reported, not thrown", async () => {
  const result = await audit(`${server.url}/nothing-here.xml`);
  assert.equal(result.files.length, 1);
  assert.match(result.files[0].error, /HTTP 404/);
});
