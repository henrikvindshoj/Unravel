import { useEffect, useRef, useState } from "react";
import {
  type Configuration,
  type Unravel,
  type GraphKey,
  type Entity,
} from "@unravel/engine";
import css from "./App.module.css";

export async function prepareAdditions(
  engine: Unravel,
  config: Configuration,
  entities: readonly Entity[],
) {
  return Promise.all(
    entities.map(async (entity) => {
      const existing = engine.graph.getEntity(entity.key);
      if (existing) return existing;
      try {
        return (
          (await engine.loadEntityDetails(config, entity, "add")) ?? entity
        );
      } catch {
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
  name,
  label,
}: {
  config: Configuration;
  start?: boolean;
  graph: React.RefObject<Unravel | null>;
  source: GraphKey;
  name: string;
  label: string;
}) {
  const engine = graph.current!;
  const session = engine.expansion(config, source, name);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [, refresh] = useState(0);
  const owner = useRef(false);
  useEffect(() => {
    const off = engine.on("historyChanged", () => refresh((n) => n + 1));
    let active = true;
    if (start)
      queueMicrotask(() => {
        if (active) void expand(session.progress?.hasMore === false);
      });
    return () => {
      active = false;
      off();
      if (owner.current) session.cancel();
      owner.current = false;
    };
  }, [session, start, engine]);
  async function expand(restart = false) {
    if (session.pending) return;
    setBusy(true);
    setFailed(false);
    owner.current = true;
    const before = engine.graph.entityKeys().length;
    try {
      const changes = await session.loadMore({ restart });
      if (owner.current && changes && engine.graph.entityKeys().length > before)
        engine.fitToScreen();
    } catch (error) {
      if (
        owner.current &&
        !(error instanceof DOMException && error.name === "AbortError")
      )
        setFailed(true);
    } finally {
      if (owner.current) setBusy(false);
      owner.current = false;
    }
  }
  const page = session.progress;
  return (
    <button
      className={css.expand}
      onClick={() => (busy ? session.cancel() : void expand())}
      disabled={page?.hasMore === false}
    >
      {busy
        ? "Cancel · "
        : failed
          ? "Retry · "
          : page?.hasMore
            ? "Load more · "
            : ""}
      {label}
      <span>
        {busy
          ? "Loading…"
          : !page
            ? "＋"
            : page.hasMore && page.total !== undefined
              ? page.loaded + " of " + page.total
              : page.loaded || "None"}
      </span>
    </button>
  );
}
