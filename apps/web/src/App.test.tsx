// @vitest-environment jsdom
import { StrictMode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, it, expect, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("mounts a single graph and toggles the theme by keyboard", async () => {
  // Real layout and drawing are covered by the browser suite.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const user = userEvent.setup();
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  const graph = screen.getByRole("img", { name: "Empty connection graph" });
  expect(screen.getByRole("main").dataset.theme).toBe("dark");
  await user.tab();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Light theme" }),
  );
  await user.keyboard("{Enter}");
  expect(screen.getByRole("main").dataset.theme).toBe("light");
  expect(screen.getByRole("img", { name: "Empty connection graph" })).toBe(
    graph,
  );
});
