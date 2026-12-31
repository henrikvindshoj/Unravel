import { HttpNetworkFrame } from "msw/experimental";
import { setupServer } from "msw/node";
import { afterEach, afterAll, expect } from "vitest";

export const server = setupServer();
const unexpected: string[] = [];
server.listen({
  onUnhandledFrame({ frame }) {
    let description = frame.protocol;
    if (frame instanceof HttpNetworkFrame) {
      const { request } = frame.data;
      description = request.method + " " + new URL(request.url).origin;
    }
    unexpected.push(description);
    // MSW 3 passes requests through if this callback returns normally.
    throw new Error("Blocked unmocked request: " + description);
  },
});

afterEach(() => {
  server.resetHandlers();
  // A caller may have caught the rejected request. Still fail its test.
  expect(unexpected.splice(0), "Unexpected HTTP requests").toEqual([]);
});
afterAll(() => server.close());
