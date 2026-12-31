import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";
import access from "../../configurations/banking-access.json" with { type: "json" };

test("download an offline banking graph and restore its exact layout offline", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const open = async () => {
    await button("Unravel workspace menu").click();
    await page.getByRole("menuitem", { name: "Save workspace" }).click();
  };
  await button("Reset zoom to 100%").click();
  await button("Pause physics").click();
  await page.mouse.move(640, 400);
  await page.mouse.down();
  await page.mouse.move(640, 550, { steps: 5 });
  await page.mouse.up();
  await expect(button("Unpin 1")).toBeVisible();
  await page.mouse.move(110, 340);
  await page.mouse.down();
  await page.mouse.move(150, 360, { steps: 4 });
  await page.mouse.up();
  await context.setOffline(true);
  await open();
  const field = page.getByLabel("Workspace name");
  await expect(field).toHaveValue("Shared device");
  await field.fill("   ");
  await expect(button("Download .unravel")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(button("Unravel workspace menu")).toBeFocused();
  await open();
  await field.fill("Device / review");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Download .unravel").click(),
  ]);
  expect(download.suggestedFilename().replaceAll("_", " ")).toBe(
    "Device - review.unravel",
  );
  const buffer = await readFile(await download.path());
  const file = JSON.parse(buffer.toString());
  expect(file.entities).toHaveLength(7);
  expect(file.relationships).toHaveLength(6);
  expect(file.entities).toContainEqual(
    expect.objectContaining({
      key: expect.objectContaining({ id: "D001" }),
      pinned: true,
      // The settled card starts within a few pixels of the origin.
      x: expect.closeTo(0, -1),
      y: expect.closeTo(150, -1),
    }),
  );
  expect(file.viewport).toEqual({ zoom: 1, paused: true, x: -40, y: -20 });
  await button("Undo").click();
  await expect(button("Unpin 1")).toHaveCount(0);
  await context.setOffline(false);
  await page.goto("/");
  await context.setOffline(true);
  await button("Open workspace").click();
  await page.getByLabel("Workspace file").setInputFiles({
    buffer,
    name: download.suggestedFilename(),
    mimeType: "application/json",
  });
  await expect(
    page.getByRole("heading", { name: "Device / review" }),
  ).toBeVisible();
  await button("Restore workspace").click();
  await expect(button("Resume physics")).toBeVisible();
  await expect(button("Undo")).toBeDisabled();
  await expect(button("Redo")).toBeDisabled();
  await expect(page.getByRole("status")).toHaveText(
    "7 entities · 6 connections",
  );
  await open();
  const [copy] = await Promise.all([
    page.waitForEvent("download"),
    button("Download .unravel").click(),
  ]);
  expect(JSON.parse(await readFile(await copy.path(), "utf8"))).toEqual({
    ...file,
    savedAt: expect.any(String),
  });
  await button("Payment cycle").click();
  await expect(button("Pause physics")).toBeVisible();
  await expect(button("Undo")).toBeEnabled();
});

test("configured download keeps auth definitions and excludes session secrets", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Load configuration").click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("configurations/banking-access.json");
  await button("Start empty workspace").click();
  await button("Set token for bank").click();
  await page.getByLabel("Bearer token").fill("token-canary");
  await button("Use for session").click();
  await button("Set key for partner").click();
  await page.getByLabel("API key").fill("key-canary");
  await button("Use for session").click();
  await button("Save workspace").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Download .unravel").click(),
  ]);
  const text = await readFile(await download.path(), "utf8");
  expect(text).not.toContain("canary");
  expect(JSON.parse(text)).toMatchObject({
    configuration: access,
    entities: [],
    relationships: [],
  });
  await expect(button("Forget partner")).toBeVisible();
  await button("Open workspace").click();
  const file = {
    ...JSON.parse(text),
    entities: [
      {
        key: { type: "customer", id: "001" },
        record: { id: "001", name: "Customer A" },
        x: 22,
        y: -12,
        pinned: true,
      },
    ],
  };
  await page.getByLabel("Workspace file").setInputFiles({
    name: "case.unravel",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await button("Replace workspace").click();
  await expect(page.getByRole("status")).toHaveText("1 entity · 0 connections");
  await expect(button("Undo")).toBeDisabled();
  await button("Settings").click();
  await expect(button("Set token for bank")).toBeVisible();
  await expect(button("Set key for partner")).toBeVisible();
});

test("failed and cancelled replacements preserve the active banking graph and history", async ({
  page,
}) => {
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Undo").click();
  await button("Unravel workspace menu").click();
  await page.getByRole("menuitem", { name: "Open workspace" }).click();
  const upload = (text: string) =>
    page.getByLabel("Workspace file").setInputFiles({
      name: "case.unravel",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    });
  const entity = {
    key: { type: "customer", id: "01" },
    record: { id: "01" },
    x: 0,
    y: 0,
    pinned: false,
  };
  const valid = {
    name: "Test",
    savedAt: new Date().toISOString(),
    version: "1.0",
    configuration: access,
    entities: [entity],
    relationships: [],
    viewport: { x: 1, y: 2, zoom: 1, paused: false },
  };
  await upload(JSON.stringify(valid));
  await expect(page.getByRole("dialog")).toContainText("Unsaved changes");
  await upload("{");
  await expect(page.getByRole("alert")).toContainText("Invalid JSON");
  await expect(button("Replace workspace")).toHaveCount(0);
  await upload(JSON.stringify({ ...valid, entities: [entity, entity] }));
  await expect(page.getByRole("alert")).toContainText("Duplicate entity");
  await upload(JSON.stringify(valid));
  await expect(button("Replace workspace")).toBeVisible();
  await button("Close").click();
  await expect(page.getByRole("status")).toHaveText(
    "3 entities · 2 connections",
  );
  await button("Redo").click();
  await expect(page.getByRole("status")).toHaveText(
    "7 entities · 6 connections",
  );
});

test("session credentials leave no browser storage and clear on pagehide with settings hidden", async ({
  page,
  context,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  let requests = 0,
    leaked = false;
  const marker = "synthetic-session-canary";
  async function checkStorage() {
    const counts = await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
      (await caches.keys()).length,
    ]);
    expect(counts).toEqual([0, 0, 0, 0]);
    expect((await context.cookies()).length).toBe(0);
    expect(page.url().includes(marker)).toBe(false);
  }
  page.on("console", (message) => {
    if (message.text().includes(marker)) leaked = true;
  });
  await page.goto("/");
  await button("Load configuration").click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("configurations/banking-access.json");
  await button("Start empty workspace").click();
  context.on("request", () => {
    requests++;
  });
  await button("Set token for bank").click();
  await page.getByLabel("Bearer token").fill(marker);
  await button("Use for session").click();
  await expect(button("Forget bank")).toBeVisible();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  await checkStorage();
  await button("Settings").click();
  await expect(button("Forget bank")).toBeHidden();
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await button("Settings").click();
  await expect(button("Set token for bank")).toBeVisible();
  await checkStorage();
  expect(leaked).toBe(false);
  expect(requests).toBe(0);
});
