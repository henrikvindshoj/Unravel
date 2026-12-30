import type { Unravel } from "../index.js";
import { describeCard } from "./card.js";
import type { CardOptions } from "./scene.js";

// Bind only this engine's canvas and focusable host. Drag suppression runs first.
export function bindPresentation(
  engine: Unravel,
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  display: CardOptions | undefined,
  signal: AbortSignal,
) {
  function point(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  canvas.addEventListener(
    "click",
    (e) => {
      if (e.defaultPrevented || e.shiftKey) return;
      const at = point(e);
      const target = engine.cardAt(at) ?? engine.relationshipAt(at);
      if (target) engine.ui.details(target);
    },
    { signal },
  );
  canvas.addEventListener(
    "contextmenu",
    (e) => {
      const card = engine.cardAt(point(e));
      if (card && engine.ui.contextMenu(card, { x: e.clientX, y: e.clientY })) {
        host.title = "";
        e.preventDefault();
      }
    },
    { signal },
  );
  host.addEventListener(
    "keydown",
    (e) => {
      if (
        e.defaultPrevented ||
        e.target !== host ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.key === "/") {
        if (engine.ui.search()) e.preventDefault();
        return;
      }
      if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
      const last = engine.selectedCards.at(-1);
      if (!last) return;
      const entity = engine.graph.getEntity(last.key);
      const config = display?.cards[last.key.type];
      if (!entity || !config) return;
      const at = engine.worldToScreen(last);
      const rect = canvas.getBoundingClientRect();
      if (
        engine.ui.contextMenu(describeCard(entity, config), {
          x: rect.left + at.x,
          y: rect.top + at.y,
        })
      )
        e.preventDefault();
    },
    { signal },
  );
}
