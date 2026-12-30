import { workspaceByteLimit } from "@unravel/engine";
import { useEffect, useRef, useState } from "react";
import ui from "./Configuration.module.css";

// Preview only. Never mount records or dispatch requests from an unverified snapshot.
async function readSummary(file: File) {
  if (file.size > workspaceByteLimit)
    throw new Error("Choose a workspace up to 16 MiB.");
  const data = JSON.parse(await file.text());
  if (
    data?.version !== "1.0" ||
    typeof data.name !== "string" ||
    !data.name.trim() ||
    typeof data.configuration?.name !== "string" ||
    !Array.isArray(data.entities) ||
    !Array.isArray(data.relationships) ||
    !data.viewport ||
    typeof data.savedAt !== "string"
  )
    throw new Error("Choose a version 1.0 Unravel workspace.");
  return {
    name: data.name,
    config: data.configuration.name,
    entities: data.entities.length,
    links: data.relationships.length,
  };
}

export function WorkspaceReview({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [summary, setSummary] =
    useState<Awaited<ReturnType<typeof readSummary>>>();
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function review(file: File) {
    setSummary(undefined);
    setReading(true);
    setProblem("");
    try {
      setSummary(await readSummary(file));
    } catch (error) {
      setProblem(
        error instanceof SyntaxError
          ? "Invalid JSON. Choose a workspace file."
          : error instanceof Error
            ? error.message
            : "Unable to read this file.",
      );
    } finally {
      setReading(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className={ui.dialog}
      aria-labelledby="workspace-title"
      onCancel={(e) => {
        e.preventDefault();
        e.currentTarget.close();
        onClose();
      }}
    >
      <h2 id="workspace-title">Open workspace</h2>
      <p>
        Review a local .unravel file up to 16 MiB. This preview shows the file
        summary only. Restoring the graph is not available yet.
      </p>
      <label className={ui.file}>
        Workspace file
        <input
          type="file"
          accept=".unravel,.json,application/json"
          disabled={reading}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void review(file);
          }}
        />
      </label>
      {reading && <p role="status">Reading workspace…</p>}
      {problem && (
        <p role="alert" className={ui.error}>
          {problem}
        </p>
      )}
      {summary && (
        <div className={ui.summary} aria-live="polite">
          <h2>{summary.name}</h2>
          <dl>
            <div>
              <dt>Configuration</dt>
              <dd>{summary.config}</dd>
            </div>
            <div>
              <dt>Entities</dt>
              <dd>{summary.entities}</dd>
            </div>
            <div>
              <dt>Connections</dt>
              <dd>{summary.links}</dd>
            </div>
          </dl>
        </div>
      )}
      <div className={ui.actions}>
        <button
          onClick={() => {
            ref.current?.close();
            onClose();
          }}
        >
          Close
        </button>
      </div>
    </dialog>
  );
}
