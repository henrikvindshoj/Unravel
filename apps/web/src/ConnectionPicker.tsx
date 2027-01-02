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
  const [error, setError] = useState<"load" | "apply">();
  const [rows, setRows] = useState<SearchResult[]>([]);
  const [more, setMore] = useState(false);
  const [overrides, setOverrides] = useState(new Map<number, boolean>());
  const [count, setCount] = useState("");
  const firstNew = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = list.current?.children[firstNew.current] as
      HTMLElement | undefined;
    if (row && list.current) list.current.scrollTop = row.offsetTop;
  }, [rows, open]);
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
  function close() {
    if (busy || error || current.current?.signal.aborted) {
      current.current?.cancel();
      current.current = null;
      setRows([]);
      setCount("");
      setMore(false);
    }
    setOpen(false);
    setOverrides(new Map());
    setError(undefined);
    setBusy(false);
    trigger.current?.focus({ preventScroll: true });
  }
  async function load() {
    trigger.current?.focus({ preventScroll: true });
    setOpen(true);
    setBusy(true);
    setError(undefined);
    let preview = current.current;
    try {
      if (!preview) current.current = preview = session.preview();
      const page = await preview.more();
      if (current.current !== preview) return;
      firstNew.current = rows.length;
      setRows(page.choices);
      setCount(
        page.total !== undefined && page.loaded === page.choices.length
          ? page.loaded + " of " + page.total
          : String(page.choices.length),
      );
      setMore(page.hasMore);
    } catch {
      if (current.current === preview) setError("load");
    } finally {
      if (current.current === preview) setBusy(false);
    }
  }
  const existing = (open ? rows : []).map((row) => {
    const link = row.relationships[0];
    return !!(link
      ? engine.graph.getRelationship(link)
      : engine.graph.getEntity(row.entities[0]!.key));
  });
  const selected = existing.map((on, i) => overrides.get(i) ?? on);
  const available = existing.flatMap((on, i) => (on ? [] : [i]));
  const additions = available.filter((i) => selected[i]);
  const removals = existing.flatMap((on, i) => (on && !selected[i] ? [i] : []));
  const pendingRemoval = removals.length > 0;
  useEffect(() => {
    if (open && !busy)
      trigger.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [open, busy, pendingRemoval]);
  const all = selected.every(Boolean);
  const unchanged = !additions.length && !removals.length;
  const action = removals.length
    ? additions.length
      ? "Apply changes"
      : "Remove (" + removals.length + ")"
    : unchanged || all
      ? "Add all (" + available.length + ")"
      : "Add selected (" + additions.length + ")";
  async function apply() {
    const preview = current.current;
    if (!preview) return;
    setError(undefined);
    const add = unchanged ? available : additions;
    const needsFit = add.some((i) =>
      rows[i]!.entities.some((entity) => !engine.graph.getEntity(entity.key)),
    );
    setBusy(true);
    try {
      await preview.apply(add, removals);
      if (current.current !== preview) return;
      setBusy(false);
      setOverrides(new Map());
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
      if (needsFit) engine.fitToScreen();
    } catch {
      if (current.current === preview) {
        setBusy(false);
        setError("apply");
      }
    }
  }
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
        onClick={() =>
          open ? close() : current.current ? setOpen(true) : void load()
        }
      >
        {label}
        <span>
          {count && !open ? count + " " : ""}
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
                    if (el) el.indeterminate = selected.some(Boolean) && !all;
                  }}
                  disabled={busy}
                  checked={all}
                  onChange={() =>
                    setOverrides(new Map(rows.map((_, i) => [i, !all])))
                  }
                />
                Select all <span>{count} loaded</span>
              </label>
              <div ref={list} className={css.choiceList}>
                {rows.map((row, i) => {
                  const { title, detail } = describe(config, row);
                  const onCanvas = existing[i];
                  return (
                    <label key={i} className={css.choice}>
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={selected[i] ?? false}
                        onChange={() =>
                          setOverrides(new Map(overrides).set(i, !selected[i]))
                        }
                      />
                      <span>
                        {title}
                        <small>
                          {detail}
                          {onCanvas
                            ? selected[i]
                              ? " · On canvas"
                              : " · Will remove"
                            : ""}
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
          ) : error === "apply" ? (
            <div role="alert">Couldn’t apply changes. Try again.</div>
          ) : error ? (
            <button onClick={() => void load()}>
              Couldn’t load connections · Retry
            </button>
          ) : more ? (
            <button onClick={() => void load()}>Load more</button>
          ) : !rows.length ? (
            <div>No connections found</div>
          ) : null}
          {!!removals.length && (
            <div className={css.removalNote} aria-live="polite">
              {additions.length ? "Add " + additions.length + " · " : ""}Remove{" "}
              {removals.length} from canvas
            </div>
          )}
          <div className={css.choiceFooter}>
            <button onClick={close}>
              {busy || !unchanged || available.length ? "Cancel" : "Close"}
            </button>
            {(!unchanged || !!available.length) && (
              <button disabled={busy} onClick={() => void apply()}>
                {action}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
