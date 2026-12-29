import { GraphSession, type GraphEvents } from "./core/session.js";
export type { GraphEvents } from "./core/session.js";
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
  readonly #graph = new GraphSession();
  get graph(): Omit<GraphSession, "dispose" | "on"> {
    return this.#graph;
  }

  on<K extends keyof GraphEvents>(
    name: K,
    callback: (event: GraphEvents[K]) => void,
  ) {
    return this.#graph.on(name, callback);
  }

  #container: HTMLElement | null;
  #theme: Theme;
  #canvas: HTMLCanvasElement | null = null;
  #observer: ResizeObserver | null = null;

  constructor({ container, theme = "dark" }: MountOptions) {
    this.#container = container;
    this.#theme = theme;
  }
  async initialize(): Promise<void> {
    if (!this.#container)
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
    if (!this.#container)
      throw new Error("Cannot change a disposed Unravel instance");
    this.#theme = theme;
    this.#paint();
  }
  #paint = () => {
    if (!this.#canvas || !this.#container) return;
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
    if (!this.#container) return;
    this.#container = null;
    this.#graph.dispose();
    this.#observer?.disconnect();
    this.#canvas?.remove();
    this.#observer = null;
    this.#canvas = null;
  }
}

export {
  GraphStore,
  type Entity,
  type GraphKey,
  type Relationship,
  type RelationshipKey,
} from "./core/graph.js";
