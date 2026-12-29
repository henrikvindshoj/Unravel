export interface Bounds {
  width: number;
  height: number;
}
interface Body {
  x: number;
  y: number;
  vx?: number | undefined;
  vy?: number | undefined;
  bounds?: Bounds;
  fixed?: boolean;
}
type Box = Body & { bounds: Bounds };

// Index centres in cells at least as large as the widest padded card.
// Any intersecting pair is in the same or a neighbouring cell.
class Grid {
  readonly cells = new Map<string, Box[]>();
  constructor(readonly size: number) {}
  insert(box: Box) {
    const key =
      Math.floor(box.x / this.size) + "," + Math.floor(box.y / this.size);
    const cell = this.cells.get(key);
    if (cell) cell.push(box);
    else this.cells.set(key, [box]);
  }
  *near(box: Box) {
    const x = Math.floor(box.x / this.size),
      y = Math.floor(box.y / this.size);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const cell = this.cells.get(x + i + "," + (y + j));
        if (cell) yield* cell;
      }
  }
}

function overlap(a: Box, b: Box, gap: number) {
  const x = (a.bounds.width + b.bounds.width) / 2 + gap - Math.abs(a.x - b.x);
  const y = (a.bounds.height + b.bounds.height) / 2 + gap - Math.abs(a.y - b.y);
  if (x > 0 && y > 0) return { x, y };
}

// Dense chains can converge slowly. On the final frame only, place remaining
// conflicts against already cleared neighbours. Each candidate travels in
// one direction, so a card cannot oscillate between two fixed obstacles.
function finish(boxes: Box[], size: number, gap: number) {
  const grid = new Grid(size);
  for (const box of boxes) if (box.fixed) grid.insert(box);
  for (const box of boxes) {
    if (box.fixed) continue;
    const origin = { x: box.x, y: box.y };
    let best = origin,
      distance = Infinity;
    for (const axis of ["x", "y"] as const)
      for (const sign of [-1, 1]) {
        const candidate = { ...box };
        let moved = 0;
        for (let step = 0; step <= boxes.length && moved < distance; step++) {
          let advance = 0;
          for (const other of grid.near(candidate)) {
            const depth = overlap(candidate, other, gap);
            if (depth) {
              const delta = sign * (other[axis] - candidate[axis]);
              advance = Math.max(advance, depth[axis] + 2 * Math.max(delta, 0));
            }
          }
          if (!advance) {
            best = candidate;
            distance = moved;
            break;
          }
          moved += advance + 0.01;
          candidate[axis] = origin[axis] + sign * moved;
        }
      }
    box.x = best.x;
    box.y = best.y;
    grid.insert(box);
  }
}

export function separateCards(nodes: Body[], gap: number, final: boolean) {
  const boxes = nodes.filter((node): node is Box => !!node.bounds);
  if (boxes.length < 2) return;
  const size =
    gap +
    boxes.reduce((max, b) => Math.max(max, b.bounds.width, b.bounds.height), 1);
  for (let pass = 0; pass < (final ? 12 : 3); pass++) {
    const grid = new Grid(size);
    let changed = false;
    for (const a of boxes) {
      for (const b of grid.near(a)) {
        if (a.fixed && b.fixed) continue;
        const depth = overlap(a, b, gap);
        if (!depth) continue;
        const axis = depth.x < depth.y ? "x" : "y";
        const velocity = axis === "x" ? "vx" : "vy";
        const shift =
          ((a[axis] < b[axis] ? -1 : 1) * (depth[axis] + 0.05)) /
          (a.fixed || b.fixed ? 1 : 2);
        if (!a.fixed) {
          a[axis] += shift;
          a[velocity] = 0;
        }
        if (!b.fixed) {
          b[axis] -= shift;
          b[velocity] = 0;
        }
        changed = true;
      }
      grid.insert(a);
    }
    if (!changed) return;
  }
  if (final) finish(boxes, size, gap);
}
