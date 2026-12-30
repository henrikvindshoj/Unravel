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
  const [loading, setLoading] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Unravel | null>(null);
  const [theme, setTheme] = useState<Theme>("dark");
  const dark = theme === "dark";
  useEffect(() => {
    if (!container.current) return;
    const instance = new Unravel({
      container: container.current,
      ...(active
        ? {
            display: {
              cards: active.entities,
              relationships: active.relationships,
            },
          }
        : {}),
    });
    if (active)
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
      <div ref={container} className={css.canvas} />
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
          <p>Discover how things connect.</p>
          <a
            className={css.primary}
            href={dark ? "?banking" : "?banking&theme=light"}
          >
            Open banking preview <span aria-hidden="true">→</span>
          </a>
          <button className={ui.open} onClick={() => setLoading(true)}>
            Load configuration
          </button>
          <a href={prototype}>Archived interactive prototype</a>
          <a href="./vanilla.html">Plain TypeScript example</a>
        </section>
      )}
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
