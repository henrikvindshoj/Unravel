import { planMoves } from "./crossings.js";
import { clearConnections, separateCaptions } from "./clearance.js";
import { separateCards, type Bounds } from "./collision.js";
import {
  forceSimulation,
  forceManyBody,
  forceLink,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";

interface Point {
  readonly x: number;
  readonly y: number;
}
interface Vertex {
  id: string;
  target?: Point;
  bounds?: Bounds;
  fixed?: boolean;
  pin?: Point;
}
interface Edge {
  from: string;
  to: string;
  labelWidth?: number;
}
interface Particle extends SimulationNodeDatum, Vertex {
  x: number;
  y: number;
}

export interface Layout {
  update(vertices: Vertex[], edges: Edge[]): void;
  position(id: string): Point;
  readonly active: boolean;
  readonly routingProgress?: number;
  tick(): void;
  dispose(): void;
}

// Only the renderer requests frames. D3's internal timer stays stopped, so
// synchronous tests, reduced motion and animation all use the same steps.
export class ForceLayout implements Layout {
  readonly #simulation = forceSimulation<Particle>()
    .stop()
    .alpha(0)
    .alphaDecay(0.09)
    .velocityDecay(0.6)
    .force("charge", forceManyBody<Particle>().strength(-1050).distanceMin(50))
    .force(
      "x",
      forceX<Particle>((p) => p.target?.x ?? 0).strength((p) =>
        p.target ? 0.16 : 0.022,
      ),
    )
    .force(
      "y",
      forceY<Particle>((p) => p.target?.y ?? 0).strength((p) =>
        p.target ? 0.16 : 0.022,
      ),
    );
  #particles = new Map<string, Particle>();
  #clear: ((strength: number) => void) | undefined;
  #plan: (() => (strength: number) => void) | undefined;
  #move: ((strength: number) => void) | undefined;
  #step = 0;
  #disposed = false;
  #paused = false;
  get paused() {
    return this.#paused;
  }
  setPaused(paused: boolean) {
    this.#paused = paused;
  }
  readonly #random: () => number;

  constructor(
    seed: number,
    readonly gap = 24,
    readonly connectionSpacing?: number,
  ) {
    if (!Number.isFinite(gap) || gap < 0)
      throw new RangeError("Expected finite non-negative card spacing");
    if (connectionSpacing !== undefined) {
      if (!Number.isFinite(connectionSpacing) || connectionSpacing < 0)
        throw new RangeError("Expected finite non-negative connection spacing");
      this.#simulation
        .velocityDecay(0.49)
        .force(
          "charge",
          forceManyBody<Particle>().strength(-3800).distanceMin(60),
        )
        .force(
          "y",
          forceY<Particle>((p) => p.target?.y ?? 0).strength((p) =>
            p.target ? 0.16 : 0.105,
          ),
        );
    }
    let state = seed >>> 0;
    this.#random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    this.#simulation.randomSource(this.#random);
  }

  update(vertices: Vertex[], edges: Edge[]) {
    if (this.#disposed) return;
    const parents = new Map<string, Point>();
    for (const { from, to } of edges) {
      const a = this.#particles.get(from),
        b = this.#particles.get(to);
      if (a && !b) parents.set(to, a);
      if (b && !a) parents.set(from, b);
    }
    const next = new Map<string, Particle>();
    for (const vertex of vertices) {
      const existing = this.#particles.get(vertex.id);
      const parent = parents.get(vertex.id);
      const angle = existing ? 0 : this.#random() * Math.PI * 2;
      const radius = parent ? 72 : Math.sqrt(next.size + 1) * 55;
      const spread = this.connectionSpacing === undefined ? 1 : 2.3;
      const { target, fixed, pin } = vertex;
      const x =
        pin?.x ??
        existing?.x ??
        (target
          ? target.x * 0.88
          : (parent?.x ?? 0) + spread * radius * Math.cos(angle));
      const y =
        pin?.y ??
        existing?.y ??
        (target
          ? target.y * 0.88
          : (parent?.y ?? 0) + radius * Math.sin(angle));
      next.set(vertex.id, {
        ...vertex,
        x,
        y,
        vx: existing?.vx ?? 0,
        vy: existing?.vy ?? 0,
        fx: fixed ? (pin?.x ?? target?.x ?? x) : null,
        fy: fixed ? (pin?.y ?? target?.y ?? y) : null,
      });
    }
    this.#particles = next;
    // Parallel links share a single spring. Loops exert no force.
    const seen = new Map<string, number>();
    const springs: {
      source: Particle;
      target: Particle;
      distance: number;
      labelWidth: number;
    }[] = [];
    for (const { from, to, labelWidth = 0 } of edges) {
      const key = JSON.stringify([from, to].sort());
      if (from === to) continue;
      const previous = seen.get(key);
      if (previous !== undefined) {
        const spring = springs[previous]!;
        spring.labelWidth = Math.max(spring.labelWidth, labelWidth);
        continue;
      }
      seen.set(key, springs.length);
      const source = next.get(from)!,
        target = next.get(to)!;
      const a = source.target,
        b = target.target;
      springs.push({
        source,
        target,
        labelWidth,
        distance:
          a && b
            ? Math.hypot(a.x - b.x, a.y - b.y) * 0.9
            : this.connectionSpacing === undefined
              ? 295
              : 365 + this.connectionSpacing,
      });
    }
    const padding = this.connectionSpacing;
    // Bound the per-tick work on large imports. The ordinary springs and
    // spatial card collision pass remain active for every graph.
    this.#clear =
      padding !== undefined &&
      (next.size + springs.length) * springs.length <= 50000
        ? (strength) => {
            separateCaptions(springs, padding, strength);
            clearConnections(
              this.#simulation.nodes(),
              springs,
              padding,
              strength,
            );
          }
        : undefined;
    this.#step = 0;
    this.#move = undefined;
    this.#plan =
      padding !== undefined &&
      next.size <= 40 &&
      springs.length <= 50 &&
      springs.length > 1
        ? () => planMoves(this.#simulation.nodes(), springs, this.gap)
        : undefined;
    if (padding !== undefined)
      this.#simulation.alphaDecay(this.#plan ? 0.049 : 0.068);
    const links = forceLink<Particle, (typeof springs)[number]>(springs)
      .distance((link) => link.distance)
      .strength(0.2);
    this.#simulation
      .force("links", null)
      .nodes([...next.values()])
      .force("links", links)
      .alpha(next.size ? 1 : 0);
    // Collision correction also moves cards, even without a D3 tick.
    if (!this.#paused) separateCards(this.#simulation.nodes(), this.gap, false);
  }

  place(
    cards: readonly (Point & { id: string; pinned: boolean })[],
    undo: boolean,
  ) {
    this.#step = 0;
    this.#move = undefined;
    for (const { id, x, y, pinned } of cards) {
      const p = this.#particles.get(id);
      if (!p) continue;
      Object.assign(p, {
        x,
        y,
        vx: 0,
        vy: 0,
        fixed: pinned,
        fx: pinned ? x : null,
        fy: pinned ? y : null,
      });
    }
    // An inverse restores exact positions, without a spring tick shifting them.
    this.#simulation.alpha(undo && !this.#paused ? 0 : 1);
    if (undo && !this.#paused) {
      // A neighbour may have settled into the space a dragged card vacated.
      const restored = new Set(cards.map((c) => c.id));
      const bodies = this.#simulation
        .nodes()
        .map((p) => (restored.has(p.id) ? { ...p, fixed: true } : p));
      separateCards(bodies, this.gap, true);
    }
  }
  position(id: string) {
    const { x, y } = this.#particles.get(id)!;
    return { x, y };
  }
  // Let the springs clear obstructions first. Ease in detours over the
  // final cooling frames, once card positions have mostly stabilised.
  get routingProgress() {
    if (!this.active) return 1;
    return Math.min(
      1,
      Math.max(0, Math.log(0.012 / this.#simulation.alpha()) / Math.log(12)),
    );
  }
  get active() {
    return (
      !this.#disposed &&
      !this.#paused &&
      this.#simulation.alpha() >= this.#simulation.alphaMin()
    );
  }
  tick() {
    if (!this.active) return;
    this.#simulation.tick();
    // Allow the initial expansion to spread, then ease towards three successive
    // plans over 24 ticks each. Finish before the renderer chooses its routes.
    const frame = this.#step++;
    if (this.#plan && frame >= 16 && frame < 88) {
      const phase = (frame - 16) % 24;
      if (!phase) this.#move = this.#plan();
      this.#move?.(Math.min(0.65, 2 / (24 - phase)));
    }
    this.#clear?.(Math.min(1, this.#simulation.alpha() * 65));
    separateCards(this.#simulation.nodes(), this.gap, !this.active);
  }
  dispose() {
    this.#disposed = true;
    this.#simulation.stop().force("links", null).nodes([]);
    this.#particles.clear();
    this.#plan = undefined;
    this.#move = undefined;
    this.#clear = undefined;
  }
}
