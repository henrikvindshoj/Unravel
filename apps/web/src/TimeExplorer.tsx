import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Configuration, Theme, Unravel } from "@unravel/engine";
import { timeModel, timeScale, stamp, type TimeModel } from "./timeModel";
import type { mountTime } from "./timeScene";
import css from "./TimeExplorer.module.css";
type Props = {
  graph: RefObject<Unravel | null>;
  config: Configuration;
  theme: Theme;
};
function capture(engine: Unravel) {
  return { snapshot: engine.graph.snapshot(), positions: engine.cardPositions };
}
export function TimeExplorer({ graph, config, theme }: Props) {
  const [source, set] = useState<ReturnType<typeof capture>>();
  return (
    <>
      <button
        type="button"
        aria-label="Explore time"
        title="Explore time"
        onClick={() => {
          if (graph.current) set(capture(graph.current));
        }}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          style={{ verticalAlign: "middle" }}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6v6l4 2" />
        </svg>
      </button>
      {source && (
        <Explorer
          source={source}
          config={config}
          theme={theme}
          close={() => set(undefined)}
        />
      )}
    </>
  );
}
function Explorer({
  source,
  config,
  theme,
  close,
}: {
  source: ReturnType<typeof capture>;
  config: Configuration;
  theme: Theme;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [field, choose] = useState("");
  const model = useMemo(
    () => timeModel(source.snapshot, source.positions, config, field),
    [source, config, field],
  );
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={css.explorer}
      aria-label="Explore time"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <strong>Unravel</strong>
        <span> / </span>Explore time
        {model.fields.length > 1 && (
          <select
            aria-label="Time field"
            value={field}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Automatic dates</option>
            {model.fields.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        )}
        <button onClick={close}>Back to canvas ×</button>
      </header>
      {model.dates.length < 2 ? (
        <section>
          <h2>Two different dates are needed</h2>
          <p>
            Add dated entities or connections to your canvas, then reopen this
            view.
          </p>
          <p>In the banking preview, try Payment cycle.</p>
        </section>
      ) : (
        <Timeline key={field} data={model} light={theme === "light"} />
      )}
    </dialog>
  );
}
function Timeline({ data, light }: { data: TimeModel; light: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    world = useRef<ReturnType<typeof mountTime> | undefined>(undefined);
  const [fraction, seek] = useState(1),
    [direction, play] = useState(0),
    [speed, rate] = useState(1),
    [equal, space] = useState(false),
    [spread, stretch] = useState(100),
    [pastOnly, limit] = useState(false),
    [error, fail] = useState(false);
  const [selected, select] = useState<TimeModel["nodes"][number]>();
  const scale = useMemo(() => timeScale(data.dates, equal), [data, equal]);
  const past = fraction < 1;
  const right = scale.findIndex((v) => v >= fraction),
    left = Math.max(0, right - 1);
  const ratio =
    right === left
      ? 0
      : (fraction - scale[left]!) / (scale[right]! - scale[left]!);
  const current =
    data.dates[left]! + ratio * (data.dates[right]! - data.dates[left]!);
  const index = ratio > 0.5 ? right : left;
  function jump(value: number) {
    play(0);
    seek(value);
  }
  function step(dir: number) {
    return dir > 0
      ? scale.find((v) => v > fraction)
      : scale
          .slice()
          .reverse()
          .find((v) => v < fraction);
  }
  function start(dir: number) {
    if (direction === dir) {
      play(0);
      return;
    }
    if (step(dir) === undefined) seek(dir > 0 ? 0 : 1);
    play(dir);
  }
  useEffect(() => {
    if (!direction) return;
    const timer = setTimeout(() => {
      const next = step(direction);
      if (next === undefined) play(0);
      else seek(next);
    }, 1800 / speed);
    return () => clearTimeout(timer);
  }, [direction, fraction, speed, scale]);
  useEffect(() => {
    let alive = true;
    import("./timeScene")
      .then(({ mountTime }) => {
        if (!alive) return;
        world.current = mountTime(canvas.current!, data, scale, light, select);
        const v = state.current;
        world.current.seek(v.fraction, v.spread / 100, v.pastOnly);
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
      world.current?.dispose();
      world.current = undefined;
    };
  }, [data, scale, light]);
  const state = useRef({ fraction, spread, pastOnly });
  useEffect(() => {
    state.current = { fraction, spread, pastOnly };
    world.current?.seek(fraction, spread / 100, pastOnly);
  }, [fraction, spread, pastOnly]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        (e.target as HTMLElement).matches("input,select,button") &&
        e.key === " "
      )
        return;
      if ((e.target as HTMLElement).matches("input,select")) return;
      if (e.key === "Home") jump(0);
      else if (e.key === "End") jump(1);
      else if (e.key === "ArrowLeft") jump(step(-1) ?? 0);
      else if (e.key === "ArrowRight") jump(step(1) ?? 1);
      else if (e.key === " ") start(direction || 1);
      else return;
      e.preventDefault();
    }
    const el = canvas.current!.closest("dialog")!;
    el.addEventListener("keydown", key);
    return () => el.removeEventListener("keydown", key);
  });
  const time = stamp(current);
  return (
    <>
      <div className={css.view}>
        <canvas ref={canvas} aria-label="Time graph" tabIndex={0} />
        <div className={css.switcher}>
          <strong>{past ? "3D · HISTORY" : "2D · LATEST"}</strong>
          <button
            onClick={() =>
              jump(past ? 1 : scale[Math.floor((scale.length - 1) / 2)]!)
            }
          >
            {past ? "Return to latest" : "Explore history"}
          </button>
        </div>
        <button
          className={css.reset}
          onClick={() => {
            world.current?.reset();
            select(undefined);
          }}
        >
          Reset view
        </button>
        {error && (
          <section role="alert">
            Unable to load the 3D view. Check WebGL 2 support and reload.
          </section>
        )}
        {selected && (
          <aside>
            <button
              aria-label="Close selection"
              onClick={() => {
                select(undefined);
                world.current?.clearSelection();
              }}
            >
              ×
            </button>
            <strong>{selected.title}</strong>
            <p>{selected.subtitle}</p>
            {selected.time !== undefined && (
              <button
                onClick={() => jump(scale[data.dates.indexOf(selected.time!)]!)}
              >
                {stamp(selected.time)} UTC
              </button>
            )}
            {data.links
              .filter((l) => l.a === selected || l.b === selected)
              .map((l, i) => (
                <p key={i}>
                  {l.a.title} · {l.label} · {l.b.title}
                  {l.time !== undefined && (
                    <button
                      onClick={() => jump(scale[data.dates.indexOf(l.time!)]!)}
                    >
                      {stamp(l.time)}
                    </button>
                  )}
                </p>
              ))}
          </aside>
        )}
        <small>
          {past
            ? "Drag to orbit · Shift-drag to pan · Scroll to zoom"
            : "Drag the timeline back to unfold the graph in 3D"}
        </small>
        {past && (
          <label>
            Time spacing{" "}
            <input
              aria-label="Time spacing"
              type="range"
              min="25"
              max="220"
              value={spread}
              onChange={(e) => stretch(+e.target.value)}
            />
          </label>
        )}
      </div>
      <footer>
        <div className={css.controls}>
          <button
            aria-label="Previous event"
            disabled={!fraction}
            onClick={() => jump(step(-1) ?? 0)}
          >
            │◀
          </button>
          <button
            aria-label={direction < 0 ? "Pause reverse" : "Play backwards"}
            onClick={() => start(-1)}
          >
            {direction < 0 ? "Ⅱ" : "◀◀"}
          </button>
          <button
            aria-label={direction > 0 ? "Pause" : "Play"}
            className={css.play}
            onClick={() => start(1)}
          >
            {direction > 0 ? "Ⅱ" : "▶"}
          </button>
          <button
            aria-label="Next event"
            disabled={!past}
            onClick={() => jump(step(1) ?? 1)}
          >
            ▶│
          </button>
          <select
            aria-label="Speed"
            value={speed}
            onChange={(e) => rate(+e.target.value)}
          >
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
          <time>
            {time.slice(0, 10)} <strong>{time.slice(11)} UTC</strong>
          </time>
          <select
            aria-label="Visible events"
            value={+pastOnly}
            onChange={(e) => limit(!!+e.target.value)}
          >
            <option value="0">All history</option>
            <option value="1">Through cursor</option>
          </select>
          <select
            aria-label="Event spacing"
            value={+equal}
            onChange={(e) => {
              space(!!+e.target.value);
              jump(timeScale(data.dates, !!+e.target.value)[index]!);
            }}
          >
            <option value="0">Adaptive</option>
            <option value="1">Equal spacing</option>
          </select>
        </div>
        <div className={css.rail}>
          {scale.map((f, i) => (
            <button
              key={i}
              style={{ left: f * 100 + "%" }}
              title={stamp(data.dates[i]!)}
              aria-label={"Jump to " + stamp(data.dates[i]!)}
              aria-pressed={i === index}
              onClick={() => jump(f)}
            >
              {scale.length < 7 && (
                <span>{stamp(data.dates[i]!).slice(5, 16)}</span>
              )}
            </button>
          ))}
          <i style={{ left: fraction * 100 + "%" }} />
          <input
            type="range"
            aria-label="Timeline"
            aria-valuetext={time + " UTC"}
            min="0"
            max="1"
            step="any"
            value={fraction}
            onChange={(e) => {
              const f = +e.target.value;
              jump(
                f === 1 ? 1 : (scale.find((x) => Math.abs(x - f) < 0.004) ?? f),
              );
            }}
          />
        </div>
      </footer>
    </>
  );
}
