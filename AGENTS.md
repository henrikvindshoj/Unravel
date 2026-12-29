# Working on Unravel

Read the issue, docs/PRODUCT_SPECIFICATION.md, docs/ARCHITECTURE.md and the corresponding section of docs/BACKLOG.md. Check prerequisites, current changes and closer instructions. Keep each change scoped to one issue. Preserve unrelated work and the archived prototype.

- Strict TypeScript. Keep the engine independent of React, the app and banking. Use public engine exports. Keep network activity in connectors and user actions explicit.
- Use pnpm with a frozen lockfile for installs. Use scripts defined by the current workspace. Add focused regression tests and run applicable format, lint, type, unit, browser and build checks. Record gaps truthfully.
- Keep configuration, input validation, fixtures and documentation consistent. Review SECURITY.md before editing data flows. Never put secrets or private fixtures in examples, screenshots, logs or commits.
- Prefer deterministic tests, including negative paths. Inspect UI changes at desktop dimensions in both themes and attach visual evidence.
- Use a dedicated branch and PR referencing the issue, changes, tests and risks. Wait for human approval before squash merge. Review each milestone. Do not automate merging or assume approval from passing checks.
