import { TimeExplorer } from "./TimeExplorer";
import { graphPhysics, fitAdditions, inspectorSpace } from "./graphLayout";
import { Workspace } from "./Workspace";
import { Confirmation } from "./Confirmation";
import { ExportPng } from "./ExportPng";
import { RefreshDialog, type RefreshScope } from "./RefreshDialog";
import { SaveWorkspace } from "./SaveWorkspace";
import { Inspector, type Inspection } from "./Inspector";
import { EntityMenu, type OpenMenu } from "./EntityMenu";
import { Search } from "./Search";
import { WorkspaceReview } from "./WorkspaceReview";
import { Banking } from "./Banking";
import { ApiAccess } from "./ApiAccess";
import { useMemo, useEffect, useRef, useState } from "react";

import {
  ConfigurationDialog,
  ConfigurationSummary,
} from "./ConfigurationDialog";
import ui from "./Configuration.module.css";
import {
  Unravel,
  SessionCredentials,
  createRestConnector,
  type Theme,
  type WorkspaceSnapshot,
  type Configuration,
} from "@unravel/engine";
import css from "./App.module.css";
import art from "./thread.svg";
import prototype from "../../../prototypes/unravel-v1.html?url";

export function App({ banking = false }: { banking?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [query, change] = useState("");
  const [generation, bump] = useState(0);
  const [settings, showSettings] = useState(true);
  const [state, sync] = useState({
    entities: 0,
    links: 0,
    canUndo: false,
    canRedo: false,
    dirty: false,
  });
  const [selected, inspect] = useState<Inspection>();
  const [active, setActive] = useState<Configuration>();
  const credentials = useMemo(() => new SessionCredentials(), [active]);
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>();
  const showDemo = !active && (banking || !!workspace);
  function open(data: WorkspaceSnapshot, currentTheme: Theme) {
    change("");
    inspect(undefined);
    review(false);
    showSettings(false);
    bump((i) => i + 1);
    setTheme(currentTheme);
    setWorkspace(data);
    const demo = Object.values(data.configuration.apis).some(
      (api) => api.connector === "mock",
    );
    setActive(demo ? undefined : data.configuration);
    if (!demo && banking)
      window.history.replaceState(null, "", location.pathname);
  }
  const [refresh, setRefresh] = useState<RefreshScope>();
  const [exporting, setExporting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  function home(confirmed = false) {
    if (!confirmed && graph.current?.graph.dirty) {
      setLeaving(true);
      return;
    }
    graph.current?.graph.markClean();
    window.location.assign("./");
  }
  const [saving, setSaving] = useState(false);
  const [reviewing, review] = useState(false);
  const [loading, setLoading] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Unravel | null>(null);
  const menu = useRef<OpenMenu | null>(null);
  const [theme, setTheme] = useState<Theme>("dark");
  const dark = theme === "dark";
  useEffect(() => {
    if (!active || !container.current) return;
    const space = inspectorSpace(container.current, 32);
    const instance = new Unravel({
      container: container.current,
      ...(workspace ? { workspace } : {}),
      adapters: {
        search: ({ query }) => {
          inspect(undefined);
          change(query);
          input.current?.focus();
        },
        contextMenu: (request) => {
          inspect(undefined);
          change("");
          showSettings(false);
          menu.current?.(request);
        },
        details: ({ target }) => {
          change("");
          showSettings(false);
          inspect(target);
        },
      },
      navigation: {
        margins: () => ({
          left: 32,
          right: space.right(),
          top: 88,
          bottom: 78,
        }),
      },
      display: {
        cards: active.entities,
        relationships: active.relationships,
        physics: graphPhysics(active.layout),
      },
    });
    instance.registerConnector(
      "rest",
      createRestConnector(active.apis, credentials.provide, (scope) => {
        if (graph.current === instance)
          setRejected((previous) => new Set(previous).add(scope.api));
      }),
    );
    inspect(undefined);
    setRejected(new Set());
    graph.current = instance;
    fitAdditions(instance);
    const stopWatching = space.watch(instance);
    const update = () => {
      const snapshot = instance.graph.snapshot();
      sync({
        ...instance.graph.history,
        dirty: instance.graph.dirty,
        entities: snapshot.entities.length,
        links: snapshot.relationships.length,
      });
    };
    update();
    instance.on("historyChanged", () => {
      update();
      inspect((current) => {
        if (!current) return;
        const present =
          "from" in current
            ? instance.graph.getRelationship(current)
            : instance.graph.getEntity(current.key);
        return present ? current : undefined;
      });
      showSettings(false);
    });
    const warn = (e: BeforeUnloadEvent) => {
      if (instance.graph.dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    void instance.initialize();
    return () => {
      window.removeEventListener("beforeunload", warn);
      stopWatching();
      graph.current = null;
      credentials.clear();
      instance.dispose();
    };
  }, [active, showDemo, credentials, workspace]);
  useEffect(() => graph.current?.setTheme(theme), [theme, active]);
  if (showDemo)
    return (
      <Banking
        key={generation}
        workspace={workspace}
        startTheme={workspace ? theme : undefined}
        onOpen={open}
        onReplace={(config, theme) => {
          window.history.replaceState(null, "", location.pathname);
          setTheme(theme);
          setWorkspace(undefined);
          setActive(config);
        }}
      />
    );
  return (
    <main className={css.shell} data-theme={theme}>
      {active ? (
        <>
          <div
            ref={container}
            tabIndex={0}
            role="group"
            aria-label="Graph canvas"
            aria-keyshortcuts="Shift+F10 /"
            className={css.canvas}
          />
          {selected && (
            <Inspector
              onRefresh={(target) => {
                inspect(undefined);
                setRefresh(target);
              }}
              graph={graph}
              config={active}
              selected={selected}
              close={() => inspect(undefined)}
              dismiss={() => {
                inspect(undefined);
                container.current?.focus();
              }}
            />
          )}
          <EntityMenu
            onRefresh={setRefresh}
            key={generation}
            graph={graph}
            host={container}
            config={active}
            ref={menu}
          />
        </>
      ) : (
        <div className={css.dots} aria-hidden="true" />
      )}
      <header className={css.header}>
        {active ? (
          <Workspace
            label={workspace?.name ?? active.name}
            dirty={state.dirty}
            empty={!state.entities}
            onStep={(action) => graph.current?.[action]()}
            onHome={() => home()}
            onOpen={() => review(true)}
            onSave={() => setSaving(true)}
            onExport={() => setExporting(true)}
            onRefresh={() => setRefresh("graph")}
            onLoad={() => setLoading(true)}
            onSearch={() => {
              showSettings(false);
              graph.current?.ui.search();
            }}
            onFit={() => {
              showSettings(false);
              graph.current?.fitToScreen();
            }}
            onClear={() => {
              graph.current!.graph.clearCanvas();
              change("");
              inspect(undefined);
              bump((i) => i + 1);
            }}
          />
        ) : (
          <strong>Unravel</strong>
        )}
        {active && (
          <Search
            key={generation}
            config={active}
            query={query}
            change={change}
            input={input}
            graph={graph}
          />
        )}
        <div className={css.controls}>
          {active && (
            <>
              <TimeExplorer graph={graph} config={active} theme={theme} />
              <button
                disabled={!state.canUndo}
                onClick={() => graph.current?.undo()}
              >
                Undo
              </button>
              <button
                disabled={!state.canRedo}
                onClick={() => graph.current?.redo()}
              >
                Redo
              </button>
              <button
                aria-label="Save workspace"
                onClick={() => setSaving(true)}
              >
                Save
              </button>
              <button
                onClick={() => {
                  change("");
                  showSettings(!settings);
                }}
              >
                Settings
              </button>
            </>
          )}
          <button onClick={() => setTheme(dark ? "light" : "dark")}>
            {dark ? "Light" : "Dark"} theme
          </button>
        </div>
      </header>
      {active ? (
        <section hidden={!settings} className={ui.active}>
          <h2>Configuration loaded</h2>
          <ConfigurationSummary config={active} />
          <ApiAccess
            config={active}
            credentials={credentials}
            rejected={rejected}
            onUpdated={(api) =>
              setRejected((previous) => {
                const next = new Set(previous);
                next.delete(api);
                return next;
              })
            }
          />
          <p>
            Use Search to query the configured APIs. Select records to add them
            to the graph. Reloading the page clears this configuration.
          </p>
          <div className={ui.actions}>
            <button onClick={() => setExporting(true)}>Export PNG</button>
            <button onClick={() => setRefresh("graph")}>Refresh graph</button>
          </div>
          <div className={ui.actions}>
            <a
              href="./"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                home();
              }}
            >
              Back to home
            </a>
            <button onClick={() => review(true)}>Open workspace</button>
            <button onClick={() => setLoading(true)}>Load configuration</button>
          </div>
        </section>
      ) : (
        <section className={css.welcome}>
          <img src={art} alt="" />
          <h1>Unravel</h1>
          <p>Explore connections in your data or try the offline demo.</p>
          <div className={css.starts}>
            <button
              aria-label="Load configuration"
              onClick={() => setLoading(true)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 3H7a2 2 0 0 0-2 2v4l-3 3 3 3v4a2 2 0 0 0 2 2h2m6 0h2a2 2 0 0 0 2-2v-4l3-3-3-3V5a2 2 0 0 0-2-2h-2" />
              </svg>
              Load configuration<small>JSON file or HTTPS URL</small>
            </button>
            <button aria-label="Open workspace" onClick={() => review(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 19V5a1 1 0 0 1 1-1h5l3 3h7a1 1 0 0 1 1 1v3M3 19l3-8h16l-3 9H4z" />
              </svg>
              Open workspace<small>Restore a .unravel file</small>
            </button>
            <a
              className={css.primary}
              aria-label="Open banking preview"
              href={dark ? "?banking" : "?banking&theme=light"}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M2 9l10-6 10 6H2zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20" />
              </svg>
              Open banking preview
              <small>1,940 synthetic records · Offline</small>
            </a>
          </div>
          <div className={css.examples}>
            <a href={prototype}>Archived interactive prototype</a>
            <a href="./vanilla.html">Plain TypeScript example</a>
          </div>
        </section>
      )}
      {active && !settings && !state.entities && !query && (
        <button
          className={css.restore}
          onClick={() => graph.current?.ui.search()}
        >
          Search records to start
        </button>
      )}
      {leaving && (
        <Confirmation
          title="Discard unsaved changes?"
          confirm="Discard changes"
          onCancel={() => setLeaving(false)}
          onConfirm={() => home(true)}
        >
          <p>Going home will discard your changes and undo history.</p>
        </Confirmation>
      )}
      {exporting && active && (
        <ExportPng
          graph={graph}
          name={workspace?.name ?? active.name}
          empty={!state.entities}
          onClose={() => setExporting(false)}
        />
      )}
      {refresh && active && (
        <RefreshDialog
          graph={graph}
          config={active}
          scope={refresh}
          onClose={() => setRefresh(undefined)}
        />
      )}
      {saving && active && (
        <SaveWorkspace
          graph={graph}
          configuration={active}
          initialName={workspace?.name ?? active.name}
          onClose={(saved) => {
            setSaving(false);
            if (saved) sync((s) => ({ ...s, dirty: false }));
          }}
        />
      )}
      {reviewing && (
        <WorkspaceReview
          replacing={!!active}
          dirty={state.dirty}
          onOpen={(data) => open(data, theme)}
          onClose={() => review(false)}
        />
      )}
      {loading && (
        <ConfigurationDialog
          dirty={state.dirty}
          {...(active ? { current: active.name } : {})}
          onCancel={() => setLoading(false)}
          onApply={(config) => {
            change("");
            inspect(undefined);
            bump((i) => i + 1);
            showSettings(true);
            setWorkspace(undefined);
            setActive(config);
            setLoading(false);
          }}
        />
      )}
      <footer className={css.status} role="status">
        {state.entities} {state.entities === 1 ? "entity" : "entities"} ·{" "}
        {state.links} {state.links === 1 ? "connection" : "connections"}
      </footer>
    </main>
  );
}
