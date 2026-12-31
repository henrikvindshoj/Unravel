import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  searchSources,
  addSearchResults,
  RequestFailure,
  describeCard,
  type Configuration,
  type SearchResult,
  type Unravel,
  type CardDescription,
  type Entity,
} from "@unravel/engine";
import css from "./App.module.css";

type Source = ReturnType<typeof searchSources>[number];
type Group = {
  source: Source;
  pages: SearchResult[][];
  pending: boolean;
  more: boolean;
  total?: number | undefined;
  error?: string | undefined;
  auth?: boolean;
};
type Props = {
  config: Configuration;
  graph: RefObject<Unravel | null>;
  input: RefObject<HTMLInputElement | null>;
  query: string;
  change: (value: string) => void;
  inspect?: (card: CardDescription & { source: Entity }) => void;
};
function rowKey(row: SearchResult) {
  return JSON.stringify([
    row.entities.map((e) => [e.key.type, e.key.id]),
    row.relationships.map((r) => [r.key, r.from, r.to]),
  ]);
}

export function Search({
  config,
  graph,
  input,
  query,
  change,
  inspect,
}: Props) {
  const [type, filter] = useState("");
  const [submitted, submit] = useState("");
  const [revision, runAgain] = useState(0);
  function run() {
    submit(query.trim());
    runAgain((n) => n + 1);
  }
  const term = inspect ? query.trim() : submitted;
  const [groups, setGroups] = useState<Group[]>([]);
  const [picked, pick] = useState(new Map<string, SearchResult>());
  const [limit, setLimit] = useState(20);
  const [adding, setAdding] = useState(false);
  const [issue, report] = useState("");
  const next = useRef<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lifetime = useRef<AbortController | null>(null);
  const addition = useRef<AbortController | null>(null);
  const types = [
    ...new Set(
      config.search.flatMap((s) =>
        Object.values(s.map.entities).map((m) => m.type),
      ),
    ),
  ];
  function reset() {
    submit("");
    pick(new Map());
    report("");
    change("");
    input.current?.focus();
  }
  // Clearing the canvas remounts Search. Cancel a pending addition before paint.
  useLayoutEffect(() => () => addition.current?.abort(), []);
  useEffect(() => {
    if (!query) {
      pick(new Map());
      submit("");
      report("");
    }
  }, [query]);
  async function load(group: Group, signal: AbortSignal) {
    const update = (patch: Partial<Group>) => {
      if (!signal.aborted)
        setGroups((old) =>
          old.map((g) => (g.source === group.source ? { ...g, ...patch } : g)),
        );
    };
    update({ pending: true, error: undefined });
    try {
      const page = await group.source.load();
      update({
        pending: false,
        pages: [...group.pages, page.results],
        more: page.hasMore,
        total: page.total,
      });
    } catch (error) {
      const auth =
        !!inspect &&
        error instanceof RequestFailure &&
        error.category === "authentication";
      update({
        pending: false,
        auth,
        error: auth
          ? "Demo session expired."
          : error instanceof DOMException && error.name === "AbortError"
            ? "Search cancelled."
            : error instanceof RequestFailure
              ? error.message
              : "Search unavailable.",
      });
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    next.current = null;
    setLimit(20);
    const sources = term
      ? searchSources(graph.current!, config, term, type, controller.signal)
      : [];
    const initial = sources.map((source) => ({
      source,
      pages: [],
      pending: true,
      more: false,
    }));
    setGroups(initial);
    for (const group of initial) void load(group, controller.signal);
    return () => controller.abort();
  }, [term, type, config, graph, revision]);
  // Interleave pages in configuration order. Later pages never displace earlier ones.
  const rows: SearchResult[] = [];
  const rounds = groups.reduce((max, g) => Math.max(max, g.pages.length), 0);
  for (let page = 0; page < rounds; page++)
    for (const g of groups)
      for (const row of g.pages[page] ?? []) rows.push(row);
  const visible = rows.slice(0, limit);
  const pending = groups.filter((g) => g.pending);
  const errors = groups.filter((g) => g.error);
  const more = groups.filter((g) => g.more && !g.error);
  const total = groups.every((g) => g.total !== undefined)
    ? groups.reduce((n, g) => n + g.total!, 0)
    : undefined;
  useEffect(() => {
    if (next.current === null || pending.length) return;
    list.current
      ?.querySelectorAll<HTMLButtonElement>("[data-record]")
      .item(next.current)
      ?.focus();
    next.current = null;
  }, [groups, limit]);
  function moreResults() {
    next.current = visible.length;
    setLimit(limit + 20);
    if (rows.length < limit + 20)
      for (const g of more) void load(g, lifetime.current!.signal);
  }
  async function add() {
    if (adding) return;
    report("");
    const engine = graph.current!;
    const controller = new AbortController();
    addition.current = controller;
    setAdding(true);
    try {
      const count = await addSearchResults(
        engine,
        config,
        [...picked.values()],
        controller.signal,
      );
      if (graph.current !== engine || controller.signal.aborted) return;
      if (count) engine.fitToScreen();
      reset();
    } catch {
      if (!controller.signal.aborted)
        report("Could not add records. Try again.");
    } finally {
      setAdding(false);
    }
  }
  const toggle = (key: string, row: SearchResult) => {
    const copy = new Map(picked);
    if (!copy.delete(key)) copy.set(key, row);
    pick(copy);
  };
  return (
    <div
      className={css.find}
      role="search"
      onBlur={(e) => {
        if (
          !e.currentTarget.contains(e.relatedTarget) &&
          !adding &&
          inspect &&
          !picked.size
        )
          change("");
      }}
      onKeyDown={(e) => {
        const target = e.target as HTMLElement;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          addition.current?.abort();
          reset();
          return;
        }
        if (target.tagName === "SELECT") return;
        if (
          e.key === "Enter" &&
          target === input.current &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          if (!inspect) run();
          else
            list.current
              ?.querySelector<HTMLButtonElement>("[data-record]")
              ?.click();
        }
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && visible.length) {
          e.preventDefault();
          const buttons = Array.from(
            list.current!.querySelectorAll<HTMLButtonElement>("[data-record]"),
          );
          const i = buttons.findIndex((b) => b === target);
          (
            buttons[i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : -1)] ??
            input.current
          )?.focus();
        }
      }}
    >
      <div className={css.searchLine}>
        <input
          type="search"
          ref={input}
          aria-label={inspect ? "Search banking records" : "Search records"}
          placeholder={inspect ? "Search 1,940 records" : "Search records"}
          value={query}
          disabled={adding}
          onChange={(e) => {
            submit("");
            pick(new Map());
            change(e.target.value);
          }}
        />
        <select
          aria-label="Record type"
          disabled={adding}
          value={type}
          onChange={(e) => {
            filter(e.target.value);
            submit("");
          }}
        >
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {config.entities[t]!.label}
            </option>
          ))}
        </select>
        {!inspect && (
          <button disabled={!query.trim() || adding} onClick={run}>
            Search
          </button>
        )}
      </div>
      {(term || picked.size > 0) && (
        <div
          className={css.results}
          ref={list}
          onMouseDown={(e) => e.preventDefault()}
        >
          {term && !rows.length && !pending.length && !errors.length && (
            <div>No matching records</div>
          )}
          <div className={css.resultRows}>
            {visible.map((row, i) => {
              const key = rowKey(row);
              const entity =
                row.entities.find((e) => e.key.type === type) ??
                row.entities[0]!;
              const card = describeCard(
                entity,
                config.entities[entity.key.type]!,
              );
              const text = card.key.id + " · " + card.title;
              return (
                <div className={css.record} key={key + i}>
                  <input
                    type="checkbox"
                    checked={picked.has(key)}
                    disabled={adding}
                    aria-label={"Select " + card.label + " " + text}
                    onChange={() => toggle(key, row)}
                  />
                  <button
                    data-record=""
                    tabIndex={i === 0 ? 0 : -1}
                    disabled={adding}
                    onClick={() => {
                      if (inspect) {
                        inspect({ ...card, source: entity });
                        change("");
                      } else toggle(key, row);
                    }}
                  >
                    {text}
                    <small>
                      {card.label}
                      {row.entities.length > 1
                        ? " +" + (row.entities.length - 1)
                        : ""}
                    </small>
                  </button>
                </div>
              );
            })}
          </div>
          {errors.map((g) => (
            <div key={g.source.index} className={css.resultCount}>
              <span role="alert">
                {g.source.name} · {g.error}
              </span>
              <button
                onClick={() => {
                  next.current = visible.length;
                  input.current?.focus();
                  void load(g, lifetime.current!.signal);
                }}
              >
                {g.auth ? "Renew demo session" : "Retry"}
              </button>
            </div>
          ))}
          {!!(rows.length || pending.length) && (
            <div className={css.resultCount}>
              <span aria-live="polite">
                {pending.length
                  ? rows.length
                    ? "Loading more…"
                    : "Searching…"
                  : visible.length.toLocaleString("en-US") +
                    (total === undefined
                      ? ""
                      : " of " + total.toLocaleString("en-US")) +
                    ((total ?? visible.length) === 1 ? " result" : " results")}
              </span>
              {pending.length ? (
                <button
                  onClick={() => pending.forEach((g) => g.source.cancel())}
                >
                  Cancel
                </button>
              ) : (
                (rows.length > limit || more.length > 0) && (
                  <button onClick={moreResults}>Load more</button>
                )
              )}
            </div>
          )}
          {picked.size > 0 && (
            <div className={css.resultCount}>
              <button disabled={adding} onClick={() => pick(new Map())}>
                Clear selection
              </button>
              <button disabled={adding} onClick={() => void add()}>
                {adding ? "Adding…" : "Add selected (" + picked.size + ")"}
              </button>
            </div>
          )}
          {adding && (
            <button onClick={() => addition.current?.abort()}>
              Cancel addition
            </button>
          )}
          {issue && <span role="alert">{issue}</span>}
        </div>
      )}
    </div>
  );
}
