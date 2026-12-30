import { useEffect, useRef, useState } from "react";
import {
  loadConfiguration,
  ConfigurationLoadError,
  type Configuration,
} from "@unravel/engine";
import css from "./Configuration.module.css";

export function ConfigurationSummary({
  config,
  review = false,
}: {
  config: Configuration;
  review?: boolean;
}) {
  return (
    <div className={css.summary}>
      <h2>{config.name}</h2>
      <dl>
        <div>
          <dt>Version</dt>
          <dd>{config.version}</dd>
        </div>
        <div>
          <dt>Entity types</dt>
          <dd>{Object.keys(config.entities).join(", ")}</dd>
        </div>
        <div>
          <dt>Relationships</dt>
          <dd>{Object.keys(config.relationships).join(", ")}</dd>
        </div>
        <div>
          <dt>APIs</dt>
          <dd>
            {Object.entries(config.apis).map(([name, api]) => (
              <section key={name}>
                <bdi>{name}</bdi>
                {review && api.authentication.type !== "none" && (
                  <>
                    {" "}
                    · <bdi dir="ltr">{new URL(api.baseUrl).origin}</bdi>
                  </>
                )}
              </section>
            ))}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function ConfigurationDialog({
  dirty = false,
  current,
  onCancel,
  onApply,
}: {
  dirty?: boolean;
  current?: string;
  onCancel: () => void;
  onApply: (config: Configuration) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<ConfigurationLoadError>();
  const [candidate, setCandidate] = useState<Configuration>();
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => {
      pending.current?.abort();
      node.close();
    };
  }, []);
  useEffect(() => {
    if (loading || candidate) cancelButton.current?.focus();
  }, [candidate, loading]);
  function cancel() {
    pending.current?.abort();
    dialog.current?.close();
    onCancel();
  }
  async function review(source: File | string) {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setProblem(undefined);
    setLoading(true);
    try {
      const config = await loadConfiguration(source, {
        signal: request.signal,
      });
      if (!request.signal.aborted) setCandidate(config);
    } catch (error) {
      if (!request.signal.aborted)
        setProblem(
          error instanceof ConfigurationLoadError
            ? error
            : new ConfigurationLoadError("Could not load the configuration."),
        );
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }
  return (
    <dialog
      className={css.dialog}
      ref={dialog}
      aria-labelledby="config-heading"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <h2 id="config-heading">
        {candidate ? "Review configuration" : "Load configuration"}
      </h2>
      {candidate ? (
        <>
          <ConfigurationSummary config={candidate} review />
          {current !== undefined ? (
            <p>
              Replacing <strong>{current}</strong> clears its graph and undo
              history.{" "}
              {dirty
                ? "Unsaved changes will be lost."
                : "This cannot be undone."}
            </p>
          ) : (
            <p>
              This starts an empty workspace. No configured APIs will be
              contacted.
            </p>
          )}
        </>
      ) : (
        <>
          <p>
            Choose a JSON file or enter a public HTTPS URL. The maximum size is
            1 MiB.
          </p>
          <label className={css.file}>
            Local file
            <input
              type="file"
              accept=".json,application/json"
              disabled={loading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void review(file);
              }}
            />
          </label>
          <form
            id="url-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!loading && url.trim()) void review(url.trim());
            }}
          >
            <label>
              HTTPS URL
              <input
                type="url"
                disabled={loading}
                autoComplete="off"
                spellCheck={false}
                placeholder="https://example.org/config.json"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
          </form>
          <p className={css.note}>
            Use a direct link without secrets. Unravel sends no cookies or
            credentials.
          </p>
          {loading && <p role="status">Reading configuration…</p>}
          {problem && (
            <div role="alert" className={css.error}>
              {problem.message}
              {problem.errors.slice(0, 8).map(({ path, message }, i) => (
                <p key={i}>
                  <code>{path}</code> {message}
                </p>
              ))}
              {problem.errors.length > 8 && (
                <p>{problem.errors.length - 8} more errors</p>
              )}
            </div>
          )}
        </>
      )}
      <div className={css.actions}>
        <button ref={cancelButton} onClick={cancel}>
          Cancel
        </button>
        {candidate ? (
          <button className={css.primary} onClick={() => onApply(candidate)}>
            {current !== undefined
              ? "Replace workspace"
              : "Start empty workspace"}
          </button>
        ) : (
          <button
            type="submit"
            form="url-form"
            className={css.primary}
            disabled={loading || !url.trim()}
          >
            Review URL
          </button>
        )}
      </div>
    </dialog>
  );
}
