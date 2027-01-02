import { pngViewport, renderPng } from "./png.js";
import { GraphMotion } from "./motion.js";
import type { GraphEvents } from "../core/session.js";
import type { RelationshipKey } from "../core/graph.js";
import type { LayoutCommand, Placement } from "../core/edits.js";
import { GraphBounds, zoomAt, type Navigation } from "./camera.js";
import { identity } from "./routes.js";
import { attachGestures, type Rectangle } from "./gestures.js";
import { ForceLayout } from "../layout/force.js";
import { CardScene, type SceneSource } from "./scene.js";
import type { GraphKey } from "../core/graph.js";
import {
  Viewport,
  type Camera,
  type Point as CameraPoint,
} from "./viewport.js";

interface InteractiveSource extends SceneSource {
  commitLayout: (command: LayoutCommand) => void;
  selection: () => GraphKey[];
  select: (keys: GraphKey[]) => void;
}
export type Theme = "dark" | "light";
const palette = {
  dark: {
    background: "#101317",
    dot: "#303740",
    accent: "#69e0c3",
    text: "#eef3f6",
  },
  light: {
    background: "#f4f7f9",
    dot: "#ced8e0",
    accent: "#08765e",
    text: "#172733",
  },
};
const marker = { width: 160, height: 64 };

// Temporary deterministic placement until layout supplies world coordinates.
function position(index: number, count: number) {
  const columns = Math.min(7, count);
  return {
    x: ((index % columns) - (columns - 1) / 2) * 192,
    y:
      (Math.floor(index / columns) - (Math.ceil(count / columns) - 1) / 2) * 96,
  };
}

export class CanvasRenderer {
  readonly #canvas: HTMLCanvasElement;
  get canvas() {
    return this.#canvas;
  }
  readonly #observer: ResizeObserver;
  readonly #window: Window;
  #resolution?: MediaQueryList;
  #frame: number | null = null;
  #disposed = false;
  #nodes: readonly GraphKey[] = [];
  #dirty = true;
  #camera: Camera = { x: 0, y: 0, zoom: 1 };
  #theme: Theme;
  readonly #read: () => readonly GraphKey[];

  #hover: CameraPoint | undefined;
  #box: Rectangle | undefined;
  #selected = new Set<string>();
  setSelection(keys: GraphKey[]) {
    this.#selected = new Set(keys.map(identity));
    this.#schedule();
  }
  #scene: CardScene | undefined;
  #layout?: ForceLayout;
  #guided = false;
  #createLayout(physics: NonNullable<SceneSource["physics"]>) {
    this.#guided = physics.useGuides?.() ?? false;
    return this.#guided
      ? new ForceLayout(physics.seed)
      : new ForceLayout(
          physics.seed,
          physics.spacing,
          physics.connectionSpacing,
        );
  }
  #drag: { origin: CameraPoint; before: Placement[] } | undefined;

  #restore: Placement[] | undefined;
  workspaceLayout() {
    if (this.#dirty) this.#paint();
    const positions = this.#scene?.placements(this.#nodes) ?? [];
    // A drag is a preview until pointer release.
    if (!this.#drag) return positions;
    const before = new Map(this.#drag.before.map((p) => [identity(p.key), p]));
    return positions.map((p) => before.get(identity(p.key)) ?? p);
  }
  captureLayout() {
    this.#cancelDrag();
    return this.#restore ?? this.#scene?.placements(this.#nodes);
  }
  selectedCards() {
    return structuredClone(
      this.#scene?.placements(this.source?.selection() ?? []) ?? [],
    );
  }
  setSelectedPinned(pinned: boolean) {
    const before = this.selectedCards().filter(
      (card) => card.pinned !== pinned,
    );
    if (before.length)
      this.source?.commitLayout({
        before,
        after: before.map((card) => ({ ...card, pinned })),
      });
  }
  readonly #effects = new GraphMotion();
  readonly #preference: MediaQueryList | undefined;
  get #skipEffects() {
    return (
      this.physicsPaused ||
      (this.#motionOverride ??
        this.source?.physics?.reducedMotion ??
        this.navigation?.reducedMotion ??
        this.#preference?.matches)
    );
  }
  #motionOverride: boolean | undefined;
  setReducedMotion(reduce: boolean) {
    this.#motionOverride = reduce;
    if (reduce) this.#effects.clear();
    if (reduce && this.#fit) this.#fit.duration = 0;
    this.#schedule();
  }
  get #reduceLayout() {
    return (
      this.#motionOverride ??
      this.source?.physics?.reducedMotion ??
      this.navigation?.reducedMotion ??
      this.#preference?.matches
    );
  }
  get physicsPaused() {
    return this.#layout?.paused ?? false;
  }
  setPhysicsPaused(paused: boolean) {
    if (!this.#layout || this.physicsPaused === paused) return;
    this.#layout.setPaused(paused);
    if (paused) this.#effects.clear();
    this.#schedule();
  }
  replayLayout() {
    const physics = this.source?.physics;
    if (!physics || this.physicsPaused) return;
    this.#effects.clear();
    this.#layout?.dispose();
    this.#layout = this.#createLayout(physics);
    this.invalidate();
  }
  applyLayout(cards: Placement[], undo: boolean) {
    this.#cancelDrag();
    // Multiple undo commands can arrive before the restored scene is drawn.
    if (this.#restore) {
      const updates = new Map(cards.map((card) => [identity(card.key), card]));
      this.#restore = this.#restore.map(
        (card) => updates.get(identity(card.key)) ?? card,
      );
      return;
    }
    this.#scene?.place(cards);
    this.#layout?.place(
      cards.map((c) => ({ ...c, id: identity(c.key) })),
      undo,
    );
    if (this.#layout && (undo || this.#reduceLayout)) {
      while (this.#layout.active) this.#layout.tick();
      this.#scene?.reposition();
    }
    this.#schedule();
  }
  #cancelDrag() {
    if (!this.#drag) return;
    this.#scene?.place(this.#drag.before);
    this.#drag = undefined;
    this.#schedule();
  }
  #moveCards(point: CameraPoint, commit: boolean) {
    if (!this.#drag || !this.source) return;
    const { before, origin } = this.#drag;
    const end = this.viewport.screenToWorld(point);
    const after = before.map((card) => ({
      ...card,
      x: card.x + (end.x - origin.x),
      y: card.y + (end.y - origin.y),
      pinned: commit || card.pinned,
    }));
    this.#scene?.place(after);
    if (commit) {
      this.#drag = undefined;
      this.source.select(before.map((c) => c.key));
      this.source.commitLayout({ before, after });
    }
    this.#schedule();
  }
  #settling = false;
  readonly #detach?: () => void;
  #fit: { from: Camera; start: number; duration: number } | undefined;
  relationshipAt(point: CameraPoint) {
    const view = this.viewport;
    return structuredClone(
      this.#scene?.relationshipAt(view.screenToWorld(point), view.zoom),
    );
  }
  cardAt(point: CameraPoint) {
    return structuredClone(
      this.#scene?.hit(this.viewport.screenToWorld(point)),
    );
  }
  constructor(
    container: HTMLElement,
    theme: Theme,
    read: () => readonly GraphKey[],
    readonly source?: InteractiveSource,
    readonly navigation?: Navigation,
    initial?: Camera & { paused: boolean },
  ) {
    this.#window = container.ownerDocument.defaultView!;
    this.#preference = this.#window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    );
    if (source?.physics) this.#layout = this.#createLayout(source.physics);
    if (initial) {
      const { paused, ...camera } = initial;
      this.#camera = camera;
      this.#layout?.setPaused(paused);
      if (source?.placement)
        this.#restore = read().flatMap((key) => source.placement?.(key) ?? []);
    }
    this.#theme = theme;
    this.#read = read;
    const canvas = container.ownerDocument.createElement("canvas");
    this.#canvas = canvas;
    canvas.setAttribute("role", "img");
    canvas.style.cssText = "width:100%;height:100%;display:block";
    container.append(canvas);
    if (source) this.#selected = new Set(source.selection().map(identity));
    if (navigation)
      this.#detach = attachGestures(canvas, {
        hover: (point) => {
          this.#hover = point;
          this.#schedule();
        },
        click: (point, toggle) => {
          if (!source) return;
          const key = this.cardAt(point)?.key;
          if (!toggle) return source.select(key ? [key] : []);
          if (!key) return;
          const keys = source.selection();
          const rest = keys.filter((k) => identity(k) !== identity(key));
          source.select(rest.length === keys.length ? [...keys, key] : rest);
        },
        rectangle: (box, commit) => {
          this.#box = commit ? undefined : box;
          this.#schedule();
          if (commit && box && source && this.#scene) {
            const view = this.viewport;
            const keys = this.#scene.intersecting(
              view.screenToWorld(box.start),
              view.screenToWorld(box.end),
            );
            source.select([...source.selection(), ...keys]);
          }
        },
        pan: (dx, dy) => {
          const { x, y, zoom } = this.#camera;
          this.setCamera({ x: x - dx / zoom, y: y - dy / zoom, zoom });
        },
        zoom: (factor, point) => this.zoomBy(factor, point),
        target: (point) =>
          this.cardAt(point)
            ? "card"
            : this.relationshipAt(point)
              ? "link"
              : "background",
        startCard: (point) => {
          const key = this.cardAt(point)?.key;
          if (!key || !this.#scene || !source) return;
          this.#fit = undefined;
          const keys = source.selection();
          const before = this.#scene.placements(
            keys.some((k) => identity(k) === identity(key)) ? keys : [key],
          );
          this.#drag = { origin: this.viewport.screenToWorld(point), before };
        },
        moveCard: (point) => this.#moveCards(point, false),
        endCard: (point) =>
          point ? this.#moveCards(point, true) : this.#cancelDrag(),
      });
    this.#observer = new ResizeObserver(this.#paint);
    this.#observer.observe(canvas);
    this.#watchResolution();
    this.#paint();
  }

  #watchResolution = () => {
    if (this.#disposed || !this.#window.matchMedia) return;
    if (this.#resolution) this.#schedule();
    this.#resolution?.removeEventListener("change", this.#watchResolution);
    this.#resolution = this.#window.matchMedia(
      "(resolution: " + this.#window.devicePixelRatio + "dppx)",
    );
    this.#resolution.addEventListener("change", this.#watchResolution);
  };

  get viewport() {
    return new Viewport(
      { width: this.#canvas.clientWidth, height: this.#canvas.clientHeight },
      this.#camera,
    );
  }
  get camera() {
    return { ...this.#camera };
  }
  zoomBy(factor: number, focus?: CameraPoint) {
    this.setCamera(zoomAt(this.#camera, this.viewport.size, factor, focus));
  }
  fitToScreen(animate = true) {
    const reduced =
      this.#motionOverride ??
      this.navigation?.reducedMotion ??
      this.#preference?.matches;
    this.#fit = {
      from: this.camera,
      start: this.#window.performance.now(),
      duration: animate && !reduced ? 260 : 0,
    };
    // Graph changes are delivered in a microtask. Recheck the bounds on the
    // next frame even when an immediate fit runs beside a synchronous edit.
    if (!this.#dirty && !this.#fit.duration) this.#advanceFit(true);
    this.#schedule();
  }
  #bounds() {
    const bounds = new GraphBounds();
    if (this.#scene) {
      for (const node of this.#scene.nodes)
        bounds.include(node.center, node.model);
      for (const line of this.#scene.lines) bounds.link(line);
    } else
      this.#nodes.forEach((_, i) =>
        bounds.include(position(i, this.#nodes.length), marker),
      );
    return bounds;
  }
  exportPng(density: number) {
    this.#updateScene();
    const view = pngViewport(this.#bounds(), density);
    const colors = palette[this.#theme];
    return renderPng(
      this.#canvas.ownerDocument,
      view,
      colors.background,
      (ctx) => {
        if (this.#scene)
          this.#scene.draw(ctx, view, this.#theme === "light", new Set());
        else this.#drawMarkers(ctx, view);
      },
    );
  }
  #advanceFit(initial = false) {
    const fit = this.#fit;
    if (!fit) return;
    const bounds = this.#bounds();
    const target = bounds.fit(this.viewport.size, this.navigation?.margins?.());
    const t = fit.duration
      ? Math.min(1, (this.#window.performance.now() - fit.start) / fit.duration)
      : 1;
    const ease = 1 - (1 - t) ** 3;
    const { from } = fit;
    this.#camera =
      t === 1
        ? target
        : {
            x: from.x + (target.x - from.x) * ease,
            y: from.y + (target.y - from.y) * ease,
            zoom: from.zoom + (target.zoom - from.zoom) * ease,
          };
    if (t < 1) this.#schedule();
    else if (!initial && !this.#layout?.active) this.#fit = undefined;
    this.navigation?.onChange?.(this.camera);
  }
  setCamera(camera: Camera) {
    // Validate before replacing the current camera.
    new Viewport(this.viewport.size, camera);
    this.#fit = undefined;
    this.#camera = { ...camera };
    this.navigation?.onChange?.(this.camera);
    this.#schedule();
  }
  setTheme(theme: Theme) {
    this.#theme = theme;
    this.#schedule();
  }
  discover(key: RelationshipKey) {
    if (this.#scene && !this.#skipEffects)
      this.#effects.discover(key, this.#scene);
  }
  invalidate(event?: GraphEvents["graphChanged"]) {
    this.#cancelDrag();
    // Data-only edits and their replay keep the existing world coordinates.
    const dataOnly = event && !event.added.length && !event.removed.length;
    this.#restore =
      event?.restoredLayout ??
      (dataOnly
        ? (this.#restore ?? this.#scene?.placements(this.#nodes))
        : undefined);
    if (event && this.#scene && !this.#skipEffects)
      this.#effects.change(event, this.#scene, this.#window.performance.now());
    this.#dirty = true;
    this.#schedule();
  }
  #schedule() {
    if (this.#disposed || this.#frame !== null) return;
    this.#frame = this.#window.requestAnimationFrame(() => {
      this.#frame = null;
      if (
        !this.#disposed &&
        !this.#drag &&
        !this.#dirty &&
        this.#layout?.active
      ) {
        this.#layout.tick();
        this.#scene?.reposition();
      }
      this.#paint();
    });
  }

  #updateScene() {
    const canvas = this.#canvas;
    if (this.#dirty) {
      const physics = this.source?.physics;
      let previous: Placement[] | undefined;
      if (physics && this.#guided !== (physics.useGuides?.() ?? false)) {
        previous = this.#scene?.placements(this.#nodes);
        const paused = this.physicsPaused;
        this.#layout?.dispose();
        this.#layout = this.#createLayout(physics);
        this.#layout.setPaused(paused);
      }
      this.#nodes = this.#read();
      this.#dirty = false;
      const context = canvas.getContext("2d");
      if (this.source && context) {
        this.#scene = new CardScene(
          context,
          this.source,
          this.#layout,
          this.#guided,
        );
        if (previous && !this.#restore) {
          this.#layout?.place(
            previous.map((card) => ({ ...card, id: identity(card.key) })),
            false,
          );
          this.#scene.reposition();
        }
        // Wait for the restored IDs and links before positioning the cards.
        if (this.#restore) {
          this.#scene.place(this.#restore);
          this.#layout?.place(
            this.#restore.map((card) => ({ ...card, id: identity(card.key) })),
            true,
          );
          this.#restore = undefined;
        }
      }
      canvas.setAttribute(
        "aria-label",
        this.#nodes.length
          ? "Connection graph, " + this.#nodes.length + " entities"
          : "Empty connection graph",
      );
    }
  }
  #paint = () => {
    if (this.#disposed) return;
    const canvas = this.#canvas;
    this.#updateScene();
    // Resume and graph edits both settle before drawing in reduced motion.
    if (!this.#drag && this.#reduceLayout && this.#layout?.active) {
      while (this.#layout.active) this.#layout.tick();
      this.#scene?.reposition();
    }
    this.#advanceFit();
    const active = this.#layout?.active ?? false;
    if (active && !this.#drag) this.#schedule();
    if (active !== this.#settling) {
      this.#settling = active;
      this.source?.physics?.onSettling?.(active);
    }
    if (this.#skipEffects) this.#effects.clear();
    const animating = this.#effects.advance(this.#window.performance.now());
    if (animating) this.#schedule();
    const view = this.viewport;
    const { width, height } = view.size;
    const ratio = this.#window.devicePixelRatio || 1;
    const pixelsX = Math.round(width * ratio),
      pixelsY = Math.round(height * ratio);
    if (canvas.width !== pixelsX) canvas.width = pixelsX;
    if (canvas.height !== pixelsY) canvas.height = pixelsY;
    if (!width || !height) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(pixelsX / width, 0, 0, pixelsY / height, 0, 0);
    const colors = palette[this.#theme];
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);
    // Subdivide by powers of two to bound dot density while zooming.
    const pitch =
      24 * 2 ** (Math.log2(view.zoom) - Math.round(Math.log2(view.zoom)));
    ctx.fillStyle = colors.dot;
    ctx.beginPath();
    for (let x = view.origin.x % pitch; x < width; x += pitch) {
      for (let y = view.origin.y % pitch; y < height; y += pitch) {
        ctx.moveTo(x + 1, y);
        ctx.arc(x, y, 1, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    if (this.#scene) ctx.save();
    ctx.translate(view.origin.x, view.origin.y);
    ctx.scale(view.zoom, view.zoom);
    if (this.#scene) {
      this.#scene.draw(
        ctx,
        view,
        this.#theme === "light",
        this.#selected,
        this.#hover,
        animating ? this.#effects : undefined,
      );
      ctx.restore();
      if (this.#box) {
        const { start, end } = this.#box;
        ctx.save();
        ctx.fillStyle = colors.accent + "25";
        ctx.strokeStyle = colors.accent;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.rect(start.x, start.y, end.x - start.x, end.y - start.y);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    this.#drawMarkers(ctx, view);
  };
  #drawMarkers(ctx: CanvasRenderingContext2D, view: Viewport) {
    const colors = palette[this.#theme];
    ctx.font = "500 14px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    this.#nodes.forEach((key, i) => {
      const center = position(i, this.#nodes.length);
      if (!view.intersects(center, marker)) return;
      ctx.fillStyle = colors.accent;
      ctx.beginPath();
      ctx.arc(center.x, center.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.text;
      ctx.fillText(key.id, center.x, center.y + 22, marker.width);
    });
  }

  dispose() {
    this.#disposed = true;
    this.#detach?.();
    this.#fit = undefined;
    this.#effects.clear();
    this.#layout?.dispose();
    this.#scene = undefined;
    this.#observer.disconnect();
    this.#resolution?.removeEventListener("change", this.#watchResolution);
    if (this.#frame !== null) this.#window.cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
  }
}
