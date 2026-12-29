import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    license: { fileName: "third-party-licenses.md" },
    rolldownOptions: {
      input: { index: "index.html", vanilla: "vanilla.html" },
    },
  },
});
