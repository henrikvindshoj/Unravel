import { test, expect } from "./fixtures";

test("explore the four banking patterns with the network disconnected", async ({
  page,
  context,
}, info) => {
  // Retain categories only. No raw URLs, request bodies, headers or records.
  const startup: string[] = [];
  const offline: string[] = [];
  let disconnected = false;
  let sockets = 0;
  await context.routeWebSocket("**/*", (socket) => {
    sockets++;
    return socket.close();
  });
  context.on("request", (request) => {
    const row = request.method() + " " + request.resourceType();
    (disconnected ? offline : startup).push(row);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  await context.setOffline(true);
  disconnected = true;
  async function inspect(id: string) {
    await search.fill(id);
    await page
      .getByRole("search")
      .getByRole("button", { name: new RegExp("^" + id + " ·") })
      .click();
    await expect(page.getByRole("complementary")).toContainText(id);
  }
  async function expand(label: string, count?: number) {
    const button = page
      .getByRole("complementary")
      .getByRole("button", { name: new RegExp("^" + label) });
    await button.click();
    const add = page.getByRole("button", { name: /^Add all/ });
    if (label === "Receiving company") {
      const group = page.getByRole("group", { name: label });
      await expect(
        group.getByRole("checkbox", { name: /On canvas/ }),
      ).toBeDisabled();
      await group.getByRole("button", { name: "Close" }).click();
      return;
    }
    await add.click();
    await expect(page.getByRole("group", { name: label })).toHaveCount(0);
    const more = page.getByRole("button", {
      name: /^Load more · Outgoing payments/,
    });
    if (label === "Outgoing payments" && (await more.isVisible())) {
      await more.click();
      await add.click();
    }
    await expect(button).toHaveAttribute("aria-expanded", "false");
    if (count !== undefined) await expect(button).toContainText(String(count));
  }
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const counts = async (value: string) =>
    expect(page.getByText(value, { exact: true })).toBeVisible();
  await button("Undo").click();
  for (const id of ["U101", "U103"]) {
    await inspect(id);
    await expand("Device and address", 1);
  }
  await counts("5 entities · 4 connections");
  await inspect("U101");
  await expand("Outgoing payments", 17);
  await counts("22 entities · 21 connections");
  await button("Undo").click();
  await counts("15 entities · 14 connections");
  await button("Undo").click();
  await counts("5 entities · 4 connections");
  await button("Payment cycle").click();
  await button("Discard changes").click();
  await button("Undo").click();
  await inspect("U102");
  await expand("Outgoing payments");
  await inspect("P402");
  await expand("Receiving customer", 1);
  await inspect("U103");
  await expand("Outgoing payments");
  await inspect("P403");
  await expand("Receiving customer", 1);
  await button("Common recipient").click();
  await button("Discard changes").click();
  for (const id of ["P404", "P405", "P406"]) {
    await inspect(id);
    await expand("Receiving company", 1);
  }
  await counts("7 entities · 6 connections");
  await button("Joint account").click();
  for (const id of ["C001", "C002"]) {
    await inspect(id);
    await expand("Show account", 2);
  }
  await counts("9 entities · 8 connections");
  await inspect("A180");
  await expect(page.getByRole("complementary")).toContainText(
    "Nordhavn Studio & Fjord Supply",
  );

  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
  }));
  const trace = {
    startup,
    offline,
    sockets,
    cookies: (await context.cookies()).length,
    storage,
  };
  await info.attach("Offline network and storage audit", {
    body: JSON.stringify(trace, null, 2),
    contentType: "application/json",
  });
  expect(startup).toContain("GET document");
  expect(
    startup.every((row) =>
      /^GET (document|script|stylesheet|image|font)$/.test(row),
    ),
  ).toBe(true);
  expect(trace).toMatchObject({
    offline: [],
    sockets: 0,
    cookies: 0,
    storage: { local: 0, session: 0, databases: 0, caches: 0 },
  });
});
