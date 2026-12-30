// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Banking } from "./Banking";
import * as preview from "./demo/preview";

vi.mock("./demo/preview", async (importOriginal) => ({
  ...(await importOriginal<typeof preview>()),
  bankingPreview: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows configuration errors before generating records or mounting a graph", () => {
  const invalid = { ...preview.configuration, version: "2.0" };
  vi.spyOn(preview, "configuration", "get").mockReturnValue(invalid);
  render(<Banking />);
  expect(screen.getByRole("alert").textContent).toContain(
    '$.version Expected "1.0".',
  );
  expect(
    screen.getByRole("link", { name: "Back to home" }).getAttribute("href"),
  ).toBe("./");
  expect(preview.bankingPreview).not.toHaveBeenCalled();
});

it("blocks a structurally valid but unresolved API before generating records", () => {
  const invalid = structuredClone(preview.configuration);
  invalid.search[0]!.api = "unregistered";
  vi.spyOn(preview, "configuration", "get").mockReturnValue(invalid);
  render(<Banking />);
  expect(screen.getByRole("alert").textContent).toContain(
    "$.search[0].api Unknown API. Use demo.",
  );
  expect(preview.bankingPreview).not.toHaveBeenCalled();
});
