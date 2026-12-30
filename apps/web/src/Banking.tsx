import { useState, useRef, useEffect } from "react";
import {
  Unravel,
  describeCard,
  normalizeResults,
  type Entity,
  type ResultMapping,
  type GraphKey,
  RequestFailure,
  validateConfiguration,
  minZoom,
  maxZoom,
  type CardDescription,
  type TextField,
  type RelationshipDescription,
  type Configuration,
  type Theme,
  type GraphEdit,
} from "@unravel/engine";
import {
  bankingPreview,
  cards,
  relationships,
  configuration,
} from "./demo/preview";
import { recoveryExample } from "./demo/recovery";
import { ConfigurationDialog } from "./ConfigurationDialog";
import { Workspace } from "./Workspace";
import css from "./App.module.css";
import ui from "./Configuration.module.css";

const sceneHeights: Record<string, number> = {
  "Common recipient": 684,
  "Joint account": 580,
  "Parallel transfers": 580,
  "Customer hub": 740,
};
function initialTheme(): Theme {
  return new URLSearchParams(location.search).get("theme") === "light"
    ? "light"
    : "dark";
}
interface BankingProps {
  onReplace: (config: Configuration, theme: Theme) => void;
}
export function Banking({ onReplace }: BankingProps) {
  const [errors] = useState(() =>
    validateConfiguration(configuration, { connectors: ["mock"] }),
  );
  if (!errors.length) return <BankingGraph onReplace={onReplace} />;
  return (
    <main className={css.shell} data-theme={initialTheme()}>
      <section className={css.problem} role="alert">
        <h1>Banking preview unavailable</h1>
        <p>
          Correct these fields in the banking configuration and rebuild the
          preview.
        </p>
        <ul>
          {errors.map(({ path, message }, index) => (
            <li key={index}>
              <code>{path}</code> {message}
            </li>
          ))}
        </ul>
        <a href="./">Back to home</a>
      </section>
    </main>
  );
}

function BankingGraph({ onReplace }: BankingProps) {
  const [leaving, leave] = useState<number | "home">();
  const [dirty, setDirty] = useState(false);
  const leavingDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (leaving === undefined) return;
    const dialog = leavingDialog.current!;
    dialog.showModal();
    return () => dialog.close();
  }, [leaving]);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      if (!graph.current?.graph.dirty) return;
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function navigate(destination: number | "home", confirmed = false) {
    if (destination === index) return;
    if (!confirmed && graph.current?.graph.dirty) {
      leave(destination);
      return;
    }
    leave(undefined);
    if (destination === "home") {
      graph.current?.graph.markClean();
      window.location.assign("./");
    } else {
      select(destination);
      close();
    }
  }
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [{ views, results, connector }] = useState(bankingPreview);
  const [index, select] = useState(0);
  const view = views[index]!;
  const [paused, setPaused] = useState(false);
  const [settling, setSettling] = useState(false);
  const [pins, setPins] = useState(0);
  const [motion] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)"),
  );
  const [reducedMotion, setReducedMotion] = useState(motion.matches);
  const closeDetails = useRef<HTMLButtonElement>(null);
  const fromSearch = useRef(false);
  useEffect(() => {
    function change() {
      setReducedMotion(motion.matches);
      graph.current?.setReducedMotion(motion.matches);
    }
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, [motion]);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [query, search] = useState("");
  const [selected, inspect] = useState<
    CardDescription | RelationshipDescription
  >();
  const [timeline, setTimeline] = useState({
    canUndo: false,
    canRedo: false,
    ids: new Map<string, string>(),
    links: 0,
  });
  const [count, setCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const scenarios = useRef<HTMLElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const searchBar = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Unravel | null>(null);
  const term = query.trim().toLowerCase();
  const [response, setResponse] = useState<{
    term: string;
    rows: CardDescription[];
    cancel?: () => void;
    message?: string;
    action?: string;
    total?: number;
    more?: () => void;
    focusIndex?: number;
  }>();
  const matches = response?.term === term ? (response.rows ?? []) : [];

  useEffect(() => {
    const host = container.current!;
    setSettling(false);
    const hub = view.name === "Customer hub";
    let manual = false,
      initializing = false;
    const margins = () => {
      const rect = host.getBoundingClientRect();
      const top =
        searchBar.current!.getBoundingClientRect().bottom - rect.top + 16;
      const bottom =
        rect.bottom -
        Math.min(
          scenarios.current!.getBoundingClientRect().top,
          tools.current!.getBoundingClientRect().top,
        ) +
        16;
      const panel = host.parentElement?.querySelector("aside");
      return {
        top,
        bottom,
        left: 24,
        right: panel && host.clientWidth >= 1000 ? panel.clientWidth + 40 : 24,
      };
    };
    const engine = new Unravel({
      navigation: {
        margins,
        reducedMotion: motion.matches,
        onChange: (camera) => {
          if (!initializing) manual = true;
          setZoom(camera.zoom);
        },
      },
      container: host,
      display: {
        cards,
        relationships,
        physics: {
          seed: 42,
          reducedMotion: motion.matches,
          onSettling: setSettling,
          fixed: (key) => hub && key.id === "U101",
        },
        position: (key) => view.positions.get(key.id)!,
      },
    });
    setPaused(false);
    setCount(0);
    setPins(0);
    const updatePins = () =>
      setPins(engine.selectedCards.filter((c) => c.pinned).length);
    engine.on("entitySelected", ({ keys }) => {
      setCount(keys.length);
      updatePins();
    });
    graph.current = engine;
    const sync = () => {
      setDirty(engine.graph.dirty);
      const snapshot = engine.graph.snapshot();
      setTimeline({
        ...engine.graph.history,
        ids: new Map(snapshot.entities.map((e) => [e.key.id, toCard(e).title])),
        links: snapshot.relationships.length,
      });
    };
    engine.registerConnector(
      configuration.apis.demo.connector,
      connector(recoveryExample()),
    );
    void prepareAdditions(engine, view.entities).then((entities) => {
      if (graph.current !== engine) return;
      // Two local additions demonstrate batch history.
      const first: GraphEdit[] = [],
        rest: GraphEdit[] = [];
      const initial = new Set(view.entities.slice(0, 3).map((e) => e.key.id));
      for (const entity of entities) {
        (initial.has(entity.key.id) ? first : rest).push({
          operation: "upsertEntity",
          entity,
        });
      }
      for (const [i, relationship] of view.links.entries()) {
        const ready =
          initial.has(relationship.from.id) && initial.has(relationship.to.id);
        const early = ready && (view.name !== "Parallel transfers" || i === 0);
        (early ? first : rest).push({
          operation: "upsertRelationship",
          relationship,
        });
      }
      engine.graph.batch(first);
      engine.graph.batch(rest);
      engine.graph.markClean();
      sync();
    });
    sync();
    engine.on("historyChanged", sync);
    void engine.initialize();
    engine.on("layoutChanged", () => {
      updatePins();
      close();
    });
    const resize = () => {
      if (manual) return;
      const { top, bottom } = margins();
      initializing = true;
      engine.setCamera({
        x: 0,
        y: 0,
        zoom: Math.max(
          minZoom,
          Math.min(
            1.16,
            (host.clientWidth - 48) /
              (view.name === "Joint account" ? 1220 : 990),
            (host.clientHeight - Math.max(166, 2 * top, 2 * bottom)) /
              (sceneHeights[view.name] ?? 630),
          ),
        ),
      });
      initializing = false;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    return () => {
      observer.disconnect();
      engine.dispose();
      graph.current = null;
    };
  }, [view, motion, connector]);

  useEffect(() => {
    setResponse(undefined);
    if (!term) return;
    const controller = new AbortController();
    const { signal } = controller;
    const engine = graph.current!;
    const batch = engine.createResultBatch(
      "mock",
      {
        api: "demo",
        endpoint: "/records?q={{query}}",
        resultsPath: "items",
        totalPath: "total",
        pagination: {
          type: "cursor",
          parameter: "after",
          limit: "limit",
          cursorPath: "cursor",
        },
        variables: { query: term },
      },
      {
        signal,
        validateRows: (rows) => rows.every(isDemoEntity),
      },
    );
    let rows: CardDescription[] = [];
    let total = 0;
    async function load() {
      if (batch.pending || signal.aborted) return;
      setResponse({ term, rows, total, cancel: batch.cancel });
      try {
        const page = await batch.loadMore();
        if (signal.aborted || graph.current !== engine) return;
        const previous = rows.length;
        rows = rows.concat(page.rows.filter(isDemoEntity).map(toCard));
        total = page.total ?? rows.length;
        setResponse({
          term,
          rows,
          total,
          ...(page.hasMore ? { more: load } : {}),
          ...(previous ? { focusIndex: previous } : {}),
        });
      } catch (error) {
        if (signal.aborted || graph.current !== engine) return;
        const cancelled =
          error instanceof DOMException && error.name === "AbortError";
        const auth =
          error instanceof RequestFailure &&
          error.category === "authentication";
        const message = cancelled
          ? "Search cancelled."
          : auth
            ? "Demo session expired."
            : error instanceof RequestFailure
              ? error.message
              : "Search unavailable.";
        setResponse({
          term,
          rows,
          total,
          message,
          action: auth ? "Renew demo session" : "Retry",
          more: load,
        });
      }
    }
    void load();
    return () => controller.abort();
  }, [term, view]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (response?.focusIndex !== undefined)
      list.current?.querySelectorAll("button")[response.focusIndex]?.focus();
  }, [response]);
  useEffect(() => graph.current?.setTheme(theme), [theme, view]);
  function endpoint(id: string) {
    return timeline.ids.get(id) + " · " + id;
  }
  function target(event: MouseEvent) {
    const point = { x: event.offsetX, y: event.offsetY };
    return graph.current?.cardAt(point) ?? graph.current?.relationshipAt(point);
  }
  useEffect(() => {
    if (selected && fromSearch.current) closeDetails.current?.focus();
  }, [selected]);
  function dismissDetails() {
    if (fromSearch.current) searchBar.current?.focus();
    else container.current?.focus();
    close();
  }
  function fit() {
    close();
    graph.current?.fitToScreen();
  }
  function close() {
    fromSearch.current = false;
    inspect(undefined);
    search("");
  }
  function removeSelected() {
    if (!graph.current?.graph.removeSelected()) return false;
    close();
    return true;
  }
  function step(action: "undo" | "redo") {
    if (graph.current?.[action]()) close();
  }
  useEffect(() => {
    if (loadingConfig || leaving !== undefined) return;
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.isComposing) return;
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          e.target.matches("input,textarea,select"))
      )
        return;
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === "Delete" || e.key === "Backspace")
      ) {
        if (!e.repeat && removeSelected()) e.preventDefault();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      step(e.shiftKey ? "redo" : "undo");
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [loadingConfig, leaving]);
  return (
    <main
      className={css.shell}
      data-theme={theme}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (selected) dismissDetails();
          else if (term) {
            searchBar.current?.focus();
            close();
          }
        }
      }}
    >
      <div
        className={css.canvas}
        ref={container}
        tabIndex={-1}
        onPointerDown={(e) => {
          if (e.shiftKey) close();
        }}
        onMouseMove={(e) => {
          const card = target(e.nativeEvent);
          e.currentTarget.style.cursor = card ? "pointer" : "grab";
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
                    .map((f) => f.label + " • " + (f.value || "—")),
                ].join("\n");
        }}
        onClick={(e) => {
          search("");
          fromSearch.current = false;
          inspect(e.shiftKey ? undefined : target(e.nativeEvent));
        }}
      />
      <header className={css.header}>
        <Workspace
          onHome={() => navigate("home")}
          onLoad={() => setLoadingConfig(true)}
          onFit={fit}
          onSearch={() => searchBar.current?.focus()}
        />
        <div
          className={css.find}
          role="search"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) search("");
          }}
          onKeyDown={(e) => {
            if (!term || !matches.length) return;
            const input = searchBar.current!;
            const current = e.target as HTMLElement;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const buttons = Array.from(
                e.currentTarget.querySelectorAll("button"),
              );
              const index = buttons.findIndex((button) => button === current);
              const next =
                index < 0 ? 0 : index + (e.key === "ArrowUp" ? -1 : 1);
              (buttons[next] ?? input).focus();
            } else if (
              e.key === "Enter" &&
              current === input &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.querySelector("button")?.click();
            }
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            ref={searchBar}
            type="search"
            aria-label="Search banking records"
            placeholder={
              "Search " +
              results.length.toLocaleString("en-US") +
              " records by name or ID"
            }
            value={query}
            onChange={(e) => {
              search(e.target.value);
              inspect(undefined);
            }}
          />
          {term && response?.term === term && (
            <div
              ref={list}
              className={css.results}
              onMouseDown={(e) => e.preventDefault()}
            >
              {matches.length === 0 ? (
                !response.cancel && !response.message && "No matching records"
              ) : (
                <div className={css.resultRows}>
                  {matches.map((card, i) => (
                    <button
                      key={card.key.id}
                      tabIndex={i === 0 ? 0 : -1}
                      onClick={() => {
                        fromSearch.current = true;
                        inspect(card);
                        search("");
                      }}
                    >
                      {card.key.id} · {card.title}
                    </button>
                  ))}
                </div>
              )}
              {(matches.length > 0 || response.cancel || response.message) && (
                <div className={css.resultCount}>
                  <span aria-live="polite">
                    {response.cancel
                      ? matches.length
                        ? "Loading more…"
                        : "Searching…"
                      : (response.message ?? (
                          <>
                            {matches.length.toLocaleString("en-US")} of{" "}
                            {response.total?.toLocaleString("en-US")}{" "}
                            {response.total === 1 ? "result" : "results"}
                          </>
                        ))}
                  </span>
                  {(response.cancel || response.more) && (
                    <button onClick={response.cancel ?? response.more}>
                      {response.cancel
                        ? "Cancel"
                        : (response.action ?? "Load more")}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <div className={css.controls} role="group" aria-label="Graph controls">
          <div className={css.history} role="group" aria-label="Graph history">
            {(["undo", "redo"] as const).map((action) => {
              const undo = action === "undo";
              return (
                <button
                  key={action}
                  aria-label={undo ? "Undo" : "Redo"}
                  title={undo ? "Undo (Ctrl/⌘ Z)" : "Redo (Ctrl/⌘ Shift Z)"}
                  disabled={undo ? !timeline.canUndo : !timeline.canRedo}
                  onClick={() => step(action)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path
                      transform={
                        undo ? undefined : "translate(24 0) scale(-1 1)"
                      }
                      d="M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3"
                    />
                  </svg>
                </button>
              );
            })}
          </div>
          <button
            className={css.physics}
            aria-label={paused ? "Resume physics" : "Pause physics"}
            title={paused ? "Resume physics" : "Pause physics"}
            data-paused={paused}
            onClick={() => {
              const engine = graph.current;
              if (!engine) return;
              if (engine.physicsPaused) engine.resumePhysics();
              else engine.pausePhysics();
              setPaused(engine.physicsPaused);
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              aria-hidden="true"
              fill="currentColor"
            >
              <path
                d={paused ? "M3 2 14 8 3 14Z" : "M3 2h3v12H3zM10 2h3v12h-3z"}
              />
            </svg>
            <span>{paused ? "Resume" : "Pause"}</span>
          </button>
          {!reducedMotion && (
            <button
              className={css.layout}
              disabled={paused || settling || !timeline.ids.size}
              onClick={() => {
                close();
                graph.current?.replayLayout();
              }}
            >
              {paused ? "Paused" : settling ? "Settling…" : "Replay layout"}
            </button>
          )}
          <button
            className={css.theme}
            aria-label={theme === "dark" ? "Light theme" : "Dark theme"}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? "Light" : "Dark"}
            <span> theme</span>
          </button>
        </div>
      </header>
      {!timeline.ids.size && (timeline.canUndo || timeline.canRedo) && (
        <button
          className={css.restore}
          onClick={() => step(timeline.canUndo ? "undo" : "redo")}
        >
          {timeline.canUndo ? "Undo removal" : "Redo first addition"}
        </button>
      )}
      {count > 0 && (
        <div
          className={css.selection}
          role="group"
          aria-label="Selection actions"
        >
          <button
            aria-label={"Clear selection, " + count + " selected"}
            onClick={() => {
              graph.current?.graph.select([]);
              close();
            }}
          >
            {count} selected&emsp;×
          </button>
          {pins > 0 && (
            <button onClick={() => graph.current?.unpinSelected()}>
              Unpin {pins}
            </button>
          )}
          <button
            onClick={removeSelected}
            title="Remove from canvas (Delete or Backspace)"
            aria-label="Remove from canvas"
          >
            Remove
          </button>
        </div>
      )}
      <footer className={css.status} role="status" aria-atomic="true">
        {timeline.ids.size} {timeline.ids.size === 1 ? "entity" : "entities"} ·{" "}
        {timeline.links} {timeline.links === 1 ? "connection" : "connections"}
      </footer>
      <div
        ref={tools}
        className={css.camera}
        role="group"
        aria-label="Graph camera"
      >
        <button
          aria-label="Zoom out"
          title="Zoom out"
          disabled={zoom <= minZoom}
          onClick={() => graph.current?.zoomBy(1 / 1.2)}
        >
          −
        </button>
        <button
          aria-label="Reset zoom to 100%"
          title="Reset zoom to 100%"
          onClick={() => {
            const engine = graph.current;
            if (engine) engine.setCamera({ ...engine.camera, zoom: 1 });
          }}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          aria-label="Zoom in"
          title="Zoom in"
          disabled={zoom >= maxZoom}
          onClick={() => graph.current?.zoomBy(1.2)}
        >
          +
        </button>
        <button aria-label="Fit graph" title="Fit graph" onClick={fit}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" />
            <rect x="8" y="9" width="8" height="6" rx="1" />
          </svg>
        </button>
      </div>
      <nav
        ref={scenarios}
        className={css.scenarios}
        aria-label="Banking scenarios"
      >
        {views.map((v, i) => (
          <button
            key={v.name}
            aria-pressed={i === index}
            onClick={() => navigate(i)}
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
          <button
            ref={closeDetails}
            aria-label="Close details"
            onClick={dismissDetails}
          >
            ×
          </button>
          {"from" in selected ? (
            <>
              <small>
                {selected.key.type === "ReturnPath"
                  ? "Return path · " + selected.key.id
                  : selected.key.type === "Transfer"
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
                <DetailFields fields={selected.fields} />
              </dl>
            </>
          ) : (
            <>
              <small>
                {selected.label} · {selected.subtitle}
              </small>
              <h2>{selected.title}</h2>
              <RecordInspector
                key={selected.key.id}
                graph={graph}
                card={selected}
                present={timeline.ids.has(selected.key.id)}
              />
            </>
          )}{" "}
        </aside>
      )}
      {leaving !== undefined && (
        <dialog
          ref={leavingDialog}
          className={ui.dialog}
          aria-labelledby="discard-title"
          onKeyDown={(e) => e.stopPropagation()}
          onCancel={(e) => {
            e.preventDefault();
            e.currentTarget.close();
            leave(undefined);
          }}
        >
          <h2 id="discard-title">Discard unsaved changes?</h2>
          <p>
            {leaving === "home"
              ? "Going home"
              : "Switching to " + views[leaving]!.name}{" "}
            will discard your changes to {view.name} and its undo history.
          </p>
          <div className={ui.actions}>
            <button
              onClick={() => {
                leavingDialog.current?.close();
                leave(undefined);
              }}
            >
              Keep editing
            </button>
            <button
              className={ui.primary}
              onClick={() => navigate(leaving, true)}
            >
              Discard changes
            </button>
          </div>
        </dialog>
      )}
      {loadingConfig && (
        <ConfigurationDialog
          dirty={dirty}
          current={configuration.name}
          onCancel={() => setLoadingConfig(false)}
          onApply={(config) => onReplace(config, theme)}
        />
      )}
    </main>
  );
}

export function DetailFields({ fields }: { fields: readonly TextField[] }) {
  return fields
    .filter((f) => f.details)
    .map((f, i) => (
      <div key={i}>
        <dt>{f.label}</dt>
        <dd>{f.value || "—"}</dd>
      </div>
    ));
}

function isDemoEntity(value: unknown): value is Entity {
  const entity = value as Partial<Entity> | null;
  return (
    typeof entity?.key?.id === "string" &&
    Object.hasOwn(cards, entity.key.type) &&
    entity.record?.id === entity.key.id
  );
}

function toCard(entity: Entity) {
  return describeCard(entity, cards[entity.key.type as keyof typeof cards]);
}

type GraphRef = React.RefObject<Unravel | null>;

// The bundled configuration has passed schema and reference checks before mount.
const demoConfig = configuration as Configuration;

async function prepareAdditions(
  engine: Unravel,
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
            demoConfig,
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

function RecordInspector({
  graph,
  card,
  present,
}: {
  graph: GraphRef;
  card: CardDescription;
  present: boolean;
}) {
  const { id, type } = card.key;
  const config = cards[type as keyof typeof cards];
  const policy = demoConfig.entities[type]!.details?.policy ?? "inspect";
  const [detail, setDetail] = useState<CardDescription>();
  const [state, setState] = useState<"idle" | "loading" | "failed" | "ready">(
    "idle",
  );
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const engine = graph.current!;
    const controller = new AbortController();
    const { signal } = controller;
    const entity = engine.graph.getEntity({ id, type }) ?? {
      key: { id, type },
      record: { id },
    };
    if (!attempt && policy === "add") {
      if (present) {
        setDetail(toCard(entity));
        setState(
          entity.record.activityTotal === undefined ? "failed" : "ready",
        );
      }
    } else if (attempt || policy === "inspect") {
      setState("loading");
      void engine
        .loadEntityDetails(demoConfig, entity, attempt ? "manual" : "inspect", {
          signal,
          ...(present ? { parent: entity.key } : {}),
        })
        .then((result) => {
          if (signal.aborted || graph.current !== engine) return;
          if (result) setDetail(toCard(result));
          setState("ready");
        })
        .catch(() => {
          if (!signal.aborted) setState("failed");
        });
    }
    return () => controller.abort();
  }, [graph, id, type, policy, present, attempt]);
  const fields = (detail ?? card).fields.filter(
    (f) =>
      f.value !== "" ||
      !["reference", "activityTotal", "accountCount"].includes(f.field),
  );
  return (
    <>
      <dl>
        <DetailFields fields={fields} />
      </dl>
      {state === "failed" && (
        <p role="alert">
          Couldn’t load details. Existing values are still shown.
        </p>
      )}
      {(state === "failed" ||
        state === "loading" ||
        (policy === "manual" && state === "idle")) && (
        <button
          className={css.loadDetails}
          disabled={state === "loading"}
          onClick={() => retry(attempt + 1)}
        >
          {state === "loading"
            ? "Loading details…"
            : state === "failed"
              ? "Retry details"
              : "Load details"}
        </button>
      )}
      {!present ? (
        <p>Outside this view</p>
      ) : (
        "actions" in config && (
          <div className={css.actions}>
            <small>Explore connections</small>
            {Object.values(config.actions).map((action) => (
              <Expansion
                key={action.endpoint}
                graph={graph}
                source={card.key}
                action={action}
              />
            ))}
          </div>
        )
      )}
    </>
  );
}

function Expansion({
  graph,
  source,
  action,
}: {
  graph: GraphRef;
  source: GraphKey;
  action: { api: string; endpoint: string; label: string; map: ResultMapping };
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
  async function expand() {
    const engine = graph.current!;
    const request = (batch.current ??= engine.createResultBatch(
      "mock",
      { ...action, variables: { id: source.id } },
      { parent: source },
    ));
    if (busy || request.pending) return;
    setBusy(true);
    try {
      const page = await request.loadMore();
      if (request !== batch.current || graph.current !== engine) return;
      const { entities, relationships } = normalizeResults(
        configuration,
        action.map,
        page.rows,
        source,
      );
      const additions = await prepareAdditions(engine, entities, source);
      if (request !== batch.current || graph.current !== engine) return;
      // Re-discovering visible demo records must not create unsaved work.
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
      if (request === batch.current) setFailed(true);
    } finally {
      if (request === batch.current) setBusy(false);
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
        {loaded === undefined ? "＋" : loaded === 0 ? "None" : loaded}
      </span>
    </button>
  );
}
