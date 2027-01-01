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

## Empty start and unsaved changes

The home screen mounts no engine. The file dialog validates a detached snapshot and displays names, counts and API origins. Confirmation replaces the session, disposes outstanding requests and clears credentials. A new graph store starts with the saved records and placements before the first render. This bypasses history, demo seeding, automatic fitting and detail requests. The banking preview marks its seeded history position with `engine.graph.markClean()`. Read `engine.graph.dirty` after a command or replay. It tracks graph and layout commands, including branches and eviction, without storing another snapshot. Marking a position clean preserves undo and redo. An edit that exceeds history limits still needs a warning.

## Boundaries

Data never enters an HTML interpreter. Treat JSON as untrusted. Files include sensitive business records even when authentication values are absent. Review [security](../SECURITY.md), [integration contracts](integration/README.md) and [testing](TESTING.md).

## Graph store contract

The engine exports a standalone [GraphStore](../packages/engine/src/core/graph.ts) for normalized records. It has no browser, layout or transport dependencies. Construct one store per graph. The mounted engine draws entity markers from its own session. The standalone store has no renderer.

- Supply a key with nonblank string type and ID. Normalize API values to strings before insertion. The store preserves case, punctuation and leading zeroes exactly. Invalid keys throw TypeError.
- Insert entities before relationships. A relationship key includes the relationship's own typed ID plus its ordered source and target keys. Preserve that order on subsequent reads and writes even when the displayed line has no arrow. Missing endpoints throw RangeError before either adjacency index changes.
- Both upsert methods replace the complete record for an existing identity and return the previous value. New inserts return undefined. Resolve partial responses before upserting. Labels never determine identity.
- Reads and writes copy normalized JSON data. Lookups and removals return undefined for missing keys. Incident lookups include incoming and outgoing links, count a self-loop once and return an empty array for an unknown vertex.
- Removing an entity returns the entity and its incident links. Other entities survive, including isolated neighbours. A snapshot contains entities and relationships in insertion order. It excludes viewport, positions and history.

```ts
import { GraphStore } from "@unravel/engine";

const graph = new GraphStore();
const from = { type: "person", id: "001" };
const to = { type: "company", id: "001" };
graph.upsertEntity({ key: from, record: { name: "Alex" } });
graph.upsertEntity({ key: to, record: { name: "Demo Company" } });
graph.upsertRelationship({
  key: { type: "transfer", id: "P1" },
  from,
  to,
  record: { amount: 1250 },
});
```

### Command history

Each session retains one timeline of UTF-8 encoded JSON deltas with a cursor. The default limits are 100 commands and 16 MiB of payload across undo and redo. A new edit discards the redo branch before evicting the oldest commands. An oversized edit commits, clears the timeline and flags the historyChanged event so clients can explain why the edit has no inverse.

Each delta stores the previous and next normalized record and its insertion order. Entity removal includes incident links. Undo applies inverses in reverse order. Redo uses the recorded data without a connector. A batch publishes one transaction with the net changes by typed identity. Selection, camera and inspection do not create commands. Removing a selected entity prunes the selection, and restoring it leaves it unselected.

### Removing selected cards

The session batches the selected typed keys in a single transaction. Removing an endpoint unlinks its incident relationships once, including self-loops and edges between selected cards. Other cards survive even when their last connection disappears.

A mounted card scene supplies its world coordinates and pin states for removal history. The byte limit includes this layout because remaining cards can move after removal. Undo restores the records and insertion order first, then applies the saved positions to the rebuilt scene before drawing. The current camera and pause state stay in effect.

### Relationship routing

With card display enabled, `display.relationships` maps relationship types to display settings. Each label can interpolate fields from the relationship record, for example `{{amount}} DKK`. Set `directed` to draw an arrow at the target, `style` to `solid` or `dashed`, and optionally `color` to a six-digit hex colour. Unconfigured links use a solid theme stroke without a label or arrow.

The renderer clips centre lines to rounded card outlines and skips segments with no exposed length. Drawing and picking share the measured geometry. Use `relationshipAt({x, y})` with canvas-local CSS pixels to retrieve the ordered keys, resolved label, direction flag and configured text fields. Resolve descriptions once per scene and reuse them as geometry changes. Cards take precedence over labels, then paths. Path tolerance is five CSS pixels at every zoom, including gaps in dashed lines.

By default a single link between different cards stays straight. The renderer groups parallel links by unordered typed endpoints and sorts by source and typed relationship key. Record refreshes and input reordering preserve the curves. Changing the set of links between two cards can redistribute that group. Each quadratic curve meets the rounded card edges along its endpoint tangents. Self-loops use two anchors along the top edge and stack above the card. Labels sit at the curve midpoint. Picking recursively subdivides the same curve using a zoom-dependent error bound.

### Graph change animation

Graph changes drive short fades in the existing canvas frame loop. The renderer retains the last measured geometry for removed cards and lines for 180 ms. These shapes are excluded from picking, layout and fit. Entries fade in over 240 ms. Reversing an edit during a fade continues from its current opacity.

The session emits discovery only for a newly inserted relationship whose two endpoints existed before the transaction. Updates and history replay skip discovery. When both endpoints were present in the previous scene, the renderer highlights that exact link and caption for 1.25 seconds. Discovery never initiates a request. Reduced motion, pause, layout replay and disposal clear transient effects.

### Force layout

Set `display.physics` to `{ seed: 42 }` to opt a card scene into the D3 layout. Without physics the existing position callback or grid supplies exact coordinates. With physics the callback supplies soft targets, which keep the banking scenarios recognisable. Unconstrained additions start near an existing neighbour when possible. A typed ID identifies each private particle. Graph records never receive D3 position or velocity fields.

Repulsion, attraction to the centre or targets, and one spring per distinct pair move the particles. Self-loops add no spring. On graph edits the layout retains surviving particles and resets the cooling schedule. The canvas owns the only animation loop and advances one tick per frame. It reuses card measurements and recomputes relationship paths for picking and drawing. Cooling stops frame requests and disposal cancels pending work. The optional `onSettling` callback reports changes in activity. Setting `reducedMotion: true` runs the same steps before drawing.

### Pausing physics

The layout keeps the pause flag separate from the cooling schedule. Pause blocks both simulation ticks and collision correction, including correction during graph updates and undo. An already scheduled frame may redraw the canvas. Pausing an idle layout leaves it idle. Edits can reheat the simulation while paused, but only resume allows it to advance. With reduced motion, resume settles pending work before the next draw.

Manual edits, graph commands and camera gestures remain available. Cards may overlap temporarily. Replay is disabled while paused to prevent replacing the frozen positions. A new scenario creates a new running session.

### Card spacing

With physics enabled, the scene passes measured card rectangles to the layout on each graph update. Set `display.physics.spacing` to a finite non-negative minimum gap in world units (default 24). Set `display.physics.fixed` to a predicate on entity keys to hold matching cards at their supplied coordinates or their current position when no target is supplied.

A spatial grid limits pair checks to neighbouring cells. After each tick, the layout separates overlapping rectangles along their least overlapping axis, splitting the correction between movable cards. Fixed cards never move, even when two fixed positions conflict. During settling, a dense chain can temporarily overlap. On the final tick, any remaining conflicts are cleared by moving each affected card to the nearest free position along one of the four axis directions. Card collision runs independently of connection routing.

The JSON workspace enables connection routing with `display.physics.connectionSpacing`. During cooldown, springs reserve room for arrows and measured labels. A card blocking a link pushes against both endpoints. Pinned cards retain their coordinates. For graphs with up to 40 cards and 2–50 distinct springs, three passes try swaps and nearby positions on copies of the unpinned particles. Each pass scores straight-line crossings, blocked paths and link lengths. Cards move toward the chosen positions over 24 ticks while collision correction continues. This can widen the graph and cannot guarantee a crossing-free result. Larger graphs skip the search to bound frame costs. As movement slows, the renderer evaluates the original lanes and alternative curves against cards, captions and crossings. A remaining obstruction can trigger a shortest path search around padded card corners for up to 60 cards. At rest, captions can slide along their own paths. Drawing, picking, fit and PNG export use the resulting geometry.

To bound frame costs, the extra force pass runs when the spring count times the sum of spring and card counts is at most 50,000. Route optimization uses the same calculation with individual relationships and a limit of 20,000. Larger graphs retain ordinary springs, card collision and parallel lanes.

### Group dragging and pins

A primary drag over a card takes the current selection when it contains that card, or just the pressed card otherwise. Shift retains rectangle selection and the middle button retains pan. The renderer holds physics during the gesture, applies the same world-space displacement to each starting centre and reroutes links. Lost capture or cancellation discards the preview. The three-pixel threshold keeps ordinary clicks out of history.

Release records one layout command on the graph timeline with each key, centre and pin state before and after the move. A manual pin overrides the initial fixed predicate without changing the spring target. Releasing pins restarts settling. Undo restores the recorded centres without another spring tick and resolves conflicts by moving unpinned neighbours. Replaying the layout preserves pins and the existing timeline.

### Camera navigation

The renderer owns the camera and shares its frame scheduler between layout and fit. The fit calculation includes measured card rectangles, quadratic curve extrema and relationship labels. It offsets the world centre for asymmetric toolbar margins and follows settling positions. Manual changes cancel the transition. The banking preview preserves a manually adjusted camera across resizes. Fit closes the inspector and search results.

Pointer capture keeps a background drag active outside the canvas. A three-pixel threshold distinguishes clicks from drags. Middle-button drags can start over a card. Browsers expose mouse and trackpad input through the same wheel events, so the engine treats fine pixel movement as pan and coarse vertical steps as zoom. Ctrl or Command scroll and Safari scale gestures zoom at the pointer. The engine removes its listeners on disposal.
