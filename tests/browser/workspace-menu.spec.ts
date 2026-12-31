import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";
import access from "../../configurations/banking-access.json" with { type: "json" };

test("workspace shortcuts, clear cancellation, replay and empty offline files", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const menu = button("Unravel workspace menu");
  const item = (name: string) =>
    page.getByRole("menuitem", { name, exact: true });
  const press = (key: string) => page.keyboard.press(key);
  const status = page.getByRole("status");
  await expect(status).toHaveText("7 entities · 6 connections");
  await context.setOffline(true);
  await button("Pause physics").click();
  await button("Zoom in").click();
  await menu.press("Enter");
  await item("Clear canvas").press("Enter");
  await expect(button("Keep editing")).toBeFocused();
  await press("Control+z");
  await press("Escape");
  await expect(menu).toBeFocused();
  await expect(status).toHaveText("7 entities · 6 connections");
  await press("Control+Shift+e");
  await expect(page.getByRole("dialog", { name: "Export PNG" })).toBeVisible();
  await press("Escape");
  await menu.click();
  await item("Clear canvas").click();
  await button("Clear canvas").click();
  await expect(status).toHaveText("0 entities · 0 connections");
  await menu.press("Enter");
  await expect(page.getByRole("menu")).toContainText("Unsaved changes");
  for (const name of [
    "Clear canvas",
    "Fit to screen",
    "Export PNG",
    "Refresh graph",
  ])
    await expect(item(name)).toBeDisabled();
  await press("End");
  await press("ArrowUp");
  await expect(item("Load configuration")).toBeFocused();
  await press("Escape");
  await press("Control+z");
  await expect(status).toHaveText("7 entities · 6 connections");
  await press("Control+Shift+z");
  await expect(status).toHaveText("0 entities · 0 connections");
  await press("Control+s");
  await page.getByLabel("Workspace name").fill("Empty review");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Download .unravel").click(),
  ]);
  const buffer = await readFile(await download.path());
  expect(JSON.parse(buffer.toString())).toMatchObject({
    name: "Empty review",
    entities: [],
    relationships: [],
    viewport: { paused: true },
  });
  await press("Control+z");
  await expect(status).toHaveText("7 entities · 6 connections");
  await press("Control+o");
  await page.getByLabel("Workspace file").setInputFiles({
    name: "review.unravel",
    mimeType: "application/json",
    buffer,
  });
  await expect(page.getByRole("dialog")).toContainText("Unsaved changes");
  await button("Replace workspace").click();
  await expect(status).toHaveText("0 entities · 0 connections");
  await expect(button("Undo")).toBeDisabled();
  await expect(button("Resume physics")).toBeVisible();
  await expect(button("Search records to start")).toBeVisible();
  await menu.click();
  await item("Search records").click();
  await expect(page.getByRole("searchbox")).toBeFocused();
});

test("configured workspaces keep credentials on clear and protect unsaved changes on exit", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const menu = button("Unravel workspace menu");
  const item = (name: string) =>
    page.getByRole("menuitem", { name, exact: true });
  const file = {
    version: "1.0",
    name: "Case A",
    savedAt: new Date().toISOString(),
    configuration: access,
    entities: [
      {
        key: { type: "customer", id: "001" },
        record: { id: "001", name: "Customer A" },
        x: 22,
        y: -12,
        pinned: true,
      },
    ],
    relationships: [],
    viewport: { x: 1, y: 2, zoom: 1, paused: false },
  };
  await button("Open workspace").click();
  await page.getByLabel("Workspace file").setInputFiles({
    name: "case.unravel",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await button("Restore workspace").click();
  await button("Settings").click();
  await button("Set token for bank").click();
  await page.getByLabel("Bearer token").fill("test-only");
  await button("Use for session").click();
  await menu.click();
  for (const name of [
    "Open workspace",
    "Save workspace",
    "Refresh graph",
    "Load configuration",
    "Clear canvas",
    "Export PNG",
  ])
    await expect(item(name)).toBeEnabled();
  await item("Clear canvas").click();
  await button("Clear canvas").click();
  await expect(page.getByRole("status")).toHaveText(
    "0 entities · 0 connections",
  );
  await menu.click();
  await item("Back to home").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Discard unsaved changes?",
  );
  await button("Keep editing").click();
  await button("Settings").click();
  await expect(button("Forget bank")).toBeVisible();
  await menu.press("Control+z");
  await expect(page.getByRole("status")).toHaveText("1 entity · 0 connections");
  await menu.press("Meta+s");
  await expect(page.getByLabel("Workspace name")).toHaveValue("Case A");
  await page.keyboard.press("Escape");
  await menu.click();
  await item("Back to home").click();
  await expect(button("Open workspace")).toBeVisible();
});
