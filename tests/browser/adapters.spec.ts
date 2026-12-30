import { test, expect } from "./fixtures";
test("two embedded graphs keep independent adapters, edits, keyboard actions and undo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/vanilla.html?adapters");
  const left = page.getByRole("region", { name: "Household" });
  const right = page.getByRole("region", { name: "Business" });
  const graph = left.getByLabel("Household canvas");
  await expect(page.locator("canvas")).toHaveCount(2);
  await graph.press("/");
  await expect(left.getByRole("searchbox")).toBeFocused();
  await left.getByRole("searchbox").fill("Henrik");
  await left.getByRole("searchbox").press("Enter");
  await expect(left.locator("output")).toHaveText("Henrik Larsen · Aarhus");
  await right.getByRole("combobox").selectOption("json");
  await right.getByRole("searchbox").fill("Operations");
  await right.getByRole("button", { name: "Find" }).click();
  const other = right.locator("output");
  await expect(other).toContainText('"name": "Operations"');
  await graph.press("Shift+F10");
  await left.getByRole("button", { name: "Remove Henrik Larsen" }).click();
  await expect(left.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 1 entities",
  );
  await expect(right.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 2 entities",
  );
  await expect(right.getByRole("button", { name: "Undo" })).toBeDisabled();
  await left.getByRole("button", { name: "Undo" }).click();
  await expect(left.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 2 entities",
  );
  await expect(other).toContainText('"name": "Operations"');
  await left.locator("canvas").click();
  await expect(left.locator("output")).toHaveText("Owns · 03");
  await right.locator("canvas").click();
  await expect(other).toContainText('"owner": "Alice Holm"');
  await expect(left.locator("output")).toHaveText("Owns · 03");
});
test("the banking canvas opens the React search adapter with slash", async ({
  page,
}) => {
  await page.goto("/?banking");
  await page.getByLabel("Graph canvas").press("/");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(page.getByRole("searchbox")).toHaveValue("");
});
