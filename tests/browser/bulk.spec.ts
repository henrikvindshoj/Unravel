import { test, expect } from "./fixtures";
for (const failure of [false, true]) {
  test(
    failure
      ? "retry just Peter and retain Henrik’s results"
      : "expand both customers and undo as a group",
    async ({ page, context }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/?banking" + (failure ? "&recovery=bulk" : ""));
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await button("Reset zoom to 100%").click();
      await context.setOffline(true);
      await button("Undo").click();
      const counts = (n: number) =>
        expect(page.getByRole("status")).toHaveText(
          n + " entities · " + (n - 1) + " connections",
        );
      await counts(3);
      await page.keyboard.down("Shift");
      await page.mouse.click(286, 400);
      await page.mouse.click(1008, 400);
      await page.keyboard.up("Shift");
      await page.keyboard.press("Shift+F10");
      await page.getByRole("menuitem", { name: "Device and address" }).click();
      await page
        .getByRole("menuitem", { name: "Run for all (2)" })
        .press("Enter");
      const panel = page.getByRole("complementary");
      if (failure) {
        await counts(4);
        await expect(
          panel.getByRole("listitem").filter({ hasText: "Peter Madsen" }),
        ).toContainText("temporarily unavailable");
        await button("Retry failed (1)").click();
      }
      await counts(5);
      await expect(panel).toContainText("2 of 2 succeeded");
      await expect(panel.getByRole("listitem")).toHaveCount(2);
      await button("Undo").click();
      await counts(failure ? 4 : 3);
      await button("Redo").click();
      await counts(5);
    },
  );
}

test("retry leaves the successful customer's next page untouched", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking&recovery=bulk");
  await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
  await page.keyboard.down("Shift");
  await page.mouse.click(286, 400);
  await page.mouse.click(1008, 400);
  await page.keyboard.up("Shift");
  await page.mouse.click(286, 400, { button: "right" });
  await page.getByRole("menuitem", { name: "Outgoing payments" }).click();
  await page.getByRole("menuitem", { name: "Run for all (2)" }).click();
  const counts = (n: number) =>
    expect(page.getByRole("status")).toHaveText(
      n + " entities · " + (n - 1) + " connections",
    );
  await counts(17);
  await page.getByRole("button", { name: "Retry failed (1)" }).click();
  await counts(27);
  await expect(page.getByText("10 of 17 loaded", { exact: true })).toHaveCount(
    2,
  );
  await page.getByRole("button", { name: "Load more (2)" }).click();
  await counts(41);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await counts(27);
});
