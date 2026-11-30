import assert from "node:assert/strict";
import { test } from "node:test";

import { isDisallowed, originOf, parseRobots } from "../src/robots.js";

test("parses sitemap and rule lines, ignores comments and blanks", () => {
  const parsed = parseRobots(
    ["# hello", "User-agent: *", "Disallow: /private", "Allow: /private/ok", "Sitemap: https://a.test/s.xml", ""].join("\n")
  );
  assert.deepEqual(parsed.sitemaps, ["https://a.test/s.xml"]);
  assert.deepEqual(parsed.rules, [
    { type: "disallow", path: "/private" },
    { type: "allow", path: "/private/ok" },
  ]);
});

test("an empty Disallow does not block anything", () => {
  const parsed = parseRobots("User-agent: *\nDisallow:\n");
  assert.deepEqual(parsed.rules, []);
  assert.equal(isDisallowed("https://a.test/anything", parsed.rules), false);
});

test("longest matching rule wins and Allow breaks a tie", () => {
  const rules = [
    { type: "disallow", path: "/blog" },
    { type: "allow", path: "/blog/public" },
  ];
  assert.equal(isDisallowed("https://a.test/blog/secret", rules), true);
  assert.equal(isDisallowed("https://a.test/blog/public/post", rules), false);
  const tie = [
    { type: "disallow", path: "/same" },
    { type: "allow", path: "/same" },
  ];
  assert.equal(isDisallowed("https://a.test/same", tie), false);
});

test("wildcards act as prefixes and the query string is matched", () => {
  const rules = [{ type: "disallow", path: "/*.pdf" }];
  assert.equal(isDisallowed("https://a.test/docs/report.pdf", rules), true);
  assert.equal(isDisallowed("https://a.test/docs/report.html", rules), false);
  const search = [{ type: "disallow", path: "/search?" }];
  assert.equal(isDisallowed("https://a.test/search?q=1", search), true);
});

test("an unparsable URL is never reported as blocked", () => {
  assert.equal(isDisallowed("not a url", [{ type: "disallow", path: "/" }]), false);
  assert.equal(originOf("not a url"), "");
  assert.equal(originOf("https://a.test/deep/path"), "https://a.test");
});
