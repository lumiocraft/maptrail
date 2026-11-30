export function renderReport(result) {
  const lines = [];
  lines.push("sitemap-audit 0.1.0");
  lines.push(`source   ${result.source}`);
  const fileWord = result.files.length === 1 ? "file" : "files";
  const checkedNote = result.truncated ? `${result.checked} of ${result.urlCount} checked (--max-urls)` : `${result.checked} checked`;
  lines.push(`files    ${result.files.length} ${fileWord} · ${result.urlCount} URLs · ${checkedNote}`);
  lines.push("");

  if (result.robots) {
    const robots = result.robots;
    if (robots.found) {
      const declared = robots.sitemaps.length ? `${robots.sitemaps.length} sitemap${robots.sitemaps.length === 1 ? "" : "s"} declared` : "no sitemaps declared";
      const blocked = robots.disallowed.length ? `${robots.disallowed.length} blocked URL${robots.disallowed.length === 1 ? "" : "s"}` : "nothing blocked";
      lines.push(`robots   found · ${declared} · ${blocked}`);
    } else {
      lines.push("robots   not found");
    }
    lines.push("");
  }

  const counts = new Map();
  for (const entry of result.broken) {
    const key = entry.status ? String(entry.status) : "ERR";
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const entry of result.redirects) {
    const key = String(entry.status);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const ok = result.checked - result.broken.length - result.redirects.length;
  if (result.checked) {
    const parts = [`200: ${ok}`];
    for (const [status, count] of [...counts.entries()].sort()) parts.push(`${status}: ${count}`);
    lines.push(`status   ${parts.join(" · ")}`);
    lines.push("");
  }

  if (result.problems.length) {
    lines.push(`problems (${result.problems.length})`);
    for (const problem of result.problems) {
      lines.push(`  ${problem.kind.padEnd(18)} ${problem.detail}`);
    }
    lines.push("");
  }

  if (result.duplicates.length) {
    lines.push(`duplicates (${result.duplicates.length})`);
    for (const duplicate of result.duplicates) {
      lines.push(`  ${duplicate.loc} listed ${duplicate.count} times`);
    }
    lines.push("");
  }

  if (result.broken.length) {
    lines.push(`broken (${result.broken.length})`);
    for (const entry of result.broken) {
      const status = entry.status ? String(entry.status) : "ERR";
      lines.push(`  ${status.padEnd(4)} ${entry.url}${entry.error ? ` (${entry.error})` : ""}`);
    }
    lines.push("");
  }

  if (result.redirects.length) {
    lines.push(`redirects (${result.redirects.length})`);
    for (const entry of result.redirects) {
      lines.push(`  ${String(entry.status).padEnd(4)} ${entry.url} -> ${entry.redirect}`);
    }
    lines.push("");
  }

  if (!result.problems.length && !result.broken.length && !result.redirects.length && !result.duplicates.length) {
    lines.push("No problems found.");
  } else {
    const parts = [];
    if (result.broken.length) parts.push(`${result.broken.length} broken`);
    if (result.redirects.length) parts.push(`${result.redirects.length} redirect${result.redirects.length === 1 ? "" : "s"}`);
    if (result.duplicates.length) parts.push(`${result.duplicates.length} duplicate${result.duplicates.length === 1 ? "" : "s"}`);
    if (result.problems.length) parts.push(`${result.problems.length} metadata problem${result.problems.length === 1 ? "" : "s"}`);
    lines.push(`Found ${parts.join(", ")}.`);
  }
  return lines.join("\n");
}
