import { expect, it, vi, afterEach } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "./network";
import {
  loadConfiguration,
  configurationByteLimit,
} from "../packages/engine/src/index";
import bank from "../configurations/banking.json";
import github from "../configurations/github.json";

const url = "https://files.example.test/config.json";
afterEach(() => vi.unstubAllGlobals());

it.each([bank, github])("reads $name from a local file", async (config) => {
  await expect(
    loadConfiguration(new File([JSON.stringify(config)], "config.json")),
  ).resolves.toEqual(config);
});
it("loads only the requested document without credentials or redirects", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  server.use(http.get(url, () => HttpResponse.json(bank)));
  try {
    await expect(loadConfiguration(url)).resolves.toEqual(bank);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      new URL(url),
      expect.objectContaining({
        method: "GET",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        mode: "cors",
        cache: "no-store",
      }),
    );
  } finally {
    fetch.mockRestore();
  }
});
it.each([
  "file:///config.json",
  "/config",
  "http://example.test",
  "https://user:pass@example.test",
  "https://example.test/#secret",
])("rejects unsafe source %s before fetching", async (source) => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(loadConfiguration(source)).rejects.toThrow("HTTPS");
  expect(fetch).not.toHaveBeenCalled();
});
it("reports malformed JSON, reserved keys and configuration paths", async () => {
  await expect(loadConfiguration(new Blob(["{"]))).rejects.toThrow(
    "Invalid JSON",
  );
  await expect(
    loadConfiguration(new Blob(['{"meta":{"__proto__":{}}}'])),
  ).rejects.toThrow("reserved");
  await expect(
    loadConfiguration(new Blob([JSON.stringify({ ...bank, version: "old" })])),
  ).rejects.toMatchObject({ errors: [{ path: "$.version" }] });
  const invalid = structuredClone(bank);
  invalid.search[0]!.api = "unknown";
  await expect(
    loadConfiguration(new Blob([JSON.stringify(invalid)])),
  ).rejects.toMatchObject({ errors: [{ path: "$.search[0].api" }] });
});
it("enforces byte limits for files and streamed responses", async () => {
  const bytes = new Uint8Array(configurationByteLimit + 1);
  await expect(loadConfiguration(new Blob([bytes]))).rejects.toThrow("1 MiB");
  server.use(http.get(url, () => new HttpResponse(bytes)));
  await expect(loadConfiguration(url)).rejects.toThrow("1 MiB");
});
it("reports HTTP failure without including response text", async () => {
  server.use(http.get(url, () => new HttpResponse("private", { status: 403 })));
  await expect(loadConfiguration(url)).rejects.toThrow(
    /^The server returned HTTP 403 without a usable configuration\.$/,
  );
});
it("aborts both before dispatch and while reading a stalled body", async () => {
  const cancel = vi.fn();
  let ready!: () => void;
  const started = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const stream = new ReadableStream<Uint8Array>(
    {
      pull() {
        ready();
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  const fetch = vi.fn().mockResolvedValue(new Response(stream));
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  await expect(
    loadConfiguration(url, { signal: AbortSignal.abort() }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
  const loading = loadConfiguration(url, { signal: controller.signal });
  await started;
  controller.abort();
  await expect(loading).rejects.toMatchObject({ name: "AbortError" });
  expect(cancel).toHaveBeenCalled();
});
