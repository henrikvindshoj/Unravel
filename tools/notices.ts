import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const read = (file: string) =>
  readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const reviewed = new Map([
  ...[
    "ajv",
    "fast-deep-equal",
    "json-schema-traverse",
    "require-from-string",
    "react",
    "react-dom",
    "scheduler",
    "three",
  ].map((name) => [name, "MIT"] as const),
  ...["d3-dispatch", "d3-force", "d3-quadtree", "d3-timer"].map(
    (name) => [name, "ISC"] as const,
  ),
  ["fast-uri", "BSD-3-Clause"],
]);

// Resolve from each importer so transitive packages and versions match the
// frozen installation, including pnpm's nested dependency paths.
export function runtimeNotices(root: string) {
  const visited = new Set<string>();
  const notices = new Map<string, string>();
  function visit(dir: string) {
    if (visited.has(dir)) return;
    visited.add(dir);
    const manifest = join(dir, "package.json");
    const { name, version, license, dependencies } = JSON.parse(read(manifest));
    if (dir !== root && name !== "@unravel/engine") {
      if (!reviewed.has(name) || reviewed.get(name) !== license)
        throw Error("Review runtime license for " + name);
      const file = readdirSync(dir).find((f) =>
        /^license(\.md|\.txt)?$/i.test(f),
      );
      if (!file) throw Error("Missing license for " + name);
      const text = read(join(dir, file)).trim();
      if (!text) throw Error("Empty license for " + name);
      notices.set(name + " - " + version + " (" + license + ")", text);
    }
    for (const dep of Object.keys(dependencies ?? {})) {
      let path = dirname(createRequire(manifest).resolve(dep));
      while (
        !existsSync(join(path, "package.json")) ||
        JSON.parse(read(join(path, "package.json"))).name !== dep
      ) {
        if (path === dirname(path)) throw Error("Missing manifest for " + dep);
        path = dirname(path);
      }
      visit(path);
    }
  }
  visit(root);
  return notices;
}

export function checkNotices(report: string, expected: Map<string, string>) {
  const remaining = new Map(expected);
  for (const section of report.split(/^## /m).slice(1)) {
    const end = section.indexOf("\n");
    const heading = section.slice(0, end);
    if (remaining.get(heading) !== section.slice(end + 1).trim())
      throw Error("Unexpected or incomplete license notice for " + heading);
    remaining.delete(heading);
  }
  if (remaining.size)
    throw Error("Missing notices for " + [...remaining.keys()].join(", "));
}

export function browserNotices(root: string) {
  const expected = runtimeNotices(root);
  // Ajv's standalone Node generator is outside the browser bundle.
  for (const heading of expected.keys())
    if (heading.startsWith("require-from-string - ")) expected.delete(heading);
  return expected;
}

function ship(root: string) {
  const out = join(root, "dist");
  const repo = resolve(root, "../..");
  const prototype = read(join(repo, "prototypes/unravel-v1.html"));
  const icons = prototype.match(/<!-- (Lucide icons[\s\S]*?)-->/)?.[1]?.trim();
  if (!icons?.includes("Cole Bemis") || !icons.includes("ISC License"))
    throw Error("Missing icon notices");
  const web = root === join(repo, "apps/web");
  const expected = web ? browserNotices(root) : runtimeNotices(root);
  const report = join(out, "third-party-licenses.md");
  if (web) {
    const archive = readdirSync(join(out, "assets")).find((f) =>
      /^unravel-v1-.*\.html$/.test(f),
    );
    if (!archive || read(join(out, "assets", archive)) !== prototype)
      throw Error("Archived prototype or its notices changed");
  } else {
    const entries = [...expected]
      .sort()
      .map(([name, text]) => "## " + name + "\n\n" + text);
    writeFileSync(
      report,
      "# External runtime dependencies\n\n" + entries.join("\n\n") + "\n",
    );
  }
  checkNotices(read(report), expected);
  writeFileSync(join(out, "LICENSE.txt"), read(join(repo, "LICENSE")));
  writeFileSync(join(out, "icon-licenses.txt"), icons + "\n");
  console.log(
    "Verified " +
      expected.size +
      " dependency notices and shipped project and icon licenses.",
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) ship(process.cwd());
