import { test, expect } from "./fixtures";

for (const [mode, message] of [
  ["slow", "Loading more…"],
  ["500", "The service is temporarily unavailable."],
  ["malformed", "The service returned invalid data."],
  ["401", "Demo session expired."],
] as const) {
  test(
    "offline banking recovery preserves the previous page after " + mode,
    async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/?banking&recovery=" + mode);
      const search = page.getByRole("searchbox");
      await expect(search).toBeVisible();
      await context.setOffline(true);
      await search.fill("Payment");
      const menu = page.getByRole("search");
      const button = (name: string) =>
        menu.getByRole("button", { name, exact: true });
      const rows = menu.getByRole("button", { name: /^P\d+ ·/ });
      await button("Load more").click();
      await expect(menu).toContainText(message);
      if (mode === "slow") {
        await button("Cancel").click();
        await expect(menu).toContainText("Search cancelled.");
      }
      await expect(rows).toHaveCount(20);
      await expect(rows.last()).toHaveText(/^P420 ·/);
      await button(mode === "401" ? "Renew demo session" : "Retry").press(
        "Enter",
      );
      await expect(rows).toHaveCount(40);
      await expect(rows.nth(20)).toHaveText(/^P421 ·/);
      await expect(rows.nth(20)).toBeFocused();
      await expect(menu).toContainText("40 of 1,500 results");
    },
  );
}

test("a pending continuation does not block a scenario change or affect its next search", async ({
  page,
}) => {
  await page.goto("/?banking&recovery=slow");
  await page.getByRole("searchbox").fill("Payment");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("Loading more…")).toBeVisible();
  await page.getByRole("button", { name: "Joint account" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await page.getByRole("searchbox").fill("A180");
  await expect(page.getByRole("search")).toContainText("1 of 1 result");
  await expect(page.getByText("Search cancelled.")).toHaveCount(0);
});
