import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

// Resolve the guide's imports from the workspace that consumes the engine.
// Shared host values stand in for the DOM, validated data and UI prompts.
it("compiles every integration guide snippet against the public package", () => {
  const guide = readFileSync("docs/integration/README.md", "utf8");
  const blocks = [...guide.matchAll(/^```(tsx?)\n([\s\S]*?)^```/gm)];
  expect(blocks.length).toBeGreaterThan(0);
  const sources = new Map<string, string>();
  const path = (file: string) => resolve("apps/web/src", file);
  sources.set(
    path("host.ts"),
    `
import type { Configuration, CredentialScope, Entity, Relationship, Unravel } from "@unravel/engine";
declare global {
  const engine: Unravel, config: Configuration, configuration: Configuration;
  const customer: Entity, device: Entity, uses: Relationship;
  const action: Configuration["search"][number], controller: AbortController;
  const container: HTMLElement, input: HTMLInputElement, menu: HTMLElement, output: HTMLElement;
  function askForCredential(scope: CredentialScope): Promise<string | undefined>;
}`,
  );
  blocks.forEach((match, i) =>
    sources.set(
      path("example-" + (i + 1) + "." + match[1]),
      "export {};\n" + match[2],
    ),
  );
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const read = host.readFile;
  host.readFile = (file) => sources.get(file) ?? read(file);
  const program = ts.createProgram([...sources.keys()], options, host);
  const errors = ts.getPreEmitDiagnostics(program);
  expect(ts.formatDiagnostics(errors, host)).toBe("");
}, 20000);
