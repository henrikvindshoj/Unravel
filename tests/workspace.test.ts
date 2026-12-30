import { it, expect } from "vitest";
import Ajv from "ajv/dist/2020";
import config from "../schemas/config.schema.json";
import workspace from "../schemas/workspace.schema.json";
import { bankingPreview, configuration } from "../apps/web/src/demo/preview";
import {
  serializeWorkspace,
  Unravel,
  type Configuration,
  type WorkspaceInput,
} from "../packages/engine/src/index";

const view = bankingPreview().views.find(
  (v) => v.name === "Parallel transfers",
)!;
const input: WorkspaceInput = {
  name: view.name,
  configuration: configuration as Configuration,
  entities: view.entities,
  relationships: view.links,
  placements: view.entities
    .map(({ key }, i) => ({
      key,
      ...view.positions.get(key.id)!,
      pinned: i === 0,
    }))
    .reverse(),
  viewport: { x: -2.5, y: 14, zoom: 1.75, paused: true },
};
it("round trips parallel links, a loop and typed placements through the v1 schema", () => {
  const canary = "runtime-canary";
  const runtime = {
    ...input,
    credentials: canary,
    history: [canary],
    pending: canary,
    viewport: { ...input.viewport, selection: canary },
    entities: input.entities.map((e) => ({
      ...e,
      key: { ...e.key, extra: canary },
      details: canary,
    })),
  };
  const json = serializeWorkspace(runtime);
  expect(json).not.toContain(canary);
  const file = JSON.parse(json);
  expect(
    new Ajv({ strict: true }).addSchema(config).compile(workspace)(file),
  ).toBe(true);
  expect(file.configuration).toEqual(configuration);
  expect(file.viewport).toEqual(input.viewport);
  expect(file.relationships).toEqual(view.links);
  expect(file.entities).toEqual(
    view.entities.map((entity, i) => ({
      ...entity,
      ...view.positions.get(entity.key.id),
      pinned: i === 0,
    })),
  );
  const { graph } = new Unravel();
  for (const { key, record } of file.entities)
    graph.upsertEntity({ key, record });
  for (const link of file.relationships) graph.upsertRelationship(link);
  const copy = JSON.parse(
    serializeWorkspace({
      ...file,
      ...graph.snapshot(),
      placements: file.entities,
    }),
  );
  expect(copy).toEqual({ ...file, savedAt: expect.any(String) });
});
it("refuses incomplete or invalid snapshots", () => {
  const first = input.placements[0]!;
  for (const patch of [
    { name: " " },
    { placements: [] },
    { placements: [...input.placements, first] },
    { placements: [{ ...first, y: Infinity }, ...input.placements.slice(1)] },
    { viewport: { ...input.viewport, zoom: 0 } },
    {
      relationships: [
        { ...input.relationships[0]!, to: { type: "missing", id: "1" } },
      ],
    },
    { configuration: { ...input.configuration, token: "canary" } },
    { entities: [...input.entities, input.entities[0]!] },
  ])
    expect(() => serializeWorkspace({ ...input, ...patch })).toThrow();
});
it("measures the file size in UTF-8 bytes", () => {
  expect(() =>
    serializeWorkspace({ ...input, name: "ø".repeat(8 * 1024 * 1024) }),
  ).toThrow(/16 MiB/);
});
