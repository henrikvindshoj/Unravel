import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { extname, join, relative } from "node:path";
import { expect, test } from "./fixtures";

const dist = "apps/web/dist";
const mime: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".txt": "text/plain",
  ".md": "text/plain",
};

// Serve the built files verbatim. Missing paths never fall back to index.html.
async function serve(prefix: string) {
  const files = new Map<string, Buffer>();
  for (const name of await readdir(dist, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!name.isFile()) continue;
    const path = join(name.parentPath, name.name);
    const url = prefix + relative(dist, path).replaceAll("\\", "/");
    files.set(url, await readFile(path));
  }
  const server = createServer((req, res) => {
    const path = new URL(req.url!, "http://localhost").pathname;
    const key = path === prefix ? prefix + "index.html" : path;
    const body = files.get(key);
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        "Content-Type": mime[extname(key)] + "; charset=utf-8",
      })
      .end(body);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing HTTP port");
  return { server, files, base: "http://127.0.0.1:" + address.port + prefix };
}

for (const prefix of ["/", "/Unravel/"]) {
  test("static distribution at " + prefix, async ({ page, context }) => {
    const { server, files, base } = await serve(prefix);
    try {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.name));
      page.on("response", (response) => {
        if (!response.ok()) errors.push(String(response.status()));
      });
      await page.route("**/*", (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (
          req.method() === "GET" &&
          url.href.startsWith(base) &&
          (url.pathname === prefix || files.has(url.pathname))
        )
          return route.continue();
        errors.push("unexpected " + req.resourceType());
        return route.abort();
      });
      await context.routeWebSocket("**/*", (socket) => {
        errors.push("socket");
        return socket.close();
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(base);
      const link = (name: RegExp) => page.getByRole("link", { name });
      const checkAssets = async () => {
        const paths = await page
          .locator("script[src],link[href]")
          .evaluateAll((nodes) =>
            nodes.map((n) => n.getAttribute("src") ?? n.getAttribute("href")!),
          );
        expect(paths.length).toBeGreaterThan(0);
        for (const path of paths) {
          expect(path).toMatch(/^\.\/assets\//);
          expect(files.has(new URL(path, base).pathname)).toBe(true);
        }
      };
      await checkAssets();
      const archive = await link(/Archived interactive prototype/).getAttribute(
        "href",
      );
      expect(archive).toBeTruthy();
      expect(
        new URL(archive!, base).href.startsWith(base + "assets/unravel-v1-"),
      ).toBe(true);
      expect(files.has(new URL(archive!, base).pathname)).toBe(true);
      await link(/Plain TypeScript example/).click();
      await expect(page).toHaveURL(base + "vanilla.html");
      await checkAssets();
      await expect(page.locator("canvas")).toHaveCount(1);
      await link(/Two embedded graphs/).click();
      await expect(page.locator("canvas")).toHaveCount(2);
      await link(/Unravel/).click();
      await expect(page).toHaveURL(base);
      await link(/Open banking preview/).click();
      await expect(page).toHaveURL(base + "?banking");
      await expect(page.getByRole("status")).toHaveText(
        "7 entities · 6 connections",
      );
      await context.setOffline(true);
      await page.getByText("Light theme").click();
      await page.setViewportSize({ width: 1024, height: 768 });
      await expect(page.locator("canvas")).toHaveCount(1);
      await page.getByRole("searchbox").fill("U101");
      await page.getByRole("button", { name: /^U101 ·/ }).click();
      await page.getByRole("button", { name: /^Outgoing payments/ }).click();
      await page.getByRole("button", { name: /^Add all/ }).click();
      await expect(page.getByRole("status")).toHaveText(
        "17 entities · 16 connections",
      );
      expect(errors).toEqual([]);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
}
