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
  await page.getByRole("button", { name: /^Add all/ }).click();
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
  await page.getByRole("button", { name: /^Add all/ }).click();
  await counts(25);
  await expect(
    page.getByRole("button", { name: /^Outgoing payments/ }),
  ).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await counts(18);
  await inspect("U101");
  await expect(more).toContainText("10 of 17");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await counts(25);
});

test("choose payments across pages, cancel and undo without adding unselected connections", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const status = page.getByRole("status");
  async function open() {
    await page.getByRole("searchbox").fill("U101");
    await page.getByRole("button", { name: /^U101 ·/ }).click();
    await button("Outgoing payments").click();
  }
  const group = page.getByRole("group", { name: "Outgoing payments" });
  const choices = group.getByRole("checkbox");
  await open();
  await expect(choices).toHaveCount(11);
  await choices.nth(1).check();
  await choices.nth(3).check();
  await expect(status).toHaveText("7 entities · 6 connections");
  await info.attach("Selection dark", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await choices.nth(3).press("Escape");
  await expect(group).toHaveCount(0);
  await button("Close details").click();
  await button("Light theme").click();
  await open();
  await choices.first().check();
  await expect(button("Add all (10)")).toBeVisible();
  await choices.first().uncheck();
  await choices.nth(1).check();
  await button("Load more").click();
  await expect(choices).toHaveCount(18);
  await choices.last().check();
  await info.attach("Selection light", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await button("Add selected (2)").click();
  await expect(status).toHaveText("9 entities · 8 connections");
  await button("Outgoing payments").click();
  await expect(choices.nth(1)).toBeDisabled();
  await button("Cancel").click();
  await button("Undo").click();
  await expect(status).toHaveText("7 entities · 6 connections");
});
