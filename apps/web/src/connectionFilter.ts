import {
  resolvePath,
  type Configuration,
  type SearchResult,
} from "@unravel/engine";

export type Kind = "text" | "number" | "date";
export type Comparison = "eq" | "lt" | "gt" | "le" | "ge";
export interface Filter {
  field: string;
  comparison: Comparison;
  query: string;
}
export const emptyFilter: Filter = { field: "", comparison: "eq", query: "" };
type Value = string | number;

function day(value: string) {
  const prefix = value.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2})/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    return;
  if (new Date(prefix).toISOString().slice(0, 10) === prefix) return prefix;
}

// Literal search by default. Wildcards match a whole value, including spaces.
// Keep user input out of regular expressions and count Unicode code points.
export function matchText(value: string, query: string) {
  const text = value.toLowerCase(),
    pattern = query.toLowerCase();
  if (!/[?*]/.test(pattern)) return text.includes(pattern);
  const chars = Array.from(text),
    tokens = Array.from(pattern);
  let i = 0,
    j = 0,
    star = -1,
    retry = 0;
  while (i < chars.length) {
    if (tokens[j] === "*") {
      star = j++;
      retry = i;
    } else if (tokens[j] === "?" || tokens[j] === chars[i]) {
      i++;
      j++;
    } else if (star >= 0) {
      j = star + 1;
      i = ++retry;
    } else return false;
  }
  while (tokens[j] === "*") j++;
  return j === tokens.length;
}

function humanize(path: string) {
  if (path === "id") return "ID";
  const text = path.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

export function indexConnections(config: Configuration, rows: SearchResult[]) {
  const fields = new Map<string, { label: string; kind: Kind }>();
  const records = rows.map((row) => {
    const values = new Map<string, Value[]>();
    for (const item of [...row.entities, ...row.relationships]) {
      const definition =
        "from" in item
          ? config.relationships?.[item.key.type]
          : config.entities[item.key.type];
      const labels = new Map(
        definition?.properties?.map((p) => [p.field, p.label]),
      );
      const paths = new Set([...labels.keys(), ...Object.keys(item.record)]);
      // Templates can reference nested values absent from the properties panel.
      if (definition) {
        const templates =
          "title" in definition
            ? [definition.title, definition.subtitle]
            : [definition.label];
        for (const template of templates)
          for (const match of template?.matchAll(/{{\s*([\w.-]+)\s*}}/g) ?? [])
            paths.add(match[1]!);
      }
      for (const path of paths) {
        const raw = Object.hasOwn(item.record, path)
          ? item.record[path]
          : resolvePath(item.record, path);
        if (
          typeof raw !== "string" &&
          typeof raw !== "number" &&
          typeof raw !== "boolean"
        )
          continue;
        if (raw === "") continue;
        const value = typeof raw === "boolean" ? String(raw) : raw;
        const kind =
          typeof value === "number" ? "number" : day(value) ? "date" : "text";
        const field = fields.get(path);
        if (!field)
          fields.set(path, { label: labels.get(path) ?? humanize(path), kind });
        else if (field.kind !== kind) field.kind = "text";
        const entries = values.get(path) ?? [];
        if (!entries.includes(value)) entries.push(value);
        values.set(path, entries);
      }
    }
    return values;
  });
  return { fields, records };
}

export function matches(
  values: Map<string, Value[]>,
  filter: Filter,
  kind: Kind,
) {
  const query = filter.query.trim();
  if (!query) return true;
  const candidates = filter.field
    ? (values.get(filter.field) ?? [])
    : [...values.values()].flat();
  if (kind === "text")
    return candidates.some((value) => matchText(String(value), query));
  const target = kind === "number" ? Number(query) : day(query);
  if (
    target === undefined ||
    (typeof target === "number" && !Number.isFinite(target))
  )
    return false;
  return candidates.some((value) => {
    const actual = kind === "date" ? day(String(value)) : value;
    if (actual === undefined) return false;
    switch (filter.comparison) {
      case "gt":
        return actual > target;
      case "lt":
        return actual < target;
      case "ge":
        return actual >= target;
      case "le":
        return actual <= target;
      case "eq":
        return actual === target;
    }
  });
}
