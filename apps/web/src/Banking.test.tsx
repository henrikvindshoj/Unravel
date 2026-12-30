// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Banking } from "./Banking";
import { bankingPreview } from "./demo/preview";

vi.mock("./demo/preview", () => ({
  configuration: { version: "2.0" },
  bankingPreview: vi.fn(),
  cards: {},
  relationships: {},
}));
afterEach(cleanup);

it("shows configuration errors before generating records or mounting a graph", () => {
  render(<Banking />);
  expect(screen.getByRole("alert").textContent).toContain(
    '$.version Expected "1.0".',
  );
  expect(
    screen.getByRole("link", { name: "Back to home" }).getAttribute("href"),
  ).toBe("./");
  expect(bankingPreview).not.toHaveBeenCalled();
});
