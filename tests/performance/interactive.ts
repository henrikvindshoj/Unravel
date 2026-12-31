import { Unravel, type GraphEdit } from "../../packages/engine/src/index";
import { createPerformanceGraph, type Scale } from "./graph";

const frame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const now = () => performance.now();
async function measure(scale: Scale, seed: number) {
  const { entities, links } = createPerformanceGraph(scale, seed);
  const key = (id: string) => ({ id, type: "entity" });
  const edits: GraphEdit[] = [];
  for (const { id, title } of entities)
    edits.push({
      operation: "upsertEntity",
      entity: { key: key(id), record: { title } },
    });
  for (const { id, type, from, to } of links)
    edits.push({
      operation: "upsertRelationship",
      relationship: {
        key: { id, type },
        from: key(from),
        to: key(to),
        record: {},
      },
    });
  let active = false,
    peakHeapBytes = 0;
  function sample() {
    const memory = (
      performance as Performance & { memory?: { usedJSHeapSize: number } }
    ).memory;
    if (memory) peakHeapBytes = Math.max(peakHeapBytes, memory.usedJSHeapSize);
  }
  const start = now();
  const app = new Unravel({
    container: document.querySelector("main")!,
    display: {
      cards: {
        entity: {
          label: "Entity",
          title: "{{title}}",
          color: "#69e0c3",
          icon: "",
          properties: [],
        },
      },
      relationships: { connection: { label: "Connects", directed: true } },
      physics: {
        seed,
        onSettling: (value) => {
          active = value;
        },
      },
    },
  });
  app.graph.batch(edits);
  await Promise.resolve();
  const loaded = now();
  await app.initialize();
  const mounted = now();
  if (!active) throw Error("Layout did not start");
  while (active) {
    sample();
    await frame();
    if (now() - start > 180000) throw Error("Layout timed out");
  }
  const settled = now();
  await frame();
  const fitting = now();
  app.fitToScreen(false);
  await frame();
  const fitMs = now() - fitting;
  const camera = app.camera;
  const points = Array.from({ length: 400 }, (_, i) => ({
    x: (((i % 20) + 0.5) * innerWidth) / 20,
    y: ((Math.floor(i / 20) + 0.5) * innerHeight) / 20,
  }));
  function pick(test: (p: { x: number; y: number }) => unknown) {
    let hits = 0;
    const before = now();
    for (const point of points) if (test(point)) hits++;
    if (!hits) throw Error("No pick hits");
    return { hits, msPerPick: (now() - before) / points.length };
  }
  const cards = pick((p) => app.cardAt(p));
  const relationships = pick((p) => app.relationshipAt(p));
  const framesMs: number[] = [];
  await frame();
  for (let i = 1; i <= 40; i++) {
    const phase = (i * Math.PI) / 20;
    const before = now();
    app.setCamera({
      ...camera,
      x: camera.x + (Math.sin(phase) * 150) / camera.zoom,
      zoom: camera.zoom * (2 - Math.cos(phase)),
    });
    await frame();
    framesMs.push(now() - before);
    sample();
  }
  app.dispose();
  return {
    loadMs: loaded - start,
    mountMs: mounted - loaded,
    settleMs: settled - mounted,
    fitMs,
    zoom: camera.zoom,
    cards,
    relationships,
    framesMs,
    peakHeapBytes: peakHeapBytes || null,
  };
}
declare global {
  interface Window {
    measure: typeof measure;
  }
}
window.measure = measure;
