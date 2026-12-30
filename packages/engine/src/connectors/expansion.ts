import { normalizeResults } from "../configuration/mapping.js";
import type { Configuration } from "../configuration/references.js";
import type { GraphKey } from "../core/graph.js";
import type { GraphSession } from "../core/session.js";
import type { Unravel } from "../index.js";
import { prepareResults } from "./search.js";

export interface Progress {
  loaded: number;
  total: number | undefined;
  hasMore: boolean;
}
type Replay = { undo: () => void; redo: () => void };

function createExpansion(
  engine: Unravel,
  graph: GraphSession,
  config: Configuration,
  parent: GraphKey,
  name: string,
  lifetime: AbortSignal,
  history: WeakMap<object, Replay>,
) {
  const actions = config.entities[parent.type]?.actions;
  if (!actions || !Object.hasOwn(actions, name))
    throw new Error("Unknown expansion action.");
  const action = actions[name]!;
  let progress: Progress | undefined;
  let batch: ReturnType<Unravel["createResultBatch"]> | undefined;
  let rewind: (() => void) | undefined;
  let attempt: AbortController | undefined;
  const checkpoint = () => {
    const restore = batch!.checkpoint(),
      previous = progress;
    return () => {
      if (lifetime.aborted) return;
      attempt?.abort();
      attempt = undefined;
      restore();
      progress = previous;
    };
  };
  lifetime.addEventListener(
    "abort",
    () => {
      attempt?.abort();
      rewind?.();
      rewind = undefined;
      batch = undefined;
      progress = undefined;
    },
    { once: true },
  );
  return {
    get progress() {
      return progress;
    },
    get pending() {
      return !!attempt;
    },
    cancel() {
      attempt?.abort();
    },
    async loadMore({ restart = false } = {}) {
      lifetime.throwIfAborted();
      if (attempt || (!restart && progress?.hasMore === false))
        throw new Error("Expansion unavailable.");
      const source = graph.getEntity(parent)!;
      batch ??= engine.createResultBatch(
        config.apis[action.api]!.connector ?? "rest",
        { ...action, variables: source.record },
        {
          parent,
          validateRows(rows) {
            try {
              normalizeResults(config, action.map, rows, parent);
              return true;
            } catch {
              return false;
            }
          },
        },
      );
      const controller = new AbortController();
      attempt = controller;
      const signal = AbortSignal.any([controller.signal, lifetime]);
      rewind ??= batch.checkpoint();
      const undo = checkpoint();
      if (restart) rewind();
      try {
        const page = await batch.loadMore(signal);
        signal.throwIfAborted();
        const mapped = normalizeResults(config, action.map, page.rows, parent);
        const commit = await prepareResults(engine, config, [mapped], signal);
        const changes = commit();
        progress = {
          loaded: page.loaded,
          total: page.total,
          hasMore: page.hasMore,
        };
        const token = graph.historyToken;
        if (changes && token) history.set(token, { undo, redo: checkpoint() });
        return changes;
      } catch (error) {
        if (attempt === controller) undo();
        throw error;
      } finally {
        if (attempt === controller) attempt = undefined;
      }
    },
  };
}

// A workspace owns the live batches. The history stores only graph deltas.
// Cursor checkpoints expire with their commands, including discarded redo branches.
export class ExpansionSessions {
  readonly #history = new WeakMap<object, Replay>();
  readonly #active = new WeakMap<
    Configuration,
    Map<string, ReturnType<typeof createExpansion>>
  >();
  replay(token: object, direction: keyof Replay) {
    this.#history.get(token)?.[direction]();
  }
  get(
    engine: Unravel,
    graph: GraphSession,
    config: Configuration,
    parent: GraphKey,
    name: string,
  ) {
    let active = this.#active.get(config);
    if (!active) {
      active = new Map();
      this.#active.set(config, active);
    }
    const key = JSON.stringify([parent.type, parent.id, name]);
    const current = active.get(key);
    if (current) return current;
    const lifetime = graph.entityLifetime(parent);
    const session = createExpansion(
      engine,
      graph,
      config,
      { ...parent },
      name,
      lifetime,
      this.#history,
    );
    active.set(key, session);
    lifetime.addEventListener("abort", () => active.delete(key), {
      once: true,
    });
    return session;
  }
}
