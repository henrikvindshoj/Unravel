import { useMemo, useState } from "react";
import {
  connectedPreview,
  describeCard,
  type Configuration,
  type Entity,
  type Unravel,
} from "@unravel/engine";
import { ConnectionPicker } from "./ConnectionPicker";
import css from "./App.module.css";

function toggle(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value];
}

export function ConnectedExpansion({
  engine,
  config,
  group,
  targets,
  type,
}: {
  engine: Unravel;
  config: Configuration;
  group: string;
  targets: Entity[];
  type: string;
}) {
  const definition = config.entities[type]!;
  const actions = Object.entries(definition.actions!);
  const [open, setOpen] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>(() =>
    actions.length === 1 ? [actions[0]![0]] : [],
  );
  const parents = useMemo(
    () => targets.map((e) => e.key).filter((key) => !excluded.includes(key.id)),
    [targets, excluded],
  );
  const session = useMemo(
    () => ({ preview: () => connectedPreview(engine, config, parents, names) }),
    [engine, config, parents, names],
  );
  return (
    <div className={css.connected}>
      <button
        className={css.follow}
        aria-expanded={open}
        aria-label={"Expand from " + group + " (" + targets.length + ")"}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">↳</span> {definition.label} · {targets.length}{" "}
        on canvas <span>{open ? "Hide" : "Expand"}</span>
      </button>
      {open && (
        <div
          className={css.choices}
          role="group"
          aria-label={"Expand from " + group + " · " + definition.label}
        >
          <label className={css.selectAll}>
            <input
              type="checkbox"
              checked={!excluded.length}
              ref={(el) => {
                if (el)
                  el.indeterminate = !!excluded.length && !!parents.length;
              }}
              onChange={() =>
                setExcluded(excluded.length ? [] : targets.map((e) => e.key.id))
              }
            />
            All on canvas{" "}
            <span>
              {parents.length} of {targets.length}
            </span>
          </label>
          <div className={css.choiceList}>
            {targets.map((entity) => (
              <label key={entity.key.id} className={css.choice}>
                <input
                  type="checkbox"
                  checked={!excluded.includes(entity.key.id)}
                  onChange={() => setExcluded(toggle(excluded, entity.key.id))}
                />
                {entity.key.id} · {describeCard(entity, definition).title}
              </label>
            ))}
          </div>
          <small>Connections to add</small>
          {actions.map(([name, action]) => (
            <label className={css.choice} key={name}>
              <input
                type="checkbox"
                checked={names.includes(name)}
                onChange={() => setNames(toggle(names, name))}
              />
              {action.label ?? name}
            </label>
          ))}
          <ConnectionPicker
            key={JSON.stringify([excluded, names])}
            engine={engine}
            config={config}
            session={session}
            label="Preview connections"
            combined
            disabled={!parents.length || !names.length}
          />
        </div>
      )}
    </div>
  );
}
