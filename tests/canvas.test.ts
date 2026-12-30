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

it("stops scheduling frames after cooling and cancels a reheated layout on disposal", async () => {
  const container = document.createElement("div");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    measureText: () => ({ width: 10 }),
  } as unknown as CanvasRenderingContext2D);
  let frame: FrameRequestCallback | undefined;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    expect(frame).toBeUndefined();
    frame = cb;
    return 7;
  });
  const cancel = vi
    .spyOn(window, "cancelAnimationFrame")
    .mockImplementation(() => {
      frame = undefined;
    });
  const states: boolean[] = [];
  const engine = new Unravel({
    container,
    display: {
      cards: {},
      physics: { seed: 3, onSettling: (v) => states.push(v) },
    },
  });
  const insert = (id: string) =>
    engine.graph.upsertEntity({ key: { type: "person", id }, record: {} });
  insert("a");
  insert("b");
  await engine.initialize();
  function advance() {
    const next = frame!;
    frame = undefined;
    next(0);
  }
  for (let i = 0; i < 200 && frame; i++) advance();
  expect(frame).toBeUndefined();
  expect(states).toEqual([true, false]);
  engine.setTheme("light");
  advance();
  expect(frame).toBeUndefined();
  insert("c");
  await Promise.resolve();
  advance();
  expect(states).toEqual([true, false, true]);
  engine.pausePhysics();
  engine.pausePhysics();
  expect(engine.physicsPaused).toBe(true);
  advance();
  expect(frame).toBeUndefined();
  expect(states.at(-1)).toBe(false);
  engine.replayLayout();
  expect(frame).toBeUndefined();
  insert("d");
  await Promise.resolve();
  advance();
  expect(frame).toBeUndefined();
  engine.resumePhysics();
  engine.resumePhysics();
  expect(engine.physicsPaused).toBe(false);
  advance();
  expect(states.at(-1)).toBe(true);
  const pending = frame!;
  engine.dispose();
  expect(cancel).toHaveBeenCalledWith(7);
  pending(0);
  expect(frame).toBeUndefined();
});

it("handles cumulative Safari pinch scale, resets an empty graph and releases gesture listeners", async () => {
  const container = document.createElement("div");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(
    800,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(
    600,
  );
  const onChange = vi.fn();
  const engine = new Unravel({
    container,
    navigation: { onChange, reducedMotion: true },
  });
  await engine.initialize();
  const canvas = container.querySelector("canvas")!;
  const gesture = (name: string, scale: number) =>
    canvas.dispatchEvent(
      Object.assign(
        new MouseEvent(name, { clientX: 120, clientY: 180, cancelable: true }),
        { scale },
      ),
    );
  const point = { x: 120, y: 180 };
  const anchor = engine.screenToWorld(point);
  gesture("gesturestart", 1);
  gesture("gesturechange", 1.3);
  gesture("gesturechange", 1.5);
  gesture("gestureend", 1.5);
  expect(engine.camera.zoom).toBeCloseTo(1.5);
  expect(engine.screenToWorld(point).x).toBeCloseTo(anchor.x);
  expect(engine.screenToWorld(point).y).toBeCloseTo(anchor.y);
  engine.fitToScreen();
  expect(engine.camera).toEqual({ x: 0, y: 0, zoom: 1 });
  engine.dispose();
  onChange.mockClear();
  expect(
    canvas.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 120, cancelable: true }),
    ),
  ).toBe(true);
  expect(onChange).not.toHaveBeenCalled();
});
