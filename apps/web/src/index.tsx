import { Banking } from "./Banking";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has("banking") ? (
      <Banking />
    ) : (
      <App />
    )}
  </StrictMode>,
);
