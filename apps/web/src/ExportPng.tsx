import { useEffect, useRef, useState, type RefObject } from "react";
import type { Unravel } from "@unravel/engine";
import { downloadName } from "./download";
import ui from "./Configuration.module.css";

type Preview = { url: string; width: number; height: number; scale: number };

export function ExportPng({
  graph,
  name,
  empty,
  onClose,
}: {
  graph: RefObject<Unravel | null>;
  name: string;
  empty: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [density, setDensity] = useState<1 | 2>(2);
  const [preview, setPreview] = useState<Preview>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    const engine = graph.current;
    if (!engine || empty) return;
    let active = true,
      url: string | undefined;
    setFailed(false);
    setPreview(undefined);
    void engine
      .exportPng(density)
      .then(({ blob, width, height, scale }) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPreview({ url, width, height, scale });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      // A download can still be reading the object URL when the dialog closes.
      if (url) {
        const old = url;
        setTimeout(() => URL.revokeObjectURL(old), 10000);
      }
    };
  }, [graph, density, empty]);
  function close() {
    ref.current?.close();
    onClose();
  }
  return (
    <dialog
      ref={ref}
      className={ui.dialog}
      aria-labelledby="png-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <h2 id="png-title">Export PNG</h2>
      {empty ? (
        <p>Add a record to the graph before exporting.</p>
      ) : (
        <>
          <p>
            The image includes the entire graph, even cards outside your current
            view.
          </p>
          {preview ? (
            <img
              className={ui.preview}
              src={preview.url}
              alt="Full graph preview"
            />
          ) : failed ? (
            <p className={ui.error} role="alert">
              Couldn’t create the PNG. Try a smaller image or fewer records.
            </p>
          ) : (
            <p role="status">Rendering graph…</p>
          )}
          <div className={ui.resolution}>
            <label>
              Resolution{" "}
              <select
                value={density}
                onChange={(event) =>
                  setDensity(event.target.value === "1" ? 1 : 2)
                }
              >
                <option value="1">1×</option>
                <option value="2">2×</option>
              </select>
            </label>
            <span aria-live="polite">
              {preview && preview.width + " × " + preview.height + " px"}
            </span>
          </div>
          {preview && preview.scale < density && (
            <p className={ui.note}>Scaled down to fit the image size limit.</p>
          )}
        </>
      )}
      <div className={ui.actions}>
        <button onClick={close}>{empty ? "Close" : "Cancel"}</button>
        {preview && (
          <a
            href={preview.url}
            className={ui.primary}
            download={downloadName(name, "png")}
            onClick={close}
          >
            Download PNG
          </a>
        )}
      </div>
    </dialog>
  );
}
