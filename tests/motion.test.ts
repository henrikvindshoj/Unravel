import { expect, it } from "vitest";
import { GraphMotion } from "../packages/engine/src/renderer/motion";
import { CardScene } from "../packages/engine/src/renderer/scene";
import { identity, linkIdentity } from "../packages/engine/src/core/graph";

const a = { type: "person", id: "a" },
  b = { type: "person", id: "b" };
const link = { key: { type: "payment", id: "1" }, from: a, to: b, record: {} };
const another = { ...link, key: { ...link.key, id: "2" } };
const change = { transactionId: 1, changed: [], added: [], removed: [] };
function scene() {
  return new CardScene(
    {
      measureText: () => ({ width: 10 }),
    } as unknown as CanvasRenderingContext2D,
    {
      cards: {},
      read: () => ({
        entities: [a, b].map((key) => ({ key, record: {} })),
        relationships: [link, another],
      }),
    },
  );
}
it("fades individual cards and links and releases exit geometry at rest", () => {
  const effects = new GraphMotion();
  const previous = scene();
  effects.change({ ...change, added: [a, link] }, previous, 0);
  expect(effects.opacity(identity(a))).toBe(0);
  effects.advance(90);
  const partial = effects.opacity(identity(a));
  expect(partial).toBeGreaterThan(0);
  expect(partial).toBeLessThan(1);
  expect(effects.opacity(linkIdentity(link))).toBe(partial);
  expect(effects.opacity(identity(b))).toBe(1);
  effects.change({ ...change, removed: [a, link, another] }, previous, 90);
  expect(effects.cards.size).toBe(1);
  expect(effects.lines.size).toBe(2);
  expect(effects.opacity(identity(a))).toBe(partial);
  effects.advance(165);
  expect(effects.opacity(identity(a))).toBeLessThan(partial);
  expect(effects.advance(300)).toBe(false);
  expect(effects.cards.size + effects.lines.size).toBe(0);
});
it("only emphasizes the matching parallel link and never revives a cancelled effect", () => {
  const effects = new GraphMotion();
  const previous = scene();
  const id = linkIdentity(link);
  effects.change({ ...change, added: [link, another] }, previous, 100);
  effects.discover(link, previous);
  expect(effects.advance(500)).toBe(true);
  expect(effects.strength(id)).toBe(1);
  expect(effects.strength(linkIdentity(another))).toBe(0);
  effects.change({ ...change, changed: [link] }, previous, 900);
  effects.advance(1300);
  expect(effects.strength(id)).toBeLessThan(0.2);
  expect(effects.advance(1400)).toBe(false);
  effects.change({ ...change, removed: [link] }, previous, 1450);
  effects.change({ ...change, added: [link] }, previous, 1500);
  expect(effects.lines.size).toBe(0);
  expect(effects.strength(id)).toBe(0);
  effects.clear();
  expect(effects.advance(1501)).toBe(false);
  expect(effects.opacity(id)).toBe(1);
});
