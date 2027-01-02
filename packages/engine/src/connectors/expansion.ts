import { normalizeResults } from "../configuration/mapping.js";
import type { Configuration } from "../configuration/references.js";
import { identity, linkIdentity, type GraphKey } from "../core/graph.js";
import type { GraphSession } from "../core/session.js";
import type { Unravel } from "../index.js";
import { RequestFailure } from "./recovery.js";
import {
  additionEdits,
  commitResults,
  prepareResults,
  type SearchResult,
} from "./search.js";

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
      attempt = undefined;
      rewind?.();
      rewind = undefined;
      batch = undefined;
      progress = undefined;
    },
    { once: true },
  );
  const session = {
    get progress() {
      return progress;
    },
    get pending() {
      return !!attempt;
    },
    cancel() {
      attempt?.abort();
    },
    preview() {
      // Browsing always starts at the beginning, independent of right-click
      // expansion and its undoable continuation.
      const pages = createBatch();
      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, lifetime]);
      const options = new Map<string, SearchResult>();
      let busy = false;
      return {
        signal,
        cancel: () => controller.abort(),
        async more() {
          signal.throwIfAborted();
          if (busy) throw new Error("Preview busy.");
          const restore = pages.checkpoint();
          busy = true;
          try {
            const page = await pages.loadMore(signal);
            signal.throwIfAborted();
            const result = normalizeResults(
              config,
              action.map,
              page.rows,
              parent,
            );
            // Split multi-link rows while keeping both endpoints of each choice.
            const entities = new Map(
              result.entities.map((e) => [identity(e.key), e]),
            );
            const linked = new Set<string>();
            for (const link of result.relationships) {
              const keys = new Set([identity(link.from), identity(link.to)]);
              for (const key of keys) linked.add(key);
              options.set("link" + linkIdentity(link), {
                entities: [...keys].flatMap((k) => entities.get(k) ?? []),
                relationships: [link],
              });
            }
            for (const [key, entity] of entities)
              if (!linked.has(key))
                options.set("entity" + key, {
                  entities: [entity],
                  relationships: [],
                });
            return {
              choices: [...options.values()],
              hasMore: page.hasMore,
              loaded: page.loaded,
              total: page.total,
            };
          } catch (error) {
            restore();
            throw error;
          } finally {
            busy = false;
          }
        },
        apply,
        async add(indices: readonly number[]) {
          const changes = await apply(indices, []);
          controller.abort();
          return changes;
        },
      };
      async function apply(add: readonly number[], remove: readonly number[]) {
        signal.throwIfAborted();
        if (busy) throw new Error("Preview busy.");
        const choices = [...options.values()];
        const pick = (indices: readonly number[]) =>
          [...new Set(indices)].map((i) => {
            if (!Number.isInteger(i) || !choices[i])
              throw new RangeError("Invalid choice.");
            return choices[i];
          });
        const selected = pick(add),
          discard = pick(remove);
        if (!selected.length && !discard.length)
          throw new Error("Choose a connection.");
        const adding = new Set(add);
        if (remove.some((i) => adding.has(i)))
          throw new Error("Conflicting choices.");
        busy = true;
        try {
          const result = await prepareResults(engine, config, selected, signal);
          signal.throwIfAborted();
          const edits = additionEdits(engine, [result]);
          if (discard.length) {
            const removed = new Set<string>();
            const candidates = new Map<string, GraphKey>();
            for (const row of discard) {
              const link = row.relationships[0];
              if (link) {
                if (!graph.getRelationship(link)) continue;
                removed.add(linkIdentity(link));
                edits.push({ operation: "removeRelationship", key: link });
              }
              for (const { key } of row.entities)
                candidates.set(identity(key), key);
            }
            // Preserve the inspected record, pins and any endpoint still
            // needed by a surviving link or by this same batch of additions.
            candidates.delete(identity(parent));
            for (const { key } of result.entities)
              candidates.delete(identity(key));
            for (const link of graph.snapshot().relationships) {
              if (removed.has(linkIdentity(link))) continue;
              candidates.delete(identity(link.from));
              candidates.delete(identity(link.to));
            }
            for (const key of candidates.values())
              if (!graph.placement(key)?.pinned && graph.getEntity(key))
                edits.push({ operation: "removeEntity", key });
          }
          if (edits.length) graph.batch(edits);
          return edits.length;
        } finally {
          busy = false;
        }
      }
    },
    async loadMore({ restart = false } = {}) {
      const page = await stage(restart);
      try {
        page.signal.throwIfAborted();
        const changes = commitResults(engine, [page.result]);
        record(graph, history, [page.finish()], changes);
        return changes;
      } catch (error) {
        page.rollback();
        throw error;
      }
    },
  };
  return { session, stage };
  function createBatch() {
    const source = graph.getEntity(parent)!;
    return engine.createResultBatch(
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
  }
  function begin(restart: boolean, group?: AbortSignal) {
    lifetime.throwIfAborted();
    if (attempt || (!restart && progress?.hasMore === false))
      throw new Error("Expansion unavailable.");
    batch ??= createBatch();
    const controller = new AbortController();
    attempt = controller;
    const signal = AbortSignal.any([
      controller.signal,
      lifetime,
      ...(group ? [group] : []),
    ]);
    rewind ??= batch.checkpoint();
    const undo = checkpoint();
    if (restart) rewind();
    const rollback = () => {
      if (attempt === controller) undo();
    };
    let next: Progress | undefined;
    return {
      signal,
      rollback,
      async read() {
        const page = await batch!.loadMore(signal);
        signal.throwIfAborted();
        next = {
          loaded: page.loaded,
          total: page.total,
          hasMore: page.hasMore,
        };
        return page;
      },
      finish(): Replay {
        attempt = undefined;

        progress = next;
        return { undo, redo: checkpoint() };
      },
    };
  }
  async function stage(restart: boolean, group?: AbortSignal) {
    const { signal, rollback, read, finish } = begin(restart, group);
    try {
      const page = await read();
      const mapped = normalizeResults(config, action.map, page.rows, parent);
      const result = await prepareResults(
        engine,
        config,
        [mapped],
        signal,
        !!group,
      );
      signal.throwIfAborted();
      return { result, signal, rollback, finish };
    } catch (error) {
      rollback();
      throw error;
    }
  }
}

function record(
  graph: GraphSession,
  history: WeakMap<object, Replay>,
  pages: Replay[],
  changes: number,
) {
  const token = graph.historyToken;
  if (changes && token)
    history.set(token, {
      undo: () => pages.forEach((page) => page.undo()),
      redo: () => pages.forEach((page) => page.redo()),
    });
}

type Page = Awaited<ReturnType<ReturnType<typeof createExpansion>["stage"]>>;
export type BulkFailure = { parent: GraphKey; message: string };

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
  async bulk(
    engine: Unravel,
    graph: GraphSession,
    config: Configuration,
    parents: readonly GraphKey[],
    name: string,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    if (!parents.length || parents.some((p) => p.type !== parents[0]!.type))
      throw new Error("Select records of one type.");
    // Capture every revision before starting workers, including queued parents.
    const keys = [
      ...new Map(parents.map((p) => [identity(p), { ...p }])).values(),
    ];
    const jobs = keys.map((parent) =>
      this.get(engine, graph, config, parent, name),
    );
    const pages = new Map<number, Page>();
    const failures: BulkFailure[] = [];
    let next = 0;
    async function worker() {
      while (next < jobs.length && !signal.aborted) {
        const index = next++,
          job = jobs[index]!;
        try {
          pages.set(
            index,
            await job.stage(job.session.progress?.hasMore === false, signal),
          );
        } catch (error) {
          failures.push({
            parent: keys[index]!,
            message:
              error instanceof RequestFailure
                ? error.message
                : "Could not expand this record.",
          });
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
    try {
      signal.throwIfAborted();
      const ready: Page[] = [];
      // Commit in selection order, independent of response order.
      keys.forEach((parent, index) => {
        const page = pages.get(index);
        if (!page) return;
        if (page.signal.aborted) {
          page.rollback();
          failures.push({
            parent,
            message: "Record changed or request cancelled.",
          });
        } else ready.push(page);
      });
      const changes = commitResults(
        engine,
        ready.map((page) => page.result),
      );
      record(
        graph,
        this.#history,
        ready.map((page) => page.finish()),
        changes,
      );
      return { changes, failures };
    } catch (error) {
      for (const page of pages.values()) page.rollback();
      throw error;
    }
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
