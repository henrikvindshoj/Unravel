# Development backlog

Stable task IDs map to GitHub issue titles. Dependencies are prerequisites for integration. Review each milestone before promoting its build.

## M0 · Foundation

A contributor can build and test both packages from a clean checkout.

### F01 · Bootstrap the typed workspace and browser shell

Create pnpm workspaces for the engine and web app with strict TypeScript and a Vite build. Render an empty branded canvas and mount the engine without React in a second example.

**Acceptance**
Build from a clean install and verify both entries below a subpath. Check that React is absent from the engine dependencies.

**Requires** -

### F02 · Enforce pull request quality gates

Run formatting, lint, type checks, tests and static builds against a frozen lockfile. Cancel obsolete runs.

**Acceptance**
Observe successful CI on a PR and confirm that a deliberately invalid local fixture fails the corresponding command.

**Requires** F01

### F03 · Establish browser and component testing

Add Testing Library, Playwright projects for Chromium, Firefox and WebKit and isolated MSW fixtures.

**Acceptance**
Exercise the shell in each browser and ensure unexpected HTTP calls fail in tests.

**Requires** F01

### F04 · Create deterministic banking fixtures

Generate 100 customers, 20 companies, 180 accounts, 1,500 payments, 80 devices and 60 addresses. Include shared devices, a cycle, a common recipient and an indirect link.

**Acceptance**
Assert stable IDs, counts, referential integrity and the four scenarios for the default seed.

**Requires** F01

### F05 · Add scalable performance fixtures

Provide seeded 1k/3k and 10k/30k entity/link graphs and record reproducible timing metadata.

**Acceptance**
Verify exact counts and repeatable output. Capture a baseline without contacting external services.

**Requires** F04

## M1 · Graph engine

A fixture graph renders with distinct edges and settles without card overlap.

### G01 · Model graph identities and mutations

Store typed IDs, entities and independently identified relationships. Reject dangling endpoints.

**Acceptance**
Test repeated inserts, identical IDs across types, parallel edges and cycles.

**Requires** F01

### G02 · Expose graph events and lifecycle

Publish typed events for mutation, selection, discovery and errors. Provide unsubscribe and disposal.

**Acceptance**
Mount two instances, remove listeners and dispose during a queued update without cross-instance events.

**Requires** G01

### G03 · Implement the Canvas 2D renderer

Separate world and viewport transforms. Scale for pixel density, resize and cull offscreen nodes.

**Acceptance**
Compare world to screen round trips, high DPI and resize screenshots.

**Requires** G01

### G04 · Measure and render entity cards

Render configured icons, colours, title, subtitle and ordered fields within size bounds. Ellipsize overflow.

**Acceptance**
Render long titles and missing fields in both themes and verify full values remain inspectable.

**Requires** G03

### G05 · Draw labelled directional relationships

Intersect straight links with card edges and support solid and dashed strokes, optional arrows and labels.

**Acceptance**
Cover horizontal, vertical and diagonal edges. Assert endpoints and hit regions at several zoom levels.

**Requires** G04

### G06 · Route parallel and cyclic connections

Assign stable curved paths to concurrent forward and reverse edges and route self-loops.

**Acceptance**
Inspect each of three transfers and one self-loop independently after an update.

**Requires** G05

### G07 · Integrate D3 force simulation

Apply charge, link springs and cooling through the layout interface. Stop ticks on disposal.

**Acceptance**
Verify deterministic seeded settling, reheating on additions and idle CPU behaviour.

**Requires** G03

### G08 · Resolve rectangular collisions

Account for measured card bounds and spacing while respecting fixed nodes.

**Acceptance**
Settle mixed sizes and verify no movable cards intersect on a representative fixture.

**Requires** G04 G07

## M2 · Canvas interaction

An investigator can arrange a graph and reliably reverse edits.

### I01 · Implement camera gestures and fit

Support mouse pan, trackpad pan and pinch, zoom controls and animated fit with toolbar margins.

**Acceptance**
Check focal point invariance, zoom limits and an empty graph.

**Requires** G03

### I02 · Add selection and neighbour focus

Support Shift-click, Shift-drag rectangle and immediate neighbour highlighting with unrelated items faded.

**Acceptance**
Select and deselect across zoom levels. Verify indirect neighbours fade.

**Requires** I01 G05

### I03 · Build bounded command history

Default to 100 reversible operations with configurable depth and a memory cap. Discard redo after edits.

**Acceptance**
Test eviction, branching, one-command batches and replay without network calls.

**Requires** G01

### I04 · Drag groups and pin cards

Move selected cards together and pin them on release. Show pin status and provide unpin.

**Acceptance**
Reverse a group drag in one undo and verify relative offsets and pin state.

**Requires** I02 I03 G08

### I05 · Pause and resume physics

Expose simulation controls in the toolbar and public API. Permit manual edits while paused.

**Acceptance**
Add, move and unpin nodes while paused and verify positions remain stable until resume.

**Requires** I04

### I06 · Remove entities without cascading

Remove selected cards and incident edges while retaining disconnected entities.

**Acceptance**
Undo a removal and verify all IDs and positions return, including parallel links.

**Requires** I03 I02

### I07 · Complete the desktop control layout

Add floating controls, counts, keyboard focus, light mode, dark default and reduced motion.

**Acceptance**
Verify toolbar access at 1024 px and larger and check contrast, keyboard focus and motion preference.

**Requires** I01

## M3 · Configuration

Invalid configurations fail before any data request.

### C01 · Implement JSON Schema validation

Compile the versioned schema with Ajv and return readable field paths for structural errors.

**Acceptance**
Accept both example files and reject unknown keys, missing IDs and unsupported versions.

**Requires** F01

### C02 · Validate references and template scopes

Check API names, mapping types, relationship endpoints, connector names and placeholder availability.

**Acceptance**
Reject invalid references before network activity and report candidate names.

**Requires** C01

### C03 · Resolve property paths and text templates

Implement own-property dot traversal, ordered text fields, missing values and literal text interpolation.

**Acceptance**
Cover nested fields, zero, false, missing paths, hostile markup and prototype keys.

**Requires** C01

### C04 · Load configuration from file or URL

Load one configuration per workspace with credential-free HTTPS retrieval and explicit replacement handling.

**Acceptance**
Test invalid JSON, failed CORS, cancellation and retention of the current graph on failure.

**Requires** C02 C03

### C05 · Normalize multi-entity mappings

Map a record to entities and links with local aliases and a source reference. Support direct payment links.

**Acceptance**
Compare direct versus intermediate transfers, repeated rows and incomplete endpoints.

**Requires** C02 C03 G01

### C06 · Validate the GitHub domain internally

Exercise repositories, issues and authors against recorded public API shapes without banking-specific engine code.

**Acceptance**
Run offline fixtures and document a separate optional live smoke test with rate limits.

**Requires** C05

## M4 · Data integration

Two configured APIs can return normalized results through the same engine.

### D01 · Create the connector registry

Register mock, REST and host-defined connectors with typed request, response and abort contracts.

**Acceptance**
Exercise replacement, duplicate names, unknown connectors and disposal.

**Requires** F01

### D02 · Build scoped REST requests

Support relative GET and read-only POST actions, encoded variables, JSON bodies and per-API base URLs.

**Acceptance**
Test reserved characters, absolute URL injection, traversal and cross-origin redirects.

**Requires** C03 D01

### D03 · Isolate runtime credentials

Prompt with the destination origin for API keys or bearer tokens and support host providers. Keep values in memory only.

**Acceptance**
Verify no credentials in serialized state, errors or requests to unrelated origins.

**Requires** D02

### D04 · Handle page and offset pagination

Implement configurable parameter names, starting page and default batch size 20. Slice unpaged results locally.

**Acceptance**
Exercise 0, 20, 21 and 41 results with stable ordering and totals.

**Requires** D02

### D05 · Handle cursor and next URL pagination

Read opaque cursors and validated same-API next links. Detect repeat continuations.

**Acceptance**
Test terminal pages, repeated cursors, encoded values and foreign next URLs.

**Requires** D04 D03

### D06 · Implement cancellation and failure recovery

Show local loading, retry and cancel controls. Discard stale responses after removal or workspace changes.

**Acceptance**
Simulate timeout, 401, 403, 429, 500, malformed replies and concurrent success.

**Requires** D03 G02

### D07 · Serve the banking demo through a mock connector

Use generated data behind the normal API abstraction with pagination, detail and expansion actions.

**Acceptance**
Explore all four banking scenarios offline and verify no external traffic.

**Requires** F04 D01 C05

### D08 · Implement entity detail retrieval policies

Support on-inspect by default, on-add and explicit-only retrieval, without persistent response caching.

**Acceptance**
Count calls per policy and preserve existing data when a request fails.

**Requires** D06 C05

## M5 · Exploration

Search, trace payments and discover a shared entity in both demo and API fixtures.

### X01 · Build empty canvas onboarding

Offer configuration, workspace and offline banking demo entry points and guard unsaved changes.

**Acceptance**
Verify a cold start has no graph or external requests and all three entry points are keyboard reachable.

**Requires** I07 C04 D07

### X02 · Implement federated search

Search configured endpoints by default with a type selector, multiple selection and independent result errors.

**Acceptance**
Cancel stale queries and add results from two types in one reversible command.

**Requires** D06 C05 I03

### X03 · Build entity context menus

Combine configured actions and standard controls with keyboard navigation and same-type bulk eligibility.

**Acceptance**
Check single, homogeneous and mixed selections and menu placement at viewport edges.

**Requires** I02 C02

### X04 · Expand entities and load further results

Apply mappings in undoable batches and show load more per action and parent. Preserve parent context.

**Acceptance**
Trace customer to payment to receiver and load page two without duplicating page one.

**Requires** X03 D04 D05 C05

### X05 · Implement bulk expansion

Execute the common action for a same-type selection with bounded concurrency, partial error reporting and a single undo.

**Acceptance**
Exercise shared targets and retry only failed parents without losing successful results.

**Requires** X04 D06

### X06 · Show floating entity and link details

Render configured fields, individual copy, raw JSON and copy JSON. Close on outside click or Escape.

**Acceptance**
Verify field order, full long text and raw inspection for parallel links and an entity.

**Requires** D08 G06 I02

### X07 · Animate discovery and graph changes

Animate entries, removals and links. Briefly emphasize new edges joining visible entities and respect reduced motion.

**Acceptance**
Verify existing edges never retrigger discovery on replay and no automatic traversal occurs.

**Requires** X04 I07

### X08 · Publish replaceable UI adapters

Expose a documented headless engine with optional search, context and detail adapters. Include React and plain TypeScript examples.

**Acceptance**
Replace each adapter independently and run two embedded instances with separate state.

**Requires** G02 X02 X03 X06

## M6 · Workspaces

A saved graph can be inspected offline, refreshed explicitly and exported.

### W01 · Serialize versioned workspace snapshots

Include configuration, graph records, links, positions, pins and viewport. Exclude credentials, undo history and transient requests.

**Acceptance**
Validate output against the schema and test credential canaries and round trips.

**Requires** C05 I04 D03

### W02 · Open snapshots atomically

Validate references, schema and version before replacing current state. Restore offline and reset undo history.

**Acceptance**
Test malformed files, duplicate IDs and a successful reopen with no network calls.

**Requires** W01 X01

### W03 · Refresh single entities and the graph

Offer explicit refresh using mapped identifiers. Preserve positions, detect deleted records and retain data on failures.

**Acceptance**
Verify partial refresh, cancellation and undo restore previous data without a second request.

**Requires** W02 D08 I03

### W04 · Export the entire graph as PNG

Fit all cards and relationships with margins and theme, excluding control overlays. Preserve the onscreen camera.

**Acceptance**
Verify output bounds, high DPI, file type and camera invariance on both themes.

**Requires** G06 I01

### W05 · Integrate the workspace menu

Expose open, save, refresh, configuration, clear and export. Warn before replacing unsaved work.

**Acceptance**
Use keyboard shortcuts and verify cancel, empty state and offline persistence behaviour.

**Requires** W02 W03 W04

## M7 · Release

A reviewed static distribution passes release criteria and can be deployed under a path prefix.

### R01 · Verify end-to-end investigation journeys

Cover the full workflow across Chromium, WebKit and Firefox with deterministic network fixtures.

**Acceptance**
Run from a blank browser, save and reopen offline, refresh, export and attach reports.

**Requires** W05 X05 X07 F03

### R02 · Benchmark interactive performance

Measure 1k/3k rendering, picking and settling. Record 10k/30k as exploratory data.

**Acceptance**
Publish hardware, browser, timings and memory observations and address MVP regressions.

**Requires** F05 X07

### R03 · Review accessibility and real desktop browsers

Complete keyboard, contrast and motion checks and actual Safari and Edge smoke tests.

**Acceptance**
Record browser versions, limitations, screenshots and manual results separately from automation.

**Requires** R01

### R04 · Audit privacy and dependency licensing

Review data flows, bundled notices and dependency licenses. Check for tracking and credential exposure.

**Acceptance**
Inspect a production build and offline network trace and verify license notices ship with artifacts.

**Requires** W05 X08

### R05 · Document integration and configuration

Publish tested user and developer examples for setup, aliases, paging, connectors, authentication and troubleshooting.

**Acceptance**
Follow the docs from a fresh clone and run each example against its fixtures.

**Requires** X08 W05

### R06 · Build static server and Pages distributions

Use relative assets and a review-gated GitHub Pages workflow with a downloadable static build.

**Acceptance**
Serve at root and a nested path, check asset URLs and verify a local demo offline from external services.

**Requires** R01 R04

### R07 · Prepare v0.1.0 release candidate

Collect acceptance evidence, known limitations, changelog, rollback steps and build artifacts for maintainer approval.

**Acceptance**
Check all MVP requirements against merged issues and record the release decision before tagging.

**Requires** R02 R03 R05 R06
