import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures";
import {
  checkNotices,
  runtimeNotices,
  browserNotices,
} from "../../tools/notices.ts";
import { resolve } from "node:path";

test("production server ships the reviewed license files with the static assets", async ({
  request,
}) => {
  const license = await readFile("LICENSE", "utf8");
  const icons = await readFile("apps/web/dist/icon-licenses.txt", "utf8");
  expect(icons).toContain("Lucide Icons and Contributors");
  expect(icons).toContain("Cole Bemis");
  for (const [file, text] of [
    ["LICENSE.txt", license],
    ["icon-licenses.txt", icons],
  ] as const) {
    const response = await request.get("/" + file);
    expect(response.ok()).toBe(true);
    expect((await response.text()).replaceAll("\r\n", "\n")).toBe(
      text.replaceAll("\r\n", "\n"),
    );
  }
  const report = await request.get("/third-party-licenses.md");
  expect(report.ok()).toBe(true);
  checkNotices(
    (await report.text()).replaceAll("\r\n", "\n"),
    browserNotices(resolve("apps/web")),
  );
  const engine = resolve("packages/engine");
  checkNotices(
    await readFile(engine + "/dist/third-party-licenses.md", "utf8"),
    runtimeNotices(engine),
  );
});
