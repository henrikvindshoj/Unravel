import type { Configuration, Unravel } from "@unravel/engine";
import { useEffect, useRef, useState, type RefObject } from "react";
import ui from "./Configuration.module.css";

export function SaveWorkspace({
  graph,
  configuration,
  initialName,
  onClose,
}: {
  graph: RefObject<Unravel | null>;
  configuration: Configuration;
  initialName: string;
  onClose: (saved: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initialName);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function close(saved: boolean) {
    ref.current?.close();
    onClose(saved);
  }
  async function save() {
    const engine = graph.current;
    if (!engine || busy || !name.trim()) return;
    setBusy(true);
    try {
      const json = await engine.serializeWorkspace(configuration, name);
      if (graph.current !== engine || !ref.current?.open) return;
      const link = document.createElement("a");
      const base = name
        .trim()
        .replace(/\.unravel$/i, "")
        .replace(/[^\p{L}\p{N}._ -]+/gu, "-")
        .replace(/^\.+/, "")
        .slice(0, 60);
      link.download = (base || "Workspace") + ".unravel";
      const url = URL.createObjectURL(
        new Blob([json], { type: "application/json" }),
      );
      try {
        link.href = url;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      engine.graph.markClean();
      close(true);
    } catch (problem) {
      setError(
        problem instanceof RangeError
          ? "The workspace exceeds the 16 MiB file limit."
          : "Unable to create a valid workspace file. Your graph is unchanged.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className={ui.dialog}
      aria-labelledby="save-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close(false);
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 id="save-title">Save workspace</h2>
        <label className={ui.file}>
          Workspace name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <p>
          This unencrypted file includes the configuration, layout and full
          records, including fields hidden on cards. Session credentials and
          undo history stay out of the file.
        </p>
        <p className={ui.note}>
          Opening a workspace currently shows a summary only.
        </p>
        {error && (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        )}
        <div className={ui.actions}>
          <button type="button" onClick={() => close(false)}>
            Cancel
          </button>
          <button
            type="submit"
            className={ui.primary}
            disabled={busy || !name.trim()}
          >
            Download .unravel
          </button>
        </div>
      </form>
    </dialog>
  );
}
