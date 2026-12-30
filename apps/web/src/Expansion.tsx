import { useEffect, useRef, useState } from "react";
import {
  normalizeResults,
  type Configuration,
  type Unravel,
  type GraphKey,
  type GraphEdit,
  type Entity,
} from "@unravel/engine";
import css from "./App.module.css";

export async function prepareAdditions(
  engine: Unravel,
  config: Configuration,
  entities: readonly Entity[],
  parent?: GraphKey,
) {
  return Promise.all(
    entities.map(async (entity) => {
      const existing = engine.graph.getEntity(entity.key);
      if (existing) return existing;
      try {
        return (
          (await engine.loadEntityDetails(
            config,
            entity,
            "add",
            parent ? { parent } : {},
          )) ?? entity
        );
      } catch (error) {
        if (
          parent &&
          error instanceof DOMException &&
          error.name === "AbortError"
        )
          throw error;
        // The base record is still usable. The inspector can retry explicitly.
        return entity;
      }
    }),
  );
}

export function Expansion({
  config,
  start = false,
  graph,
  source,
  action,
}: {
  config: Configuration;
  start?: boolean;
  graph: React.RefObject<Unravel | null>;
  source: GraphKey;
  action: Configuration["search"][number] & { label: string };
}) {
  const batch = useRef<ReturnType<Unravel["createResultBatch"]> | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<number>();
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(
    () => () => {
      batch.current?.cancel();
      batch.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!start) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void expand();
    });
    return () => {
      active = false;
    };
  }, [start]);
  async function expand() {
    const engine = graph.current!;
    if (busy || batch.current?.pending) return;
    const entity = engine.graph.getEntity(source);
    if (!entity) return;
    setBusy(true);
    try {
      const request = (batch.current ??= engine.createResultBatch(
        config.apis[action.api]!.connector ?? "rest",
        { ...action, variables: entity.record },
        {
          parent: source,
          validateRows(rows) {
            try {
              normalizeResults(config, action.map, rows, source);
              return true;
            } catch {
              return false;
            }
          },
        },
      ));
      const page = await request.loadMore();
      if (request !== batch.current || graph.current !== engine) return;
      const { entities, relationships } = normalizeResults(
        config,
        action.map,
        page.rows,
        source,
      );
      const additions = await prepareAdditions(
        engine,
        config,
        entities,
        source,
      );
      if (request !== batch.current || graph.current !== engine) return;
      // Re-discovering visible records must not create unsaved work.
      const edits: GraphEdit[] = additions
        .filter((entity) => !engine.graph.getEntity(entity.key))
        .map((entity) => ({
          operation: "upsertEntity",
          entity,
        }));
      for (const relationship of relationships)
        if (!engine.graph.getRelationship(relationship))
          edits.push({ operation: "upsertRelationship", relationship });
      if (edits.length) {
        const before = engine.graph.entityKeys().length;
        engine.graph.batch(edits);
        if (engine.graph.entityKeys().length > before) engine.fitToScreen();
      }
      setLoaded(page.loaded);
      setMore(page.hasMore);
      setFailed(false);
    } catch {
      if (graph.current === engine) setFailed(true);
    } finally {
      if (graph.current === engine) setBusy(false);
    }
  }
  return (
    <button
      className={css.expand}
      onClick={() => void expand()}
      disabled={busy || (loaded !== undefined && !more)}
    >
      {failed ? "Retry · " : more ? "Load more · " : ""}
      {action.label}
      <span>
        {busy
          ? "Loading…"
          : loaded === undefined
            ? "＋"
            : loaded === 0
              ? "None"
              : loaded}
      </span>
    </button>
  );
}
