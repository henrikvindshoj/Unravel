import { test, expect } from "./fixtures";
test("the built shell renders and resizes one graph across theme changes", async ({
  page,
}) => {
  await page.goto("/");
  const graph = page.getByRole("img", { name: "Empty connection graph" });
  await expect(graph).toBeVisible();
  await expect(page.getByRole("heading", { name: "Unravel" })).toBeVisible();
  await expect(page.getByText("0 entities · 0 connections")).toBeVisible();
  await expect(page.getByRole("main")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Light theme" }).click();
  await expect(page.getByRole("main")).toHaveAttribute("data-theme", "light");
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(graph).toHaveAttribute("width", "1024");
  await expect(graph).toHaveAttribute("height", "768");
  await page.getByRole("link", { name: "Plain TypeScript example" }).click();
  await expect(page).toHaveURL(/\/vanilla\.html$/);
  await expect(
    page.getByRole("img", { name: "Connection graph, 7 entities" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Unravel/ }).click();
  await expect(page.getByRole("button", { name: "Light theme" })).toBeVisible();
});
