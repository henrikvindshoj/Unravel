import { setupServer } from "msw/node";
import { afterEach, afterAll, expect } from "vitest";

export const server = setupServer();
const unexpected: string[] = [];
server.listen({
  onUnhandledRequest(request, print) {
    unexpected.push(request.method + " " + new URL(request.url).origin);
    print.error();
  },
});

afterEach(() => {
  server.resetHandlers();
  // A caller may have caught the rejected request. Still fail its test.
  expect(unexpected.splice(0), "Unexpected HTTP requests").toEqual([]);
});
afterAll(() => server.close());
