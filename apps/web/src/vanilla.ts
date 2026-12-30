import { Unravel } from "@unravel/engine";
const container = document.getElementById("root")!;
if (new URLSearchParams(location.search).has("adapters")) {
  void import("./embedded").then(({ mountExamples }) =>
    mountExamples(container),
  );
} else {
  container.style.height = "100dvh";
  const graph = new Unravel({ container });
  void graph.initialize();
  const back = document.createElement("a");
  back.href = "./index.html";
  back.textContent = "← Unravel   /   Plain TypeScript example";
  back.style.cssText =
    "position:absolute;top:24px;left:24px;font:14px system-ui;color:#69e0c3";
  document.body.append(back);

  // A fixed row of markers makes clipping and centring easy to inspect on resize.
  for (const id of ["A", "B", "C", "D", "E", "F", "G"]) {
    graph.graph.upsertEntity({ key: { type: "sample", id }, record: {} });
  }

  const examples = document.createElement("a");
  examples.href = "?adapters";
  examples.textContent = "Two embedded graphs →";
  examples.style.cssText =
    "position:absolute;top:24px;right:24px;font:14px system-ui;color:#69e0c3";
  document.body.append(examples);
}
