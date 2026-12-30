import {
  identity,
  linkIdentity,
  type Entity,
  type GraphKey,
  type Relationship,
} from "../core/graph.js";
import { member, reservedKey, resolvePath } from "./path.js";
import type { ResultMapping } from "./references.js";

const encoder = new TextEncoder();
export const maxRecordBytes = 1024 * 1024;

interface MappingTypes {
  entities: Readonly<Record<string, { id: string }>>;
  relationships: Readonly<Record<string, unknown>>;
}

export class MappingError extends Error {
  constructor(
    readonly row: number,
    readonly path: string,
    reason: string,
  ) {
    super("Result [" + row + "] at " + path + " — " + reason);
    this.name = "MappingError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Validate before copying so neither getters nor custom serialization hooks run.
export function checkJSON(value: unknown, row: number, depth = 0) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return;
  if (typeof value !== "object" || depth > 64)
    throw new MappingError(row, "$", "Expected bounded JSON data.");
  const prototype = Object.getPrototypeOf(value);
  if (
    prototype !== null &&
    prototype !== (Array.isArray(value) ? Array.prototype : Object.prototype)
  )
    throw new MappingError(row, "$", "Expected plain JSON records.");
  for (const key of Object.keys(value)) {
    const field = Object.getOwnPropertyDescriptor(value, key)!;
    if (reservedKey(key) || !Object.hasOwn(field, "value"))
      throw new MappingError(row, "$", "Unsafe record property.");
    checkJSON(field.value, row, depth + 1);
  }
}

function select(
  result: Record<string, unknown>,
  path: string | undefined,
  row: number,
  location: string,
) {
  const record = path === undefined ? result : resolvePath(result, path);
  if (!isRecord(record))
    throw new MappingError(
      row,
      location + ".path",
      "Expected a record at the mapped path.",
    );
  return record;
}

export function readId(
  record: Record<string, unknown>,
  field: string,
  row: number,
  location: string,
) {
  const value = resolvePath(record, field);
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" && Number.isSafeInteger(value))
    return String(value);
  throw new MappingError(
    row,
    location,
    "Expected a nonblank string or safe integer at " + field + ".",
  );
}

/** Normalize one action's parsed JSON rows without changing the graph. */
export function normalizeResults(
  config: MappingTypes,
  map: ResultMapping,
  rows: readonly unknown[],
  source?: GraphKey,
) {
  const entities = new Map<string, Entity>();
  const relationships = new Map<string, Relationship>();
  const entries = Object.entries(map.entities);
  for (const [row, input] of rows.entries()) {
    if (!isRecord(input))
      throw new MappingError(row, "$", "Expected a result object.");
    checkJSON(input, row);
    const result = structuredClone(input);
    if (encoder.encode(JSON.stringify(result)).byteLength > maxRecordBytes)
      throw new MappingError(row, "$", "Result exceeds 1 MiB.");
    const aliases = new Map<string, GraphKey>();
    for (const [alias, spec] of entries) {
      const path = "map.entities" + member(alias);
      if (!Object.hasOwn(config.entities, spec.type))
        throw new MappingError(row, path + ".type", "Unknown entity type.");
      const record = select(result, spec.path, row, path);
      const field = config.entities[spec.type]!.id;
      const key = {
        type: spec.type,
        id: readId(record, field, row, "entities" + member(spec.type) + ".id"),
      };
      aliases.set(alias, key);
      entities.set(identity(key), { key, record });
    }
    for (const [i, spec] of (map.links ?? []).entries()) {
      const path = "map.links[" + i + "]";
      if (!Object.hasOwn(config.relationships, spec.type))
        throw new MappingError(
          row,
          path + ".type",
          "Unknown relationship type.",
        );
      function endpoint(side: "from" | "to") {
        const name = spec[side];
        const key = name === "$source" ? source : aliases.get(name);
        if (
          typeof key?.id !== "string" ||
          !key.id.trim() ||
          typeof key.type !== "string" ||
          !key.type.trim() ||
          !Object.hasOwn(config.entities, key.type)
        )
          throw new MappingError(
            row,
            path + "." + side,
            "Unresolved endpoint " + name + ".",
          );
        return { type: key.type, id: key.id };
      }
      const record = select(result, spec.path, row, path);
      const link = {
        key: {
          type: spec.type,
          id: readId(record, spec.id, row, path + ".id"),
        },
        from: endpoint("from"),
        to: endpoint("to"),
        record,
      };
      relationships.set(linkIdentity(link), link);
    }
  }
  return {
    entities: [...entities.values()],
    relationships: [...relationships.values()],
  };
}
