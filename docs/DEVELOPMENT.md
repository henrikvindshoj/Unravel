# Development

Use Node.js 24 or 26 and pnpm 11.25.0. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL Vite prints. The React shell mounts the engine and links to a standalone prototype and a plain TypeScript example. The example uses the same public engine export without importing React. The archived prototype is still an independent application with its own data model.

## Verify a change

```sh
python3 tools/check-docs.py
pnpm format:check
pnpm lint
pnpm test
pnpm build
pnpm --filter @unravel/web preview
```

The build checks both packages and writes engine declarations and JavaScript to packages/engine/dist and browser files to apps/web/dist. Serve the web output using HTTP. It uses relative asset URLs. Test index.html and vanilla.html under a nested path, toggle theme, resize and verify exactly one canvas remains mounted. The archived prototype is bundled separately and is the only HTML file intended to open directly from disk.

Read the requirement group for your issue, confirm prerequisites, then branch from current main. Commit only task files, publish a reviewable PR and list tests, omissions and visual evidence. Do not tag releases or deploy unreviewed code. Record architectural decisions under docs/decisions.
