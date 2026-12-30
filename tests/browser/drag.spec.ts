import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move(0, 0);
}

// Measure the left and top of each selected outline in canvas pixels.
async function outlines(page: Page) {
  return page.locator("canvas").evaluate((node: HTMLCanvasElement) => {
    const pixels = node
      .getContext("2d")!
      .getImageData(0, 0, node.width, node.height).data;
    const scale = node.width / node.clientWidth;
    const bounds = [
      [Infinity, Infinity],
      [Infinity, Infinity],
    ];
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] !== 105 || pixels[i + 1] !== 224 || pixels[i + 2] !== 195)
        continue;
      const x = ((i / 4) % node.width) / scale,
        y = Math.floor(i / 4 / node.width) / scale;
      // The centre device icon uses the same teal.
      if (x > 500 && x < 795) continue;
      const point = bounds[Number(x > node.clientWidth / 2)]!;
      point[0] = Math.min(point[0]!, x);
      point[1] = Math.min(point[1]!, y);
    }
    return bounds;
  });
}

test("group drag preserves offsets at zoom and restores mixed pins with one undo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Reset zoom to 100%").click();
  await drag(page, 270, 400, 35, 10);
  await expect(button("Unpin 1")).toBeVisible();
  await button("Zoom out").click();
  await page.keyboard.down("Shift");
  await page.mouse.click(945, 400);
  await page.keyboard.up("Shift");
  await page.mouse.move(0, 0);
  await expect(button("Clear selection, 2 selected")).toBeVisible();
  await expect
    .poll(async () => (await outlines(page)).flat().every(Number.isFinite))
    .toBe(true);
  const before = await outlines(page);
  await drag(page, 365, 410, 40, 36);
  await expect(button("Unpin 2")).toBeVisible();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  const moved = before.map(([x, y]) => [x! + 40, y! + 36]);
  await expect.poll(() => outlines(page)).toEqual(moved);
  await button("Undo").click();
  await expect(button("Unpin 1")).toBeVisible();
  await expect.poll(() => outlines(page)).toEqual(before);
  await button("Redo").click();
  await expect.poll(() => outlines(page)).toEqual(moved);
  await button("Unpin 2").click();
  await expect(page.getByRole("button", { name: /Unpin/ })).toHaveCount(0);
  await button("Undo").click();
  await expect(button("Unpin 2")).toBeVisible();
  await expect.poll(() => outlines(page)).toEqual(moved);
});

test("cancelled pointer drag leaves the graph and its history unchanged", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const canvas = page.locator("canvas");
  await canvas.evaluate((node) =>
    node.addEventListener("pointermove", (e) => {
      if (e instanceof PointerEvent && node.hasPointerCapture(e.pointerId))
        node.releasePointerCapture(e.pointerId);
    }),
  );
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.mouse.move(770, 360, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /Unpin/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 3 entities",
  );
});

test("layout replay retains a manually pinned device", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?banking");
  const replay = page.getByRole("button", { name: "Replay layout" });
  await expect(replay).toBeEnabled({ timeout: 15000 });
  await drag(page, 640, 400, 0, 145);
  await expect(replay).toBeEnabled({ timeout: 15000 });
  await replay.click();
  await expect(replay).toBeEnabled({ timeout: 15000 });
  await page.mouse.click(640, 545);
  await expect(page.getByRole("complementary")).toContainText("MacBook Pro");
  await expect(page.getByText("Unpin 1")).toBeVisible();
});
