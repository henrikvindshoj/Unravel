import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 746 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
});

async function pixels(page: Page) {
  await page.mouse.move(0, 0);
  return page.locator("canvas").evaluate(async (node: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return node.toDataURL();
  });
}

test("removing both customers leaves five disconnected cards and restores the entire layout", async ({
  page,
}) => {
  const before = await pixels(page);
  await page.keyboard.down("Shift");
  await page.mouse.click(300, 373);
  await page.mouse.click(980, 373);
  await page.keyboard.up("Shift");
  await page.getByRole("button", { name: "Remove from canvas" }).click();
  await expect(page.getByText("5 entities · 0 connections")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Clear selection/ }),
  ).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 5 entities",
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("7 entities · 6 connections")).toBeVisible();
  expect((await pixels(page)) === before).toBe(true);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.getByText("5 entities · 0 connections")).toBeVisible();
});

test("Delete respects search editing and undo restores parallel transfer IDs and the loop", async ({
  page,
}) => {
  await page.getByText("Parallel transfers").click();
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 2 entities",
  );
  const before = await pixels(page);
  await page.mouse.click(348, 373);
  const search = page.getByRole("searchbox");
  await search.fill("Alice");
  await search.press("End");
  await search.press("Backspace");
  await expect(search).toHaveValue("Alic");
  await expect(page.getByText("2 entities · 4 connections")).toBeVisible();
  await search.press("Escape");
  await page.mouse.click(348, 373);
  await page.keyboard.press("Delete");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.getByText("1 entity · 0 connections")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 2 entities",
  );
  expect((await pixels(page)) === before).toBe(true);
  for (const [x, y, label] of [
    [640, 288, "P420"],
    [640, 458, "P1547"],
    [640, 542, "P672"],
    [348, 198, "Return via Liva Skov"],
  ] as const) {
    await page.mouse.click(x, y);
    await expect(
      page.getByRole("complementary").getByRole("heading"),
    ).toContainText(label);
  }
});

test("undo restores an unpinned manual position and a pin after clearing the paused canvas", async ({
  page,
}) => {
  await page.getByText("Parallel transfers").click();
  await page.getByRole("button", { name: "Pause physics" }).click();
  for (const x of [348, 932]) {
    await page.mouse.move(x, 373);
    await page.mouse.down();
    await page.mouse.move(x, 450, { steps: 4 });
    await page.mouse.up();
    if (x === 348) await page.getByText("Unpin 1").click();
  }
  await page.mouse.click(640, 650);
  const original = await pixels(page);
  await page.keyboard.down("Shift");
  await page.mouse.click(348, 450);
  await page.mouse.click(932, 450);
  await page.keyboard.up("Shift");
  await page.keyboard.press("Backspace");
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Empty connection graph",
  );
  await page.getByText("Undo removal").click();
  await expect(
    page.getByRole("button", { name: "Resume physics" }),
  ).toBeVisible();
  expect((await pixels(page)) === original).toBe(true);
  await page.mouse.click(932, 450);
  await expect(page.getByText("Unpin 1")).toBeVisible();
});
