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

it("starts without a graph and toggles the theme by keyboard", async () => {
  const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  const user = userEvent.setup();
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  expect(document.querySelector("canvas")).toBeNull();
  expect(screen.getByRole("main").dataset.theme).toBe("dark");
  await user.tab();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Light theme" }),
  );
  await user.keyboard("{Enter}");
  expect(screen.getByRole("main").dataset.theme).toBe("light");
  expect(context).not.toHaveBeenCalled();
  expect(document.querySelector("canvas")).toBeNull();
});
