import { expect, it, vi } from "vitest";
import {
  Unravel,
  describeCard,
  type UIAdapters,
} from "../packages/engine/src/index";

const key = { type: "customer", id: "01" };
const entity = { key, record: { name: "Alex" } };
const card = describeCard(entity, {
  label: "Customer",
  title: "{{name}}",
  icon: "UserRound",
  color: "#87b6ff",
  properties: [],
});
const point = { x: 22, y: 16 };
const handlers = () =>
  ({
    search: vi.fn(),
    details: vi.fn(),
    contextMenu: vi.fn(),
  }) satisfies UIAdapters;

it("runs without a DOM, canvas, or presentation callbacks", async () => {
  expect(typeof document).toBe("undefined");
  const engine = new Unravel();
  await engine.initialize();
  engine.graph.upsertEntity(entity);
  expect(engine.ui.search()).toBe(false);
  expect(engine.ui.details(card)).toBe(false);
  expect(engine.ui.contextMenu(card, point)).toBe(false);
  expect(engine.graph.selection()).toEqual([]);
  expect(engine.undo()).toBe(true);
  expect(engine.redo()).toBe(true);
  expect(engine.graph.getEntity(key)).toEqual(entity);
  expect(() => engine.fitToScreen()).toThrow(/initialized/);
  engine.dispose();
  engine.dispose();
  await expect(engine.initialize()).rejects.toThrow(/disposed/);
  expect(() => engine.graph.snapshot()).toThrow(/disposed/);
});

for (const slot of ["search", "contextMenu", "details"] as const) {
  it("replaces only " + slot + " and cancels its pending presentation", () => {
    const adapters = handlers();
    const engine = new Unravel({ adapters });
    engine.graph.upsertEntity(entity);
    function open() {
      engine.ui.search("Alex");
      engine.ui.contextMenu(card, point);
      engine.ui.details(card, "menu");
    }
    open();
    const replacement = vi.fn();
    engine.ui.replace(slot, replacement);
    for (const name of ["search", "contextMenu", "details"] as const) {
      const request = adapters[name].mock.calls[0]![0];
      expect(request.engine).toBe(engine);
      expect(request.signal.aborted).toBe(slot === name);
    }
    open();
    expect(replacement).toHaveBeenCalledOnce();
    for (const name of ["search", "contextMenu", "details"] as const)
      expect(adapters[name]).toHaveBeenCalledTimes(slot === name ? 1 : 2);
    const request = replacement.mock.calls[0]![0];
    expect(request.signal.aborted).toBe(false);
    engine.ui.replace(slot, undefined);
    expect(request.signal.aborted).toBe(true);
    open();
    expect(replacement).toHaveBeenCalledOnce();
    engine.dispose();
    for (const name of ["search", "contextMenu", "details"] as const)
      expect(adapters[name].mock.calls.at(-1)![0].signal.aborted).toBe(true);
  });
}

it("isolates adapter inputs, selection, history, connectors and disposal by instance", async () => {
  const requests: AbortSignal[] = [];
  const adapters: UIAdapters = {
    contextMenu: ({ selection, card, signal }) => {
      selection.length = 0;
      card.title = "Changed";
      requests.push(signal);
    },
  };
  const engines = [
    new Unravel({ adapters }),
    new Unravel({ adapters }),
  ] as const;
  const [left, right] = engines;
  for (const [index, engine] of engines.entries()) {
    engine.graph.upsertEntity(entity);
    engine.registerConnector("local", {
      execute: async () => ({ status: 200, data: index }),
    });
  }
  left.ui.contextMenu(card, point);
  expect(card.title).toBe("Alex");
  expect(left.graph.selection()).toEqual([key]);
  expect(right.graph.selection()).toEqual([]);
  right.ui.contextMenu(card, point);
  left.undo();
  expect(right.graph.getEntity(key)).toEqual(entity);
  left.dispose();
  expect(requests.map((s) => s.aborted)).toEqual([true, false]);
  expect(
    await right.connectors.execute("local", { api: "local", endpoint: "/" }),
  ).toEqual({ status: 200, data: 1 });
  right.ui.close("contextMenu");
  expect(requests[1]!.aborted).toBe(true);
  right.dispose();
});
