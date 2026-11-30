import { audit } from "./audit.js";
import { renderReport } from "./report.js";

const VERSION = "0.1.0";

const HELP = `sitemap-audit ${VERSION}

One-command site health check: sitemap.xml, robots.txt and broken links in one report.

Usage
  sitemap-audit <url or file> [options]

Options
  --json              print the result as JSON
  --max-urls <n>      check at most n URLs (default 50000)
  --concurrency <n>   parallel requests when checking URLs (default 6)
  --timeout <ms>      per request timeout (default 15000)
  --no-check          only validate the sitemap, do not request each URL
  --no-robots         skip the robots.txt request
  --fail-on <level>   broken or any: exit 1 when that is found
  --version           print the version
  --help              print this text

Sitemap index files are followed and their child sitemaps merged. When the
source is a URL, robots.txt is read too: sitemaps it declares but the audit
never saw, and sitemap URLs its rules block, are both reported.

Exit codes
  0 no findings, 1 findings that match --fail-on, 2 the sitemap could not be read
`;

function parseArgs(argv) {
  const options = { source: "", json: false, failOn: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      index += 1;
      return argv[index];
    };
    if (arg === "--json") options.json = true;
    else if (arg === "--no-check") options.check = false;
    else if (arg === "--no-robots") options.robots = false;
    else if (arg === "--max-urls") options.maxUrls = Number(next());
    else if (arg === "--concurrency") options.concurrency = Number(next());
    else if (arg === "--timeout") options.timeoutMs = Number(next());
    else if (arg === "--fail-on") options.failOn = next();
    else if (arg === "--version") options.version = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else if (!options.source) options.source = arg;
    else throw new Error(`unexpected argument ${arg}`);
  }
  return options;
}

function shouldFail(result, failOn) {
  if (failOn === "broken") return result.broken.length > 0;
  if (failOn === "any") {
    return result.broken.length > 0 || result.redirects.length > 0 || result.duplicates.length > 0 || result.problems.length > 0;
  }
  return false;
}

export async function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (!options.source) {
    process.stderr.write("sitemap-audit: give a sitemap URL or file\n");
    return 2;
  }
  if (options.failOn && !["broken", "any"].includes(options.failOn)) {
    process.stderr.write("sitemap-audit: --fail-on takes broken or any\n");
    return 2;
  }

  const source = options.source;
  let result;
  try {
    result = await audit(source, options);
  } catch (error) {
    process.stderr.write(`sitemap-audit: ${error.message}\n`);
    return 2;
  }

  if (!result.files.length || result.files.every((file) => file.error)) {
    if (options.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write(`${renderReport(result)}\n`);
    }
    return 2;
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderReport(result)}\n`);
  }

  return shouldFail(result, options.failOn) ? 1 : 0;
}
