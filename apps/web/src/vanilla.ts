import { Unravel } from "@unravel/engine";
const container = document.getElementById("root")!;
container.style.height = "100dvh";
const graph = new Unravel({ container });
void graph.initialize();
const back = document.createElement("a");
back.href = "./index.html";
back.textContent = "← Unravel   /   Plain TypeScript example";
back.style.cssText =
  "position:absolute;top:24px;left:24px;font:14px system-ui;color:#69e0c3";
document.body.append(back);
