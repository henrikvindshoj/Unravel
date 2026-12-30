import type { Point } from "./viewport.js";

export interface Rectangle {
  start: Point;
  end: Point;
}
interface Actions {
  hover: (point?: Point) => void;
  rectangle: (box?: Rectangle, commit?: boolean) => void;
  click: (point: Point, toggle: boolean) => void;
  pan: (dx: number, dy: number) => void;
  zoom: (factor: number, focus: Point) => void;
  target: (point: Point) => "card" | "background" | "link";
  startCard: (point: Point) => void;
  moveCard: (point: Point) => void;
  endCard: (point?: Point) => void;
}
export function attachGestures(canvas: HTMLCanvasElement, actions: Actions) {
  const controller = new AbortController();
  const options = { passive: false, signal: controller.signal };
  canvas.style.touchAction = "none";
  const local = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  let drag:
    | { id: number; start: Point; box: boolean; card: boolean; last: Point }
    | undefined;
  let moved = false;
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || drag) return;
      moved = false;
      const point = local(e);
      const target =
        e.button === 0 && !e.shiftKey ? actions.target(point) : "background";
      if ((e.button !== 0 && e.button !== 1) || target === "link") return;
      if (target === "card") actions.startCard(point);
      drag = {
        id: e.pointerId,
        start: point,
        card: target === "card",
        box: e.button === 0 && e.shiftKey,
        last: point,
      };
      canvas.setPointerCapture(e.pointerId);
    },
    options,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!drag) {
        if (e.isPrimary && e.pointerType !== "touch") actions.hover(local(e));
        return;
      }
      if (drag.id !== e.pointerId) return;
      const point = local(e);
      const dx = point.x - drag.last.x,
        dy = point.y - drag.last.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      drag.last = point;
      actions.hover();
      if (drag.box) {
        canvas.style.cursor = "crosshair";
        actions.rectangle({ start: drag.start, end: point });
        return;
      }
      canvas.style.cursor = "grabbing";
      if (drag.card) actions.moveCard(point);
      else actions.pan(dx, dy);
    },
    options,
  );
  canvas.addEventListener("pointerleave", () => actions.hover(), options);
  const end = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.card)
      actions.endCard(moved && e.type === "pointerup" ? local(e) : undefined);
    if (drag.box && moved)
      actions.rectangle(
        e.type === "pointerup"
          ? { start: drag.start, end: local(e) }
          : undefined,
        true,
      );
    drag = undefined;
    canvas.style.cursor = "";
  };
  for (const name of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(name, end, options);
  canvas.addEventListener(
    "click",
    (e) => {
      if (moved) {
        moved = false;
        e.stopPropagation();
        e.preventDefault();
      } else actions.click(local(e), e.shiftKey);
    },
    options,
  );

  let scale = 0;
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (scale || drag?.card) return;
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      const pinch = e.ctrlKey || e.metaKey;
      // Browsers expose both devices as WheelEvents. Treat fine pixel deltas
      // as two-axis scrolling and coarse vertical notches as wheel zoom.
      if (
        pinch ||
        (!e.deltaX && (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 80))
      ) {
        const change = -e.deltaY * unit * (pinch ? 0.009 : 0.0018);
        actions.zoom(Math.exp(Math.min(6, Math.max(-6, change))), local(e));
      } else actions.pan(-e.deltaX * unit, -e.deltaY * unit);
    },
    options,
  );
  // Safari dispatches cumulative GestureEvent scale instead of ctrl-wheel.
  canvas.addEventListener(
    "gesturestart",
    (e) => {
      e.preventDefault();
      scale = 1;
    },
    options,
  );
  canvas.addEventListener(
    "gesturechange",
    (event) => {
      event.preventDefault();
      const e = event as MouseEvent & { scale: number };
      if (!drag?.card && scale && e.scale > 0 && Number.isFinite(e.scale)) {
        actions.zoom(e.scale / scale, local(e));
        scale = e.scale;
      }
    },
    options,
  );
  canvas.addEventListener(
    "gestureend",
    (e) => {
      e.preventDefault();
      scale = 0;
    },
    options,
  );
  return () => controller.abort();
}
