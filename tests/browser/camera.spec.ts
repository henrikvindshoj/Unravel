import { test, expect } from "./fixtures";
test("pan without inspecting, zoom under the cursor and fit back to the device", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const canvas = page.locator("canvas");
  const details = page.getByRole("complementary");
  const reset = page.getByRole("button", { name: "Reset zoom to 100%" });
  const fit = page.getByRole("button", { name: "Fit graph" });
  await reset.click();
  await page.mouse.move(70, 315);
  await page.mouse.down();
  await page.mouse.move(350, 365, { steps: 5 });
  await page.mouse.up();
  await expect(details).toHaveCount(0);
  await canvas.click({ position: { x: 920, y: 450 } });
  await expect(details).toContainText("MacBook Pro");
  await page.getByRole("button", { name: "Close details" }).click();
  await canvas.dispatchEvent("wheel", {
    clientX: 920,
    clientY: 450,
    deltaY: -300,
    ctrlKey: true,
  });
  await expect(reset).toHaveText("300%");
  await expect(
    page.getByRole("button", { name: "Zoom in", exact: true }),
  ).toBeDisabled();
  await canvas.click({ position: { x: 920, y: 450 } });
  await expect(details).toContainText("MacBook Pro");
  await fit.click();
  await expect(details).toHaveCount(0);
  await canvas.click({ position: { x: 640, y: 400 } });
  await expect(details).toContainText("MacBook Pro");
  await page.getByRole("button", { name: "Close details" }).click();
  await canvas.dispatchEvent("wheel", {
    clientX: 640,
    clientY: 400,
    deltaY: 3000,
  });
  await expect(reset).toHaveText("12%");
  await expect(
    page.getByRole("button", { name: "Zoom out", exact: true }),
  ).toBeDisabled();
  await reset.click();
  await expect(reset).toHaveText("100%");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(reset).toHaveText("120%");
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(reset).toHaveText("100%");
  for (let i = 0; i < 5; i++)
    await canvas.dispatchEvent("wheel", { deltaX: 38, deltaY: -30 });
  await expect(reset).toHaveText("100%");
  await canvas.click({ position: { x: 450, y: 550 } });
  await expect(details).toContainText("MacBook Pro");
});
test("fit animates and manual zoom interrupts the transition", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?banking");
  await expect(page.getByText("Replay layout")).toBeEnabled({ timeout: 15000 });
  const fit = page.getByRole("button", { name: "Fit graph" });
  const reset = page.getByRole("button", { name: "Reset zoom to 100%" });
  await page
    .locator("canvas")
    .dispatchEvent("wheel", { deltaY: -3000, clientX: 20, clientY: 300 });
  await expect(reset).toHaveText("300%");
  await fit.click();
  await expect
    .poll(async () => parseInt(await reset.innerText()))
    .toBeLessThanOrEqual(115);
  await fit.click();
  await reset.click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const start = performance.now();
        function frame() {
          if (performance.now() - start > 300) resolve();
          else requestAnimationFrame(frame);
        }
        frame();
      }),
  );
  await expect(reset).toHaveText("100%");
});

test("fitting tracks expanded cards and reclaims the inspector width", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 950 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("searchbox").fill("U101");
  await page.getByRole("button", { name: /^U101 ·/ }).click();
  await button("Outgoing payments").click();
  await button("Add all (10)").click();
  await expect(page.getByRole("status")).toHaveText(
    "17 entities · 16 connections",
  );
  const pixels = async () => {
    await page.mouse.move(8, 8);
    return page.locator("canvas").evaluate(async (node: HTMLCanvasElement) => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return node.toDataURL();
    });
  };
  const beside = await pixels();
  await button("Close details").click();
  const full = await pixels();
  expect(full === beside).toBe(false);
  await info.attach("expanded-graph", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await button("Fit graph").click();
  expect((await pixels()) === full).toBe(true);
});
