import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { startServer } from "./server.js";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const binary = path.join(here, "..", "bin", "sitemap-audit.js");

let server;

before(async () => {
  server = await startServer();
});

after(async () => {
  await server.close();
});

async function run(args) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [binary, "--timeout", "3000", ...args]);
    return { status: 0, stdout, stderr };
  } catch (error) {
    return { status: error.code ?? 1, stdout: error.stdout || "", stderr: error.stderr || "" };
  }
}

test("--json prints the audit result", async () => {
  const result = await run([`${server.url}/sitemap.xml`, "--json"]);
  const parsed = JSON.parse(result.stdout);
  assert.ok(parsed.urlCount > 0);
  assert.ok(parsed.broken.length > 0);
});

test("--fail-on broken exits 1", async () => {
  const result = await run([`${server.url}/sitemap.xml`, "--fail-on", "broken"]);
  assert.equal(result.status, 1);
});

test("--fail-on any exits 1 on metadata problems", async () => {
  const result = await run([`${server.url}/sitemap.xml`, "--fail-on", "any"]);
  assert.equal(result.status, 1);
});

test("a missing sitemap exits 2", async () => {
  const result = await run([`${server.url}/nothing-here.xml`]);
  assert.equal(result.status, 2);
});

test("a bad argument exits 2", async () => {
  const result = await run(["--nope"]);
  assert.equal(result.status, 2);
});
