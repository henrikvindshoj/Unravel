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
  type Configuration,
} from "@unravel/engine";
import css from "./App.module.css";
import art from "./thread.svg";
import prototype from "../../../prototypes/unravel-v1.html?url";

export function App({ banking = false }: { banking?: boolean }) {
  const [active, setActive] = useState<Configuration>();
  const credentials = useMemo(() => new SessionCredentials(), [active]);
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  const showDemo = banking && !active;
  const [reviewing, review] = useState(false);
  const [loading, setLoading] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Unravel | null>(null);
  const [theme, setTheme] = useState<Theme>("dark");
  const dark = theme === "dark";
  useEffect(() => {
    if (!active || !container.current) return;
    const instance = new Unravel({
      container: container.current,
      display: { cards: active.entities, relationships: active.relationships },
    });
    instance.registerConnector(
      "rest",
      createRestConnector(active.apis, credentials.provide, (scope) => {
        if (graph.current === instance)
          setRejected((previous) => new Set(previous).add(scope.api));
      }),
    );
    setRejected(new Set());
    graph.current = instance;
    void instance.initialize();
    return () => {
      graph.current = null;
      credentials.clear();
      instance.dispose();
    };
  }, [active, showDemo, credentials]);
  useEffect(() => graph.current?.setTheme(theme), [theme, active]);
  if (showDemo)
    return (
      <Banking
        onReplace={(config, theme) => {
          window.history.replaceState(null, "", location.pathname);
          setTheme(theme);
          setActive(config);
        }}
      />
    );
  return (
    <main className={css.shell} data-theme={theme}>
      {active ? (
        <div ref={container} className={css.canvas} />
      ) : (
        <div className={css.dots} aria-hidden="true" />
      )}
      <header className={css.header}>
        <strong>Unravel</strong>
        <button onClick={() => setTheme(dark ? "light" : "dark")}>
          {dark ? "Light" : "Dark"} theme
        </button>
      </header>
      {active ? (
        <section className={ui.active}>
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
            This workspace is empty. Live API search is not available yet.
            Reloading the page clears this configuration.
          </p>
          <div className={ui.actions}>
            <a href="./">Back to home</a>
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
              Open workspace<small>Preview a .unravel file</small>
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
      {reviewing && <WorkspaceReview onClose={() => review(false)} />}
      {loading && (
        <ConfigurationDialog
          {...(active ? { current: active.name } : {})}
          onCancel={() => setLoading(false)}
          onApply={(config) => {
            setActive(config);
            setLoading(false);
          }}
        />
      )}
      <footer className={css.status} role="status">
        0 entities · 0 connections
      </footer>
    </main>
  );
}
