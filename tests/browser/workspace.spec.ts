import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";
import access from "../../configurations/banking-access.json" with { type: "json" };

test("download an offline banking graph and review the saved file", async ({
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
  await button("Open workspace").click();
  await page.getByLabel("Workspace file").setInputFiles({
    buffer,
    name: download.suggestedFilename(),
    mimeType: "application/json",
  });
  await expect(
    page.getByRole("heading", { name: "Device / review" }),
  ).toBeVisible();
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
});
