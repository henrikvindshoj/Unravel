import { expect, it, vi } from "vitest";
import {
  ConnectorRegistry,
  Unravel,
  validateConfiguration,
  type Connector,
  type ConnectorRequest,
  type ConnectorResponse,
} from "../packages/engine/src/index";
import github from "../configurations/github.json";

const request: ConnectorRequest = {
  api: "github",
  endpoint: "/issues",
  method: "GET",
};
const reply: ConnectorResponse = {
  status: 200,
  data: [{ id: 1 }],
  headers: { "x-total": "1" },
};
function connector() {
  return {
    execute: vi.fn<Connector["execute"]>().mockResolvedValue(reply),
    dispose: vi.fn(),
  };
}

it("dispatches mock, REST and host implementations by name before mount", async () => {
  const engine = new Unravel({ container: {} as HTMLElement });
  for (const name of ["mock", "rest", "local"]) {
    const transport = connector();
    engine.registerConnector(name, transport);
    expect(await engine.connectors.execute(name, request)).toBe(reply);
    expect(transport.execute).toHaveBeenCalledWith(
      request,
      expect.any(AbortSignal),
    );
  }
  const config = structuredClone(github);
  Object.assign(config.apis.github, { connector: "local" });
  expect(
    validateConfiguration(config, { connectors: engine.connectors.names }),
  ).toEqual([]);
  expect(validateConfiguration(config)).toHaveLength(1);
  engine.dispose();
  expect(engine.connectors.names).toEqual([]);
  expect(() => engine.registerConnector("mock", connector())).toThrow(
    /disposed/,
  );
});

it("rejects duplicate, invalid and unknown names without fallback or cross-engine lookup", async () => {
  const registry = new ConnectorRegistry();
  const original = connector();
  registry.register("rest", original);
  expect(() => registry.register("rest", connector())).toThrow(/Duplicate/);
  expect(() => registry.register("other", original)).toThrow(
    /already registered/,
  );
  expect(() => registry.register("  ", connector())).toThrow(/Invalid/);
  await expect(registry.execute("constructor", request)).rejects.toThrow(
    /Unknown/,
  );
  await expect(
    new ConnectorRegistry().execute("rest", request),
  ).rejects.toThrow(/Unknown/);
  expect(original.execute).not.toHaveBeenCalled();
  await registry.execute("rest", request);
  expect(original.execute).toHaveBeenCalledOnce();
});

it("replaces explicitly, cancelling only the previous implementation even if it ignores abort", async () => {
  const registry = new ConnectorRegistry();
  const old = connector(),
    next = connector(),
    other = connector();
  old.execute.mockImplementation(() => new Promise(() => {}));
  registry.register("mock", old);
  registry.register("local", other);
  const pending = registry.execute("mock", request);
  const concurrent = registry.execute("local", request);
  registry.register("mock", next, { replace: true });
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(old.execute.mock.calls[0]![1].aborted).toBe(true);
  expect(old.dispose).toHaveBeenCalledOnce();
  expect(await concurrent).toBe(reply);
  expect(await registry.execute("mock", request)).toBe(reply);
  expect(next.execute).toHaveBeenCalledOnce();
  registry.dispose();
  expect(old.dispose).toHaveBeenCalledOnce();
});

it("honours caller cancellation before and during dispatch and rejects late results", async () => {
  const registry = new ConnectorRegistry();
  const mock = connector();
  registry.register("mock", mock);
  const caller = new AbortController();
  const pending = registry.execute("mock", request, caller.signal);
  const other = registry.execute("mock", request);
  caller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await expect(
    registry.execute("mock", request, caller.signal),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(mock.execute).toHaveBeenCalledTimes(2);
  expect(await other).toBe(reply);
});

it("propagates synchronous and asynchronous connector errors", async () => {
  const registry = new ConnectorRegistry();
  const mock = connector();
  mock.execute
    .mockImplementationOnce(() => {
      throw new Error("sync failure");
    })
    .mockRejectedValueOnce(new Error("async failure"));
  registry.register("mock", mock);
  await expect(registry.execute("mock", request)).rejects.toThrow(
    "sync failure",
  );
  await expect(registry.execute("mock", request)).rejects.toThrow(
    "async failure",
  );
});

it("engine disposal aborts outstanding work and releases every connector once even if cleanup fails", async () => {
  const engine = new Unravel({ container: {} as HTMLElement });
  const first = connector(),
    second = connector();
  first.dispose.mockImplementation(() => {
    throw new Error("cleanup");
  });
  second.execute.mockImplementation(() => new Promise(() => {}));
  engine.registerConnector("mock", first);
  engine.registerConnector("rest", second);
  const pending = engine.connectors.execute("rest", request);
  expect(() => engine.dispose()).toThrow(AggregateError);
  engine.dispose();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(second.execute.mock.calls[0]![1].aborted).toBe(true);
  expect(first.dispose).toHaveBeenCalledOnce();
  expect(second.dispose).toHaveBeenCalledOnce();
  await expect(engine.connectors.execute("rest", request)).rejects.toThrow(
    /disposed/,
  );
});

it("isolates registrations and outstanding work across engines", async () => {
  const left = new Unravel({ container: {} as HTMLElement });
  const right = new Unravel({ container: {} as HTMLElement });
  const independent = connector();
  left.registerConnector("local", connector());
  right.registerConnector("local", independent);
  const pending = right.connectors.execute("local", request);
  left.dispose();
  expect(await pending).toBe(reply);
  expect(independent.dispose).not.toHaveBeenCalled();
  right.dispose();
  expect(independent.dispose).toHaveBeenCalledOnce();
});
