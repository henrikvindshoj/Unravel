import { resolvePath } from "./path.js";

export interface PropertyConfig {
  field: string;
  label: string;
  card: boolean;
  details: boolean;
}
export interface TextField extends PropertyConfig {
  value: string;
}

function readText(record: unknown, path: string) {
  const value = resolvePath(record, path);
  return typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
    ? String(value)
    : "";
}

/** Substitute once. Replacement text is data, including any braces, markup or dollar signs. */
export function interpolateRecord(record: unknown, text: string) {
  return text.replace(/{{\s*([\w.-]+)\s*}}/g, (_, path: string) =>
    readText(record, path),
  );
}

export function resolveFields(
  record: unknown,
  properties: readonly PropertyConfig[],
): TextField[] {
  return properties
    .filter((p) => p.card || p.details)
    .map((p) => ({ ...p, value: readText(record, p.field) }));
}
