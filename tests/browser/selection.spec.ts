import { test, expect } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/?banking");
  await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
});

test("Shift-drag adds intersecting cards in reverse without panning or inspecting", async ({
  page,
}) => {
  const count = page.getByRole("button", { name: /Clear selection/ });
  await page.keyboard.down("Shift");
  await page.mouse.click(1008, 400);
  await expect(count).toContainText("1 selected");
  await page.mouse.move(680, 460);
  await page.mouse.down();
  await page.mouse.move(350, 350, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(count).toContainText("3 selected");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.keyboard.down("Shift");
  await page.mouse.click(640, 400);
  await expect(count).toContainText("2 selected");
  await page.mouse.click(200, 400);
  await expect(count).toContainText("1 selected");
  await page.mouse.click(1080, 400);
  await page.keyboard.up("Shift");
  await expect(count).toHaveCount(0);
  await page.mouse.click(640, 400);
  await expect(count).toContainText("1 selected");
  await expect(page.getByRole("complementary")).toContainText("MacBook Pro");
  await count.click();
  await expect(count).toHaveCount(0);
  await expect(page.getByRole("complementary")).toHaveCount(0);
});

test("hover preserves direct neighbours and fades indirect cards until exit", async ({
  page,
}) => {
  const canvas = page.locator("canvas");
  // Compare the brightest text in each card with its own resting value.
  const brightness = () =>
    canvas.evaluate((node: HTMLCanvasElement) => {
      const ctx = node.getContext("2d")!;
      const ratio = node.width / node.clientWidth;
      return [640, 1008].map((x) => {
        const pixels = ctx.getImageData(
          (x - 70) * ratio,
          345 * ratio,
          140 * ratio,
          95 * ratio,
        ).data;
        let max = 0;
        for (let i = 0; i < pixels.length; i += 4)
          max = Math.max(max, pixels[i]!);
        return max;
      });
    });
  await page.mouse.move(60, 300);
  await expect
    .poll(async () => (await brightness()).every((value) => value > 160))
    .toBe(true);
  const rest = await brightness();
  await page.mouse.move(270, 400);
  await expect
    .poll(async () => (await brightness())[1]!)
    .toBeLessThan(rest[1]! / 2);
  expect((await brightness())[0]).toBe(rest[0]);
  await page.mouse.move(60, 300);
  await expect.poll(brightness).toEqual(rest);
});
