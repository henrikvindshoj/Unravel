import { useEffect, useRef, useState } from "react";
import css from "./App.module.css";

export function Workspace({
  onHome,
  onOpen,
  onExport,
  onRefresh,
  onSave,
  onLoad,
  onSearch,
  onFit,
}: {
  onHome: () => void;
  onOpen: () => void;
  onExport: () => void;
  onRefresh: () => void;
  onSave: () => void;
  onLoad: () => void;
  onSearch: () => void;
  onFit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector("button")?.focus();
    function outside(e: PointerEvent) {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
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
          setOpen(true);
          return;
        }
        const items = Array.from(
          menu.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'),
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
        onClick={() => setOpen(!open)}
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
      <span>Banking preview</span>
      {open && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className={css.menu}
          role="menu"
          aria-label="Workspace actions"
          ref={menu}
        >
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onSearch();
            }}
          >
            Search records
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onSave();
            }}
          >
            Save workspace
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onOpen();
            }}
          >
            Open workspace
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onRefresh();
            }}
          >
            Refresh graph
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onExport();
            }}
          >
            Export PNG
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onLoad();
            }}
          >
            Load configuration
          </button>
          <button
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              dismiss();
              onFit();
            }}
          >
            Fit to screen
          </button>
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
  );
}
