import { test, expect } from "./fixtures";
for (const motion of ["reduce", "no-preference"] as const) {
  test(
    "a new link between visible records only gets one highlight with motion " +
      motion,
    async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/?banking");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const counts = page.getByRole("status");
      const search = page.getByRole("searchbox");
      await button("Undo").click();
      await context.setOffline(true);
      await search.fill("L001");
      await page.getByRole("checkbox", { name: /Select Address L001/ }).check();
      await button("Add selected (1)").click();
      await expect(counts).toHaveText("4 entities · 2 connections");
      await search.fill("U101");
      await page
        .getByRole("search")
        .getByRole("button", { name: /^U101 ·/ })
        .click();
      const canvas = page.locator("canvas");
      // Record wide accent strokes so a slow assertion cannot miss the short highlight.
      await canvas.evaluate((el: HTMLCanvasElement) => {
        const ctx = el.getContext("2d")!;
        const stroke = ctx.stroke;
        ctx.stroke = function (path?: Path2D) {
          if (this.lineWidth > 6 && this.strokeStyle === "#69e0c3")
            el.dataset.emphasis = "yes";
          if (path) stroke.call(this, path);
          else Reflect.apply(stroke, this, []);
        };
      });
      if (motion === "no-preference") {
        await page.emulateMedia({ reducedMotion: motion });
        await expect(button("Replay layout")).toBeVisible();
      }
      await page.getByRole("button", { name: /^Device and address/ }).click();
      await page.getByRole("button", { name: /^Add all/ }).click();
      await expect(counts).toHaveText("4 entities · 3 connections");
      if (motion === "no-preference") {
        await expect(canvas).toHaveAttribute("data-emphasis", "yes");
        await page.emulateMedia({ reducedMotion: "reduce" });
        // The same control changes its name while the graph settles.
        // Wait for reduced motion to remove it before resetting the probe.
        await expect(
          page.getByRole("button", {
            name: /^(Replay layout|Settling…|Paused)$/,
          }),
        ).toHaveCount(0);
      }
      async function frames() {
        await page.evaluate(async () => {
          for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
        });
      }
      await frames();
      if (motion === "reduce")
        expect(await canvas.getAttribute("data-emphasis")).toBeNull();
      await canvas.evaluate((el) => el.removeAttribute("data-emphasis"));
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await expect(button("Replay layout")).toBeVisible();
      await button("Undo").click();
      await expect(counts).toHaveText("4 entities · 2 connections");
      await frames();
      await button("Redo").click();
      await expect(counts).toHaveText("4 entities · 3 connections");
      await frames();
      expect(await canvas.getAttribute("data-emphasis")).toBeNull();
    },
  );
}
