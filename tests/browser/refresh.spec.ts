import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";
import bank from "../../configurations/banking.json" with { type: "json" };

test("offline banking refresh keeps layout and can replay a single card change", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const menu = async (name: string) => {
    await button("Unravel workspace menu").click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  };
  async function save() {
    await menu("Save workspace");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button("Download .unravel").click(),
    ]);
    return JSON.parse(await readFile(await download.path(), "utf8"));
  }
  await button("Reset zoom to 100%").click();
  await context.setOffline(true);
  await page.mouse.move(286, 400);
  await page.mouse.down();
  await page.mouse.move(310, 420, { steps: 5 });
  await page.mouse.up();
  await expect(button("Unpin 1")).toBeVisible();
  const before = await save();
  await page.mouse.click(310, 420, { button: "right" });
  await page.getByRole("menuitem", { name: "Refresh record" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("customer · U101");
  await button("Refresh now").click();
  await expect(dialog).toContainText("Updated");
  await button("Close").click();
  const after = await save();
  const expected = structuredClone(before);
  const customer = expected.entities.find(
    (e: { key: { id: string } }) => e.key.id === "U101",
  );
  customer.record.accountCount = 2;
  expect(after).toEqual({ ...expected, savedAt: expect.any(String) });
  await button("Undo").click();
  expect(await save()).toEqual({ ...before, savedAt: expect.any(String) });
  await button("Redo").click();
  expect(await save()).toEqual({ ...after, savedAt: expect.any(String) });
  await menu("Refresh graph");
  await expect(dialog).toContainText("6 records have no refresh mapping");
  await button("Refresh now").click();
  await expect(dialog).toContainText("Skipped");
  await expect(dialog).toContainText("Unchanged");
});

test("restored graph refresh reports missing and failed records with no replay requests", async ({
  page,
}) => {
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let hold = true;
  await page.route("https://bank.example.com/api/**", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop()!;
    calls.push(id);
    if (hold && id === "003") {
      await gate;
      await route.abort().catch(() => {});
      return;
    }
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      status: id === "002" ? 404 : id === "003" ? 500 : 200,
      json: { id, name: "Updated" },
    });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Open workspace").click();
  const file = {
    version: "1.0",
    name: "Review",
    savedAt: new Date().toISOString(),
    configuration: bank,
    entities: ["001", "002", "003"].map((id, i) => ({
      key: { type: "customer", id },
      record: { id, name: "Saved" },
      x: (i - 1) * 300,
      y: 0,
      pinned: false,
    })),
    relationships: [],
    viewport: { x: 0, y: 0, zoom: 1, paused: false },
  };
  await page.getByLabel("Workspace file").setInputFiles({
    name: "case.unravel",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await button("Restore workspace").click();
  await button("Settings").click();
  await button("Refresh graph").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("https://bank.example.com");
  expect(calls).toEqual([]);
  await button("Refresh now").click();
  await expect(dialog).toContainText("Checked 2 of 3");
  await expect.poll(() => calls.length).toBe(3);
  await button("Cancel refresh").click();
  hold = false;
  release();
  await expect(button("Undo")).toBeDisabled();
  calls.length = 0;
  await button("Refresh graph").click();
  await button("Refresh now").click();
  await expect(dialog).toContainText("Refresh complete");
  await expect(dialog).toContainText("Missing1customer · 002");
  await expect(dialog).toContainText("Failed1customer · 003");
  await button("Close").click();
  await button("Undo").click();
  await button("Redo").click();
  await button("Save workspace").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Download .unravel").click(),
  ]);
  const saved = JSON.parse(await readFile(await download.path(), "utf8"));
  file.entities[0]!.record.name = "Updated";
  expect(saved.entities).toEqual(file.entities);
  expect(calls.sort()).toEqual(["001", "002", "003"]);
});
