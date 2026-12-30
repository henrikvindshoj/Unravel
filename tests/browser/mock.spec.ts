import { test, expect } from "./fixtures";

test("explore the four banking patterns with the network disconnected", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  await context.setOffline(true);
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
    if (label === "Outgoing payments") {
      const more = page.getByRole("button", {
        name: /^Load more · Outgoing payments/,
      });
      await expect(
        more.or(button.and(page.locator(":disabled"))),
      ).toBeVisible();
      if (await more.isVisible()) await more.click();
    }
    await expect(button).toBeDisabled();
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
});
