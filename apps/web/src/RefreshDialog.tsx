import { useEffect, useRef, useState, type RefObject } from "react";
import type {
  Configuration,
  RefreshTarget,
  RefreshResult,
  Unravel,
} from "@unravel/engine";
import ui from "./Configuration.module.css";

export type RefreshScope = RefreshTarget | "graph";
function label(target: RefreshTarget) {
  const key = "from" in target ? target.key : target;
  return (
    key.type +
    " · " +
    key.id +
    ("from" in target ? " (" + target.from.id + " → " + target.to.id + ")" : "")
  );
}

function plan(engine: Unravel, config: Configuration, scope: RefreshScope) {
  const targets: RefreshTarget[] = [];
  if (scope === "graph") {
    const { entities, relationships } = engine.graph.snapshot();
    for (const entity of entities) targets.push(entity.key);
    for (const link of relationships) targets.push(link);
  } else targets.push(scope);
  const destinations = new Set<string>();
  let count = 0;
  for (const target of targets) {
    const request =
      "from" in target
        ? config.relationships[target.key.type]?.refresh
        : config.entities[target.type]?.refresh;
    if (!request) continue;
    const api = config.apis[request.api]!;
    destinations.add(
      api.connector === "mock"
        ? "Offline banking demo"
        : new URL(api.baseUrl).origin,
    );
    count++;
  }
  return {
    count,
    skipped: targets.length - count,
    destinations: [...destinations].join(", "),
  };
}

function Summary({ results }: { results: RefreshResult[] }) {
  const groups = [
    "updated",
    "unchanged",
    "skipped",
    "missing",
    "failed",
  ] as const;
  return (
    <>
      <p>Missing, failed and skipped records keep their previous values.</p>
      <div className={ui.summary}>
        <dl>
          {groups.map((status) => {
            const rows = results.filter((item) => item.status === status);
            if (!rows.length) return null;
            return (
              <div key={status}>
                <dt>{status[0]!.toUpperCase() + status.slice(1)}</dt>
                <dd>
                  {rows.length}
                  {(status === "missing" || status === "failed") && (
                    <ul>
                      {rows.map(({ target }, i) => (
                        <li key={i}>{label(target)}</li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
      {results.some((r) => r.status === "updated") && (
        <p className={ui.note}>Undo reverses all updates together.</p>
      )}
    </>
  );
}

export function RefreshDialog({
  graph,
  config,
  scope,
  onClose,
}: {
  graph: RefObject<Unravel | null>;
  config: Configuration;
  scope: RefreshScope;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [review] = useState(() => plan(graph.current!, config, scope));
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<RefreshResult[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // An in-flight expansion can change the set of destinations under review.
    const unsubscribe = graph.current!.on("graphChanged", () => {
      if (!controller.current) setError(true);
    });
    return () => {
      unsubscribe();
      controller.current?.abort();
      dialog.close();
    };
  }, [graph]);
  function close() {
    controller.current?.abort();
    ref.current?.close();
    onClose();
  }
  async function start() {
    if (controller.current) return;
    controller.current = new AbortController();
    const { signal } = controller.current;
    setProgress("Refreshing…");
    try {
      const result = await graph.current!.refresh(
        config,
        scope === "graph" ? undefined : scope,
        {
          signal,
          onProgress: (done, total) =>
            setProgress("Checked " + done + " of " + total),
        },
      );
      if (!signal.aborted) setResults(result);
    } catch {
      if (!signal.aborted) setError(true);
    }
  }
  return (
    <dialog
      ref={ref}
      className={ui.dialog}
      aria-labelledby="refresh-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <h2 id="refresh-title">
        {results
          ? "Refresh complete"
          : scope === "graph"
            ? "Refresh graph"
            : "Refresh record"}
      </h2>
      {scope !== "graph" && <p>{label(scope)}</p>}
      {results ? (
        <Summary results={results} />
      ) : error ? (
        <p role="alert" className={ui.error}>
          No updates applied. The graph may have changed or the changes may
          exceed the undo limit.
        </p>
      ) : progress ? (
        <p role="status">{progress}</p>
      ) : (
        <>
          {review.count > 0 && (
            <>
              <p>
                Request {review.count}{" "}
                {review.count === 1 ? "record" : "records"} from{" "}
                <strong>{review.destinations}</strong>.
              </p>
              <p>
                Each matching response replaces the saved record. Missing or
                failed records stay on the graph.
              </p>
            </>
          )}
          {review.skipped > 0 && (
            <p className={ui.note}>
              {review.skipped}{" "}
              {review.skipped === 1 ? "record has" : "records have"} no refresh
              mapping and will be skipped.
            </p>
          )}
          {!review.count && !review.skipped && <p>The graph is empty.</p>}
        </>
      )}
      <div className={ui.actions}>
        <button onClick={close}>
          {results || error || !review.count
            ? "Close"
            : progress
              ? "Cancel refresh"
              : "Cancel"}
        </button>
        {!results && !error && !progress && review.count > 0 && (
          <button className={ui.primary} onClick={() => void start()}>
            Refresh now
          </button>
        )}
      </div>
    </dialog>
  );
}
