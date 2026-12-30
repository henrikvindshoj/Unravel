import { test, expect } from "./fixtures";
test("the production preview switches graphs and searches the complete fixture", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: /Open banking preview/ }).click();
  await expect(page).toHaveURL(/\?banking$/);
  const canvas = page.locator("canvas");
  const details = page.getByRole("complementary");
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 7 entities",
  );
  await canvas.click();
  await expect(details).toContainText("MacBook Pro");
  await expect(details).toContainText("Serial number—");
  await page.getByText("Payment cycle").click();
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 6 entities",
  );
  await page.getByText("Common recipient").click();
  await canvas.click();
  await expect(details).toContainText("P405");
  await page.getByText("Joint account").click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(canvas).toHaveAttribute("width", "1024");
  for (const theme of ["Light theme", "Dark theme"]) {
    await page.getByText(theme).click();
    await canvas.click({ position: { x: 850, y: 384 } });
    await expect(details).toContainText("Nordhavn Studio & Fjord Supply");
    await page.getByRole("button", { name: "Close details" }).click();
  }
  const search = page.getByRole("searchbox");
  await search.fill("Alice&x=#");
  await expect(page.getByText("No matching records")).toBeVisible();
  await search.fill("P1901");
  await expect(page.getByText("No matching records")).toBeVisible();
  await search.fill("p1900");
  await page.getByRole("button", { name: /P1900/ }).click();
  await expect(details).toContainText("Payment · P1900");
  await expect(details).toContainText("Outside this view");
});

test("inspect a dashed link caption and a directed payment path", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 746 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const canvas = page.locator("canvas");
  const details = page.getByRole("complementary", {
    name: "Connection details",
  });
  await canvas.click({ position: { x: 469, y: 381 } });
  await expect(details).toContainText("Uses");
  await expect(details).toContainText("Henrik Larsen · U101");
  await expect(details).toContainText("MacBook Pro · D001");
  await page.getByText("Common recipient").click();
  await page.getByText("Light theme").click();
  await canvas.click({ position: { x: 770, y: 374 } });
  await expect(details).toContainText("Paid to");
  await expect(details).toContainText("FromDKK 3200 · P405");
  await expect(details).toContainText("ToStrand Design · C003");
  await expect(details).toContainText("Payment IDP405");
  await expect(details).toContainText("Amount (DKK)3200");
  await expect(details).toContainText("Date2026-01-01T05:00:00.000Z");
  await canvas.click({ position: { x: 770, y: 398 } });
  await expect(details).toHaveCount(0);
});

test("inspect each direct transfer and the return path after switching themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 746 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  await page.getByText("Parallel transfers").click();
  const canvas = page.locator("canvas");
  const details = page.getByRole("complementary", {
    name: "Connection details",
  });
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 2 entities",
  );
  await page.getByText("Light theme").click();
  for (const [x, y, label] of [
    [640, 288, "P420 · DKK 2626"],
    [640, 458, "P1547 · DKK 2993"],
    [640, 542, "P672 · DKK 7295"],
    [348, 198, "Return via Liva Skov"],
  ] as const) {
    await canvas.click({ position: { x, y } });
    await expect(details.getByRole("heading")).toHaveText(label);
    if (x === 348) await expect(details).toContainText("P420 + P672");
    else await expect(details).toContainText("A022");
  }
});

test("animate and replay the banking layout, then stop drawing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?banking");
  const moving = page.getByRole("button", { name: "Settling…" });
  const replay = page.getByRole("button", { name: "Replay layout" });
  await expect(moving).toBeDisabled();
  await expect(replay).toBeEnabled({ timeout: 15000 });
  const canvas = page.locator("canvas");
  // Inspect only canvas pixels. A page screenshot also captures toolbar hover.
  const pixels = () =>
    canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL());
  const settled = await pixels();
  await replay.click();
  await expect(moving).toBeDisabled();
  await expect(replay).toBeEnabled({ timeout: 15000 });
  expect((await pixels()) === settled).toBe(true);
  await canvas.click();
  await expect(page.getByRole("complementary")).toContainText("MacBook Pro");
});

test("inspect the fixed customer and the four separated payment cards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  await page.getByText("Customer hub").click();
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute(
    "aria-label",
    "Connection graph, 9 entities",
  );
  await canvas.click();
  const details = page.getByRole("complementary");
  await expect(details).toContainText("Henrik Larsen");
  for (const [i, id] of ["P401", "P519", "P576", "P694"].entries()) {
    await page.getByRole("button", { name: "Close details" }).click();
    await canvas.click({ position: { x: 930, y: 176 + i * 149 } });
    await expect(details).toContainText(id);
  }
});

test("account details show nested ownership and payment counts including zero", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const search = page.getByRole("searchbox");
  const details = page.getByRole("complementary", { name: "Record details" });
  await search.fill("A001");
  await search.press("Enter");
  await expect(details).toContainText("Joint accountfalse");
  await page.keyboard.press("Escape");
  await search.fill("A180");
  await search.press("Enter");
  await expect(details.getByRole("heading")).toHaveText(
    "Nordhavn Studio & Fjord Supply",
  );
  await expect(details.locator("dd")).toHaveText([
    "DKK",
    "C001, C002",
    "true",
    "0",
    "0",
  ]);
});

test("search reveals ordered cursor batches on demand and resets for the next query", async ({
  page,
  context,
}) => {
  await page.goto("/?banking");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  await context.setOffline(true);
  await search.fill("Payment");
  const menu = page.getByRole("search");
  const rows = menu.getByRole("button", { name: /^P\d+ ·/ });
  const more = menu.getByRole("button", { name: "Load more" });
  await expect(rows).toHaveCount(20);
  await expect(menu).toContainText("20 of 1,500 results");
  const first = await rows.allTextContents();
  await more.click();
  await expect(rows).toHaveCount(40);
  await expect(rows.nth(20)).toBeFocused();
  expect((await rows.allTextContents()).slice(0, 20)).toEqual(first);
  await more.click();
  await expect(rows).toHaveCount(60);
  await expect(rows.nth(40)).toHaveText(/^P441 ·/);
  await expect(menu).toContainText("60 of 1,500 results");
  await search.fill("Alice");
  await expect(menu).toContainText("20 of 26 results");
  await more.press("Enter");
  await expect(menu).toContainText("26 of 26 results");
  await expect(more).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary")).toContainText("A122");
  await page.keyboard.press("Escape");
  await search.fill("Alice");
  await expect(menu).toContainText("20 of 26 results");
});
