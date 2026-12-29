import { describe, it, expect } from "vitest";
import Ajv from "ajv/dist/2020";
import config from "../schemas/config.schema.json";
import workspace from "../schemas/workspace.schema.json";
import bank from "../configurations/banking.json";
import github from "../configurations/github.json";
import pkg from "../packages/engine/package.json";
import { Unravel } from "../packages/engine/src/index";
describe("workspace boundaries", () => {
  it("loads the engine outside React and without a DOM", () => {
    expect(typeof Unravel).toBe("function");
    for (const group of [
      "dependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      expect(Object.keys(Reflect.get(pkg, group) ?? {})).not.toContain("react");
    }
  });
  const ajv = new Ajv({ strict: true });
  const valid = ajv.compile(config);
  const snapshot = ajv.compile(workspace);
  it.each([bank, github])("accepts $name", (sample) =>
    expect(valid(sample)).toBe(true),
  );
  it("rejects unknown versions and keys", () => {
    expect(valid({ ...bank, version: "2" })).toBe(false);
    expect(valid({ ...bank, token: "unexpected" })).toBe(false);
  });
  it("accepts a minimal snapshot without credentials", () => {
    const state = {
      version: "1.0",
      name: "Test",
      savedAt: new Date().toISOString(),
      configuration: bank,
      entities: [],
      relationships: [],
      viewport: { x: 0, y: 0, zoom: 1, paused: false },
    };
    expect(snapshot(state)).toBe(true);
    expect(snapshot({ ...state, credentials: {} })).toBe(false);
  });
});

it("prevents a disposed engine from remounting", async () => {
  const instance = new Unravel({ container: {} as HTMLElement });
  instance.dispose();
  instance.dispose();
  await expect(instance.initialize()).rejects.toThrow("disposed");
});
