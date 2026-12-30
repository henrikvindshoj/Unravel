import {
  Unravel,
  describeCard,
  type UIAdapters,
  type Theme,
  type CardConfig,
} from "@unravel/engine";
import "./embedded.css";

function element<T extends keyof HTMLElementTagNameMap>(tag: T, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
const person: CardConfig = {
  label: "Customer",
  title: "{{name}}",
  subtitle: "{{city}}",
  color: "#87b6ff",
  icon: "UserRound",
  properties: [],
};
const account: CardConfig = {
  label: "Account",
  title: "{{name}}",
  subtitle: "{{currency}}",
  color: "#b59df0",
  icon: "Landmark",
  properties: [],
};
const cards = { person, account };

async function mountGraph(
  parent: HTMLElement,
  theme: Theme,
  title: string,
  name: string,
  city: string,
  product: string,
) {
  const panel = element("section");
  panel.setAttribute("aria-label", title);
  const heading = element("h2", title);
  const form = element("form");
  const input = element("input");
  input.type = "search";
  input.placeholder = "Name or account";
  input.setAttribute("aria-label", "Find a record");
  const find = element("button", "Find");
  form.append(input, find);
  const container = element("div");
  container.tabIndex = 0;
  container.className = "graph";
  container.setAttribute("aria-label", title + " canvas");
  const toolbar = element("header");
  const undo = element("button", "Undo");
  undo.disabled = true;
  const mode = element("select");
  mode.setAttribute("aria-label", "Details adapter");
  mode.append(new Option("Summary", "summary"), new Option("JSON", "json"));
  toolbar.append(heading, mode, undo);
  const result = element(
    "output",
    "Click a card or a connection to inspect it.",
  );
  panel.append(toolbar, form, container, result);
  parent.append(panel);

  const summary: UIAdapters["details"] = ({ target }) => {
    result.textContent =
      "from" in target
        ? target.label + " · " + target.key.id
        : target.title + " · " + target.subtitle;
  };
  const json: UIAdapters["details"] = ({ engine, target }) => {
    const item =
      "from" in target
        ? engine.graph.getRelationship(target)
        : engine.graph.getEntity(target.key);
    result.textContent = JSON.stringify(item?.record, null, 2);
  };
  const engine = new Unravel({
    container,
    theme,
    navigation: {},
    display: {
      cards,
      relationships: {
        owns: { label: "Owns", directed: true, color: "#41aa91" },
      },
    },
    adapters: {
      search: ({ engine, query }) => {
        if (!query.trim()) {
          input.focus();
          return;
        }
        const match = engine.graph
          .snapshot()
          .entities.find((e) =>
            String(e.record.name)
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
          );
        if (!match) {
          result.textContent = "No matching record";
          return;
        }
        engine.graph.select([match.key]);
        engine.ui.details(
          describeCard(match, cards[match.key.type as keyof typeof cards]),
          "search",
        );
      },
      details: summary,
      contextMenu: ({ engine, card, signal }) => {
        const remove = element("button", "Remove " + card.title);
        remove.addEventListener(
          "click",
          () => {
            engine.graph.removeEntity(card.key);
            result.textContent = card.title + " removed";
            container.focus();
          },
          { signal },
        );
        result.replaceChildren(remove);
        remove.focus();
      },
    },
  });
  const from = { type: "person", id: "01" },
    to = { type: "account", id: "02" };
  engine.graph.upsertEntity({ key: from, record: { name, city } });
  engine.graph.upsertEntity({
    key: to,
    record: { name: product, currency: "DKK" },
  });
  engine.graph.upsertRelationship({
    key: { type: "owns", id: "03" },
    from,
    to,
    record: { owner: name, account: product },
  });
  engine.graph.markClean();
  engine.on("historyChanged", () => {
    undo.disabled = !engine.graph.dirty;
  });
  await engine.initialize();
  const resize = new ResizeObserver(() => engine.fitToScreen(false));
  resize.observe(container);
  form.onsubmit = (e) => {
    e.preventDefault();
    engine.ui.search(input.value);
  };
  mode.onchange = () => {
    engine.ui.replace("details", mode.value === "json" ? json : summary);
    result.textContent =
      "Select a record to see " + mode.selectedOptions[0]!.text + ".";
  };
  undo.onclick = () => {
    engine.undo();
    result.textContent = "Restored";
    engine.fitToScreen(false);
  };
  return () => {
    resize.disconnect();
    engine.dispose();
    panel.remove();
  };
}

export async function mountExamples(root: HTMLElement) {
  const theme =
    new URLSearchParams(location.search).get("theme") === "light"
      ? "light"
      : "dark";
  document.body.dataset.theme = theme;
  document.title = "Embedded graphs · Unravel";
  const back = element("a", "← Unravel");
  back.href = "./";
  const switcher = element(
    "a",
    theme === "light" ? "Dark theme" : "Light theme",
  );
  switcher.href = "?adapters&theme=" + (theme === "light" ? "dark" : "light");
  const nav = element("nav");
  nav.append(back, switcher);
  const main = element("main");
  root.append(
    nav,
    element("h1", "Two independent graphs"),
    element(
      "p",
      "Search each graph, right-click a card to remove it, or switch between summary and JSON details.",
    ),
    main,
  );
  const dispose = await Promise.all([
    mountGraph(main, theme, "Household", "Henrik Larsen", "Aarhus", "Everyday"),
    mountGraph(main, theme, "Business", "Alice Holm", "Odense", "Operations"),
  ]);
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) dispose.forEach((cleanup) => cleanup());
  });
}
