# Technical design for v0.1

This document describes target contracts. Implementation status is tracked by milestone.

## Ownership

| Module | Responsibility | Boundary |
|---|---|---|
| apps/web | React shell, themes, controls, prompts and file pickers | Uses public engine exports only |
| packages/engine/core | Identity, adjacency indexes, command deltas and events | No DOM, network or React |
| configuration | Versioned schema, semantic validation and mapping | Data only, no executable expressions |
| connectors | Request building, REST, injected mock and host extensions | Receives isolated runtime credentials |
| layout | D3-force and rectangle collisions | Mutates private position buffers only |
| renderer | Canvas 2D transforms, picking, animation and labels | Reads immutable graph views |
| adapters | Optional search, context menu and details presentation | Host can replace each adapter |

Use strict TypeScript, pnpm workspaces, Vite, CSS Modules and custom properties. Bundle local icon paths and notices. Maintain a single engine package until a separate release boundary is justified.

## State transitions

1. Parse configuration using the [schema](../schemas/config.schema.json) and Ajv. Validate connector names, origin, type references, mapping aliases, pagination fields, identity paths and template scopes before enabling requests.
2. Resolve a user action against a snapshot. Bind each request to workspace generation, parent revision and an abort signal. Encode values in the URL, substitute JSON values without string concatenation and apply the matching credential immediately before dispatch.
3. Normalize results into typed entity and relationship deltas. Entity keys serialize a tuple of type and canonical string ID. Keep stable IDs as strings, including leading zeroes. Link keys include type, ID and endpoints. Reject missing IDs and unresolved endpoints. Deduplicate within each result and against visible state. Never merge by display name.
4. Commit successful results as one reversible command. Retain the previous record and layout for inverse operations. Report partial failures per parent. Ignore stale generations. Cursor state belongs to the action and parent, with a record of seen continuations. Hold unpaged overflow only for its active batch.
5. Update adjacency and emit typed events. New links between previously visible cards produce a single discovery event. Redo reuses recorded values without network activity. Bound history by command count and measured retained bytes. Evict oldest first and notify if an action exceeds the budget.
6. Reheat layout on graph edits, fix pinned coordinates and update the canvas on animation frames. Use a spatial index to limit collision and hit-test work. Stop ticks on idle. Separate CSS and device pixels, invert transforms for picking and include labels in bounds.
7. Save a [workspace](../schemas/workspace.schema.json) from a whitelist of graph fields. Validate unique keys, endpoint integrity, finite coordinates, viewport and versions in a temporary state before swapping. Preserve raw entity and edge values for inspection subject to credential exclusion. Refuse unknown versions. Clear history, abort outstanding requests and never authenticate on open.
8. Refresh existing records through declared refresh actions on explicit request. Preserve positions. Report records without refresh mappings as skipped. Retain deleted or inaccessible records until the user removes them. Do not fetch unrelated neighbours.

## Boundaries

Data never enters an HTML interpreter. Treat JSON as untrusted. Files include sensitive business records even when authentication values are absent. Review [security](../SECURITY.md), [integration contracts](integration/README.md) and [testing](TESTING.md).
