import { TimeExplorer } from "./TimeExplorer";
import { graphPhysics, fitAdditions, inspectorSpace } from "./graphLayout";
import { ExportPng } from "./ExportPng";
import { RefreshDialog, type RefreshScope } from "./RefreshDialog";
import { WorkspaceReview } from "./WorkspaceReview";
import { SaveWorkspace } from "./SaveWorkspace";
import { Inspector, type Inspection } from "./Inspector";
import { prepareAdditions } from "./Expansion";
import { EntityMenu, type OpenMenu } from "./EntityMenu";
import { Search } from "./Search";
import { useState, useRef, useEffect } from "react";
import {
  Unravel,
  describeCard,
  type Entity,
  type WorkspaceSnapshot,
  validateConfiguration,
  minZoom,
  maxZoom,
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
import { Confirmation } from "./Confirmation";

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
  workspace: WorkspaceSnapshot | undefined;
  startTheme: Theme | undefined;
  onOpen: (data: WorkspaceSnapshot, theme: Theme) => void;
  onReplace: (config: Configuration, theme: Theme) => void;
}
export function Banking(props: BankingProps) {
  const [errors] = useState(() =>
    validateConfiguration(configuration, { connectors: ["mock"] }),
  );
  if (!errors.length) return <BankingGraph {...props} />;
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

function BankingGraph({
  onReplace,
  onOpen,
  workspace,
  startTheme,
}: BankingProps) {
  const [leaving, leave] = useState<number | "home">();
  const [dirty, setDirty] = useState(false);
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
  const [opening, setOpening] = useState(false);
  const [refresh, setRefresh] = useState<RefreshScope>();
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [{ views, connector }] = useState(bankingPreview);
  const [index, select] = useState(workspace ? -1 : 0);
  const restored = index === -1 ? workspace : undefined;
  const view = views[index] ?? views[0]!;
  const name = restored?.name ?? view.name;
  const [paused, setPaused] = useState(false);
  const [settling, setSettling] = useState(false);
  const [pins, setPins] = useState(0);
  const [motion] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)"),
  );
  const [reducedMotion, setReducedMotion] = useState(motion.matches);
  const fromSearch = useRef(false);
  useEffect(() => {
    function change() {
      setReducedMotion(motion.matches);
      graph.current?.setReducedMotion(motion.matches);
    }
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, [motion]);
  const [theme, setTheme] = useState<Theme>(startTheme ?? initialTheme);
  const [searchVersion, resetSearch] = useState(0);
  const [query, search] = useState("");
  const [selected, inspect] = useState<Inspection>();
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
  const menu = useRef<OpenMenu | null>(null);
  useEffect(() => {
    const host = container.current!;
    setSettling(false);
    const space = inspectorSpace(host, 24);
    let guided = !restored;
    const hub = view.name === "Customer hub";
    let manual = !!restored,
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

      return {
        top,
        bottom,
        left: 24,
        right: space.right(),
      };
    };
    const engine = new Unravel({
      ...(restored ? { workspace: restored } : {}),
      navigation: {
        margins,
        reducedMotion: motion.matches,
        onChange: (camera) => {
          if (!initializing) manual = true;
          setZoom(camera.zoom);
        },
      },
      container: host,
      adapters: {
        search: ({ query }) => {
          close();
          search(query);
          searchBar.current?.focus();
        },
        contextMenu: (request) => {
          close();
          menu.current?.(request);
        },
        details: ({ target, origin }) => {
          fromSearch.current = origin === "search";
          search("");
          inspect(target);
        },
      },
      display: {
        cards,
        relationships,
        physics: {
          ...graphPhysics(demoConfig.layout),
          useGuides: () => guided,
          reducedMotion: motion.matches,
          onSettling: setSettling,
          fixed: (key) => hub && key.id === "U101",
        },
        ...(!restored
          ? { position: (key) => view.positions.get(key.id)! }
          : {}),
      },
    });
    setPaused(restored?.viewport.paused ?? false);
    if (restored) setZoom(restored.viewport.zoom);
    setCount(0);
    setPins(0);
    const updatePins = () =>
      setPins(engine.selectedCards.filter((c) => c.pinned).length);
    engine.on("entitySelected", ({ keys }) => {
      setCount(keys.length);
      updatePins();
    });
    graph.current = engine;
    const stopWatching = space.watch(engine);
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
    if (restored) fitAdditions(engine);
    else
      void prepareAdditions(engine, demoConfig, view.entities).then(
        (entities) => {
          if (graph.current !== engine) return;
          // Two local additions demonstrate batch history.
          const first: GraphEdit[] = [],
            rest: GraphEdit[] = [];
          const initial = new Set(
            view.entities.slice(0, 3).map((e) => e.key.id),
          );
          for (const entity of entities) {
            (initial.has(entity.key.id) ? first : rest).push({
              operation: "upsertEntity",
              entity,
            });
          }
          for (const [i, relationship] of view.links.entries()) {
            const ready =
              initial.has(relationship.from.id) &&
              initial.has(relationship.to.id);
            const early =
              ready && (view.name !== "Parallel transfers" || i === 0);
            (early ? first : rest).push({
              operation: "upsertRelationship",
              relationship,
            });
          }
          engine.graph.batch(first);
          engine.graph.batch(rest);
          engine.graph.markClean();
          fitAdditions(engine, () => {
            guided = false;
          });
          sync();
        },
      );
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
      stopWatching();
      observer.disconnect();
      engine.dispose();
      graph.current = null;
    };
  }, [view, motion, connector, restored]);

  useEffect(() => graph.current?.setTheme(theme), [theme, view, restored]);
  function endpoint(id: string) {
    return timeline.ids.get(id) + " · " + id;
  }
  function target(event: MouseEvent) {
    const point = { x: event.offsetX, y: event.offsetY };
    return graph.current?.cardAt(point) ?? graph.current?.relationshipAt(point);
  }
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
    if (
      exporting ||
      refresh ||
      opening ||
      saving ||
      loadingConfig ||
      leaving !== undefined
    )
      return;
    function shortcut(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        e.defaultPrevented ||
        e.altKey ||
        e.isComposing
      )
        return;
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
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [exporting, refresh, opening, saving, loadingConfig, leaving]);
  return (
    <main
      className={css.shell}
      data-theme={theme}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (!selected && query) {
            searchBar.current?.focus();
            close();
          }
        }
      }}
    >
      <div
        className={css.canvas}
        ref={container}
        tabIndex={0}
        role="group"
        aria-label="Graph canvas"
        aria-keyshortcuts="Shift+F10 /"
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
        onClick={() => search("")}
      />
      <EntityMenu
        onRefresh={setRefresh}
        key={index}
        graph={graph}
        host={container}
        config={demoConfig}
        ref={menu}
      />
      <header className={css.header}>
        <Workspace
          label={restored?.name ?? "Banking preview"}
          dirty={dirty}
          empty={!timeline.ids.size}
          onStep={step}
          onClear={() => {
            graph.current!.graph.clearCanvas();
            close();
            resetSearch((i) => i + 1);
          }}
          onRefresh={() => {
            close();
            setRefresh("graph");
          }}
          onExport={() => {
            close();
            setExporting(true);
          }}
          onHome={() => navigate("home")}
          onOpen={() => {
            close();
            setOpening(true);
          }}
          onSave={() => {
            close();
            setSaving(true);
          }}
          onLoad={() => setLoadingConfig(true)}
          onFit={fit}
          onSearch={() => graph.current?.ui.search()}
        />
        <Search
          key={index + "-" + searchVersion}
          graph={graph}
          input={searchBar}
          config={demoConfig}
          query={query}
          change={(value) => {
            search(value);
            if (value) inspect(undefined);
          }}
          inspect={(card) => graph.current?.ui.details(card, "search")}
        />
        <div className={css.controls} role="group" aria-label="Graph controls">
          <TimeExplorer graph={graph} config={demoConfig} theme={theme} />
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
              if (engine.physicsPaused) {
                engine.resumePhysics();
                engine.fitToScreen();
              } else engine.pausePhysics();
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
      {!timeline.ids.size &&
        !timeline.canUndo &&
        !timeline.canRedo &&
        !query && (
          <button
            className={css.restore}
            onClick={() => graph.current?.ui.search()}
          >
            Search records to start
          </button>
        )}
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
        <Inspector
          onRefresh={(target) => {
            inspect(undefined);
            setRefresh(target);
          }}
          graph={graph}
          selected={selected}
          config={demoConfig}
          close={close}
          dismiss={dismissDetails}
          focus={fromSearch.current}
          supplemental={["reference", "activityTotal", "accountCount"]}
        />
      )}
      {leaving !== undefined && (
        <Confirmation
          title="Discard unsaved changes?"
          confirm="Discard changes"
          onCancel={() => leave(undefined)}
          onConfirm={() => navigate(leaving, true)}
        >
          <p>
            {leaving === "home"
              ? "Going home"
              : "Switching to " + views[leaving]!.name}{" "}
            will discard your changes to {name} and its undo history.
          </p>
        </Confirmation>
      )}
      {exporting && (
        <ExportPng
          graph={graph}
          name={name}
          empty={!timeline.ids.size}
          onClose={() => setExporting(false)}
        />
      )}
      {refresh && (
        <RefreshDialog
          graph={graph}
          config={demoConfig}
          scope={refresh}
          onClose={() => setRefresh(undefined)}
        />
      )}
      {opening && (
        <WorkspaceReview
          dirty={dirty}
          replacing
          onClose={() => setOpening(false)}
          onOpen={(data) => onOpen(data, theme)}
        />
      )}
      {saving && (
        <SaveWorkspace
          graph={graph}
          configuration={demoConfig}
          initialName={name}
          onClose={(saved) => {
            setSaving(false);
            if (saved) setDirty(false);
          }}
        />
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

function toCard(entity: Entity) {
  return describeCard(entity, cards[entity.key.type as keyof typeof cards]);
}

const demoConfig = configuration as Configuration;
