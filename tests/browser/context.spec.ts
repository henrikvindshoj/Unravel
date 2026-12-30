import { test, expect } from "./fixtures";
import bank from "../../configurations/banking.json" with { type: "json" };
test.describe("Banking context menu", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/?banking");
    await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
  });
  test("right-click selects the target, keyboard navigates and runs a single action", async ({
    page,
    context,
  }) => {
    await context.setOffline(true);
    const menu = page.getByRole("menu", { name: "Entity actions" });
    const item = (name: string) =>
      menu.getByRole("menuitem", { name, exact: true });
    await page.mouse.click(286, 400, { button: "right" });
    await expect(menu).toContainText("Henrik Larsen");
    await expect(item("Inspect details")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(item("Remove from canvas")).toBeFocused();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("complementary")).toContainText(
      "Henrik Larsen",
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+F10");
    await expect(menu).toBeVisible();
    await page.keyboard.press("End");
    await expect(item("Remove from canvas")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Graph canvas")).toBeFocused();
    await page.keyboard.press("Shift+F10");
    await page.keyboard.press("ArrowDown");
    await expect(item("Outgoing payments")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toHaveText(
      "17 entities · 16 connections",
    );
    await expect(page.getByRole("complementary")).toContainText(
      "Load more · Outgoing payments10 of 17",
    );
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText(
      "7 entities · 6 connections",
    );
  });
  test("same-type choices, mixed controls, group pinning and replacement selection", async ({
    page,
  }) => {
    const menu = page.getByRole("menu", { name: "Entity actions" });
    const item = (name: string) =>
      menu.getByRole("menuitem", { name, exact: true });
    const right = (x: number) => page.mouse.click(x, 400, { button: "right" });
    await page.keyboard.down("Shift");
    await page.mouse.click(286, 400);
    await page.mouse.click(1008, 400);
    await page.keyboard.up("Shift");
    await right(286);
    await expect(menu).toContainText("2 selected");
    await expect(item("Outgoing payments")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(menu).toContainText("Run for all or choose one record");
    await expect(menu).toContainText("Peter Madsen");
    await page.keyboard.press("ArrowLeft");
    await item("Pin selection").click();
    await expect(page.getByRole("button", { name: "Unpin 2" })).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unpin 2" })).toHaveCount(0);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unpin 2" })).toBeVisible();
    await right(1008);
    await item("Unpin selection").click();
    await expect(page.getByRole("button", { name: "Unpin 2" })).toHaveCount(0);
    await page.keyboard.down("Shift");
    await page.mouse.click(640, 400);
    await page.keyboard.up("Shift");
    await right(640);
    await expect(menu).toContainText("Mixed types");
    await expect(item("Outgoing payments")).toHaveCount(0);
    await item("Remove from canvas").click();
    await expect(page.getByRole("status")).toHaveText(
      "4 entities · 0 connections",
    );
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.locator("canvas")).toHaveAttribute(
      "aria-label",
      "Connection graph, 7 entities",
    );
    await right(286);
    await expect(menu).toContainText("Henrik Larsen");
    await right(640);
    await expect(menu).toContainText("MacBook Pro");
    await expect(item("Outgoing payments")).toHaveCount(0);
    await page.mouse.click(110, 300);
    await expect(menu).toHaveCount(0);
  });
  test("a shared action only runs for the chosen customer", async ({
    page,
  }) => {
    await page.keyboard.down("Shift");
    await page.mouse.click(286, 400);
    await page.mouse.click(1008, 400);
    await page.keyboard.up("Shift");
    await page.keyboard.press("Shift+F10");
    await page.getByRole("menuitem", { name: "Show account" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "7 entities · 6 connections",
    );
    await page.getByRole("menuitem", { name: /Peter Madsen/ }).click();
    await expect(page.getByRole("complementary")).toContainText("Peter Madsen");
    await expect(page.getByRole("status")).toHaveText(
      "8 entities · 7 connections",
    );
    await expect(
      page.getByRole("button", { name: /Clear selection, 2/ }),
    ).toBeVisible();
  });
  test("clamps menus to all viewport corners", async ({ page }) => {
    for (const [x, y] of [
      [6, 6],
      [1273, 6],
      [6, 793],
      [1273, 793],
    ] as const) {
      await page.mouse.move(286, 400);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.up();
      await page.mouse.click(x, y, { button: "right" });
      const menu = page.getByRole("menu", { name: "Entity actions" });
      await expect(menu).toContainText("Henrik Larsen");
      const bounds = (await menu.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(1280);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(800);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    }
  });
});
test("loaded configuration uses its own menu and only dispatches the chosen action", async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route("https://bank.example.com/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        items: path.endsWith("/payments")
          ? [{ id: "T1", amount: 25 }]
          : [{ id: "U1", name: "Alex" }],
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Load configuration" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "bank.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(bank)),
  });
  await page.getByRole("button", { name: "Start empty workspace" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("Alex");
  await search.press("Enter");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Add selected (1)" }).click();
  await expect(page.getByRole("status")).toHaveText("1 entity · 0 connections");
  await page.locator("canvas").click({ button: "right" });
  const action = page.getByRole("menuitem", { name: "Outgoing payments" });
  await expect(action).toBeVisible();
  expect(calls).toEqual(["/api/customers"]);
  await action.click();
  await expect(page.getByRole("status")).toHaveText(
    "2 entities · 1 connection",
  );
  expect(calls).toEqual(["/api/customers", "/api/customers/U1/payments"]);
});
