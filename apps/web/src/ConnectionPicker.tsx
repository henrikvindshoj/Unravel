import { useEffect, useRef, useState } from "react";
import {
  describeCard,
  interpolateRecord,
  type Configuration,
  type SearchResult,
  type Unravel,
} from "@unravel/engine";
import css from "./App.module.css";

type Session = ReturnType<Unravel["expansion"]>;
type Preview = ReturnType<Session["preview"]>;

function describe(config: Configuration, choice: SearchResult) {
  const link = choice.relationships[0];
  const cards = choice.entities.map((entity) =>
    describeCard(entity, config.entities[entity.key.type]!),
  );
  const title = cards.map((card) => card.title || card.key.id).join(" → ");
  const relation =
    link &&
    interpolateRecord(
      link.record,
      config.relationships?.[link.key.type]?.label ?? link.key.type,
    );
  const detail = [relation, ...cards.map((card) => card.key.id)]
    .filter(Boolean)
    .join(" · ");
  return {
    title: title || relation || link?.key.id,
    detail: title ? detail : link?.key.id,
  };
}

export function ConnectionPicker({
  engine,
  session,
  config,
  label,
}: {
  engine: Unravel;
  session: Session;
  config: Configuration;
  label: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const current = useRef<Preview | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [rows, setRows] = useState<SearchResult[]>([]);
  const [more, setMore] = useState(false);
  const [checked, setChecked] = useState(new Set<number>());
  const [, refresh] = useState(0);
  useEffect(() => {
    const off = engine.on("historyChanged", () => refresh((n) => n + 1));
    return () => {
      off();
      const preview = current.current;
      current.current = null;
      preview?.cancel();
    };
  }, [engine, session]);
  useEffect(() => {
    if (open && !busy)
      trigger.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [open, busy]);
  function close() {
    const preview = current.current;
    current.current = null;
    preview?.cancel();
    setOpen(false);
    setRows([]);
    setChecked(new Set());
    setError(false);
    setBusy(false);
    setMore(false);
    trigger.current?.focus({ preventScroll: true });
  }
  async function load() {
    trigger.current?.focus({ preventScroll: true });
    setOpen(true);
    setBusy(true);
    setError(false);
    let preview = current.current;
    try {
      if (!preview) current.current = preview = session.preview();
      const page = await preview.more();
      if (current.current !== preview) return;
      setRows(page.choices);
      setMore(page.hasMore);
    } catch {
      if (current.current === preview) setError(true);
    } finally {
      if (current.current === preview) setBusy(false);
    }
  }
  async function add(indices: number[]) {
    const preview = current.current;
    if (!preview) return;
    setBusy(true);
    const before = engine.graph.entityKeys().length;
    try {
      await preview.add(indices);
      if (current.current !== preview) return;
      close();
      if (engine.graph.entityKeys().length > before) engine.fitToScreen();
    } catch {
      if (current.current === preview) {
        close();
        setOpen(true);
        setError(true);
      }
    }
  }
  const progress = session.progress;
  const available = rows.flatMap((row, i) => {
    const link = row.relationships[0];
    return (
      link
        ? engine.graph.getRelationship(link)
        : engine.graph.getEntity(row.entities[0]!.key)
    )
      ? []
      : [i];
  });
  const selected = available.filter((i) => checked.has(i));
  const all = selected.length === available.length;
  return (
    <div
      className={css.picker}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        className={css.expand}
        aria-expanded={open}
        onClick={() => (open ? close() : void load())}
      >
        {progress?.hasMore ? "Load more · " : ""}
        {label}
        <span>
          {progress?.hasMore && progress.total !== undefined
            ? progress.loaded + " of " + progress.total + " "
            : progress && !progress.hasMore
              ? progress.loaded + " "
              : ""}
          <span aria-hidden="true">{open ? "−" : "＋"}</span>
        </span>
      </button>
      {open && (
        <div role="group" aria-label={label} className={css.choices}>
          {rows.length > 0 && (
            <>
              <label className={css.selectAll}>
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = selected.length > 0 && !all;
                  }}
                  disabled={busy || !available.length}
                  checked={all && available.length > 0}
                  onChange={() => setChecked(new Set(all ? [] : available))}
                />
                Select all <span>{available.length} available</span>
              </label>
              <div className={css.choiceList}>
                {rows.map((row, i) => {
                  const { title, detail } = describe(config, row);
                  const existing = !available.includes(i);
                  return (
                    <label key={i} className={css.choice}>
                      <input
                        type="checkbox"
                        disabled={busy || existing}
                        checked={existing || checked.has(i)}
                        onChange={() => {
                          const next = new Set(checked);
                          if (next.has(i)) next.delete(i);
                          else next.add(i);
                          setChecked(next);
                        }}
                      />
                      <span>
                        {title}
                        <small>
                          {detail}
                          {existing ? " · On canvas" : ""}
                        </small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </>
          )}
          {busy ? (
            <div aria-live="polite">Working…</div>
          ) : error ? (
            <button onClick={() => void load()}>
              Couldn’t load connections · Retry
            </button>
          ) : more ? (
            <button onClick={() => void load()}>Load more</button>
          ) : !rows.length ? (
            <div>No connections found</div>
          ) : null}
          <div className={css.choiceFooter}>
            <button onClick={close}>
              {busy || available.length ? "Cancel" : "Close"}
            </button>
            {!!available.length && (
              <button
                disabled={busy}
                onClick={() =>
                  void add(
                    all || !selected.length ? rows.map((_, i) => i) : selected,
                  )
                }
              >
                {!selected.length || all
                  ? "Add all (" + available.length + ")"
                  : "Add selected (" + selected.length + ")"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
