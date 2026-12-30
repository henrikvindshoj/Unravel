import { useEffect, useRef, useState } from "react";
import type { CardDescription, Configuration, Unravel } from "@unravel/engine";
import css from "./App.module.css";

export function BulkExpansion({
  engine,
  config,
  cards,
  name,
  label,
  close,
}: {
  engine: Unravel;
  config: Configuration;
  cards: CardDescription[];
  name: string;
  label: string;
  close: () => void;
}) {
  const controller = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(cards);
  const [errors, setErrors] = useState(new Map<string, string>());
  const [, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    const off = engine.on("historyChanged", () => refresh((n) => n + 1));
    queueMicrotask(() => {
      if (active) void run(cards);
    });
    return () => {
      active = false;
      off();
      controller.current?.abort();
    };
  }, [cards, engine]);
  async function run(targets: CardDescription[]) {
    const request = new AbortController();
    controller.current = request;
    setPending(targets);
    const before = engine.graph.entityKeys().length;
    try {
      const result = await engine.expandMany(
        config,
        targets.map((c) => c.key),
        name,
        request.signal,
      );
      if (request.signal.aborted) return;
      setErrors(new Map(result.failures.map((f) => [f.parent.id, f.message])));
      if (result.changes && engine.graph.entityKeys().length > before)
        engine.fitToScreen();
    } catch {
      if (!request.signal.aborted)
        setErrors(
          new Map(
            targets.map((c) => [c.key.id, "Could not expand this record."]),
          ),
        );
    } finally {
      if (!request.signal.aborted) setPending([]);
    }
  }
  const loadingIds = new Set(pending.map((c) => c.key.id));
  const rows = cards.map((card) => ({
    card,
    page: engine.graph.getEntity(card.key)
      ? engine.expansion(config, card.key, name).progress
      : undefined,
    error: errors.get(card.key.id),
    loading: loadingIds.has(card.key.id),
  }));
  const succeeded = rows.filter((row) => row.page && !row.error).length;
  const retry = cards.filter((c) => errors.has(c.key.id));
  const more = rows.filter((row) => row.page?.hasMore).map((row) => row.card);
  const busy = pending.length > 0;
  return (
    <>
      <small>
        {cards.length} selected · {cards[0]!.label}
      </small>
      <h2>{label}</h2>
      <p aria-live="polite">
        {busy
          ? "Loading " + pending.length + "…"
          : succeeded + " of " + cards.length + " succeeded"}
      </p>
      <ul className={css.bulk}>
        {rows.map(({ card, page, error, loading }) => {
          return (
            <li key={card.key.id}>
              <div>
                <strong>{card.title}</strong>
                <span>{card.key.id}</span>
              </div>
              <small data-error={!!error && !loading}>
                {loading
                  ? "Loading…"
                  : (error ??
                    (page
                      ? page.loaded +
                        (page.total !== undefined && page.hasMore
                          ? " of " + page.total
                          : "") +
                        " loaded"
                      : "Ready"))}
              </small>
            </li>
          );
        })}
      </ul>
      {busy ? (
        <button
          className={css.expand}
          onClick={() => {
            controller.current?.abort();
            close();
          }}
        >
          Cancel
        </button>
      ) : retry.length ? (
        <button className={css.expand} onClick={() => void run(retry)}>
          Retry failed ({retry.length})
        </button>
      ) : (
        more.length > 0 && (
          <button className={css.expand} onClick={() => void run(more)}>
            Load more ({more.length})
          </button>
        )
      )}
    </>
  );
}
