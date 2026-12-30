import { expect, it } from "vitest";
import {
  GraphStore,
  interpolateRecord,
  MappingError,
  normalizeResults,
  resolvePath,
  validateConfiguration,
} from "../packages/engine/src/index";
import github from "../configurations/github.json";
import repositories from "./fixtures/github/repositories.json";
import issues from "./fixtures/github/issues.json";

const { repo, author, issue } = github.entities;
const action = repo.actions.issues;

function searchRepository() {
  const search = github.search[0]!;
  const items = resolvePath(repositories, search.resultsPath);
  if (!Array.isArray(items))
    throw new Error("Missing repository search results");
  const results = normalizeResults(github, search.map, items);
  expect(results.relationships).toEqual([]);
  expect(results.entities).toHaveLength(1);
  return results.entities[0]!;
}

it("resolves the repository search envelope and nested owner for the issues action", () => {
  expect(validateConfiguration(github)).toEqual([]);
  const { key, record } = searchRepository();
  expect(key).toEqual({ type: "repo", id: "101" });
  expect(interpolateRecord(record, repo.title)).toBe("example-lab/atlas");
  expect(interpolateRecord(record, action.endpoint)).toBe(
    "/repos/example-lab/atlas/issues",
  );
});

it("keeps an issue and a pull request linked to one author across repeated expansions", () => {
  const graph = new GraphStore();
  const repository = searchRepository();
  graph.upsertEntity(repository);
  const writer = { type: "author", id: "101" };
  for (const rows of [issues, issues.slice(1)]) {
    const batch = normalizeResults(github, action.map, rows, repository.key);
    for (const entity of batch.entities) graph.upsertEntity(entity);
    for (const link of batch.relationships) graph.upsertRelationship(link);
  }
  const snapshot = graph.snapshot();
  expect(snapshot.entities).toHaveLength(4);
  expect(snapshot.relationships).toHaveLength(4);
  expect(interpolateRecord(graph.getEntity(writer)!.record, author.title)).toBe(
    "example-mapper",
  );
  for (const row of issues) {
    const id = String(row.id);
    const target = { type: "issue", id };
    const record = graph.getEntity(target)!.record;
    expect(record).toEqual(row);
    expect(interpolateRecord(record, issue.title)).toBe(row.title);
    expect(graph.incidentRelationships(target)).toEqual(
      expect.arrayContaining([
        {
          key: { type: "contains", id },
          from: repository.key,
          to: target,
          record: row,
        },
        { key: { type: "opened", id }, from: writer, to: target, record: row },
      ]),
    );
  }
});

it("rejects a page with a missing author instead of inventing an opened link", () => {
  const repository = searchRepository();
  const rows = [issues[0], { ...issues[1], user: null }];
  expect(() =>
    normalizeResults(github, action.map, rows, repository.key),
  ).toThrow(MappingError);
});
