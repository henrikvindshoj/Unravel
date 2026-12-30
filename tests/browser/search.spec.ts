import { test, expect } from "./fixtures";
import bank from "../../configurations/banking.json" with { type: "json" };
test("offline type selection and mixed additions undo and redo together", async ({
  page,
  context,
}) => {
  await page.goto("/?banking");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  await context.setOffline(true);
  await search.fill("Alice");
  const filter = page.getByRole("combobox", { name: "Record type" });
  await filter.selectOption("customer");
  await expect(
    page.getByRole("checkbox", { name: /Select Account/ }),
  ).toHaveCount(0);
  await page.getByRole("checkbox", { name: /Select Customer U102/ }).check();
  await filter.selectOption("account");
  await page.getByRole("checkbox", { name: /Select Account A002/ }).check();
  await page.getByRole("button", { name: "Add selected (2)" }).click();
  const status = page.getByRole("status");
  await expect(status).toHaveText("9 entities · 6 connections");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(status).toHaveText("7 entities · 6 connections");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(status).toHaveText("9 entities · 6 connections");
});

test("configured endpoints isolate errors, supersede queries and commit results once", async ({
  page,
}) => {
  const config = {
    ...bank,
    search: [
      ...bank.search,
      {
        api: "bank",
        endpoint: "/payments?q={{query}}",
        label: "Transfers",
        resultsPath: "items",
        map: { entities: { result: { type: "payment" } } },
      },
    ],
  };
  const calls: string[] = [];
  let failed = false;
  await page.route("https://bank.example.com/api/**", async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get("q");
    const payments = url.pathname.endsWith("/payments");
    calls.push(url.pathname + " " + q);
    const error = payments && !failed && q === "fresh";
    if (error) failed = true;
    await route.fulfill({
      status: error ? 500 : 200,
      headers: { "access-control-allow-origin": "*" },
      json: { items: [{ id: "001", name: q, amount: 50 }] },
    });
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Load configuration").click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "search.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(config)),
  });
  await button("Start empty workspace").click();
  const search = page.getByRole("searchbox");
  await search.fill("fresh");
  expect(calls).toEqual([]);
  await search.press("Enter");
  const customer = page.getByRole("checkbox", { name: /Select Customer 001/ });
  await customer.check();
  await expect(page.getByRole("alert")).toContainText("Transfers");
  await button("Retry").click();
  await page.getByRole("checkbox", { name: /Select Payment 001/ }).check();
  expect(calls.sort()).toEqual([
    "/api/customers fresh",
    "/api/payments fresh",
    "/api/payments fresh",
  ]);
  await button("Add selected (2)").click();
  await expect(page.getByRole("status")).toHaveText(
    "2 entities · 0 connections",
  );
  await button("Undo").click();
  await expect(page.getByRole("status")).toHaveText(
    "0 entities · 0 connections",
  );
  await button("Redo").click();
  await expect(page.getByRole("status")).toHaveText(
    "2 entities · 0 connections",
  );
  await page.getByRole("combobox").selectOption("customer");
  await search.fill("new");
  await button("Search").click();
  await expect(customer).toBeVisible();
  expect(calls.slice(3)).toEqual(["/api/customers new"]);
});

test("a stale banking continuation cannot replace a newer query", async ({
  page,
}) => {
  await page.goto("/?banking&recovery=slow");
  const search = page.getByRole("searchbox");
  await search.fill("Payment");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("Loading more…")).toBeVisible();
  await search.fill("Alice Holm");
  await expect(page.getByRole("search")).toContainText("3 of 3 results");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(3);
});
