import { useMemo, useEffect, useRef, useState } from "react";
import {
  describeCard,
  interpolateRecord,
  type Configuration,
  type SearchResult,
  type Unravel,
} from "@unravel/engine";
import {
  emptyFilter,
  indexConnections,
  matches,
  matchText,
  type Comparison,
} from "./connectionFilter";
import css from "./App.module.css";

type Session = ReturnType<Unravel["expansion"]>;
type Preview = Pick<
  ReturnType<Session["preview"]>,
  "more" | "apply" | "signal" | "cancel"
>;

function describe(
  config: Configuration,
  choice: SearchResult & { origin?: { id: string } },
) {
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
    title:
      (choice.origin ? choice.origin.id + " → " : "") +
      (title || relation || link?.key.id || ""),
    detail: title ? detail : link?.key.id,
  };
}

export function ConnectionPicker({
  engine,
  session,
  config,
  label,
  combined = false,
  disabled = false,
}: {
  combined?: boolean;
  disabled?: boolean;
  engine: Unravel;
  session: { preview: () => Preview };
  config: Configuration;
  label: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const current = useRef<Preview | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"load" | "apply" | "all">();
  const [rows, setRows] = useState<SearchResult[]>([]);
  const [filter, setFilter] = useState(emptyFilter);
  const { fields, records } = useMemo(
    () => indexConnections(config, rows),
    [config, rows],
  );
  const descriptions = useMemo(
    () => rows.map((row) => describe(config, row)),
    [rows, config],
  );
  const kind = fields.get(filter.field)?.kind ?? "text";
  const filtering = !!filter.query.trim();
  const visible = useMemo(
    () =>
      records.flatMap((values, i) => {
        const description = descriptions[i]!;
        if (
          matches(values, filter, kind) ||
          (!filter.field &&
            [description.title, description.detail].some(
              (text) => text && matchText(text, filter.query.trim()),
            ))
        )
          return [i];
        return [];
      }),
    [records, filter, kind, descriptions],
  );
  const [more, setMore] = useState(false);
  const [overrides, setOverrides] = useState(new Map<number, boolean>());
  const [count, setCount] = useState("");
  const firstNew = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = list.current?.children[filtering ? 0 : firstNew.current] as
      HTMLElement | undefined;
    if (row && list.current) list.current.scrollTop = row.offsetTop;
  }, [rows, open, filter, filtering]);
  const [, refresh] = useState(0);
  useEffect(() => {
    const off = engine.on("historyChanged", () => refresh((n) => n + 1));
    return () => {
      off();
      const preview = current.current;
      current.current = null;
      preview?.cancel();
    };
  }, [engine, combined ? config : session]);
  function close() {
    setFilter(emptyFilter);
    if (combined || busy || error || current.current?.signal.aborted) {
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
  async function load(everyPage = false) {
    trigger.current?.focus({ preventScroll: true });
    setOpen(true);
    setBusy(true);
    setError(undefined);
    let preview = current.current;
    try {
      if (!preview) current.current = preview = session.preview();
      let page = await preview.more();
      if (everyPage) {
        while (page.hasMore) {
          const previous = page.loaded;
          page = await preview.more();
          if (page.hasMore && previous === page.loaded)
            throw new Error("No new connections.");
        }
        const add = page.choices.flatMap((row, i) =>
          onCanvas(row) ? [] : [i],
        );
        if (add.length) {
          const changes = await preview.apply(add, []);
          if (current.current !== preview) return;
          preview.cancel();
          current.current = null;
          setOpen(false);
          if (changes) engine.fitToScreen();
          setBusy(false);
          return;
        }
      }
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
      if (current.current === preview) {
        if (everyPage) {
          preview?.cancel();
          current.current = null;
          setBusy(false);
        }
        setError(everyPage ? "all" : "load");
      }
    } finally {
      if (current.current === preview) setBusy(false);
    }
  }
  function onCanvas(row: SearchResult) {
    const link = row.relationships[0];
    return !!(link
      ? engine.graph.getRelationship(link)
      : engine.graph.getEntity(row.entities[0]!.key));
  }
  const existing = (open ? rows : []).map(onCanvas);
  const selected = existing.map((on, i) => overrides.get(i) ?? on);
  const available = existing.flatMap((on, i) => (on ? [] : [i]));
  const additions = available.filter((i) => selected[i]);
  const removals = existing.flatMap((on, i) => (on && !selected[i] ? [i] : []));
  const pendingRemoval = removals.length > 0;
  useEffect(() => {
    if (open && !busy)
      trigger.current
        ?.closest("." + css.picker)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, busy, pendingRemoval, filtering, visible.length]);
  const all = visible.length > 0 && visible.every((i) => selected[i]);
  const shown = visible.filter((i) => !existing[i]);
  const hiddenChanges = !open
    ? 0
    : additions.length +
      removals.length -
      visible.filter((i) => selected[i] !== existing[i]).length;
  const unchanged = !additions.length && !removals.length;
  const action = removals.length
    ? additions.length
      ? "Apply changes"
      : "Remove (" + removals.length + ")"
    : unchanged || (all && !filtering)
      ? (filtering ? "Add matches (" : "Add all (") + shown.length + ")"
      : "Add selected (" + additions.length + ")";
  async function apply() {
    const preview = current.current;
    if (!preview) return;
    setError(undefined);
    const add = unchanged ? shown : additions;
    const needsFit = add.some((i) =>
      rows[i]!.entities.some((entity) => !engine.graph.getEntity(entity.key)),
    );
    setBusy(true);
    try {
      await preview.apply(add, removals);
      if (current.current !== preview) return;
      setBusy(false);
      setOverrides(new Map());
      setFilter(emptyFilter);
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
      if (combined) {
        preview.cancel();
        current.current = null;
        setRows([]);
        setMore(false);
      }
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
      {combined ? (
        <div className={css.choiceFooter}>
          <button
            ref={trigger}
            disabled={disabled}
            aria-expanded={open}
            onClick={() => (open ? close() : void load())}
          >
            {open ? "Back" : "Preview"}
          </button>
          {!open && (
            <button disabled={disabled} onClick={() => void load(true)}>
              Expand all
            </button>
          )}
        </div>
      ) : (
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
      )}
      {open && (
        <div role="group" aria-label={label} className={css.choices}>
          {rows.length > 0 && (
            <>
              <div className={css.connectionFilter}>
                <select
                  aria-label="Filter field"
                  value={filter.field}
                  onChange={(event) =>
                    setFilter({ ...emptyFilter, field: event.target.value })
                  }
                >
                  <option value="">All fields</option>
                  {[...fields]
                    .sort((a, b) => a[1].label.localeCompare(b[1].label))
                    .map(([path, field]) => (
                      <option key={path} value={path}>
                        {field.label}
                      </option>
                    ))}
                </select>
                {kind !== "text" && (
                  <select
                    aria-label="Comparison"
                    value={filter.comparison}
                    onChange={(event) =>
                      setFilter({
                        ...filter,
                        comparison: event.target.value as Comparison,
                      })
                    }
                  >
                    <option value="eq">
                      {kind === "date" ? "On" : "Equal to"}
                    </option>
                    <option value="gt">
                      {kind === "date" ? "After" : "Greater than"}
                    </option>
                    <option value="lt">
                      {kind === "date" ? "Before" : "Less than"}
                    </option>
                    <option value="ge">
                      {kind === "date" ? "On or after" : "At least"}
                    </option>
                    <option value="le">
                      {kind === "date" ? "On or before" : "At most"}
                    </option>
                  </select>
                )}
                <input
                  aria-label="Filter loaded connections"
                  type={kind === "text" ? "search" : kind}
                  maxLength={200}
                  step={kind === "number" ? "any" : undefined}
                  value={filter.query}
                  placeholder={
                    kind === "text" ? "Search · * or ?" : "Enter value"
                  }
                  onChange={(event) =>
                    setFilter({ ...filter, query: event.target.value })
                  }
                />
                {(filter.field || filter.query) && (
                  <button
                    aria-label="Clear filter"
                    onClick={() => setFilter(emptyFilter)}
                  >
                    ×
                  </button>
                )}
              </div>
              <label className={css.selectAll}>
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el)
                      el.indeterminate =
                        visible.some((i) => selected[i]) && !all;
                  }}
                  disabled={busy || !visible.length}
                  checked={all}
                  onChange={() =>
                    setOverrides(
                      new Map([
                        ...overrides,
                        ...visible.map(
                          (i) =>
                            [i, (combined && existing[i]) || !all] as const,
                        ),
                      ]),
                    )
                  }
                />
                {filtering ? "Select matches" : "Select all"}{" "}
                <span aria-live="polite">
                  {filtering
                    ? visible.length + " of " + rows.length
                    : count + " loaded"}
                </span>
              </label>
              <div ref={list} className={css.choiceList}>
                {!visible.length && (
                  <div className={css.noMatch}>
                    No loaded connections match.
                  </div>
                )}
                {visible.map((i) => {
                  const { title, detail } = descriptions[i]!;
                  const raw = records[i]!;
                  const path =
                    filter.field ||
                    (filtering
                      ? [...raw].find(([, values]) =>
                          values.some((v) =>
                            matchText(String(v), filter.query.trim()),
                          ),
                        )?.[0]
                      : undefined);
                  const value =
                    path &&
                    raw
                      .get(path)
                      ?.map((v) =>
                        fields.get(path)?.kind === "date"
                          ? String(v).slice(0, 10)
                          : String(v),
                      )
                      .join(" · ");
                  const onCanvas = existing[i];
                  return (
                    <label key={i} className={css.choice}>
                      <input
                        type="checkbox"
                        disabled={busy || (combined && onCanvas)}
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
                          {filtering &&
                            path &&
                            value &&
                            !title?.includes(value) &&
                            !detail?.includes(value) && (
                              <span className={css.matchValue}>
                                {fields.get(path)?.label} · {value}
                              </span>
                            )}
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
          ) : error === "all" ? (
            <button onClick={() => void load(true)}>
              Couldn’t expand all · Retry
            </button>
          ) : error ? (
            <button onClick={() => void load()}>
              Couldn’t load connections · Retry
            </button>
          ) : more ? (
            <button onClick={() => void load()}>Load more</button>
          ) : !rows.length ? (
            <div>No connections found</div>
          ) : null}
          {filtering && hiddenChanges > 0 && (
            <div className={css.removalNote}>
              {hiddenChanges} pending{" "}
              {hiddenChanges === 1 ? "change" : "changes"} outside filter
            </div>
          )}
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
            {(!unchanged || !!shown.length) && (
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
