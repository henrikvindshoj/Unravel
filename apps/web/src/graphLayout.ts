import type { Configuration, Unravel } from "@unravel/engine";

export function graphPhysics(layout?: Configuration["layout"]) {
  return {
    seed: 42,
    spacing: layout?.spacing ?? 88,
    connectionSpacing: layout?.connectionSpacing ?? 14,
  };
}

// Register after seeding the demo so the authored opening camera survives.
// A single graph transaction can add just a link, or replace several cards.
export function fitAdditions(engine: Unravel, onExpand?: () => void) {
  engine.on("graphChanged", ({ added, replayed }) => {
    if (!added.length || replayed) return;
    onExpand?.();
    engine.fitToScreen();
  });
}

// Both the inspector and the context-menu expansion panel share this space.
// Watch the actual panel lifetime, including dismissals outside the host component.
export function inspectorSpace(host: HTMLElement, base: number) {
  const root = host.parentElement!;
  let reserved = false;
  return {
    right() {
      const panel = root.querySelector("aside");
      reserved = !!panel && host.clientWidth >= 1000;
      return reserved && panel
        ? panel.getBoundingClientRect().width + 40
        : base;
    },
    watch(engine: Unravel) {
      const observer = new MutationObserver(() => {
        if (reserved && !root.querySelector("aside")) {
          reserved = false;
          engine.fitToScreen();
        }
      });
      observer.observe(root, { childList: true });
      return () => observer.disconnect();
    },
  };
}
