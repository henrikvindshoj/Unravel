import { configuration as demo } from "./demo/preview";
import {
  parseWorkspace,
  type WorkspaceSnapshot,
  workspaceByteLimit,
} from "@unravel/engine";
import { useEffect, useRef, useState } from "react";
import ui from "./Configuration.module.css";

// The bundled offline connector only implements the banking fixture's routes.
function canonical(data: unknown) {
  return JSON.stringify(data, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
}
// Files saved before refresh was available have the same offline routes.
const legacyDemo = structuredClone(demo);
for (const entity of Object.values(legacyDemo.entities))
  Reflect.deleteProperty(entity, "refresh");
async function readWorkspace(file: File) {
  if (file.size > workspaceByteLimit)
    throw new Error("Choose a workspace up to 16 MiB.");
  const data = parseWorkspace(await file.text(), ["mock"]);
  if (
    Object.values(data.configuration.apis).some(
      (api) => api.connector === "mock",
    ) &&
    canonical(data.configuration) !== canonical(demo) &&
    canonical(data.configuration) !== canonical(legacyDemo)
  )
    throw new Error(
      "The offline connector requires the bundled banking configuration.",
    );
  return data;
}

export function WorkspaceReview({
  onClose,
  onOpen,
  dirty = false,
  replacing = false,
}: {
  onClose: () => void;
  onOpen: (data: WorkspaceSnapshot) => void;
  dirty?: boolean;
  replacing?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [summary, setSummary] = useState<WorkspaceSnapshot>();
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
      setSummary(await readWorkspace(file));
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
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        e.currentTarget.close();
        onClose();
      }}
    >
      <h2 id="workspace-title">Open workspace</h2>
      <p>
        Choose a local .unravel file up to 16 MiB. Opening restores the saved
        graph offline without contacting any APIs.
      </p>
      <label className={ui.file}>
        Workspace file
        <input
          type="file"
          accept=".unravel,.json,application/json"
          disabled={reading}
          onChange={(event) => {
            const file = event.target.files?.[0];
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
              <dd>{summary.configuration.name}</dd>
            </div>
            <div>
              <dt>Entities</dt>
              <dd>{summary.entities.length}</dd>
            </div>
            <div>
              <dt>Connections</dt>
              <dd>{summary.relationships.length}</dd>
            </div>
            <div>
              <dt>API origins</dt>
              <dd>
                {Object.values(summary.configuration.apis)
                  .map((api) =>
                    api.connector === "mock"
                      ? "Offline demo"
                      : new URL(api.baseUrl).origin,
                  )
                  .join(", ")}
              </dd>
            </div>
          </dl>
        </div>
      )}
      {summary && replacing && (
        <p className={dirty ? ui.error : ui.note}>
          {dirty ? "Unsaved changes will be lost. " : ""}Replacing this
          workspace clears undo history and session credentials.
        </p>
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
        {summary && (
          <button
            className={ui.primary}
            onClick={() => {
              ref.current?.close();
              onOpen(summary);
            }}
          >
            {replacing ? "Replace workspace" : "Restore workspace"}
          </button>
        )}
      </div>
    </dialog>
  );
}
