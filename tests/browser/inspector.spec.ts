import { test, expect } from "./fixtures";
import bank from "../../configurations/banking.json" with { type: "json" };
import type { Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 746 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Keep test data off the system clipboard, including in headed runs.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        async writeText(value: string) {
          document.body.dataset.copied = value;
        },
      },
    });
  });
});
async function checkCopy(page: Page, name: string, expected: string) {
  await page.getByRole("button", { name: "Copy " + name, exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => document.body.dataset.copied))
    .toBe(expected);
}
test("each parallel link exposes its own ordered fields, endpoints and raw record", async ({
  page,
}) => {
  await page.goto("/?banking");
  await page.getByText("Parallel transfers").click();
  const panel = page.getByRole("complementary", { name: "Connection details" });
  for (const [y, id, amount] of [
    [288, "P420", 2626],
    [458, "P1547", 2993],
    [542, "P672", 7295],
  ] as const) {
    await page.locator("canvas").click({ position: { x: 640, y } });
    await expect(panel.locator("dt")).toHaveText([
      "From",
      "To",
      "From account",
      "To account",
      "Date",
    ]);
    const sender = await panel.locator("dd").nth(2).innerText();
    await checkCopy(page, "From account", sender);
    await panel.getByRole("button", { name: "Raw JSON" }).click();
    const json = await panel.locator("pre").innerText();
    expect(JSON.parse(json)).toMatchObject({
      id,
      amount,
      senderAccountId: sender,
    });
    await checkCopy(page, "JSON", json);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByLabel("Graph canvas")).toBeFocused();
});

test("search inspection preserves the complete record before and after a manual detail request", async ({
  page,
}) => {
  await page.goto("/?banking");
  const search = page.getByRole("searchbox");
  await search.fill("P401");
  await search.press("Enter");
  const panel = page.getByRole("complementary");
  await panel.getByRole("button", { name: "Raw JSON" }).click();
  const raw = panel.locator("pre");
  expect(JSON.parse(await raw.innerText())).toMatchObject({
    id: "P401",
    amount: 1250,
  });
  await expect(raw).not.toContainText("reference");
  await panel.getByRole("button", { name: "Load details" }).click();
  await expect(raw).toContainText("DEMO-P401");
  await checkCopy(page, "JSON", await raw.innerText());
  await panel.getByRole("button", { name: "Show fields" }).click();
  await checkCopy(page, "Reference", "DEMO-P401");
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
});

test("configured card values wrap and copy in full, even with markup and nested data", async ({
  page,
}) => {
  const city = "Long address " + "x".repeat(220) + "\n  <b>literal</b>   ";
  const entity = {
    id: "U1",
    name: "Alex",
    city,
    extra: { active: false, count: 0 },
  };
  const config = structuredClone(bank);
  config.entities.customer.properties.push(
    { field: "extra.active", label: "Active", card: false, details: true },
    { field: "name", label: "Card only", card: true, details: false },
  );
  await page.route("https://bank.example.com/api/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { items: [entity] },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Load configuration" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "bank.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(config)),
  });
  await page.getByRole("button", { name: "Start empty workspace" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("Alex");
  await search.press("Enter");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Add selected (1)" }).click();
  await expect(page.getByRole("status")).toHaveText("1 entity · 0 connections");
  await page.locator("canvas").click();
  const panel = page.getByRole("complementary", { name: "Record details" });
  await expect(panel.locator("dt")).toHaveText(["City", "Active"]);
  expect(await panel.locator("dd").first().textContent()).toBe(city);
  expect(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await expect(panel.locator("b")).toHaveCount(0);
  await checkCopy(page, "City", city);
  await checkCopy(page, "Active", "false");
  await panel.getByRole("button", { name: "Raw JSON" }).click();
  await expect(panel.locator("pre")).toHaveText(
    JSON.stringify(entity, null, 2),
  );
  await checkCopy(page, "JSON", JSON.stringify(entity, null, 2));
  await page.getByRole("button", { name: "Light theme" }).click();
  await expect(panel).toHaveCount(0);
  await page.locator("canvas").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Inspect details" }).click();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await panel.getByRole("button", { name: "Copy City" }).click();
  await expect(panel).toContainText("Copy unavailable");
});
