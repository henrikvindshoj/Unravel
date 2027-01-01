import { readFile } from "node:fs/promises";
import type { Page, TestInfo } from "@playwright/test";
import type { WorkspaceSnapshot } from "../../packages/engine/src/index";
import bank from "../../configurations/banking.json" with { type: "json" };
import access from "../../configurations/banking-access.json" with { type: "json" };
import { test, expect } from "./fixtures";

const viewport = { width: 1280, height: 800 };
test.use({ viewport, reducedMotion: "reduce" });

function workspace(page: Page) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const item = (name: string) =>
    page.getByRole("menuitem", { name, exact: true });
  async function menu(name: string) {
    await button("Unravel workspace menu").click();
    await item(name).click();
  }
  async function save() {
    await menu("Save workspace");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button("Download .unravel").click(),
    ]);
    const buffer = await readFile(await download.path());
    const file: WorkspaceSnapshot = JSON.parse(buffer.toString());
    return { file, buffer };
  }
  async function exportGraph(info: TestInfo) {
    await menu("Export PNG");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByText("Download PNG", { exact: true }).click(),
    ]);
    const body = await readFile(await download.path());
    expect(body.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    await info.attach("Exported graph", { body, contentType: "image/png" });
  }
  return { button, item, menu, save, exportGraph };
}

// Locate cards using the public file format, without accessing app internals.
function point(file: WorkspaceSnapshot, id: string) {
  const card = file.entities.find((e) => e.key.id === id)!;
  const camera = file.viewport;
  return {
    x: viewport.width / 2 + (card.x - camera.x) * camera.zoom,
    y: viewport.height / 2 + (card.y - camera.y) * camera.zoom,
  };
}

test("investigator and reviewer follow a payment, reopen offline, refresh and export", async ({
  page,
  context,
}, info) => {
  const { button, item, menu, save, exportGraph } = workspace(page);
  const config = structuredClone(bank);
  Object.assign(config.apis, access.apis);
  config.entities.payment.actions.receiver.api = "partner";
  const sender = { id: "001", name: "Alex River", city: "Aarhus" };
  const receiver = { id: "002", name: "Sam Lake", city: "Odense" };
  const token = "synthetic-bank-canary",
    key = "synthetic-partner-canary";
  const calls: string[] = [];
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization,x-partner-key",
    "access-control-allow-methods": "GET",
  };
  const routes = new Map<string, unknown>([
    ["https://bank.example.test:8443/v1/customers", { items: [sender] }],
    [
      "https://bank.example.test:8443/v1/customers/001/payments",
      { items: [{ id: "P01", amount: 1250, date: "2026-01-02" }] },
    ],
    ["https://partner.example.test/payments/P01/receiver", receiver],
    [
      "https://bank.example.test:8443/v1/customers/001",
      { ...sender, city: "Ribe" },
    ],
    ["https://bank.example.test:8443/v1/customers/002", null],
  ]);
  await page.route(
    (url) => routes.has(url.origin + url.pathname),
    async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      const h = await req.allHeaders();
      const partner = url.origin === access.apis.partner.baseUrl;
      const scoped = partner
        ? h["x-partner-key"] === key && !h.authorization
        : h.authorization === "Bearer " + token && !h["x-partner-key"];
      calls.push(
        scoped && req.method() === "GET" ? url.pathname : "unexpected dispatch",
      );
      const json = routes.get(url.origin + url.pathname);
      await route.fulfill({ headers, json, status: json === null ? 503 : 200 });
    },
  );
  async function authenticate() {
    await button("Set token for bank").click();
    await page.getByLabel("Bearer token").fill(token);
    await button("Use for session").click();
  }
  const status = page.getByRole("status");
  await test.step("Start empty and connect two synthetic origins", async () => {
    await page.goto("/");
    await expect(page.locator("canvas")).toHaveCount(0);
    await button("Load configuration").click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "case.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(config)),
    });
    await button("Start empty workspace").click();
    await expect(status).toHaveText("0 entities · 0 connections");
    await authenticate();
    await button("Set key for partner").click();
    await page.getByLabel("API key").fill(key);
    await button("Use for session").click();
    expect(calls).toEqual([]);
  });
  const saved =
    await test.step("Follow only the requested branches and save", async () => {
      const search = page.getByRole("searchbox");
      await search.fill("Alex");
      await search.press("Enter");
      await page.getByRole("checkbox", { name: /Customer 001/ }).check();
      await button("Add selected (1)").click();
      await expect(status).toHaveText("1 entity · 0 connections");
      await page.locator("canvas").click({ button: "right" });
      expect(calls).toEqual(["/v1/customers"]);
      await item("Outgoing payments").click();
      await expect(status).toHaveText("2 entities · 1 connection");
      await button("Close details").click();
      const payment = point((await save()).file, "P01");
      await page
        .locator("canvas")
        .click({ button: "right", position: payment });
      expect(calls).toEqual(["/v1/customers", "/v1/customers/001/payments"]);
      await item("Receiver").click();
      await expect(status).toHaveText("3 entities · 2 connections");
      await button("Close details").click();
      const snapshot = await save();
      expect(snapshot.buffer.toString()).not.toContain("canary");
      expect(
        snapshot.file.relationships.map((r) => [r.from.id, r.to.id]),
      ).toEqual([
        ["001", "P01"],
        ["P01", "002"],
      ]);
      expect(calls[2]).toBe("/payments/P01/receiver");
      return snapshot;
    });
  await test.step("Open the downloaded bytes offline in a fresh application session", async () => {
    await page.goto("/");
    await button("Open workspace").click();
    await context.setOffline(true);
    await page.getByLabel("Workspace file").setInputFiles({
      name: "case.unravel",
      mimeType: "application/json",
      buffer: saved.buffer,
    });
    await button("Restore workspace").click();
    await expect(status).toHaveText("3 entities · 2 connections");
    await expect(button("Undo")).toBeDisabled();
    await page.locator("canvas").click({ position: point(saved.file, "002") });
    await expect(page.getByRole("complementary")).toContainText(receiver.city);
    await button("Close details").click();
    await button("Settings").click();
    await expect(button("Set key for partner")).toBeVisible();
    await expect(button("Set token for bank")).toBeVisible();
    expect(calls).toHaveLength(3);
  });
  await test.step("Refresh with one unavailable customer, replay and export offline", async () => {
    await context.setOffline(false);
    await authenticate();
    await menu("Refresh graph");
    expect(calls).toHaveLength(3);
    await button("Refresh now").click();
    await expect(page.getByRole("dialog")).toContainText(
      "Failed1customer · 002",
    );
    await button("Close").click();
    await context.setOffline(true);
    const updated = (await save()).file;
    const expected = structuredClone(saved.file.entities);
    expected.find((e) => e.key.id === "001")!.record.city = "Ribe";
    expect(updated.entities).toEqual(expected);
    expect(updated.relationships).toEqual(saved.file.relationships);
    await button("Undo").click();
    expect((await save()).file.entities).toEqual(saved.file.entities);
    await button("Redo").click();
    expect((await save()).file.entities).toEqual(expected);
    await exportGraph(info);
    expect(calls.slice(3).sort()).toEqual([
      "/v1/customers/001",
      "/v1/customers/002",
    ]);
  });
});

test("analyst finds a shared device and inspects both connections in the offline banking preview", async ({
  page,
  context,
}, info) => {
  const { button, item, menu, save, exportGraph } = workspace(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Open banking preview" }).click();
  const status = page.getByRole("status");
  await expect(status).toHaveText("7 entities · 6 connections");
  await context.setOffline(true);
  await menu("Clear canvas");
  await button("Clear canvas").click();
  await expect(status).toHaveText("0 entities · 0 connections");
  for (const id of ["U101", "U103"]) {
    await page.getByRole("searchbox").fill(id);
    await page
      .getByRole("checkbox", { name: new RegExp("Select Customer " + id) })
      .check();
    await button("Add selected (1)").click();
    await expect(page.getByRole("searchbox")).toHaveValue("");
  }
  await expect(status).toHaveText("2 entities · 0 connections");
  const pair = (await save()).file;
  for (const id of ["U101", "U103"])
    await page
      .locator("canvas")
      .click({ position: point(pair, id), modifiers: ["Shift"] });
  await page.keyboard.press("Shift+F10");
  await item("Device and address").click();
  await item("Run for all (2)").click();
  await expect(page.getByRole("complementary")).toContainText(
    "2 of 2 succeeded",
  );
  await button("Undo").click();
  await expect(status).toHaveText("2 entities · 0 connections");
  await button("Redo").click();
  await expect(status).toHaveText("5 entities · 4 connections");
  const expanded = (await save()).file;
  expect(
    expanded.entities
      .filter((e) => e.key.type === "device")
      .map((e) => e.key.id),
  ).toEqual(["D001"]);
  const device = point(expanded, "D001");
  for (const id of ["U101", "U103"]) {
    const customer = point(expanded, id);
    await page.locator("canvas").click({
      position: {
        x: (customer.x + device.x) / 2,
        y: (customer.y + device.y) / 2,
      },
    });
    const panel = page.getByRole("complementary", {
      name: "Connection details",
    });
    await expect(panel).toContainText(id);
    await expect(panel).toContainText("D001");
    await button("Close details").click();
  }
  await exportGraph(info);
});

test("GitHub expansion settles a shared author and preserves the layout on save", async ({
  page,
}, info) => {
  const { button, item, save } = workspace(page);
  await page.route("https://api.github.com/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: route.request().url().includes("/search/")
        ? {
            items: [
              {
                id: 100,
                name: "demo",
                full_name: "team/demo",
                owner: { login: "team" },
                description: "Sample repository",
              },
            ],
          }
        : Array.from({ length: 6 }, (_, i) => ({
            id: i + 1,
            number: i + 1,
            title: "Change " + (i + 1),
            user: { id: 99, login: "casey" },
          })),
    }),
  );
  await page.goto("/");
  await button("Load configuration").click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("configurations/github.json");
  await button("Start empty workspace").click();
  const input = page.getByRole("searchbox");
  await input.fill("demo");
  await input.press("Enter");
  await page.getByRole("checkbox", { name: /team\/demo/ }).check();
  await button("Add selected (1)").click();
  await page.locator("canvas").click({ button: "right" });
  await item("Issues and pull requests").click();
  await expect(page.getByRole("status")).toHaveText(
    "8 entities · 12 connections",
  );
  await button("Close details").click();
  const { file } = await save();
  expect(new Set(file.entities.map((e) => e.x)).size).toBeGreaterThan(3);
  for (const theme of ["dark", "light"]) {
    if (theme === "light") await button("Light theme").click();
    await info.attach("GitHub layout " + theme, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  }
  expect((await save()).file.entities).toEqual(file.entities);
});
