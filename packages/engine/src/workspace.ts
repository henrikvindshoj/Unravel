import Ajv, { type ValidateFunction } from "ajv/dist/2020.js";
import configSchema from "../../../schemas/config.schema.json" with { type: "json" };
import workspaceSchema from "../../../schemas/workspace.schema.json" with { type: "json" };
import type { Configuration } from "./configuration/references.js";
import { checkJSON } from "./configuration/mapping.js";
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
let validate: ValidateFunction | undefined;
const keyOf = ({ type, id }: GraphKey) => ({ type, id });
const encoder = new TextEncoder();

/** Build a detached v1 file from committed records and presentation data only. */
export function serializeWorkspace(input: WorkspaceInput): string {
  const { configuration, placements, viewport } = input;
  const name = input.name.trim();
  if (!name) throw new Error("Enter a workspace name.");
  const positions = new Map(placements.map((p) => [identity(p.key), p]));
  if (positions.size !== placements.length)
    throw new Error("Duplicate placement.");
  const nodes = new Set<string>();
  const entities = input.entities.map(({ key, record }) => {
    const id = identity(key);
    const position = positions.get(id);
    if (
      !position ||
      nodes.has(id) ||
      !Object.hasOwn(configuration.entities, key.type)
    )
      throw new Error("Invalid entity or missing position.");
    nodes.add(id);
    const { x, y, pinned } = position;
    return { key: keyOf(key), record, x, y, pinned };
  });
  if (positions.size !== nodes.size) throw new Error("Unexpected placement.");
  const edges = new Set<string>();
  const relationships = input.relationships.map(({ key, record, from, to }) => {
    const id = linkIdentity({ key, from, to });
    if (
      edges.has(id) ||
      !nodes.has(identity(from)) ||
      !nodes.has(identity(to)) ||
      !Object.hasOwn(configuration.relationships, key.type)
    )
      throw new Error("Invalid connection.");
    edges.add(id);
    return { key: keyOf(key), from: keyOf(from), to: keyOf(to), record };
  });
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
  checkJSON(snapshot, 0);
  validate ??= new Ajv({ strict: true, ownProperties: true })
    .addSchema(configSchema)
    .compile(workspaceSchema);
  if (!validate(snapshot)) throw new Error("Invalid workspace data.");
  // A connector name is portable. Its implementation and credential provider are not.
  const connectors = Object.values(configuration.apis).map(
    (api) => api.connector ?? "rest",
  );
  if (checkReferences(configuration, connectors).length)
    throw new Error("Invalid workspace configuration.");
  const json = JSON.stringify(snapshot);
  if (encoder.encode(json).byteLength > workspaceByteLimit)
    throw new RangeError("Workspace exceeds 16 MiB.");
  return json;
}
