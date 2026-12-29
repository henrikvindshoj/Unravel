import { ForceLayout, type Layout } from "../layout/force.js";
import { CardScene, type SceneSource } from "./scene.js";
import type { GraphKey } from "../core/graph.js";
import {
  Viewport,
  type Camera,
  type Point as CameraPoint,
} from "./viewport.js";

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

  #scene: CardScene | undefined;
  readonly #layout?: Layout;
  #settling = false;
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
    readonly source?: SceneSource,
  ) {
    this.#window = container.ownerDocument.defaultView!;
    if (source?.physics)
      this.#layout = new ForceLayout(
        source.physics.seed,
        source.physics.spacing,
      );
    this.#theme = theme;
    this.#read = read;
    const canvas = container.ownerDocument.createElement("canvas");
    this.#canvas = canvas;
    canvas.setAttribute("role", "img");
    canvas.style.cssText = "width:100%;height:100%;display:block";
    container.append(canvas);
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
  setCamera(camera: Camera) {
    // Validate before replacing the current camera.
    new Viewport(this.viewport.size, camera);
    this.#camera = { ...camera };
    this.#schedule();
  }
  setTheme(theme: Theme) {
    this.#theme = theme;
    this.#schedule();
  }
  invalidate() {
    this.#dirty = true;
    this.#schedule();
  }
  #schedule() {
    if (this.#disposed || this.#frame !== null) return;
    this.#frame = this.#window.requestAnimationFrame(() => {
      this.#frame = null;
      if (!this.#disposed && !this.#dirty && this.#layout?.active) {
        this.#layout.tick();
        this.#scene?.reposition();
      }
      this.#paint();
    });
  }

  #paint = () => {
    if (this.#disposed) return;
    const canvas = this.#canvas;
    if (this.#dirty) {
      this.#nodes = this.#read();
      this.#dirty = false;
      const context = canvas.getContext("2d");
      if (this.source && context) {
        this.#scene = new CardScene(context, this.source, this.#layout);
        if (this.source.physics?.reducedMotion && this.#layout) {
          while (this.#layout.active) this.#layout.tick();
          this.#scene.reposition();
        }
      }
      canvas.setAttribute(
        "aria-label",
        this.#nodes.length
          ? "Connection graph, " + this.#nodes.length + " entities"
          : "Empty connection graph",
      );
    }
    const active = this.#layout?.active ?? false;
    if (active) this.#schedule();
    if (active !== this.#settling) {
      this.#settling = active;
      this.source?.physics?.onSettling?.(active);
    }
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
    ctx.translate(view.origin.x, view.origin.y);
    ctx.scale(view.zoom, view.zoom);
    if (this.#scene)
      return this.#scene.draw(ctx, view, this.#theme === "light");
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
  };

  dispose() {
    this.#disposed = true;
    this.#layout?.dispose();
    this.#scene = undefined;
    this.#observer.disconnect();
    this.#resolution?.removeEventListener("change", this.#watchResolution);
    if (this.#frame !== null) this.#window.cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
  }
}
