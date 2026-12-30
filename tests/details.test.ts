import { it, expect, vi } from "vitest";
import {
  Unravel,
  type Configuration,
  type Connector,
} from "../packages/engine/src/index";
import demo from "../apps/web/src/demo/preview.json";

const customer = {
  key: { type: "customer", id: "001" },
  record: { id: "001", name: "Alex", city: "Aarhus" },
};
function setup() {
  const config = structuredClone(demo) as Configuration;
  const engine = new Unravel({ container: {} as HTMLElement });
  const execute = vi
    .fn<Connector["execute"]>()
    .mockResolvedValue({ status: 200, data: { id: "001", city: "Oslo" } });
  engine.registerConnector("mock", { execute });
  return { config, engine, execute };
}

it("retrieves a fresh projection per inspection by default without modifying the source or graph", async () => {
  const { config, engine, execute } = setup();
  expect(
    await engine.loadEntityDetails(config, customer, "add"),
  ).toBeUndefined();
  expect(execute).not.toHaveBeenCalled();
  engine.graph.upsertEntity(customer);
  const inspect = () =>
    engine.loadEntityDetails(config, customer, "inspect", {
      parent: customer.key,
    });
  expect((await inspect())?.record).toEqual({
    id: "001",
    name: "Alex",
    city: "Oslo",
  });
  execute.mockResolvedValueOnce({
    status: 200,
    data: { id: "001", city: "London" },
  });
  expect((await inspect())?.record.city).toBe("London");
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[0]![0].variables).toEqual(customer.record);
  expect(engine.graph.getEntity(customer.key)?.record.city).toBe("Aarhus");
  engine.dispose();
});

it("only loads on a new addition and replays its enriched record without refetching", async () => {
  const { config, engine, execute } = setup();
  config.entities.customer!.details!.policy = "add";
  const load = () => engine.loadEntityDetails(config, customer, "add");
  const added = await load();
  engine.graph.upsertEntity(added!);
  await load();
  await engine.loadEntityDetails(config, customer, "inspect");
  engine.undo();
  engine.redo();
  expect(engine.graph.getEntity(customer.key)?.record.city).toBe("Oslo");
  expect(execute).toHaveBeenCalledTimes(1);
  engine.graph.removeEntity(customer.key);
  await load();
  expect(execute).toHaveBeenCalledTimes(2);
  engine.dispose();
});

it("never dispatches manual details implicitly or undeclared details at all", async () => {
  const { config, engine, execute } = setup();
  config.entities.customer!.details!.policy = "manual";
  for (const trigger of ["add", "inspect", "inspect"] as const)
    await engine.loadEntityDetails(config, customer, trigger);
  expect(execute).not.toHaveBeenCalled();
  await engine.loadEntityDetails(config, customer, "manual");
  await engine.loadEntityDetails(config, customer, "manual");
  delete config.entities.customer!.details;
  await engine.loadEntityDetails(config, customer, "manual");
  expect(execute).toHaveBeenCalledTimes(2);
  engine.dispose();
});

it.each([
  { status: 500, data: null },
  { status: 200, data: { id: "002" } },
  { status: 200, data: [] },
  { status: 200, data: [{ id: "001" }, { id: "001" }] },
])(
  "preserves the original record after a failed or unmatched response %#",
  async (response) => {
    const { config, engine, execute } = setup();
    engine.graph.upsertEntity(customer);
    const before = engine.graph.snapshot();
    execute.mockResolvedValueOnce(response);
    await expect(
      engine.loadEntityDetails(config, customer, "inspect"),
    ).rejects.toMatchObject({
      category: response.status === 500 ? "server" : "malformed",
    });
    expect(engine.graph.snapshot()).toEqual(before);
    expect(execute).toHaveBeenCalledTimes(1);
    engine.dispose();
  },
);

it("discards a pending detail when the inspected entity is removed and restored", async () => {
  const { config, engine, execute } = setup();
  engine.graph.upsertEntity(customer);
  execute.mockImplementation(() => new Promise(() => {}));
  const pending = engine.loadEntityDetails(config, customer, "inspect");
  engine.graph.removeEntity(customer.key);
  engine.undo();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(engine.graph.getEntity(customer.key)).toEqual(customer);
  engine.dispose();
});
