import { test, expect } from "./fixtures";
for (const theme of ["dark", "light"]) {
  test(
    "expand Peter's visible payments one level in " + theme,
    async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1280, height: 940 });
      await page.goto("/?banking");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const check = (name: RegExp) => page.getByRole("checkbox", { name });
      if (theme === "light") await button("Light theme").click();
      const search = page.getByRole("searchbox");
      await search.fill("U183");
      await check(/Select Customer U183/).check();
      await button("Add selected (1)").click();
      await search.fill("U183");
      await page.getByRole("button", { name: /^U183 ·/ }).click();
      await button("Outgoing payments").click();
      await page.getByLabel("Filter field").selectOption("amount");
      await page.getByLabel("Comparison").selectOption("gt");
      await page.getByLabel("Filter loaded connections").fill("5000");
      await button("Add matches (5)").click();
      const status = page.getByRole("status");
      const before = await status.innerText();
      const count = Number(before.split(" ")[0]);
      await button("Expand from Outgoing payments (5)").click();
      await expect(button("Expand all")).toBeDisabled();
      await check(/^P656/).uncheck();
      await check(/Receiving customer/).check();
      await check(/Receiving company/).check();
      await button("Preview").click();
      const preview = page.getByRole("group", { name: "Preview connections" });
      await expect(preview).toContainText("4 loaded");
      await expect(preview).not.toContainText("P656");
      await info.attach("payment-preview-" + theme, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      await page.getByLabel("Filter loaded connections").fill("Ida*");
      await expect(preview).toContainText("1 of 4");
      await check(/P831 → Ida Dahl/).check();
      await expect(status).toHaveText(before);
      await button("Add selected (1)").click();
      await expect(status).toContainText(count + 1 + " entities");
      await button("Undo").click();
      await expect(status).toHaveText(before);
      await search.fill("U183");
      await page.getByRole("button", { name: /^U183 ·/ }).click();
      await button("Expand from Outgoing payments (5)").click();
      await check(/Receiving customer/).check();
      await check(/Receiving company/).check();
      await button("Expand all").click();
      await expect(status).toContainText(count + 5 + " entities");
      await button("Undo").click();
      await expect(status).toHaveText(before);
    },
  );
}
