import Ajv, { type ValidateFunction } from "ajv/dist/2020.js";
import configSchema from "../../../schemas/config.schema.json" with { type: "json" };
import workspaceSchema from "../../../schemas/workspace.schema.json" with { type: "json" };
import type { Configuration } from "./configuration/references.js";
import { Viewport } from "./renderer/viewport.js";
import { checkJSON, readId, maxRecordBytes } from "./configuration/mapping.js";
import { checkReferences } from "./configuration/references.js";
import {
  identity,
  linkIdentity,
  type Entity,
  type GraphKey,
  type Relationship,
} from "./core/graph.js";
import type { Placement } from "./core/edits.js";
import type { Camera } from "./renderer/viewport.js";

export const workspaceByteLimit = 16 * 1024 * 1024;
export interface WorkspaceInput {
  name: string;
  configuration: Configuration;
  entities: readonly Entity[];
  relationships: readonly Relationship[];
  placements: readonly Placement[];
  viewport: Camera & { paused: boolean };
}
export interface WorkspaceSnapshot {
  version: "1.0";
  name: string;
  savedAt: string;
  configuration: Configuration;
  entities: (Entity & Placement)[];
  relationships: Relationship[];
  viewport: WorkspaceInput["viewport"];
}
let validate: ValidateFunction<WorkspaceSnapshot> | undefined;
const keyOf = ({ type, id }: GraphKey) => ({ type, id });
const encoder = new TextEncoder();

function validateSnapshot(
  snapshot: unknown,
  connectors: readonly string[],
): asserts snapshot is WorkspaceSnapshot {
  try {
    checkJSON(snapshot, 0);
  } catch {
    throw new Error("Unsafe or invalid JSON data in workspace.");
  }
  validate ??= new Ajv({ strict: true, ownProperties: true })
    .addSchema(configSchema)
    .compile<WorkspaceSnapshot>(workspaceSchema);
  if (
    !validate(snapshot) ||
    !snapshot.name.trim() ||
    !Number.isFinite(Date.parse(snapshot.savedAt))
  )
    throw new Error("Choose a valid version 1.0 Unravel workspace.");
  const { configuration, entities, relationships, viewport } = snapshot;
  if (checkReferences(configuration, connectors).length)
    throw new Error(
      "Invalid configuration references or unavailable connector.",
    );
  new Viewport({ width: 0, height: 0 }, viewport);
  const nodes = new Set<string>();
  for (const { key, record, x, y } of entities) {
    const id = identity(key);
    if (nodes.has(id)) throw new Error("Duplicate entity ID.");
    if (!Object.hasOwn(configuration.entities, key.type))
      throw new Error("Unknown entity type.");
    if (
      !Number.isFinite(x * viewport.zoom) ||
      !Number.isFinite(y * viewport.zoom)
    )
      throw new Error("Invalid entity position.");
    checkRecord(record);
    if (
      readId(record, configuration.entities[key.type]!.id, 0, "id") !== key.id
    )
      throw new Error("Entity ID does not match its record.");
    nodes.add(id);
  }
  const edges = new Set<string>();
  for (const link of relationships) {
    const id = linkIdentity(link);
    if (edges.has(id)) throw new Error("Duplicate connection.");
    if (
      !nodes.has(identity(link.from)) ||
      !nodes.has(identity(link.to)) ||
      !Object.hasOwn(configuration.relationships, link.key.type)
    )
      throw new Error("Unknown connection type or missing endpoint.");
    checkRecord(link.record);
    edges.add(id);
  }
}
function checkRecord(record: Record<string, unknown>) {
  if (encoder.encode(JSON.stringify(record)).byteLength > maxRecordBytes)
    throw new Error("A workspace record exceeds 1 MiB.");
}

/** Validate a local file without touching the active session or contacting any API. */
export function parseWorkspace(
  json: string,
  connectors: readonly string[] = [],
): WorkspaceSnapshot {
  if (encoder.encode(json).byteLength > workspaceByteLimit)
    throw new RangeError("Workspace exceeds 16 MiB.");
  const data: unknown = JSON.parse(json);
  validateSnapshot(data, connectors);
  return data;
}

/** Build a detached v1 file from committed records and presentation data only. */
export function serializeWorkspace(input: WorkspaceInput): string {
  const { configuration, placements, viewport } = input;
  const name = input.name.trim();
  if (!name) throw new Error("Enter a workspace name.");
  const positions = new Map(placements.map((p) => [identity(p.key), p]));
  if (positions.size !== placements.length)
    throw new Error("Duplicate placement.");
  const entities = input.entities.map(({ key, record }) => {
    const id = identity(key);
    const position = positions.get(id);
    if (!position) throw new Error("Missing entity position.");
    positions.delete(id);
    const { x, y, pinned } = position;
    return { key: keyOf(key), record, x, y, pinned };
  });
  if (positions.size) throw new Error("Unexpected placement.");
  const relationships = input.relationships.map(
    ({ key, record, from, to }) => ({
      key: keyOf(key),
      from: keyOf(from),
      to: keyOf(to),
      record,
    }),
  );
  const { x, y, zoom, paused } = viewport;
  const snapshot = {
    version: "1.0",
    name,
    savedAt: new Date().toISOString(),
    configuration,
    entities,
    relationships,
    viewport: { x, y, zoom, paused },
  };
  validateSnapshot(
    snapshot,
    Object.values(configuration.apis).map((api) => api.connector ?? "rest"),
  );
  const json = JSON.stringify(snapshot);
  if (encoder.encode(json).byteLength > workspaceByteLimit)
    throw new RangeError("Workspace exceeds 16 MiB.");
  return json;
}
