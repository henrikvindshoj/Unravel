import { useState, useRef, useEffect } from "react";
import {
  Unravel,
  type CardDescription,
  type RelationshipDescription,
  type Theme,
} from "@unravel/engine";
import { bankingPreview, cards, relationships } from "./demo/preview";
import css from "./App.module.css";

const sceneHeights: Record<string, number> = {
  "Common recipient": 684,
  "Joint account": 580,
  "Parallel transfers": 580,
  "Customer hub": 740,
};
export function Banking() {
  const [{ views, results }] = useState(bankingPreview);
  const [index, select] = useState(0);
  const view = views[index]!;
  const [settling, setSettling] = useState(false);
  const [replay, setReplay] = useState(0);
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const [theme, setTheme] = useState<Theme>(
    new URLSearchParams(location.search).get("theme") === "light"
      ? "light"
      : "dark",
  );
  const [query, search] = useState("");
  const [selected, inspect] = useState<
    CardDescription | RelationshipDescription
  >();
  const payment =
    selected?.key.type === "Transfer"
      ? results.find((r) => r.card.key.id === selected.key.id)?.card
      : undefined;
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Unravel | null>(null);
  const term = query.trim().toLowerCase();
  const matches = term ? results.filter((row) => row.text.includes(term)) : [];

  useEffect(() => {
    const host = container.current!;
    if (reducedMotion) setSettling(false);
    const hub = view.name === "Customer hub";
    const engine = new Unravel({
      container: host,
      display: {
        cards,
        relationships,
        physics: {
          seed: 42,
          reducedMotion,
          onSettling: setSettling,
          fixed: (key) => hub && key.id === "U101",
        },
        position: (key) => view.positions.get(key.id)!,
      },
    });
    graph.current = engine;
    for (const entity of view.entities) engine.graph.upsertEntity(entity);
    for (const link of view.links) engine.graph.upsertRelationship(link);
    void engine.initialize();
    const resize = () =>
      engine.setCamera({
        x: 0,
        y: 0,
        zoom: Math.max(
          0.1,
          Math.min(
            1.16,
            (host.clientWidth - 48) /
              (view.name === "Joint account" ? 1220 : 990),
            (host.clientHeight - 166) / (sceneHeights[view.name] ?? 630),
          ),
        ),
      });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    return () => {
      observer.disconnect();
      engine.dispose();
      graph.current = null;
    };
  }, [view, replay, reducedMotion]);
  useEffect(
    () => graph.current?.setTheme(theme),
    [theme, view, replay, reducedMotion],
  );
  function endpoint(id: string) {
    const card = results.find((row) => row.card.key.id === id)!.card;
    return card.title + " · " + id;
  }
  function target(event: MouseEvent) {
    const point = { x: event.offsetX, y: event.offsetY };
    return graph.current?.cardAt(point) ?? graph.current?.relationshipAt(point);
  }
  function close() {
    inspect(undefined);
    search("");
  }
  return (
    <main
      className={css.shell}
      data-theme={theme}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div
        className={css.canvas}
        ref={container}
        onMouseMove={(e) => {
          const card = target(e.nativeEvent);
          e.currentTarget.style.cursor = card ? "pointer" : "default";
          e.currentTarget.title = !card
            ? ""
            : "from" in card
              ? endpoint(card.from.id) +
                " · " +
                card.label +
                " · " +
                endpoint(card.to.id)
              : [
                  card.title,
                  card.subtitle,
                  ...card.fields
                    .filter((f) => f.card)
                    .map((f) => f.label + " • " + f.value),
                ].join("\n");
        }}
        onClick={(e) => {
          search("");
          inspect(target(e.nativeEvent));
        }}
      />
      <header className={css.header}>
        <a className={css.brand} href="./">
          Unravel <span>Banking preview</span>
        </a>
        <div className={css.find}>
          <input
            type="search"
            aria-label="Search banking records"
            placeholder={
              "Search " +
              results.length.toLocaleString("en-US") +
              " records by name, ID or value"
            }
            value={query}
            onChange={(e) => {
              search(e.target.value);
              inspect(undefined);
            }}
          />
          {term && (
            <div className={css.results}>
              {matches.length === 0
                ? "No matching records"
                : matches.map(({ card }) => (
                    <button
                      key={card.key.id}
                      onClick={() => {
                        inspect(card);
                        search("");
                      }}
                    >
                      {card.key.id} · {card.title}
                    </button>
                  ))}
            </div>
          )}
        </div>
        <div className={css.controls}>
          {!reducedMotion && (
            <button
              className={css.layout}
              disabled={settling}
              onClick={() => {
                close();
                setReplay((r) => r + 1);
              }}
            >
              {settling ? "Settling…" : "Replay layout"}
            </button>
          )}
          <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? "Light" : "Dark"} theme
          </button>
        </div>
      </header>
      <footer className={css.status}>
        {view.entities.length} entities · {view.links.length} connections
      </footer>
      <nav className={css.scenarios} aria-label="Banking scenarios">
        {views.map((v, i) => (
          <button
            key={v.name}
            aria-pressed={i === index}
            onClick={() => {
              select(i);
              close();
            }}
          >
            {v.name}
          </button>
        ))}
      </nav>
      {selected && (
        <aside
          className={css.details}
          aria-label={
            "from" in selected ? "Connection details" : "Record details"
          }
        >
          <button aria-label="Close details" onClick={close}>
            ×
          </button>
          {"from" in selected ? (
            <>
              <small>
                {selected.key.type === "Return path"
                  ? "Return path · " + selected.key.id
                  : payment
                    ? "Direct payment"
                    : "Connection"}
              </small>
              <h2>{selected.label}</h2>
              <dl>
                <div>
                  <dt>{selected.directed ? "From" : "Source"}</dt>
                  <dd>{endpoint(selected.from.id)}</dd>
                </div>
                <div>
                  <dt>{selected.directed ? "To" : "Related"}</dt>
                  <dd>{endpoint(selected.to.id)}</dd>
                </div>
                {payment?.fields.map((f) => (
                  <div key={f.field}>
                    <dt>
                      {f.label === "Date" ? f.label : f.label + " account"}
                    </dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <>
              <small>
                {selected.label} · {selected.subtitle}
              </small>
              <h2>{selected.title}</h2>
              <dl>
                {selected.fields
                  .filter((f) => f.details || f.card)
                  .map((f) => (
                    <div key={f.field}>
                      <dt>{f.label}</dt>
                      <dd>{f.value}</dd>
                    </div>
                  ))}
              </dl>
              {!view.positions.has(selected.key.id) && <p>Outside this view</p>}
            </>
          )}{" "}
        </aside>
      )}
    </main>
  );
}
