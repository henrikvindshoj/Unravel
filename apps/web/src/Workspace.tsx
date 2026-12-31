import { useEffect, useRef, useState } from "react";
import { Confirmation } from "./Confirmation";
import css from "./App.module.css";

export function Workspace({
  label,
  empty,
  dirty,
  onClear,
  onStep,
  onHome,
  onOpen,
  onExport,
  onRefresh,
  onSave,
  onLoad,
  onSearch,
  onFit,
}: {
  label: string;
  empty: boolean;
  dirty: boolean;
  onClear: () => void;
  onStep: (action: "undo" | "redo") => void;
  onHome: () => void;
  onOpen: () => void;
  onExport: () => void;
  onRefresh: () => void;
  onSave: () => void;
  onLoad: () => void;
  onSearch: () => void;
  onFit: () => void;
}) {
  const [clearing, setClearing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const startAtEnd = useRef(false);
  const menu = useRef<HTMLDivElement>(null);
  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    const items = menu.current?.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not(:disabled)',
    );
    if (items) items[startAtEnd.current ? items.length - 1 : 0]?.focus();
    function outside(e: PointerEvent) {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const actions = [
    { label: "Search records", run: onSearch },
    { label: "Open workspace", run: onOpen, key: "o" },
    { label: "Save workspace", run: onSave, key: "s" },
    {
      label: "Export PNG",
      run: onExport,
      key: "e",
      shift: true,
      disabled: empty,
    },
    { label: "Refresh graph", run: onRefresh, disabled: empty },
    { label: "Load configuration", run: onLoad },
    {
      label: "Clear canvas",
      run: () => {
        setFailed(false);
        setClearing(true);
      },
      disabled: empty,
    },
    { label: "Fit to screen", run: onFit, disabled: empty },
  ];
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        !(e.metaKey || e.ctrlKey) ||
        document.querySelector("dialog[open]")
      )
        return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        if (
          e.target instanceof HTMLElement &&
          (e.target.isContentEditable ||
            e.target.matches("input,textarea,select"))
        )
          return;
        e.preventDefault();
        if (open) dismiss();
        onStep(e.shiftKey ? "redo" : "undo");
        return;
      }
      const action = actions.find(
        (a) => a.key === key && !!a.shift === e.shiftKey,
      );
      if (!action) return;
      e.preventDefault();
      if (e.repeat || action.disabled) return;
      if (open) dismiss();
      action.run();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <>
      <div
        ref={host}
        className={css.workspace}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            dismiss();
            return;
          }
          if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          if (!open) {
            startAtEnd.current = e.key === "ArrowUp" || e.key === "End";
            setOpen(true);
            return;
          }
          const items = Array.from(
            menu.current!.querySelectorAll<HTMLElement>(
              '[role="menuitem"]:not(:disabled)',
            ),
          );
          const current = items.indexOf(e.target as HTMLElement);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? items.length - 1
                : (current + (e.key === "ArrowUp" ? -1 : 1) + items.length) %
                  items.length;
          items[next]?.focus();
        }}
      >
        <button
          ref={trigger}
          className={css.brand}
          aria-label="Unravel workspace menu"
          aria-haspopup="menu"
          aria-expanded={open}
          onMouseDown={(e) => {
            if (open) e.preventDefault();
          }}
          onClick={() => {
            startAtEnd.current = false;
            setOpen(!open);
          }}
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 32 32"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 23C17 23 14 4 22 4S30 25 17 25 5 7 12 7 16 18 30 18" />
          </svg>
          Unravel{" "}
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            <path d="M3 6l5 5 5-5" />
          </svg>
        </button>
        <span title={label}>{label}</span>
        {open && (
          <div
            onMouseDown={(e) => e.preventDefault()}
            className={css.menu}
            role="menu"
            aria-label="Workspace actions"
            ref={menu}
          >
            <div className={css.menuTitle}>
              {dirty ? "Unsaved changes" : "Workspace"}
            </div>
            {actions.map((action) => {
              const key = action.key?.toUpperCase();
              const chord = key && (action.shift ? "Shift+" : "") + key;
              return (
                <button
                  role="menuitem"
                  key={action.label}
                  tabIndex={-1}
                  disabled={action.disabled}
                  aria-keyshortcuts={
                    chord && "Control+" + chord + " Meta+" + chord
                  }
                  onClick={() => {
                    dismiss();
                    action.run();
                  }}
                >
                  {action.label}
                  {chord && (
                    <kbd aria-hidden="true">
                      {mac
                        ? (action.shift ? "⇧⌘" : "⌘") + key
                        : "Ctrl+" + chord}
                    </kbd>
                  )}
                </button>
              );
            })}
            <a
              href="./"
              role="menuitem"
              tabIndex={-1}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                dismiss();
                onHome();
              }}
            >
              Back to home
            </a>
          </div>
        )}
      </div>
      {clearing && (
        <Confirmation
          title="Clear canvas?"
          confirm="Clear canvas"
          onCancel={() => setClearing(false)}
          onConfirm={() => {
            try {
              onClear();
              setClearing(false);
            } catch {
              setFailed(true);
            }
          }}
        >
          <p>
            Remove all cards and connections from this canvas? Your
            configuration and API sessions will stay available. Undo restores
            the graph in one step.
          </p>
          {failed && (
            <p role="alert">
              The graph is too large to undo this action. Nothing was cleared.
            </p>
          )}
        </Confirmation>
      )}
    </>
  );
}
