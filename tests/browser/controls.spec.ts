import { test, expect } from "./fixtures";

test("floating controls remain separate at desktop breakpoints", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?banking");
  await expect(page.getByText("Replay layout")).toBeEnabled({ timeout: 15000 });
  for (const width of [1024, 1199, 1200, 1251, 1280, 1360, 1400, 1440, 1920]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(page.getByRole("status")).toBeVisible();
    const conflicts = await page
      .locator('header>div,footer,nav,[aria-label="Graph camera"]')
      .evaluateAll((nodes) => {
        const boxes = nodes.map((node) => node.getBoundingClientRect());
        return nodes
          .filter((node, i) => {
            const b = node.getBoundingClientRect();
            return (
              b.left < 0 ||
              b.right > innerWidth ||
              b.bottom > innerHeight ||
              boxes.some(
                (a, j) =>
                  j !== i &&
                  a.left < b.right &&
                  a.right > b.left &&
                  a.top < b.bottom &&
                  a.bottom > b.top,
              )
            );
          })
          .map((node) => node.textContent);
      });
    expect(conflicts, String(width)).toEqual([]);
  }
});

function luminance(color: string) {
  const linear = (color.match(/\d+/g) ?? []).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("keyboard menu and search restore focus with readable controls in both themes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?banking");
  const menu = page.getByRole("button", { name: "Unravel workspace menu" });
  const search = page.getByRole("searchbox");
  for (const theme of ["dark", "light"]) {
    await expect(page.getByRole("main")).toHaveAttribute("data-theme", theme);
    await menu.press("Enter");
    await expect(
      page.getByRole("menuitem", { name: "Search records" }),
    ).toBeFocused();
    await page.keyboard.press("End");
    await expect(
      page.getByRole("menuitem", { name: "Back to home" }),
    ).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(
      page.getByRole("menuitem", { name: "Fit to screen" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await menu.press("ArrowDown");
    await expect(
      page.getByRole("menuitem", { name: "Search records" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await expect(search).toHaveCSS("outline-style", "solid");
    const pairs = await page
      .locator('footer,input,nav [aria-pressed="true"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const s = getComputedStyle(node);
          return {
            text: s.color,
            bg: s.backgroundColor,
            focus: s.outlineColor,
            placeholder: node.matches("input")
              ? getComputedStyle(node, "::placeholder").color
              : null,
          };
        }),
      );
    expect(pairs).toHaveLength(3);
    for (const pair of pairs) {
      expect(contrast(pair.text, pair.bg)).toBeGreaterThanOrEqual(4.5);
      if (pair.placeholder) {
        expect(contrast(pair.placeholder, pair.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(pair.focus, pair.bg)).toBeGreaterThanOrEqual(3);
      }
    }
    await search.fill("P1900");
    await search.press("ArrowDown");
    await expect(page.getByRole("button", { name: /P1900/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: "Close details" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(search).toBeFocused();
    if (theme === "dark") await page.getByText("Light theme").press("Enter");
  }
});

test("changing motion preference preserves graph edits, pause and redo", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?banking");
  await page.getByRole("button", { name: "Undo" }).click();
  const counts = page.getByRole("status");
  await expect(counts).toHaveText("3 entities · 2 connections");
  await page.getByRole("button", { name: "Pause physics" }).click();
  const paused = page.getByText("Paused", { exact: true });
  await expect(paused).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(paused).toBeHidden();
  await expect(counts).toHaveText("3 entities · 2 connections");
  await expect(
    page.getByRole("button", { name: "Resume physics" }),
  ).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(paused).toBeVisible();
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(counts).toHaveText("7 entities · 6 connections");
});
