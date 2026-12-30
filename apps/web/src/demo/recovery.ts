import type { ConnectorResponse } from "@unravel/engine";

// Opt-in, offline rehearsal. Fail once per scenario, on the requested action.
export function recoveryExample() {
  let example = new URLSearchParams(location.search).get("recovery");
  return async (
    signal: AbortSignal,
    action: "page" | "customer" | "details" | "bulk" = "page",
  ): Promise<ConnectorResponse | undefined> => {
    const target =
      example === "bulk"
        ? "bulk"
        : example === "details"
          ? "details"
          : example === "search"
            ? "customer"
            : "page";
    if (action !== target) return;
    const mode = action === "page" ? example : "500";
    example = null;
    if (mode === "slow" || mode === "timeout") {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => {
            signal.removeEventListener("abort", cancel);
            resolve();
          },
          mode === "slow" ? 5000 : 35000,
        );
        function cancel() {
          clearTimeout(timer);
          reject(signal.reason);
        }
        signal.addEventListener("abort", cancel, { once: true });
      });
    }
    if (mode === "malformed")
      return { status: 200, data: { items: ["missing"] } };
    if (mode && ["401", "403", "429", "500"].includes(mode))
      return { status: Number(mode), data: null };
    return undefined;
  };
}
