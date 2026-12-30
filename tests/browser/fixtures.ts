import { test as base, expect } from "@playwright/test";

export const test = base.extend<{ networkGuard: void }>({
  networkGuard: [
    async ({ context, baseURL }, use) => {
      const unexpected: string[] = [];
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        // WebKit exposes the local PNG preview as an intercepted blob image.
        if (
          url.protocol === "blob:" &&
          url.origin === baseURL &&
          request.resourceType() === "image" &&
          request.method() === "GET"
        )
          return route.continue();
        const asset =
          ["/", "/index.html", "/vanilla.html"].includes(url.pathname) ||
          url.pathname.startsWith("/assets/");
        if (
          url.origin === baseURL &&
          request.method() === "GET" &&
          asset &&
          ["document", "image", "script", "stylesheet", "font"].includes(
            request.resourceType(),
          )
        ) {
          return route.continue();
        }
        unexpected.push(request.method() + " " + url.origin);
        return route.abort();
      });
      await use();
      expect(unexpected, "Unexpected HTTP requests").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };
