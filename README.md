# sitemap-audit

Check a `sitemap.xml`: broken URLs, redirects, duplicates, invalid dates and size limits.

A sitemap is a promise to search engines about which pages exist and when they changed. It breaks quietly: an entry that 404s, a URL listed twice, a `lastmod` of `2026-13-01`, a URL that redirects somewhere else, a file that grew past the protocol limit.

```console
$ sitemap-audit https://example.com/sitemap.xml
sitemap-audit 0.1.0
source   https://example.com/sitemap.xml
files    3 files · 7 URLs · 7 checked

status   200: 5 · 301: 1 · 404: 1

problems (3)
  invalid lastmod    https://example.com/bad-date has lastmod "2026-13-01"
  invalid priority   https://example.com/bad-date has priority "1.5"
  invalid loc        not a url is not an absolute URL

duplicates (1)
  https://example.com/about listed 2 times

broken (1)
  404  https://example.com/gone

redirects (1)
  301  https://example.com/old -> https://example.com/new

Found 1 broken, 1 redirect, 1 duplicate, 3 metadata problems.
```

## Install

```console
$ npm install --global sitemap-audit
```

or without installing:

```console
$ npx sitemap-audit https://example.com/sitemap.xml
```

Node 18 or newer. No dependencies.

## Usage

```console
sitemap-audit <url or file> [--json] [--max-urls 50000] [--concurrency 6]
                             [--timeout 15000] [--no-check] [--fail-on broken|any]
```

| Flag | What it does |
| --- | --- |
| `--json` | Print every sitemap file, URL result, duplicate and problem as JSON. |
| `--max-urls` | Check at most this many URLs (default 50000, the protocol limit per file). |
| `--concurrency` | Parallel requests when checking URLs (default 6). |
| `--timeout` | Per-request timeout in milliseconds (default 15000). |
| `--no-check` | Validate the XML only, do not request each URL. |
| `--fail-on` | `broken` or `any`: exit 1 when that is found. |

Exit codes: `0` no findings, `1` findings that match `--fail-on`, `2` the sitemap could not be read.

A local file works too, which is what you want in a build step before deploying:

```console
$ sitemap-audit public/sitemap.xml --no-check --fail-on any
```

### Sitemap index files

A `<sitemapindex>` is followed: each child sitemap is fetched and merged, up to 20 files. Every finding keeps the file it came from in the JSON output.

### CI

```yaml
- name: Check the sitemap
  run: npx sitemap-audit public/sitemap.xml --no-check --fail-on any
```

`--no-check` is the right gate for a build: it catches duplicates, invalid dates, invalid priorities, relative URLs, foreign origins and size limits without needing the deployed site. Run it again after deploy without `--no-check` to catch 404s and redirects.

## What it checks

- **URLs**: status code, network errors and redirects for every entry (skip with `--no-check`).
- **Duplicates**: the same `<loc>` listed more than once in a file.
- **Dates**: `lastmod` must be a W3C datetime with real month, day, hour and minute ranges.
- **Priorities**: `priority` must be between `0.0` and `1.0`.
- **Locations**: every `<loc>` must be an absolute URL, and by default on the same origin as the sitemap.
- **Limits**: 50 MB and 50,000 URLs per file, the sitemap protocol limits.

## Limits

- XML is read with regular expressions scoped to `<url>` and `<sitemap>` blocks. It handles CDATA and the five XML entities, and it is not a general XML parser. A sitemap with namespaced extensions (`<image:image>`, `<video:video>`) parses fine for `<loc>`, but those extensions are not validated.
- Compressed sitemaps (`.xml.gz`) are not read.
- Only `<loc>` entries are requested. Alternate hreflang links inside an entry are not checked.
- `robots.txt` is not read and `Sitemap:` directives there are not discovered.
- Requests are plain `GET` with a fixed user agent, one per URL, no caching.

## Tests

```console
$ npm test
```

13 tests on the Node built-in test runner against a local HTTP server: urlset and sitemap index parsing, CDATA and entities, duplicates, date and priority validation, relative and foreign URLs, broken and redirecting entries, local file mode and the CLI exit codes.

## License

MIT. See [LICENSE](LICENSE).
