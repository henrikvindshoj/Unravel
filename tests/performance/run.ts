import { summarize } from "./summary.ts";
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { cpus, platform, arch, release, totalmem } from "node:os";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import type {} from "./interactive.ts";

const directory = new URL("./dist/", import.meta.url);
const seed = 42,
  trials = 5,
  viewport = { width: 1440, height: 900 },
  deviceScaleFactor = 1;
const revision = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const browser = await chromium.launch({
  args: ["--enable-precise-memory-info"],
});
const results = [];
try {
  for (const scale of ["mvp", "exploratory"] as const) {
    const samples = [];
    for (let i = 0; i <= trials; i++) {
      const page = await browser.newPage({ viewport, deviceScaleFactor });
      await page.route("**/*", (route) => {
        const { pathname, origin } = new URL(route.request().url());
        if (
          origin !== "https://benchmark.test" ||
          !/^\/(index\.html|assets\/[\w-]+\.js)$/.test(pathname)
        )
          return route.abort();
        return route.fulfill({
          path: fileURLToPath(new URL(pathname.slice(1), directory)),
        });
      });
      page.on("pageerror", console.error);
      await page.goto("https://benchmark.test/index.html");
      const row = await page.evaluate(([size, s]) => window.measure(size, s), [
        scale,
        seed,
      ] as const);
      await page.close();
      console.error(scale, i, "settled in", row.settleMs, "ms");
      if (i) samples.push(row);
    }
    const summary = summarize(samples);
    console.log(scale, summary);
    results.push({ scale, summary, samples });
  }
  const report = {
    revision,
    browser: "Chromium " + browser.version(),
    platform: platform(),
    release: release(),
    arch: arch(),
    cpu: cpus()[0]?.model,
    ramBytes: totalmem(),
    viewport,
    deviceScaleFactor,
    seed,
    warmups: 1,
    trials,
    results,
  };
  writeFileSync(
    fileURLToPath(new URL("./report.json", directory)),
    JSON.stringify(report, null, 2) + "\n",
  );
} finally {
  await browser.close();
}
