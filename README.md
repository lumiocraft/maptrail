# maptrail

One command, one report: is your `sitemap.xml` telling the truth, does `robots.txt` agree with it, and do the URLs in it still exist?

A sitemap is a promise to search engines about which pages exist and when they changed. It breaks quietly: an entry that 404s, a URL listed twice, a `lastmod` of `2026-13-01`, a URL that redirects somewhere else, a sitemap declared in `robots.txt` that nobody maintains, or a page the sitemap advertises that `robots.txt` forbids. Each of those is a different tool today. This is one.

Real run against a production sitemap:

**1. The input**: a sitemap with a bad date, a duplicate, a 404 and a URL robots.txt forbids

![sitemap.xml with four problems](docs/step1-sitemap.png)

**2. Audit**

![maptrail report listing every problem](docs/step2-run.png)

**3. Fail the build**

![exit code 1 with --fail-on broken](docs/step3-ci.png)

Below: a real run against a production sitemap.

![maptrail checking nodejs.org: 1679 URLs in the sitemap, robots.txt found, 9 metadata problems, 1 broken link](docs/terminal.png)

The screenshot is a real run capped at 120 URLs to keep it readable; the console block below is the same audit over all 1679.


```console
$ maptrail https://nodejs.org/sitemap.xml
maptrail 0.1.0
source   https://nodejs.org/sitemap.xml
files    1 file · 1679 URLs · 1679 checked

robots   found · 2 sitemaps declared · nothing blocked

status   200: 842 · 301: 8 · 404: 829

problems (9)
  other origin       https://terms-of-use.openjsf.org/ is not on https://nodejs.org
  other origin       https://privacy-policy.openjsf.org/ is not on https://nodejs.org
  ...
  robots sitemap     https://nodejs.org/learn/sitemap.xml is declared in robots.txt but was not audited

broken (829)
  404  https://nodejs.org/en/blog/release/v92.0
  404  https://nodejs.org/en/blog/release/v94.0
  ...

redirects (8)
  301  https://ai-coding-assistants-policy.openjsf.org/ -> https://openjsf.cdn.prismic.io/openjsf/...pdf
  ...

Found 829 broken, 8 redirects, 9 metadata problems.
```

1679 URLs checked in 33 seconds at the default concurrency. The 829 broken entries are real: `/en/blog/release/v92.0` and friends were removed but stayed in the sitemap.

## Start here

1. Install it:

   ```sh
   npm install --global github:lumiocraft/maptrail
   ```

2. Check a site's sitemap:

   ```sh
   maptrail https://example.com/sitemap.xml
   ```

3. It reports broken entries, duplicates, bad dates, redirects and anything `robots.txt` forbids. Pass the site root instead of the sitemap URL and it finds the sitemap itself.

## Install

```console
$ npm install --global github:lumiocraft/maptrail
```

or without installing:

```console
$ npx github:lumiocraft/maptrail https://example.com/sitemap.xml
```

Node 18 or newer. No dependencies.

## Usage

```console
maptrail <url or file> [--json] [--max-urls 50000] [--concurrency 6]
                             [--timeout 15000] [--no-check] [--no-robots]
                             [--fail-on broken|any]
```

| Flag | What it does |
| --- | --- |
| `--json` | Print every sitemap file, URL result, duplicate, problem and the robots summary as JSON. |
| `--max-urls` | Check at most this many URLs (default 50000, the protocol limit per file). The report says how many of how many were checked. |
| `--concurrency` | Parallel requests when checking URLs (default 6). |
| `--timeout` | Per-request timeout in milliseconds (default 15000). |
| `--no-check` | Validate the XML only, do not request each URL. |
| `--no-robots` | Do not read `robots.txt` (implied for a local file source). |
| `--fail-on` | `broken` or `any`: exit 1 when that is found. |

Exit codes: `0` no findings, `1` findings that match `--fail-on`, `2` the sitemap could not be read.

A local file works too, which is what you want in a build step before deploying:

```console
$ maptrail public/sitemap.xml --no-check --fail-on any
```

### robots.txt

When the source is a URL, the audit also reads `<origin>/robots.txt` and compares it with the sitemap in both directions:

- **`Sitemap:` lines that were not audited.** A sitemap declared in `robots.txt` but absent from the index you passed in is invisible to crawlers that read `robots.txt` instead of guessing, and invisible to this audit too. It gets reported.
- **Sitemap URLs that `robots.txt` blocks.** A page you advertise and then forbid is a wasted crawl and a confused search console. Each blocked URL is listed, with the count in the summary line.
- **No `robots.txt` at all.** Reported as missing rather than silently skipped.

### Sitemap index files

A `<sitemapindex>` is followed: each child sitemap is fetched and merged, up to 20 files. Every finding keeps the file it came from in the JSON output.

### CI

```yaml
- name: Check the sitemap
  run: npx github:lumiocraft/maptrail public/sitemap.xml --no-check --fail-on any
```

`--no-check` is the right gate for a build: it catches duplicates, invalid dates, invalid priorities, relative URLs, foreign origins and size limits without needing the deployed site. Run it again after deploy without `--no-check` to catch 404s and redirects.

## What it checks

- **URLs**: status code, network errors and redirects for every entry (skip with `--no-check`).
- **robots.txt**: declared sitemaps, and whether its rules block anything the sitemap advertises.
- **Duplicates**: the same `<loc>` listed more than once in a file.
- **Dates**: `lastmod` must be a W3C datetime with real month, day, hour and minute ranges.
- **Priorities**: `priority` must be between `0.0` and `1.0`.
- **Locations**: every `<loc>` must be an absolute URL, and by default on the same origin as the sitemap.
- **Limits**: 50 MB and 50,000 URLs per file, the sitemap protocol limits.

## Limits

- XML is read with regular expressions scoped to `<url>` and `<sitemap>` blocks. It handles CDATA and the five XML entities, and it is not a general XML parser. A sitemap with namespaced extensions (`<image:image>`, `<video:video>`) parses fine for `<loc>`, but those extensions are not validated.
- `robots.txt` rules are applied as if every group targets this crawler: `User-agent` sections are not matched separately, and `Crawl-delay` and `Request-rate` are ignored. `*` in a path matches any run of characters, and the longest matching rule wins with `Allow` breaking ties. That is enough to find blocked sitemap URLs, not to replace a crawler's rule engine.
- Compressed sitemaps (`.xml.gz`) are not read.
- Only `<loc>` entries are requested. Alternate hreflang links inside an entry are not checked.
- Requests are plain `GET` with a fixed user agent, one per URL, no caching. A 429 or 503 is reported as that status; nothing is retried.

## Tests

```console
$ npm test
```

21 tests on the Node built-in test runner against a local HTTP server: urlset and sitemap index parsing, CDATA and entities, duplicates, date and priority validation, relative and foreign URLs, broken and redirecting entries, robots parsing and rule matching, blocked-URL detection, `--max-urls` truncation, local file mode and the CLI exit codes.

## License

MIT. See [LICENSE](LICENSE).

---

Made by Lumiocraft - https://github.com/lumiocraft
