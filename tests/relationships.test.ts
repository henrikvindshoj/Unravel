import { expect, it, vi } from "vitest";
import {
  drawRelationships,
  hitsLabel,
  hitsPath,
  measureRelationship,
} from "../packages/engine/src/renderer/relationship";
import { Viewport } from "../packages/engine/src/renderer/viewport";
const link = {
  key: { type: "transfer", id: "42" },
  from: { type: "customer", id: "1" },
  to: { type: "company", id: "1" },
  record: { amount: 1250 },
};
const box = (x: number, y: number, width = 200, height = 100) => ({
  center: { x, y },
  model: { width, height },
});
const measure = (text: string) => text.length * 7;

it.each([0.4, 1, 3])("clips and picks straight links at zoom %s", (zoom) => {
  const view = new Viewport(
    { width: 1000, height: 800 },
    { x: 20, y: -10, zoom },
  );
  for (const [x, y, x1, y1, x2, y2] of [
    [400, 0, 100, 0, 310, 0],
    [0, -400, 0, -50, 0, -340],
    [-400, 400, -50, 50, -340, 340],
  ] as const) {
    const line = measureRelationship(
      link,
      box(0, 0),
      box(x, y, 180, 120),
      {
        label: "{{amount}} DKK",
        directed: true,
        style: "dashed",
        color: "#123456",
      },
      measure,
    )!;
    expect(line).toMatchObject({
      description: { label: "1250 DKK", directed: true },
      arrow: 10,
      dashed: true,
      color: "#123456",
    });
    for (const [actual, expected] of [
      [line.from, { x: x1, y: y1 }],
      [line.to, { x: x2, y: y2 }],
    ] as const) {
      const screen = view.worldToScreen(actual);
      expect(screen.x).toBeCloseTo(view.origin.x + expected.x * zoom);
      expect(screen.y).toBeCloseTo(view.origin.y + expected.y * zoom);
    }
    const path = view.worldToScreen({
      x: line.from.x + line.ux * 30,
      y: line.from.y + line.uy * 30,
    });
    const offset = (d: number) =>
      view.screenToWorld({ x: path.x - line.uy * d, y: path.y + line.ux * d });
    expect(hitsPath(line, offset(4), zoom)).toBe(true);
    expect(hitsPath(line, offset(6), zoom)).toBe(false);
    const label = view.worldToScreen(line.caption);
    for (const d of [9, 11])
      expect(
        hitsLabel(
          line,
          view.screenToWorld({ x: label.x, y: label.y + d * zoom }),
        ),
      ).toBe(d === 9);
  }
});
it("clips a diagonal at the rounded corner and omits optional decorations", () => {
  const line = measureRelationship(
    link,
    box(0, 0, 200, 200),
    box(300, 300, 200, 200),
    {},
    measure,
  )!;
  expect(line.from.x).toBeCloseTo(86 + 14 / Math.sqrt(2));
  expect(line.to.y).toBeCloseTo(300 - line.from.x);
  expect(line.arrow).toBe(0);
  expect(line.dashed).toBe(false);
  expect(hitsLabel(line, line.caption)).toBe(false);
});
it("skips coincident, overlapping and touching cards", () => {
  for (const x of [0, 50, 200])
    expect(
      measureRelationship(link, box(0, 0), box(x, 0), {}, measure),
    ).toBeUndefined();
});

it("resolves the label and ordered fields from the relationship record", () => {
  const line = measureRelationship(
    { ...link, record: { payment: { amount: 0, held: false } } },
    box(0, 0),
    box(450, 0),
    {
      label: "{{payment.amount}} DKK",
      properties: ["payment.held", "missing", "payment.amount"].map(
        (field) => ({ field, label: field, card: false, details: true }),
      ),
    },
    measure,
  )!;
  expect(line.description.label).toBe("0 DKK");
  expect(line.description.fields.map((f) => f.value)).toEqual([
    "false",
    "",
    "0",
  ]);
});

it("culls hidden paths, arrows and captions independently after pan and zoom", () => {
  const view = new Viewport(
    { width: 400, height: 200 },
    { x: 500, y: 100, zoom: 2 },
  );
  const stroke = vi.fn(),
    fillText = vi.fn(),
    fill = vi.fn(),
    quadraticCurveTo = vi.fn();
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    setLineDash: vi.fn(),
    roundRect: vi.fn(),
    stroke,
    fill,
    fillText,
    quadraticCurveTo,
  } as unknown as CanvasRenderingContext2D;
  const line = measureRelationship(
    link,
    box(100, 300),
    box(900, 300),
    { label: "Payment", directed: true },
    measure,
  )!;
  const draw = (changes: Partial<typeof line>) =>
    drawRelationships(ctx, [{ ...line, ...changes }], view, false);
  draw({});
  expect(stroke).not.toHaveBeenCalled();
  expect(fill).not.toHaveBeenCalled();
  expect(fillText).not.toHaveBeenCalled();
  draw({ caption: { ...line.caption, y: 155 } });
  expect(fillText).toHaveBeenCalledTimes(1);
  expect(stroke).not.toHaveBeenCalled();
  draw({ control: { x: 500, y: -100 } });
  expect(quadraticCurveTo).toHaveBeenCalledTimes(1);
  draw({ from: { x: 200, y: 100 }, to: { x: 800, y: 100 } });
  expect(stroke).toHaveBeenCalledTimes(2);
  expect(fill).toHaveBeenCalledTimes(1);
  draw({ from: { x: 200, y: 100 }, to: { x: 605, y: 100 } });
  expect(fill).toHaveBeenCalledTimes(2);
});
