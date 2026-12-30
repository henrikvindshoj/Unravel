import { test, expect } from "./fixtures";
test("resume a customer's payments after inspecting a receiver, then undo just page two", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/?banking");
  await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
  await context.setOffline(true);
  async function inspect(id: string) {
    await page.getByRole("searchbox").fill(id);
    await page
      .getByRole("search")
      .getByRole("button", { name: new RegExp("^" + id + " ·") })
      .click();
    await expect(page.getByRole("complementary")).toContainText(id);
  }
  const counts = async (n: number) =>
    expect(page.getByRole("status")).toHaveText(
      n + " entities · " + (n - 1) + " connections",
    );
  await page.mouse.click(286, 400, { button: "right" });
  await page.getByRole("menuitem", { name: "Outgoing payments" }).click();
  await counts(17);
  await inspect("P401");
  await page.getByRole("button", { name: /^Receiving customer/ }).click();
  await counts(18);
  await inspect("U102");
  await inspect("U103");
  await expect(
    page.getByRole("button", { name: /^Outgoing payments/ }),
  ).toBeEnabled();
  await inspect("U101");
  const more = page.getByRole("button", {
    name: /^Load more · Outgoing payments/,
  });
  await expect(more).toContainText("10 of 17");
  await more.click();
  await counts(25);
  await expect(
    page.getByRole("button", { name: /^Outgoing payments/ }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await counts(18);
  await inspect("U101");
  await expect(more).toContainText("10 of 17");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await counts(25);
});
