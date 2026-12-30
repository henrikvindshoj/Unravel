import { test, expect } from "./fixtures";
import bank from "../../configurations/banking.json" with { type: "json" };
import github from "../../configurations/github.json" with { type: "json" };
const url = "https://config.example.test/config.json";

test("a failed file, rejected URL and cancelled replacement retain banking edits", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Undo").click();
  await button("Reset zoom to 100%").click();
  await button("Unravel workspace menu").click();
  await page.getByRole("menuitem", { name: "Load configuration" }).click();
  const file = page.locator('input[type="file"]');
  const upload = (data: string) =>
    file.setInputFiles({
      name: "config.json",
      mimeType: "application/json",
      buffer: Buffer.from(data),
    });
  const alert = page.getByRole("alert");
  await upload("{");
  await expect(alert).toContainText("Invalid JSON");
  await upload(JSON.stringify({ ...bank, version: "2" }));
  await expect(alert).toContainText("$.version");
  await page.route(url, (route) =>
    route.fulfill({
      json: bank,
      headers: { "access-control-allow-origin": "https://other.example.test" },
    }),
  );
  await page.getByLabel("HTTPS URL").fill(url);
  await button("Review URL").click();
  await expect(alert).toContainText("CORS");
  await upload(JSON.stringify(github));
  await expect(button("Replace workspace")).toBeVisible();
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button("Unravel workspace menu")).toBeFocused();
  await expect(page.getByRole("status")).toHaveText(
    "3 entities · 2 connections",
  );
  await expect(button("Reset zoom to 100%")).toHaveText("100%");
  await button("Redo").click();
  await expect(page.getByRole("status")).toHaveText(
    "7 entities · 6 connections",
  );
});
test("confirming a file replaces the banking graph once and keeps the theme", async ({
  page,
}) => {
  await page.goto("/?banking&theme=light");
  await page.getByRole("button", { name: "Unravel workspace menu" }).click();
  await page.getByRole("menuitem", { name: "Load configuration" }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("configurations/github.json");
  await expect(page.getByRole("dialog")).toContainText(github.name);
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 7 entities",
  );
  await page.getByRole("button", { name: "Replace workspace" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Empty connection graph",
  );
  await expect(page.getByRole("heading", { name: github.name })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(
    "0 entities · 0 connections",
  );
  await page.getByRole("button", { name: "Load configuration" }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("configurations/banking.json");
  await page.getByRole("button", { name: "Replace workspace" }).click();
  await expect(page.getByRole("heading", { name: bank.name })).toBeVisible();
  await expect(page.getByText(github.name)).toHaveCount(0);
});
test("cancel a pending URL and open a different configuration from home", async ({
  page,
}) => {
  await page.goto("/");
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await wait;
    await route.fulfill({
      json: github,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  const open = page.getByRole("button", { name: "Load configuration" });
  await open.click();
  await page.getByLabel("HTTPS URL").fill(url);
  const sent = page.waitForRequest(url);
  await page.getByRole("button", { name: "Review URL" }).click();
  await sent;
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await open.click();
  release();
  await page.route(url + "2", (route) =>
    route.fulfill({
      json: bank,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.getByLabel("HTTPS URL").fill(url + "2");
  await page.getByRole("button", { name: "Review URL" }).click();
  await expect(page.getByRole("dialog")).toContainText(bank.name);
  await page.getByRole("button", { name: "Start empty workspace" }).click();
  await expect(page.getByRole("heading", { name: bank.name })).toBeVisible();
  await expect(page.getByText(github.name)).toHaveCount(0);
});

test("protected APIs require explicit, origin-specific session entry and clear on replacement", async ({
  page,
}) => {
  const upload = () =>
    page
      .locator('input[type="file"]')
      .setInputFiles("configurations/banking-access.json");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/?banking");
  await button("Unravel workspace menu").click();
  await page.getByRole("menuitem", { name: "Load configuration" }).click();
  await upload();
  await button("Replace workspace").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button("Set token for bank").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("https://bank.example.test:8443");
  await expect(dialog).toContainText("Authorization");
  const field = page.getByLabel("Bearer token");
  await expect(field).toHaveAttribute("type", "password");
  const value = "fictional-session-value";
  await field.fill(value);
  await page.keyboard.press("Escape");
  await button("Set token for bank").click();
  await expect(field).toHaveValue("");
  await field.fill(value);
  await button("Use for session").click();
  await expect(button("Forget bank")).toBeVisible();
  await button("Set key for partner").click();
  await expect(dialog).toContainText("https://partner.example.test");
  await expect(dialog).toContainText("X-Partner-Key");
  await page.getByLabel("API key").fill(value);
  await button("Use for session").click();
  await button("Forget bank").click();
  await expect(button("Set token for bank")).toBeVisible();
  await expect(button("Forget partner")).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.stringify([
        localStorage,
        sessionStorage,
        document.body.innerHTML,
        location.href,
      ]),
    ),
  ).not.toContain(value);
  await button("Load configuration").click();
  await upload();
  await button("Replace workspace").click();
  await expect(button("Set key for partner")).toBeVisible();
});
