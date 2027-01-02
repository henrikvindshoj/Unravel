import { test, expect } from "./fixtures";

test("detail policies apply to offline inspection, additions, replay and manual retries", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking&recovery=details");
  const search = page.getByRole("searchbox");
  const panel = page.getByRole("complementary");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(search).toBeVisible();
  await context.setOffline(true);
  async function inspect(id: string) {
    await search.fill(id);
    await page
      .getByRole("search")
      .getByRole("button", { name: new RegExp("^" + id + " ·") })
      .click();
    await expect(panel).toContainText(id);
  }
  await inspect("U101");
  await expect(panel).toContainText("Accounts2");
  await panel.getByRole("button", { name: /Show account/ }).click();
  await page.getByRole("button", { name: /^Add all/ }).click();
  await expect(page.getByText("8 entities · 7 connections")).toBeVisible();
  await button("Undo").click();
  await inspect("A121");
  await expect(panel).toContainText("Outside this view");
  await expect(panel).not.toContainText("Total payments");
  await button("Redo").click();
  await inspect("A121");
  await expect(panel).toContainText(/Total payments\d+/);
  await inspect("A001");
  await expect(panel).toContainText(/Total payments\d+/);
  await inspect("P401");
  await expect(panel).not.toContainText("Reference");
  await button("Load details").click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel).toContainText("DKK 1250");
  await expect(panel).toContainText("FromA001");
  await button("Retry details").click();
  await expect(panel).toContainText("ReferenceDEMO-P401");
  await page.keyboard.press("Escape");
  await inspect("P401");
  await expect(button("Load details")).toBeVisible();
  await expect(panel).not.toContainText("Reference");
  await button("Load details").click();
  await expect(panel).toContainText("ReferenceDEMO-P401");
});
