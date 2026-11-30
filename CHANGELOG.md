# Changelog

## 0.1.0 - 2026-11-30

First release.

- Read a sitemap from a URL or a local file, following sitemap index files.
- Check every URL: status code, network errors and redirects.
- Read `robots.txt` and compare it with the sitemap: declared sitemaps that were not audited, sitemap URLs its rules block, and a missing `robots.txt`.
- Report duplicate locations, invalid `lastmod` dates, invalid priorities, relative locations and entries on another origin.
- Report the protocol limits: 50 MB and 50,000 URLs per file.
- `--json`, `--no-check`, `--no-robots` and `--fail-on broken|any`.
- `--max-urls` truncation is reported as "40 of 1679 checked" instead of as an oversized sitemap.
