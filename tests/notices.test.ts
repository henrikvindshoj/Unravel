import { resolve } from "node:path";
import { expect, it } from "vitest";
import { checkNotices, runtimeNotices } from "../tools/notices.ts";

it("reviews the installed runtime trees independently of previous build outputs", () => {
  const engine = runtimeNotices(resolve("packages/engine"));
  const web = runtimeNotices(resolve("apps/web"));
  expect(engine.size).toBe(9);
  expect(web.size).toBe(13);
  expect([...web.keys()]).toContainEqual(
    expect.stringMatching(/^three - .* \(MIT\)$/),
  );
  for (const [name, text] of engine) expect(web.get(name)).toBe(text);
  expect([...web.keys()]).toContainEqual(
    expect.stringMatching(/^fast-uri - .* \(BSD-3-Clause\)$/),
  );
});

it("requires the full notice for each exact package version once", () => {
  const packages = new Map([
    ["one - 1 (MIT)", "first notice"],
    ["two - 2 (MIT)", "second notice"],
  ]);
  const first = "## one - 1 (MIT)\n\nfirst notice\n";
  const second = "## two - 2 (MIT)\n\nsecond notice\n";
  checkNotices(second + first, packages);
  for (const invalid of [
    first,
    first + first + second,
    first + second.slice(0, -3),
    first + second.replace("2", "3"),
    first + second + "## unknown\ntext",
  ]) {
    expect(() => checkNotices(invalid, packages)).toThrow();
  }
});
