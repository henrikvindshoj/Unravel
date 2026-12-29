export type Theme = "dark" | "light";
export interface MountOptions {
  container: HTMLElement;
  theme?: Theme;
}
const palette = {
  dark: ["#101317", "#303740"],
  light: ["#f4f7f9", "#ced8e0"],
} as const;

/** Owns exactly one canvas. Multiple instances may share a document. */
export class Unravel {
  readonly #container: HTMLElement;
  #theme: Theme;
  #canvas?: HTMLCanvasElement;
  #observer?: ResizeObserver;
  #disposed = false;

  constructor({ container, theme = "dark" }: MountOptions) {
    this.#container = container;
    this.#theme = theme;
  }
  async initialize(): Promise<void> {
    if (this.#disposed)
      throw new Error("Cannot initialize a disposed Unravel instance");
    if (this.#canvas) return;
    const canvas = this.#container.ownerDocument.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Empty connection graph");
    canvas.style.cssText = "width:100%;height:100%;display:block";
    this.#canvas = canvas;
    this.#container.append(canvas);
    this.#observer = new ResizeObserver(this.#paint);
    this.#observer.observe(this.#container);
    this.#paint();
  }
  setTheme(theme: Theme) {
    this.#theme = theme;
    this.#paint();
  }
  #paint = () => {
    if (!this.#canvas || this.#disposed) return;
    const canvas = this.#canvas,
      context = canvas.getContext("2d");
    if (!context) return;
    const { clientWidth: w, clientHeight: h } = this.#container;
    const ratio =
      this.#container.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    context.scale(ratio, ratio);
    const [background, dot] = palette[this.#theme];
    context.fillStyle = background;
    context.fillRect(0, 0, w, h);
    context.fillStyle = dot;
    context.beginPath();
    for (let x = (w / 2) % 24; x < w; x += 24) {
      for (let y = (h / 2) % 24; y < h; y += 24) {
        context.moveTo(x + 1, y);
        context.arc(x, y, 1, 0, Math.PI * 2);
      }
    }
    context.fill();
  };
  dispose() {
    this.#disposed = true;
    this.#observer?.disconnect();
    this.#canvas?.remove();
  }
}

export {
  GraphStore,
  type Entity,
  type GraphKey,
  type Relationship,
  type RelationshipKey,
} from "./core/graph.js";
