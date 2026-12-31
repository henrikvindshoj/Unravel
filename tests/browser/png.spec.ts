import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";

for (const theme of ["dark", "light"]) {
  test.describe("PNG in " + theme + " mode", () => {
    test.use({
      deviceScaleFactor: theme === "dark" ? 1 : 2,
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    test("downloads all cards and curved links without changing camera or layout", async ({
      page,
      context,
    }) => {
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      async function menu(name: string) {
        await button("Unravel workspace menu").click();
        await page.getByRole("menuitem", { name, exact: true }).click();
      }
      async function snapshot() {
        await menu("Save workspace");
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          button("Download .unravel").click(),
        ]);
        return JSON.parse(await readFile(await download.path(), "utf8"));
      }
      async function decodePreview() {
        const preview = page.getByAltText("Full graph preview");
        await preview.evaluate(async (img: HTMLImageElement) => img.decode());
      }
      async function image() {
        await decodePreview();
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.getByText("Download PNG", { exact: true }).click(),
        ]);
        expect(download.suggestedFilename().replaceAll("_", " ")).toBe(
          "Parallel transfers.png",
        );
        const bytes = await readFile(await download.path());
        expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        return bytes;
      }
      await page.goto("/?banking&theme=" + theme);
      await button("Parallel transfers").click();
      await expect(page.getByRole("status")).toHaveText(
        "2 entities · 4 connections",
      );
      await button("Pause physics").click();
      await context.setOffline(true);
      await menu("Export PNG");
      const original = await image();
      await button("Zoom in").click();
      await page.mouse.move(110, 340);
      await page.mouse.down();
      await page.mouse.move(1000, 490, { steps: 5 });
      await page.mouse.up();
      const before = await snapshot();
      expect(Math.abs(before.viewport.x)).toBeGreaterThan(400);
      await menu("Export PNG");
      const png = await image();
      expect(png.equals(original)).toBe(true);
      expect(await snapshot()).toEqual({
        ...before,
        savedAt: expect.any(String),
      });
      const width = png.readUInt32BE(16),
        height = png.readUInt32BE(20);
      await menu("Export PNG");
      await decodePreview();
      await expect(
        page.getByText(width + " × " + height + " px"),
      ).toBeVisible();
      await page.getByLabel("Resolution").selectOption("1");
      await decodePreview();
      await expect(
        page.getByText(width / 2 + " × " + height / 2 + " px"),
      ).toBeVisible();
      const small = await image();
      expect(small.readUInt32BE(16)).toBe(width / 2);
      expect(small.readUInt32BE(20)).toBe(height / 2);
      // Decode the actual download. Ignore shadows and look for the loop label above
      // the cards, the lower arc, both card interiors and clear margins on all sides.
      const metrics = await page.evaluate(async (data) => {
        const img = new Image();
        img.src = "data:image/png;base64," + data;
        await img.decode();
        const canvas = document.createElement("canvas");
        const w = (canvas.width = img.width),
          h = (canvas.height = img.height);
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, w, h).data;
        let left = w,
          right = 0,
          top = h,
          bottom = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            Math.max(
              ...[0, 1, 2].map((c) => Math.abs(pixels[i + c]! - pixels[c]!)),
            ) < 32
          )
            continue;
          const x = (i / 4) % w,
            y = Math.floor(i / 4 / w);
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
        return {
          background: Array.from(pixels.slice(0, 4)),
          margins: [left, w - right - 1, top, h - bottom - 1],
        };
      }, small.toString("base64"));
      expect(metrics.background).toEqual(
        theme === "dark" ? [16, 19, 23, 255] : [244, 247, 249, 255],
      );
      for (const margin of metrics.margins) {
        expect(margin).toBeGreaterThan(32);
        expect(margin).toBeLessThan(62);
      }
    });
  });
}

test("configured workspaces explain empty exports without downloading", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Load configuration").click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("configurations/banking.json");
  await button("Start empty workspace").click();
  await button("Export PNG").focus();
  await button("Export PNG").press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Add a record");
  await expect(page.getByText("Download PNG")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button("Export PNG")).toBeFocused();
});
