import { test, expect } from "./fixtures";
test("time uses canvas records, returns to latest and leaves the graph intact", async ({
  page,
  browserName,
}) => {
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Explore time").click();
  await expect(page.getByText("Two different dates are needed")).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Payment cycle").click();
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 6 entities",
  );
  await button("Explore time").click();
  const graph = page.getByLabel("Time graph");
  await expect(page.locator("dialog time")).toContainText("03:00:00 UTC");
  const supported = await page.evaluate(
    () => !!document.createElement("canvas").getContext("webgl2"),
  );
  if (!supported) {
    await expect(page.getByRole("alert")).toContainText("WebGL");
  } else {
    await expect(graph).toHaveAttribute("data-view", "latest");
    await button("Explore history").click();
    await expect(page.locator("dialog time")).toContainText("02:00:00 UTC");
    await expect(graph).toHaveAttribute("data-view", "history", {
      timeout: 15000,
    });
    await button("Return to latest").click();
    await expect(graph).toHaveAttribute("data-view", "latest", {
      timeout: 15000,
    });
    if (browserName === "chromium") {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await button("Previous event").click();
      await expect(graph).toHaveAttribute("data-view", "history");
      await page.keyboard.press("End");
      await expect(graph).toHaveAttribute("data-view", "latest");
    }
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Connection graph, 6 entities",
  );
});
