import {
  Fragment,
  useMemo,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  connectedGroups,
  describeCard,
  type CardDescription,
  type Configuration,
  type Entity,
  type GraphKey,
  type Inspection,
  type RefreshTarget,
  type TextField,
  type Unravel,
} from "@unravel/engine";
import { ConnectedExpansion } from "./ConnectedExpansion";
import { ConnectionPicker } from "./ConnectionPicker";
import css from "./App.module.css";

export type { Inspection };
type Field = Pick<TextField, "label" | "value" | "details">;

function Copy({
  label,
  value,
  json = false,
}: {
  label: string;
  value: string;
  json?: boolean;
}) {
  const [state, show] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => show("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      show("copied");
    } catch {
      show("failed");
    }
  }
  return (
    <>
      <button
        type="button"
        className={css.copy}
        aria-label={"Copy " + label}
        title={"Copy " + label}
        onClick={() => void copy()}
      >
        <svg
          aria-hidden="true"
          width="15"
          height="15"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {state === "copied" ? (
            <path d="m3 10 5 5L17 5" />
          ) : (
            <>
              <rect x="7" y="7" width="11" height="11" rx="2" />
              <path d="M13 4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2" />
            </>
          )}
        </svg>
        {json && "Copy JSON"}
      </button>
      <span
        className={state === "failed" ? css.copyError : css.srOnly}
        aria-live="polite"
      >
        {state === "copied"
          ? label + " copied"
          : state === "failed"
            ? "Copy unavailable. Select the text to copy it manually."
            : ""}
      </span>
    </>
  );
}
export function DetailFields({ fields }: { fields: readonly Field[] }) {
  return fields
    .filter((f) => f.details)
    .map((field, index) => (
      <div key={JSON.stringify([index, field.label])}>
        <dt>{field.label}</dt>
        <dd>
          <span>{field.value || "—"}</span>
          {field.value && <Copy label={field.label} value={field.value} />}
        </dd>
      </div>
    ));
}

function Data({
  fields,
  record,
}: {
  fields: readonly Field[];
  record: Entity["record"];
}) {
  const [raw, toggle] = useState(false);
  const json = JSON.stringify(record, null, 2);
  return (
    <>
      <div className={css.inspectorTools}>
        <button aria-pressed={raw} onClick={() => toggle(!raw)}>
          {raw ? "Show fields" : "Raw JSON"}
        </button>
        <Copy label="JSON" value={json} json />
      </div>
      {raw ? (
        <pre tabIndex={0} aria-label="Raw JSON">
          {json}
        </pre>
      ) : (
        <dl>
          <DetailFields fields={fields} />
        </dl>
      )}
    </>
  );
}

type Props = {
  onRefresh: (target: RefreshTarget) => void;
  graph: RefObject<Unravel | null>;
  config: Configuration;
  selected: Inspection;
  close: () => void;
  dismiss: () => void;
  focus?: boolean;
  supplemental?: readonly string[];
};
export function Inspector(props: Props) {
  const { selected, config, graph, close, dismiss, focus } = props;
  const panel = useRef<HTMLElement>(null);
  const link = "from" in selected;
  const engine = graph.current!;
  useEffect(() => {
    if (focus) panel.current?.querySelector("button")?.focus();
  }, [selected, focus]);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!panel.current?.contains(e.target as Node)) close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented) dismiss();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [close, dismiss]);
  function endpoint(key: GraphKey) {
    const entity = engine.graph.getEntity(key);
    const title =
      entity && describeCard(entity, config.entities[key.type]!).title;
    return title && title !== key.id ? title + " · " + key.id : key.id;
  }
  const relationship = link
    ? engine.graph.getRelationship(selected)
    : undefined;
  const identity = JSON.stringify(
    link ? [selected.key, selected.from, selected.to] : [selected.key],
  );
  return (
    <aside
      key={identity}
      className={css.details + " " + css.inspector}
      ref={panel}
      aria-label={link ? "Connection details" : "Record details"}
    >
      <button aria-label="Close details" onClick={dismiss}>
        ×
      </button>
      {link ? (
        <>
          <small>
            {selected.key.type} · {selected.key.id}
          </small>
          <h2>{selected.label}</h2>
          {relationship && (
            <Data
              record={relationship.record}
              fields={[
                {
                  details: true,
                  label: selected.directed ? "From" : "Source",
                  value: endpoint(selected.from),
                },
                {
                  details: true,
                  label: selected.directed ? "To" : "Related",
                  value: endpoint(selected.to),
                },
                ...selected.fields,
              ]}
            />
          )}
        </>
      ) : (
        <RecordInspector {...props} card={selected} />
      )}
      {((link && config.relationships[selected.key.type]?.refresh) ||
        (!link &&
          config.entities[selected.key.type]?.refresh &&
          engine.graph.getEntity(selected.key))) && (
        <button
          className={css.loadDetails}
          onClick={() => props.onRefresh(link ? selected : selected.key)}
        >
          Refresh record
        </button>
      )}
    </aside>
  );
}

function RecordInspector({
  graph,
  config,
  card,
  supplemental = [],
}: Props & { card: CardDescription & { source?: Entity } }) {
  const { id, type } = card.key;
  const definition = config.entities[type]!;
  const policy = definition.details?.policy ?? "inspect";
  const stored = graph.current!.graph.getEntity(card.key);
  const present = !!stored;
  const engine = graph.current!;
  const [revision, update] = useState(0);
  useEffect(
    () => engine.on("historyChanged", () => update((v) => v + 1)),
    [engine],
  );
  const groups = useMemo(
    () => connectedGroups(engine, config, { type, id }),
    [engine, config, type, id, revision],
  );
  const entity = stored ?? card.source;
  const [detail, setDetail] = useState<Entity>();
  const [state, setState] = useState<"idle" | "loading" | "failed" | "ready">(
    "idle",
  );
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!entity || !definition.details) return;
    if (!attempt && policy === "add") {
      if (
        present &&
        supplemental.some(
          (field) =>
            definition.properties.some((p) => p.field === field) &&
            entity.record[field] === undefined,
        )
      )
        setState("failed");
      return;
    }
    if (!attempt && policy === "manual") return;
    const engine = graph.current!;
    const controller = new AbortController();
    const { signal } = controller;
    setState("loading");
    void engine
      .loadEntityDetails(config, entity, attempt ? "manual" : "inspect", {
        signal,
        ...(present ? { parent: entity.key } : {}),
      })
      .then((result) => {
        if (signal.aborted || graph.current !== engine) return;
        setDetail(result);
        setState("ready");
      })
      .catch(() => {
        if (!signal.aborted) setState("failed");
      });
    return () => controller.abort();
  }, [graph, config, id, type, policy, present, attempt]);
  const current = detail ?? entity;
  if (!current) return null;
  const model = describeCard(current, definition);
  const fields = model.fields.filter(
    (f) => f.value !== "" || !supplemental.includes(f.field),
  );
  return (
    <>
      <small>
        {model.label} · {model.subtitle || id}
      </small>
      <h2>{model.title}</h2>
      <Data record={current.record} fields={fields} />
      {state === "failed" && (
        <p role="alert">
          Couldn’t load details. Existing values are still shown.
        </p>
      )}
      {definition.details &&
        (state === "failed" ||
          state === "loading" ||
          (policy === "manual" && state === "idle")) && (
          <button
            className={css.loadDetails}
            disabled={state === "loading"}
            onClick={() => retry(attempt + 1)}
          >
            {state === "loading"
              ? "Loading details…"
              : state === "failed"
                ? "Retry details"
                : "Load details"}
          </button>
        )}
      {!present ? (
        <p>Outside this view</p>
      ) : (
        definition.actions &&
        Object.keys(definition.actions).length > 0 && (
          <div className={css.actions}>
            <small>Explore connections</small>
            {Object.entries(definition.actions).map(([name, action]) => (
              <Fragment key={name}>
                <ConnectionPicker
                  config={config}
                  engine={graph.current!}
                  session={graph.current!.expansion(config, card.key, name)}
                  label={action.label ?? name}
                />
                {[...(groups.get(name) ?? [])].map(([targetType, targets]) => (
                  <ConnectedExpansion
                    key={JSON.stringify([
                      type,
                      id,
                      targetType,
                      targets.map((e) => e.key.id),
                    ])}
                    engine={engine}
                    config={config}
                    group={action.label ?? name}
                    targets={targets}
                    type={targetType}
                  />
                ))}
              </Fragment>
            ))}
          </div>
        )
      )}
    </>
  );
}
