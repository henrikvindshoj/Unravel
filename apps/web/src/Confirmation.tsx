import { useEffect, useRef, type ReactNode } from "react";
import ui from "./Configuration.module.css";

export function Confirmation({
  title,
  confirm,
  onCancel,
  onConfirm,
  children,
}: {
  title: string;
  confirm: string;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function cancel() {
    ref.current?.close();
    onCancel();
  }
  return (
    <dialog
      ref={ref}
      className={ui.dialog}
      aria-label={title}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <h2>{title}</h2>
      {children}
      <div className={ui.actions}>
        <button onClick={cancel}>Keep editing</button>
        <button className={ui.primary} onClick={onConfirm}>
          {confirm}
        </button>
      </div>
    </dialog>
  );
}
