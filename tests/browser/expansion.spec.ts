import { test, expect } from "./fixtures";
test("resume a customer's payments after inspecting a receiver, then undo just page two", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?banking");
  await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
  await context.setOffline(true);
  async function inspect(id: string) {
    await page.getByRole("searchbox").fill(id);
    await page
      .getByRole("search")
      .getByRole("button", { name: new RegExp("^" + id + " ·") })
      .click();
    await expect(page.getByRole("complementary")).toContainText(id);
  }
  const counts = async (n: number) =>
    expect(page.getByRole("status")).toHaveText(
      n + " entities · " + (n - 1) + " connections",
    );
  await page.mouse.click(286, 400, { button: "right" });
  await page.getByRole("menuitem", { name: "Outgoing payments" }).click();
  await counts(17);
  await inspect("P401");
  await page.getByRole("button", { name: /^Receiving customer/ }).click();
  await page.getByRole("button", { name: /^Add all/ }).click();
  await counts(18);
  await inspect("U102");
  await inspect("U103");
  await expect(
    page.getByRole("button", { name: /^Outgoing payments/ }),
  ).toBeEnabled();
  await inspect("U101");
  const open = page.getByRole("button", { name: /^Outgoing payments/ });
  await open.click();
  const group = page.getByRole("group", { name: "Outgoing payments" });
  await expect(group.getByRole("checkbox", { name: /On canvas/ })).toHaveCount(
    10,
  );
  await group.getByRole("button", { name: "Load more" }).click();
  await group.getByRole("button", { name: "Add all (7)" }).click();
  await counts(25);
  await expect(
    page.getByRole("button", { name: /^Outgoing payments/ }),
  ).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await counts(18);
  await inspect("U101");
  await open.click();
  await expect(group.getByRole("checkbox", { name: /On canvas/ })).toHaveCount(
    10,
  );
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await counts(25);
});

test("choose payments across pages, cancel and undo without adding unselected connections", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const status = page.getByRole("status");
  async function open() {
    await page.getByRole("searchbox").fill("U101");
    await page.getByRole("button", { name: /^U101 ·/ }).click();
    await button("Outgoing payments").click();
  }
  const group = page.getByRole("group", { name: "Outgoing payments" });
  const choices = group.getByRole("checkbox");
  await open();
  await expect(choices).toHaveCount(11);
  await choices.nth(1).check();
  await choices.nth(3).check();
  await expect(status).toHaveText("7 entities · 6 connections");
  await info.attach("Selection dark", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await choices.nth(3).press("Escape");
  await expect(group).toHaveCount(0);
  await button("Close details").click();
  await button("Light theme").click();
  await open();
  await choices.first().check();
  await expect(button("Add all (10)")).toBeVisible();
  await choices.first().uncheck();
  await choices.nth(1).check();
  await button("Load more").click();
  await expect(choices).toHaveCount(18);
  await choices.last().check();
  await info.attach("Selection light", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await button("Add selected (2)").click();
  await expect(status).toHaveText("9 entities · 8 connections");
  await page.getByRole("button", { name: /^Outgoing payments/ }).click();
  await expect(choices).toHaveCount(18);
  await expect(choices.nth(1)).toBeChecked();
  await choices.nth(1).uncheck();
  await expect(button("Remove (1)")).toBeVisible();
  await button("Cancel").click();
  await button("Undo").click();
  await expect(status).toHaveText("7 entities · 6 connections");
});

test("browse three batches before choosing two transfers, then remove and undo", async ({
  page,
}, info) => {
  const bank = await import("../../configurations/banking.json", {
    with: { type: "json" },
  });
  const config = structuredClone(bank.default);
  Object.assign(config.entities.customer.actions.transfers, {
    pagination: {
      type: "offset",
      parameter: "offset",
      limit: "limit",
      size: 10,
    },
    totalPath: "total",
  });
  const offsets: number[] = [];
  await page.route("https://bank.example.com/api/**", (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get("offset"));
    const transfers = url.pathname.endsWith("/payments");
    if (transfers) offsets.push(offset);
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: transfers
        ? {
            total: 30,
            items: Array.from({ length: 10 }, (_, i) => ({
              id: "T" + (offset + i + 1),
              amount: 100 + i,
              currency: "DKK",
              receiver: {
                id: "R" + (offset + i + 1),
                name: "Recipient " + (offset + i + 1),
              },
            })),
          }
        : { items: [{ id: "A", name: "Alex" }] },
    });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await button("Load configuration").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "demo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(config)),
  });
  await button("Start empty workspace").click();
  const input = page.getByRole("searchbox");
  await input.fill("Alex");
  await input.press("Enter");
  await page.getByRole("checkbox").check();
  await button("Add selected (1)").click();
  await page.locator("canvas").click();
  const open = page.getByRole("button", { name: /^Direct transfers/ });
  await open.click();
  const group = page.getByRole("group", { name: "Direct transfers" });
  const status = page.getByRole("status");
  for (const n of [10, 20, 30]) {
    if (n > 10) await button("Load more").click();
    await expect(group.getByRole("checkbox")).toHaveCount(n + 1);
    await expect(status).toHaveText("1 entity · 0 connections");
  }
  const recipient = (n: number) =>
    group.getByRole("checkbox", { name: new RegExp("Recipient " + n + "\\b") });
  await recipient(22).check();
  await recipient(25).check();
  await info.attach("Third batch", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await button("Add selected (2)").click();
  await expect(status).toHaveText("3 entities · 2 connections");
  await open.click();
  await recipient(22).uncheck();
  await expect(status).toHaveText("3 entities · 2 connections");
  await info.attach("Pending removal", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await button("Remove (1)").click();
  await expect(status).toHaveText("2 entities · 1 connection");
  await button("Undo").click();
  await expect(status).toHaveText("3 entities · 2 connections");
  expect(offsets).toEqual([0, 10, 20]);
});

test("filter loaded payments by receiver, amount and day, retaining hidden edits", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  await page.getByRole("searchbox").fill("U101");
  await page.getByRole("button", { name: /^U101 ·/ }).click();
  const open = page.getByRole("button", { name: /^Outgoing payments/ });
  await open.click();
  const group = page.getByRole("group", { name: "Outgoing payments" });
  const field = group.getByLabel("Filter field");
  const compare = group.getByLabel("Comparison");
  const query = group.getByLabel("Filter loaded connections");
  const button = (name: string) =>
    group.getByRole("button", { name, exact: true });
  const status = page.getByRole("status");
  await query.fill("A?ice*");
  await expect(group.getByText("3 of 10")).toBeVisible();
  await group.getByRole("checkbox", { name: /P401/ }).check();
  await field.selectOption("amount");
  await compare.selectOption("gt");
  await query.fill("5000");
  await expect(group.getByText("3 of 10")).toBeVisible();
  await button("Load more").click();
  await expect(group.getByText("6 of 17")).toBeVisible();
  await expect(group.getByText(/1 pending change outside/)).toBeVisible();
  await expect(status).toHaveText("7 entities · 6 connections");
  await info.attach("Amount threshold", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await field.selectOption("date");
  await compare.selectOption("lt");
  await query.fill("2026-01-03");
  await expect(group.getByText("1 of 17")).toBeVisible();
  await expect(group.getByRole("checkbox", { name: /P401/ })).toBeChecked();
  await button("Clear filter").click();
  await query.fill("U-nknown*");
  await expect(group.getByText("No loaded connections match.")).toBeVisible();
  await query.fill("P5??");
  await group.getByRole("checkbox", { name: /Select matches/ }).check();
  await button("Add selected (3)").click();
  await expect(status).toHaveText("10 entities · 9 connections");
  await open.click();
  await query.fill("P5??");
  await group.getByRole("checkbox", { name: /Select matches/ }).uncheck();
  await button("Remove (2)").click();
  await expect(status).toHaveText("8 entities · 7 connections");
  await open.click();
  await query.fill("P401");
  await expect(group.getByRole("checkbox", { name: /P401/ })).toBeChecked();
});
