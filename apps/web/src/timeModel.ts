import {
  describeCard,
  resolvePath,
  type Configuration,
  type Entity,
  type GraphKey,
  type Relationship,
  type Point,
} from "@unravel/engine";
export const idOf = ({ type, id }: GraphKey) => JSON.stringify([type, id]);
export const stamp = (t: number) =>
  new Date(t).toISOString().slice(0, 19).replace("T", " ");
export function parseInstant(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(
      v,
    )
  )
    return;
  const t = Date.parse(v),
    day = v.slice(0, 10);
  if (Number.isFinite(t) && new Date(day).toISOString().startsWith(day))
    return t;
}
export function timeModel(
  snapshot: {
    entities: readonly Entity[];
    relationships: readonly Relationship[];
  },
  positions: readonly (Point & { key: GraphKey })[],
  config: Configuration,
  field = "",
) {
  const coords = new Map(positions.map((p) => [idOf(p.key), p]));
  const fields = new Set<string>(),
    dates = new Set<number>();
  function time(
    row: Entity,
    properties: { field: string; card: boolean; details: boolean }[] = [],
  ) {
    let found: number | undefined;
    for (const prop of properties) {
      if (!prop.card && !prop.details) continue;
      const t = parseInstant(resolvePath(row.record, prop.field));
      if (t === undefined) continue;
      fields.add(prop.field);
      if (!field || field === prop.field) found ??= t;
    }
    if (found !== undefined) dates.add(found);
    return found;
  }
  const nodes = snapshot.entities.map((e) => {
    const cfg = config.entities[e.key.type]!,
      card = describeCard(e, cfg),
      id = idOf(e.key),
      pos = coords.get(id);
    return {
      id,
      title: card.title,
      subtitle: card.subtitle || card.label,
      type: e.key.type,
      color: card.color,
      time: time(e, cfg.properties),
      x: pos?.x ?? 0,
      y: pos?.y ?? 0,
    };
  });
  const lookup = new Map(nodes.map((n) => [n.id, n]));
  const links = snapshot.relationships.map((e) => {
    const cfg = config.relationships[e.key.type]!,
      a = lookup.get(idOf(e.from))!,
      b = lookup.get(idOf(e.to))!;
    return {
      a,
      b,
      time: time(e, cfg.properties) ?? a.time ?? b.time,
      directed: cfg.directed,
      dashed: cfg.style === "dashed",
      label: cfg.label,
    };
  });
  return {
    nodes,
    links,
    dates: [...dates].sort((a, b) => a - b),
    fields: [...fields],
  };
}
export type TimeModel = ReturnType<typeof timeModel>;
export function timeScale(dates: number[], equal: boolean) {
  const values = [0];
  for (let i = 1; i < dates.length; i++)
    values.push(
      values[i - 1]! + (equal ? 1 : Math.sqrt(dates[i]! - dates[i - 1]!)),
    );
  return values.map((x) => x / (values.at(-1) || 1));
}
