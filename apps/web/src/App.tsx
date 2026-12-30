import { useEffect, useRef, useState } from "react";

import { Unravel, type Theme } from "@unravel/engine";
import css from "./App.module.css";
import art from "./thread.svg";
import prototype from "../../../prototypes/unravel-v1.html?url";

export function App() {
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Unravel | null>(null);
  const [theme, setTheme] = useState<Theme>("dark");
  const dark = theme === "dark";
  useEffect(() => {
    const instance = new Unravel({ container: container.current! });
    graph.current = instance;
    void instance.initialize();
    return () => {
      graph.current = null;
      instance.dispose();
    };
  }, []);
  useEffect(() => graph.current?.setTheme(theme), [theme]);
  return (
    <main className={css.shell} data-theme={theme}>
      <div ref={container} className={css.canvas} />
      <header className={css.header}>
        <strong>Unravel</strong>
        <button onClick={() => setTheme(dark ? "light" : "dark")}>
          {dark ? "Light" : "Dark"} theme
        </button>
      </header>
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
        <a href={prototype}>Archived interactive prototype</a>
        <a href="./vanilla.html">Plain TypeScript example</a>
      </section>
      <footer className={css.status} role="status">
        0 entities · 0 connections
      </footer>
    </main>
  );
}
