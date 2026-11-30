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
