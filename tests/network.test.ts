import { expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "./network";

const url = "https://bank.example.test/customers";
it("serves synthetic responses for one test", async () => {
  server.use(http.get(url, () => HttpResponse.json([{ id: "U101" }])));
  expect(await (await fetch(url)).json()).toEqual([{ id: "U101" }]);
});
it("starts without handlers registered by other tests", () => {
  expect(server.listHandlers()).toHaveLength(0);
});
