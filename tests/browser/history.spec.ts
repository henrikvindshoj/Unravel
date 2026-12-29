import { test, expect } from "./fixtures";
test("undo and redo grouped banking additions offline, keeping zoom and search separate", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const undo = button("Undo"),
    redo = button("Redo");
  await expect(redo).toBeDisabled();
  await context.setOffline(true);
  await button("Reset zoom to 100%").click();
  await page.locator("canvas").click();
  await undo.click();
  await expect(page.getByText("3 entities · 2 connections")).toBeVisible();
  await expect(button("Reset zoom to 100%")).toHaveText("100%");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Clear selection/ }),
  ).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(undo).toBeDisabled();
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Empty connection graph",
  );
  await page.keyboard.press("Control+Shift+z");
  await expect(undo).toBeEnabled();
  await redo.click();
  await expect(page.getByText("7 entities · 6 connections")).toBeVisible();
  const search = page.getByRole("searchbox");
  await search.fill("Henrik");
  await search.press("Control+z");
  await expect(redo).toBeDisabled();
  await button("Parallel transfers").click();
  await undo.click();
  await expect(page.getByText("2 entities · 1 connection")).toBeVisible();
  await redo.click();
  await expect(redo).toBeDisabled();
});
