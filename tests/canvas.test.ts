// @vitest-environment jsdom
import { expect, it, vi, afterEach } from "vitest";
import { Unravel } from "../packages/engine/src/index";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("draws only intersecting markers, coalesces updates and releases pending work", async () => {
  const container = document.createElement("div");
  const ctx = {
    setTransform: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
  };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(
    200,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(
    120,
  );
  vi.stubGlobal("devicePixelRatio", 1.25);
  const display = new EventTarget();
  vi.stubGlobal("matchMedia", () => display);
  let frame: FrameRequestCallback;
  const request = vi
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((cb) => {
      frame = cb;
      return 12;
    });
  const cancel = vi
    .spyOn(window, "cancelAnimationFrame")
    .mockImplementation(() => {});
  const engine = new Unravel({ container });
  await engine.initialize();
  for (const id of ["A", "B", "C"])
    engine.graph.upsertEntity({ key: { type: "sample", id }, record: {} });
  await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(1);
  frame!(0);
  expect(ctx.setTransform).toHaveBeenLastCalledWith(1.25, 0, 0, 1.25, 0, 0);
  expect(ctx.fillText.mock.calls.map((args) => args[0])).toEqual(["B"]);
  ctx.fillText.mockClear();
  engine.setCamera({ x: -192, y: 0, zoom: 2 });
  expect(engine.worldToScreen({ x: -192, y: 0 })).toEqual({ x: 100, y: 60 });
  expect(engine.screenToWorld({ x: 100, y: 60 })).toEqual({ x: -192, y: 0 });
  frame!(1);
  expect(ctx.fillText.mock.calls.map((args) => args[0])).toEqual(["A"]);
  vi.stubGlobal("devicePixelRatio", 2);
  display.dispatchEvent(new Event("change"));
  expect(request).toHaveBeenCalledTimes(3);
  frame!(2);
  expect(ctx.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
  expect(engine.worldToScreen({ x: -192, y: 0 })).toEqual({ x: 100, y: 60 });
  engine.setTheme("light");
  engine.dispose();
  expect(cancel).toHaveBeenCalledWith(12);
  expect(container.childElementCount).toBe(0);
});
