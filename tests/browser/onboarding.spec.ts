import { test, expect } from "./fixtures";
import bank from "../../configurations/banking.json" with { type: "json" };
test("start without a graph and operate all three choices by keyboard", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  // macOS WebKit uses Option-Tab to include links and buttons.
  const tab =
    browserName === "webkit" && process.platform === "darwin"
      ? "Alt+Tab"
      : "Tab";
  const press = (key: string) => page.keyboard.press(key);
  await expect(page.getByRole("heading", { name: "Unravel" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await press(tab);
  await press(tab);
  await expect(button("Load configuration")).toBeFocused();
  await press("Enter");
  await expect(page.getByLabel("HTTPS URL")).toBeVisible();
  await press("Escape");
  await expect(button("Load configuration")).toBeFocused();
  await press(tab);
  await expect(button("Open workspace")).toBeFocused();
  await press("Enter");
  const dialog = page.getByRole("dialog");
  const file = page.getByLabel("Workspace file");
  const upload = (value: unknown) =>
    file.setInputFiles({
      name: "case.unravel",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(value)),
    });
  await upload(bank);
  await expect(dialog.getByRole("alert")).toBeVisible();
  await upload({
    version: "1.0",
    name: "Case A",
    configuration: bank,
    entities: [],
    relationships: [],
    viewport: { x: 0, y: 0, zoom: 1, paused: false },
    savedAt: "2026-01-01T00:00:00Z",
  });
  await expect(dialog).toContainText("Case A");
  await expect(dialog).toContainText(bank.name);
  await expect(page.locator("canvas")).toHaveCount(0);
  await press("Escape");
  await expect(button("Open workspace")).toBeFocused();
  await press(tab);
  await expect(
    page.getByRole("link", { name: "Open banking preview" }),
  ).toBeFocused();
  await press("Enter");
  await expect(page.getByRole("status")).toHaveText(
    "7 entities · 6 connections",
  );
});
test("protect edits on scenario switch and home navigation, clearing the guard after replay", async ({
  page,
}) => {
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const guarded = () =>
    page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  await button("Undo").click();
  expect(await guarded()).toBe(true);
  await button("Payment cycle").press("Enter");
  await expect(button("Keep editing")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status")).toHaveText(
    "3 entities · 2 connections",
  );
  await button("Redo").click();
  expect(await guarded()).toBe(false);
  await button("Payment cycle").click();
  await expect(page.getByRole("status")).toHaveText(
    "6 entities · 6 connections",
  );
  await button("Undo").click();
  const home = async () => {
    await button("Unravel workspace menu").click();
    await page.getByRole("menuitem", { name: "Back to home" }).click();
  };
  await home();
  await button("Keep editing").click();
  await expect(page.getByRole("status")).toHaveText(
    "3 entities · 2 connections",
  );
  await home();
  await button("Discard changes").click();
  await expect(button("Open workspace")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});
