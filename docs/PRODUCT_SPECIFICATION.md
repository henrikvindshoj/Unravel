# Unravel v0.1 product requirements

**Status** Approved scope for implementation. Track verification in [the backlog](BACKLOG.md). Each requirement group maps to issues with the corresponding letter prefix. All domain data, including every name in the demo, is fictional.

## User journeys

1. An investigator opens a blank canvas, chooses a banking configuration and authenticates per API origin. Searching a customer, expanding payments and selecting a receiver reveals one branch at a time. Nothing follows relationships automatically.
2. An analyst selects two customers and expands devices. A shared device appears once. A distinct connection from each customer remains inspectable. Undo removes just that expansion. Redo replays the original results offline.
3. A reviewer opens a saved snapshot offline, reads the original records and explicitly refreshes selected data. Failed records keep their prior values. A PNG captures the entire graph.
4. A developer supplies a different JSON configuration to the same engine, registers a connector and replaces a presentation component. No banking-specific engine changes are necessary.

## F requirements

- F-1. Ship a framework-independent strict TypeScript engine and separately built React application. No server, runtime CDN, telemetry or external font dependency is required to run the demo.
- F-2. Generate repeatable banking data with the four patterns and volumes in F04. Make the seed and scale explicit in benchmarks. Keep demo data out of the initial graph until requested.
- F-3. Every increment builds, is reviewable and has an observable test outcome. A stable hosted release requires the final review gate.

## G requirements

- G-1. Identity combines type and configured unique ID. Repeated references reuse one card. Distinct transactions between the same endpoints remain distinct.
- G-2. Support transfers as standalone cards with two links or direct relationships containing properties. Show direction, persistent labels, colour, solid or dashed paths and separately selectable curves for parallel links.
- G-3. Cards show domain-defined icons, title, subtitle, colour and ordered text properties. Cap dimensions and expose truncated values in full on inspection.
- G-4. Use spring forces, charge and rectangular collision handling. Settle when idle. New cards emerge near the parent. Pinned locations survive layout updates.

## I requirements

- I-1. Pan, zoom, fit, inspect and select on desktop with mouse or trackpad. Shift-click toggles members. Shift-drag adds a rectangular selection. Hover emphasizes immediate neighbours and fades unrelated items.
- I-2. Dragging a selection pins its members and shows indicators. Provide unpin, pause and resume. Removal preserves disconnected entities.
- I-3. Reverse addition, removal, expansion, pagination, drag, pin changes and refresh as atomic actions. Exclude camera, selection and inspection. Default depth 100 with a configurable limit and memory budget. Clear redo on new edits and history on reopen.
- I-4. Default to dark with a light alternative. Respect reduced motion. Provide focus indicators, accessible control names and keyboard menus. A separate keyboard graph list is deferred.

## C requirements

- C-1. Load a single local or HTTPS JSON configuration per workspace. Validate structure and references before issuing configured requests. Report the exact failing path and retain previous state on failure.
- C-2. Specify entity actions locally, map nested fields by dot path, define card/detail visibility once, and interpolate text safely. Support multiple aliases per result. Verify domain independence against GitHub-shaped fixtures.

## D requirements

- D-1. Use multiple configurable REST APIs with GET or retrieval POST. Support public, custom API key header and bearer access with in-memory entry or embedding providers. Require compatible CORS. Keep credentials isolated by API and origin.
- D-2. Show 20 results initially with load more. Support page number, offset, cursor, next URL and local slicing. No general response cache. Additional details default to inspection and may use on-add or manual retrieval.
- D-3. Keep the graph usable during requests. Allow cancellation and retry, offer reauthentication on authentication failure, and prevent stale responses from reviving removed nodes.

## X requirements

- X-1. Start empty. Offer file or URL configuration, workspace open and offline demo. Search all configured endpoints unless filtered. Allow multiple results to be added together.
- X-2. Right-click exposes configured actions plus relevant standard controls. Allow bulk expansion for the same type. Mixed selections retain standard operations only. Never infer extra edges outside the selected mapping.
- X-3. Click cards or links for floating details, field copy and raw JSON view/copy. Close on outside click or Escape. Animate newly discovered connections between existing cards without repetitive alerts.
- X-4. Integrators can mount multiple engines, subscribe to events, replace each UI adapter and register trusted connectors independently.

## W requirements

- W-1. Save a versioned plaintext .unravel download with embedded configuration, snapshots, layout, pins and viewport. Exclude credentials and history. Reopen offline without background refresh.
- W-2. Refresh one card or the entire graph by explicit request. Preserve prior values on failure and report missing records. Export the graph to PNG without control overlays.

## R requirements

- R-1. Support desktop Chrome, Edge, Firefox and Safari. Test Chromium, Firefox and WebKit automatically and verify Edge and Safari manually. Provide relative-path static builds for Pages and static servers.
- R-2. Target 1,000 entities and 3,000 relationships for v0.1. Measure 10,000 and 30,000 separately as a future target. Report measured performance before claiming support.
- R-3. Require reproducible builds, privacy review, automated checks, visual evidence for UI changes, human approval and squash merge. Publish deployment artifacts only from approved code.

See [roadmap](ROADMAP.md) for exclusions.
