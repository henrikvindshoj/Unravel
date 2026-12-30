import { test, expect } from "./fixtures";

for (const motion of ["reduce", "no-preference"] as const) {
  test(
    "pause holds edits and additions until resume with motion " + motion,
    async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto("/?banking");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const canvas = page.locator("canvas");
      const replay = button("Replay layout");
      if (motion === "no-preference")
        await expect(replay).toBeEnabled({ timeout: 15000 });
      await button("Reset zoom to 100%").click();
      await button("Pause physics").click();
      await button("Undo").click();
      await expect(canvas).toHaveAttribute(
        "aria-label",
        "Connection graph, 3 entities",
      );
      await button("Redo").click();
      await expect(canvas).toHaveAttribute(
        "aria-label",
        "Connection graph, 7 entities",
      );
      await page.mouse.move(640, 400);
      await page.mouse.down();
      await page.mouse.move(640, 550, { steps: 5 });
      await page.mouse.up();
      await button("Unpin 1").click();
      await expect(button("Unpin 1")).toHaveCount(0);
      await expect(button("Resume physics")).toBeEnabled();
      // Allow queued redraws to run. The card should still be where it was dropped.
      const frame = () =>
        canvas.evaluate(async (node: HTMLCanvasElement) => {
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
          return node.toDataURL();
        });
      const frozen = await frame();
      expect((await frame()) === frozen).toBe(true);
      await page.mouse.click(640, 550);
      await expect(page.getByRole("complementary")).toContainText(
        "MacBook Pro",
      );
      await button("Close details").click();
      await button("Resume physics").click();
      if (motion === "no-preference") {
        await expect(button("Settling…")).toBeDisabled();
        await expect(replay).toBeEnabled({ timeout: 15000 });
      }
      await expect.poll(async () => (await frame()) !== frozen).toBe(true);
      await page.mouse.click(640, 400);
      await expect(page.getByRole("complementary")).toContainText(
        "MacBook Pro",
      );
      // Pause and resume do not add commands. Undo reverses the unpin.
      await button("Undo").click();
      await expect(button("Unpin 1")).toBeVisible();
    },
  );
}
