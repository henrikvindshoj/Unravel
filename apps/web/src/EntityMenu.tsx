import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  describeCard,
  type Configuration,
  type Unravel,
  type GraphKey,
  type CardDescription,
} from "@unravel/engine";
import { BulkExpansion } from "./BulkExpansion";
import { Expansion } from "./Expansion";
import css from "./App.module.css";

type Action = Configuration["search"][number] & { name: string; label: string };
type Target = {
  x: number;
  y: number;
  keys: GraphKey[];
  pinned: number;
  card: CardDescription;
};
type Item = {
  label: string;
  run: () => void;
  choose?: boolean;
  divider?: boolean;
  danger?: boolean;
};
type Props = {
  graph: RefObject<Unravel | null>;
  host: RefObject<HTMLDivElement | null>;
  config: Configuration;
  onOpen: () => void;
  onInspect?: (card: CardDescription) => void;
};

export function commonActions(
  config: Configuration,
  keys: readonly GraphKey[],
): Action[] {
  const type = keys[0]?.type;
  if (!type || keys.some((k) => k.type !== type)) return [];
  return Object.entries(config.entities[type]?.actions ?? {}).map(
    ([name, action]) => ({ ...action, name, label: action.label ?? name }),
  );
}

export function EntityMenu({ graph, host, config, onOpen, onInspect }: Props) {
  const [target, show] = useState<Target>();
  const [choice, choose] = useState<Action>();
  const [panel, display] = useState<{
    card: CardDescription;
    action?: Action;
    group?: CardDescription[];
  }>();
  const menu = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLElement>(null);
  function dismiss() {
    show(undefined);
    choose(undefined);
    display(undefined);
  }
  function close() {
    dismiss();
    host.current?.focus({ preventScroll: true });
  }
  function cardFor(key: GraphKey) {
    const entity = graph.current?.graph.getEntity(key);
    if (entity) return describeCard(entity, config.entities[key.type]!);
  }
  useEffect(() => {
    const node = host.current!;
    function open(card: CardDescription, x: number, y: number) {
      const engine = graph.current!;
      if (!engine.graph.getEntity(card.key)) return;
      const keys = engine.graph.selection();
      if (!keys.some((k) => k.type === card.key.type && k.id === card.key.id))
        engine.graph.select([card.key]);
      onOpen();
      choose(undefined);
      display(undefined);
      show({
        card,
        x,
        y,
        keys: engine.graph.selection(),
        pinned: engine.selectedCards.filter((c) => c.pinned).length,
      });
    }
    function context(e: MouseEvent) {
      const rect = node.getBoundingClientRect();
      const card = graph.current?.cardAt({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      if (!card) return;
      e.preventDefault();
      node.title = "";
      open(card, e.clientX, e.clientY);
    }
    function keyboard(e: KeyboardEvent) {
      if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
      const engine = graph.current;
      const last = engine?.selectedCards.at(-1);
      if (!engine || !last) return;
      const card = cardFor(last.key);
      if (!card) return;
      e.preventDefault();
      const point = engine.worldToScreen(last);
      const rect = node.getBoundingClientRect();
      open(card, point.x + rect.left, point.y + rect.top);
    }
    node.addEventListener("contextmenu", context);
    node.addEventListener("keydown", keyboard);
    return () => {
      node.removeEventListener("contextmenu", context);
      node.removeEventListener("keydown", keyboard);
    };
  }, [host, graph, config, onOpen]);

  useLayoutEffect(() => {
    if (!target) return;
    const node = menu.current!;
    const { x, y } = target;
    function place() {
      const { width, height } = node.getBoundingClientRect();
      node.style.left =
        Math.max(8, Math.min(x, window.innerWidth - width - 8)) + "px";
      node.style.top =
        Math.max(8, Math.min(y, window.innerHeight - height - 8)) + "px";
    }
    place();
    node.scrollTop = 0;
    node.querySelector("button")?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [target, choice]);

  useEffect(() => {
    if (!target && !panel) return;
    details.current?.querySelector("button")?.focus({ preventScroll: true });
    function outside(e: PointerEvent) {
      if (
        !menu.current?.contains(e.target as Node) &&
        !details.current?.contains(e.target as Node)
      )
        dismiss();
    }
    document.addEventListener("pointerdown", outside, true);
    const engine = graph.current!;
    const off = engine.on("historyChanged", () => {
      if (
        target ||
        (panel &&
          (panel.group ?? [panel.card]).some(
            (c) => !engine.graph.getEntity(c.key),
          ))
      )
        dismiss();
    });
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      off();
    };
  }, [target, panel, graph]);

  if (panel)
    return (
      <aside
        className={css.details}
        ref={details}
        aria-label={panel.action ? "Connection action" : "Record details"}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
      >
        <button onClick={close} aria-label="Close details">
          ×
        </button>
        {panel.group && panel.action ? (
          <BulkExpansion
            engine={graph.current!}
            config={config}
            cards={panel.group}
            name={panel.action.name}
            label={panel.action.label}
            close={close}
          />
        ) : (
          <>
            <small>
              {panel.card.label} · {panel.card.key.id}
            </small>
            <h2>{panel.card.title}</h2>
            {panel.action ? (
              <Expansion
                graph={graph}
                source={panel.card.key}
                config={config}
                name={panel.action.name}
                label={panel.action.label}
                start
              />
            ) : (
              <dl>
                {panel.card.fields
                  .filter((field) => field.details)
                  .map((field, i) => (
                    <div key={i}>
                      <dt>{field.label}</dt>
                      <dd>{field.value || "—"}</dd>
                    </div>
                  ))}
              </dl>
            )}
          </>
        )}
      </aside>
    );
  if (!target) return null;
  const { keys, pinned, card } = target;
  const multiple = keys.length > 1;
  const actions = commonActions(config, keys);
  const engine = graph.current!;
  function execute(action: Action, source: CardDescription) {
    show(undefined);
    choose(undefined);
    display({ card: source, action });
  }
  const items: Item[] = [];
  function standard(
    label: string,
    command: () => void,
    divider = false,
    danger = false,
  ) {
    items.push({
      label,
      run: () => {
        close();
        command();
      },
      divider,
      danger,
    });
  }
  if (choice) {
    items.push({ label: "← Back", run: () => choose(undefined) });
    items.push({
      label: "Run for all (" + keys.length + ")",
      run: () => {
        const group = keys.map(cardFor).filter((c) => c !== undefined);
        if (group.length !== keys.length) return close();
        show(undefined);
        choose(undefined);
        display({ card, group, action: choice });
      },
    });
    for (const key of keys) {
      const source = cardFor(key);
      if (source)
        items.push({
          label: source.title + " · " + key.id,
          run: () => execute(choice, source),
        });
    }
  } else {
    if (!multiple)
      standard("Inspect details", () =>
        onInspect ? onInspect(card) : display({ card }),
      );
    for (const action of actions) {
      const page = multiple
        ? undefined
        : engine.expansion(config, card.key, action.name).progress;
      items.push({
        label:
          (page ? (page.hasMore ? "Load more · " : "Reload · ") : "") +
          action.label,
        choose: multiple,
        run: () => (multiple ? choose(action) : execute(action, card)),
      });
    }
    if (pinned < keys.length)
      standard("Pin selection", () => engine.pinSelected(), true);
    if (pinned)
      standard(
        "Unpin selection",
        () => engine.unpinSelected(),
        pinned === keys.length,
      );
    standard("Clear selection", () => engine.graph.select([]));
    standard(
      "Remove from canvas",
      () => engine.graph.removeSelected(),
      false,
      true,
    );
  }
  return (
    <div
      ref={menu}
      className={css.entityMenu}
      role="menu"
      aria-label="Entity actions"
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) dismiss();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
        const index = buttons.indexOf(e.target as HTMLButtonElement);
        if (e.key === "Tab") {
          close();
          return;
        }
        if (e.key === "Escape" || e.key === "ArrowLeft") {
          e.preventDefault();
          if (choice) choose(undefined);
          else close();
          return;
        }
        if (e.key === "ArrowRight" && items[index]?.choose) {
          e.preventDefault();
          items[index].run();
          return;
        }
        if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const next =
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                buttons.length;
        buttons[next]?.focus();
      }}
    >
      <div className={css.menuHeading}>
        <strong>
          {choice
            ? choice.label
            : multiple
              ? keys.length + " selected"
              : card.title}
        </strong>
        <small>
          {choice
            ? "Run for all or choose one record"
            : multiple
              ? keys.every((k) => k.type === card.key.type)
                ? card.label + (actions.length ? " · Shared actions" : "")
                : "Mixed types"
              : card.label + " · " + card.key.id}
        </small>
      </div>
      {items.map((item, index) => (
        <button
          type="button"
          key={index}
          role="menuitem"
          tabIndex={-1}
          data-danger={item.danger}
          data-divider={item.divider}
          onClick={item.run}
        >
          {item.label}
          {item.choose && <span aria-hidden="true">›</span>}
        </button>
      ))}
    </div>
  );
}
