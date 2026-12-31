# Engine integration

Start with the [runnable examples](../EXAMPLES.md) for a complete search, expansion and authentication flow. The snippets below are independent excerpts. Their host supplies the DOM elements, validated configuration, active engine, selected records, request controller and credential prompt where referenced. The [guide test](../../tests/guide.test.ts) compiles each excerpt against the workspace package.

## Graph events available now

Use the graph owned by an engine instance to receive notifications. A standalone GraphStore has no listeners. These operations update the in-memory graph. Pass display settings to render cards and links and navigation settings for pointer selection. Omit the container for headless operation.

```ts
import { Unravel } from "@unravel/engine";

const engine = new Unravel({ container });
await engine.initialize();
const unsubscribe = engine.on("relationshipDiscovered", ({ relationship }) => {
  console.log(relationship.key.id);
});

const from = { type: "person", id: "1" };
const to = { type: "company", id: "1" };
engine.graph.upsertEntity({ key: from, record: {} });
engine.graph.upsertEntity({ key: to, record: {} });
engine.graph.select([from]);
engine.graph.upsertRelationship({
  key: { type: "transfer", id: "P1" }, from, to, record: { amount: 50 },
});

// Run this when the host unmounts.
function cleanup() {
  unsubscribe();
  engine.dispose();
}
```

| Event | When it fires |
|---|---|
| layoutChanged | The affected cards with typed keys, world coordinates, pin states and a flag indicating an undo. |
| historyChanged | Undo and redo availability, retained bytes and an oversized flag after a commit, replay or reset. |
| graphChanged | A successful edit, batch or replay. Each instance numbers changes from 1. The added, changed and removed arrays contain entity keys or full relationship keys. Removing a card includes incident relationships in the same delta. |
| entitySelected | The ordered selection changes. The first occurrence of each key is kept. The last unique key is primary, or null when empty. Removal prunes selection after the graph change. |
| relationshipDiscovered | A new relationship joins two entities already in the store. Its transactionId matches the preceding graphChanged event. No discovery occurs for links added with a new endpoint, updates, undo or redo. The event never fetches neighbours. |
| graphError | Invalid input, a missing endpoint or selection, or a failed listener. Only operation and category are emitted. Invalid operations also throw synchronously. |

Writes commit immediately. Notifications run in microtasks in commit order. Each listener gets a copy of the event as recorded at commit time. A snapshot read in a handler may already reflect later writes. An exception or rejected promise from one listener does not stop the others. Error listeners cannot trigger recursive error reports.

Each subscription has its own idempotent unsubscribe function. Late subscribers receive no earlier notifications. Unsubscribe and disposal suppress queued callbacks that have not started. Already running listener work belongs to the host. Dispose is terminal and repeatable. Create a new instance to remount.

## Undo and redo

Pass `history: { depth: 100, maxBytes: 16777216 }` to the constructor to set the default limits explicitly. Both limits accept nonnegative safe integers. Set depth to zero to disable recording. Use normalized JSON records.

Each single graph write is one command. For a group, pass an ordered array of `GraphEdit` values to `engine.graph.batch`. Add endpoints before their relationships.

```ts
engine.graph.batch([
  { operation: "upsertEntity", entity: customer },
  { operation: "upsertEntity", entity: device },
  { operation: "upsertRelationship", relationship: uses },
])
engine.undo()
engine.redo()
```

Removal edits take a key and the operation `removeEntity` or `removeRelationship`. A failed batch rolls back without consuming history. Read `engine.graph.history` for `canUndo`, `canRedo` and `bytes`. Undo and redo return false at the ends. Call `engine.graph.clearHistory()` after loading a baseline to keep the graph and discard both directions.

## Removing selected cards

Call `engine.graph.removeSelected()` to remove the current selection and its incident links as one command. It returns false for an empty selection and leaves redo intact. The change clears the selection. Undo restores cards, links and layout without reselecting cards. A mounted card scene includes the recovered placements in the optional `graphChanged.restoredLayout` field on undo.

## Pausing physics

After initialization, call `engine.pausePhysics()` and `engine.resumePhysics()` and read `engine.physicsPaused`. These calls are idempotent and do not enter undo history. Without `display.physics` they have no effect and the getter returns false. Use the getter to distinguish an explicit pause from an idle simulation. The existing `onSettling` callback reports actual simulation activity.

While paused, graph additions appear at their starting coordinates, existing cards retain their centres and unpinned cards wait for resume. Calling `engine.replayLayout()` while paused leaves the current layout intact.

## Moving cards

With card display and navigation enabled, drag a selected card to move and pin the group. Read `engine.selectedCards` for current positions and pin states. Call `engine.pinSelected()` to fix selected cards at their current coordinates or `engine.unpinSelected()` to release them. Each operation records only changed cards as one layout command. The web app uses `engine.cardAt()` to resolve the context target and `engine.worldToScreen()` to anchor keyboard menus to the last selected card. Opening the menu does not dispatch configured requests. With physics enabled, `engine.replayLayout()` starts the seeded simulation again on the current graph and preserves manual pins.

## Camera and canvas

Give the mount container an explicit size. After initialization, call `engine.setCamera({x: 100, y: 50, zoom: 2})` to centre on a world position. One world unit then spans two CSS pixels. Zoom must be positive and all three values must be finite.

Use `engine.worldToScreen(point)` and `engine.screenToWorld(point)` with local CSS coordinates relative to the canvas top left. The renderer handles display pixel density internally. Resize keeps the same world centre and zoom. Pending frames and display listeners are released on disposal.

Pass `navigation: {}` when mounting to enable drag, scroll and pinch on the canvas. The optional `navigation.onChange` callback receives a camera snapshot. Read `engine.camera` for the current centre and zoom. Call `engine.zoomBy(factor, point)` with a canvas-local focal point, or omit the point to zoom around the centre. Interactive zoom is limited to 12%–300%. Explicit `setCamera` values retain the positive finite range.

Call `engine.fitToScreen()` to frame the measured graph. Supply `navigation.margins` as a function returning `{ top, bottom, left, right }` in CSS pixels. Each side defaults to 24 pixels. Fit caps magnification at 115% and uses the same 12% floor as interactive zoom. An empty graph returns to the origin at 100%. Use `fitToScreen(false)` for immediate changes. Reduced motion skips the transition.

Call `engine.setReducedMotion(true)` to settle the layout and finish camera transitions without animation. Pass `false` to allow animation again. This overrides both initial motion options without recreating the engine or clearing history. The banking preview listens for changes to `prefers-reduced-motion` and forwards the new value.

The plain TypeScript example shows seven sample IDs on a temporary grid. Resize the window to compare the [wide 1× view](../images/renderer-wide.png) and [narrower 2× view](../images/renderer-retina.png). Marker D stays centred. The outer markers leave the viewport as the window narrows. The React opening screen still starts empty.

## Connector registry

Register trusted implementations on each engine before or after initialization. For headless use, construct a `ConnectorRegistry` and call its `register` method. JSON can reference a name but cannot supply executable code.

```ts
import { Unravel, type Connector } from "@unravel/engine";

const engine = new Unravel({ container });
const mock: Connector = {
  async execute(request, signal) {
    signal.throwIfAborted();
    if (request.endpoint !== "/records") return { status: 404, data: null };
    return { status: 200, data: [{ id: "001" }] };
  },
};
engine.registerConnector("mock", mock);
const controller = new AbortController();
const response = await engine.connectors.execute(
  "mock",
  { api: "demo", endpoint: "/records", method: "GET" },
  controller.signal,
);
engine.dispose();
```

- Pass `{ connectors: engine.connectors.names }` to configuration validation or loading. This is a snapshot. Validation recognizes the default name `rest` even before registration. Dispatch always requires an implementation, including for `rest`. Register the public REST connector as shown below.
- A `ConnectorRequest` carries an API name, endpoint, optional method (GET by default), template variables, extra query parameters and optional JSON body. A `ConnectorResponse` carries status, optional headers and untrusted data. Validate the data before mapping. The registry performs no network requests or graph edits itself.
- Names are case-sensitive. Duplicate names fail unless you pass `{ replace: true }` as the third registration argument. Use a separate instance for each name and engine. Replacement installs the new instance, aborts the old instance's requests and calls its optional synchronous `dispose()` hook. Replacing with the same instance is a no-op.
- Abort the caller's controller to cancel one request. Forward the supplied signal to any underlying transport. Cancellation rejects the registry promise even when an adapter ignores its signal. Disposing the engine aborts all remaining requests, attempts every cleanup once and reports cleanup failures together. Disposed registries reject further use.
- The banking preview registers `mock` only for its bundled configuration. Curated scenario snapshots seed the graph. The same fixture supplies cursor pages for six configured search endpoints, local pages for actions, and individual records for inspection. Each response is copied before delivery. No credentials or external requests are involved.

## Public REST requests

After validation, register one connector for the workspace. It snapshots the API definitions. Replace the connector when the workspace changes. Dispatch only on an explicit action, using an endpoint the user trusts for retrieval.

```ts
import { createRestConnector } from "@unravel/engine";

engine.registerConnector("rest", createRestConnector(configuration.apis));
const action = configuration.search[0]!;
const result = await engine.connectors.execute(
  "rest",
  { ...action, variables: { query: "example & sample" } },
  controller.signal,
);
```

For entity actions pass the source record as `variables`. Additional `parameters` set named query fields after substitution. Use `buildRestRequest(configuration.apis, request)` to inspect the resolved `{ url, init }` without sending anything. The banking preview uses this builder to resolve local search, detail and expansion routes.

The connector skips credential lookup for public APIs. It omits cookies and referrers, refuses redirects and limits decoded responses to 16 MiB. Check the HTTP status before mapping. HTTP errors return null data. Network failures, invalid JSON and unsafe properties reject the promise.

## Federated search

Call `searchSources(engine, config, query, type, signal)` with a validated configuration. An empty type selects every search endpoint. A specific type selects requests whose mapped entities include that type. Blank queries produce no sources. The web app waits for explicit submission in live workspaces and searches the offline fixture on input.

Call each source’s `load()` independently. It returns mapped rows, an optional total and a continuation flag. A source owns its cursor and can retry a failed page without advancing it. Use `cancel()` for an individual attempt or abort the shared signal when the query or filter changes. Successful results do not depend on other sources completing. The UI shows pages in configuration order and reveals up to 20 more matches at a time.

Pass checked rows to `await addSearchResults(engine, config, results, signal)`. Each row includes all mapped aliases and links. The engine resolves on-add details for new records, preserves existing records and commits new entities before links in one reversible batch. A repeated addition with no new identities creates no command. The returned number counts edits.

## Loading results

Use one batch per search or parent action. Create it from a validated request and the corresponding registered connector. Construction snapshots the request without dispatching it.

```ts
import { createResultBatch } from "@unravel/engine";

const search = configuration.search[0]!;
const api = configuration.apis[search.api]!;
const batch = createResultBatch(engine.connectors, api.connector ?? "rest", {
  ...search, variables: { query: "example" },
});
const first = await batch.loadMore(controller.signal);
```

Append `first.rows` in order. Each call returns only the new rows, the cumulative `loaded` count, an optional `total` and `hasMore`. When `hasMore` is true, offer a button that calls the same batch again. For local slices the total is the array length. Remote pages use the configured total when available. Resolve and validate records before adding them to the graph.

The REST connector supplies its trusted API base URL for [next link validation](../configuration/README.md#cursor-and-next-url-examples). Custom connectors using next links must implement `apiBaseUrl(api)` from their own configuration and handle GET endpoints relative to that base. A changed base invalidates a pending continuation. Cursor requests retain the configured method, variables and body. Next links supply a fresh GET without the original body or extra query parameters.

Only one call can run at a time. Failed requests, malformed responses, oversized remote pages and cancellation leave the position unchanged. Abort pending work and discard the batch when its query, parent or workspace changes.

## Cancellation and recovery

For workspace requests use `engine.createResultBatch(connectorName, request, options)`. It binds the batch to the engine lifetime. Pass `parent: { type, id }` for a record action. Updating or removing the parent aborts the request and invalidates the batch, even if undo restores the same ID. A new workspace needs a new engine. Independent parents can finish in any order.

```ts
const payments = engine.createResultBatch("rest", {
  ...action, variables: customer.record,
}, {
  parent: customer.key,
  timeoutMs: 30_000,
  validateRows: rows => rows.every(row => typeof row === "object" && row !== null),
});
const page = await payments.loadMore();
```

- Show a loading indicator near the initiating control while `batch.pending` is true. Call `batch.cancel()` to abort only that attempt. Retry with `batch.loadMore()`. Keep successful rows visible. A caller signal passed to `loadMore` also cancels a single attempt. A signal in the batch options retires the whole batch.
- Each attempt defaults to 30 seconds. Set `timeoutMs` to a positive integer in milliseconds. Optional synchronous `validateRows` checks the transport rows before consuming a continuation. A local response is checked before slicing.
- Handle cancellation as `AbortError`. A `RequestFailure` carries a safe message, category and optional HTTP status. Offer sign-in on authentication failures, explain permission failures (403) and ask the user to wait on rate limits (429). Timeout, malformed response, network and server errors leave the page available for explicit retry. Display a generic message for unexpected connector errors. Never render raw exceptions or response bodies.
- The optional third argument to `createRestConnector` receives the affected credential scope when a protected API lacks a credential or returns 401. The app offers **Sign in again** for that API. The next explicit attempt calls the provider again. A 403 does not prompt for credentials.

## Runtime credentials

Pass a `CredentialProvider` as the second argument to `createRestConnector`. The connector resolves the destination from the validated API snapshot and calls the provider immediately before each protected request. The provider receives a frozen scope and an abort signal. Return a raw token or key, synchronously or asynchronously. Return `undefined` to decline. The connector adds the bearer prefix when needed. It never follows redirects or caches provider results.

```ts
import { createRestConnector, getCredentialScope, SessionCredentials } from "@unravel/engine";

const session = new SessionCredentials();
const scope = getCredentialScope(configuration.apis, "bank");
if (scope) {
  // Host UI shows the API, origin and header to the user before accepting input.
  const value = await askForCredential(scope);
  if (value !== undefined) session.set(scope, value);
}
engine.registerConnector("rest", createRestConnector(configuration.apis, session.provide));
// Call when this workspace closes.
function teardown() {
  session.clear();
  engine.dispose();
}
```

A session matches the API name, canonical HTTPS origin including non-default port, auth type, header and lookup name. A custom provider must verify the entire scope against its own trusted destinations before releasing a value. Never use a configuration-supplied lookup name alone. Keep each session private to its workspace. Use `session.remove(scope)` to forget one value. A host owns its provider and must clear any stored values on teardown.

## Entity detail retrieval

Call `await engine.loadEntityDetails(config, entity, trigger, options)` with a validated configuration and normalized source entity. Use `"inspect"` when opening a record, `"add"` before inserting a new entity or `"manual"` for explicit loading and retries. The method returns `undefined` when no details are declared, an automatic trigger does not match the policy, or the entity already exists on add. Pass an optional `signal` and `timeoutMs`. Existing records use their graph revision automatically. For a new entity, supply the expansion source as `parent` to discard stale replies.

The engine supplies the source record as request variables and requires a single result row mapping to the same typed ID. Successful detail fields override top-level source fields in a returned entity. No graph changes or response caching occur in the method. Keep the original on error. For additions, include the returned entity or original fallback in the same graph batch as its links. For inspection, retain the projection only until the inspector closes. Cancel pending work on dismissal.

## Expand a record

Call `engine.expansion(config, { type: "customer", id: "U101" }, "payments")` with the validated configuration, a graph key and a configured action name. Reuse the same configuration object across views. Opening a menu or reading `progress` sends no request.

On explicit activation, call `await session.loadMore()` on the returned session. It returns the number of graph edits. Read `session.progress` for the loaded row count, optional total and `hasMore`. Use `session.cancel()` to interrupt a pending request and retry the same page. Once complete, an explicit `session.loadMore({ restart: true })` begins again at the first page.

Each changed page commits its new entities and links together. Undo and redo restore progress on the active parent without fetching. Removing or replacing the parent retires the session. Progress belongs to the current workspace and is excluded from saved graph data.

## Expand a selection

Pass a nonempty selection of one entity type to `await engine.expandMany(config, keys, actionName, signal)`. The signal is optional. Each run handles at most four parents concurrently, including any requests for details. An unfinished parent continues at its next page and a completed parent starts again. The panel’s **Load more** passes only parents with more results.

The result contains `changes` and `failures`. Each failure identifies its `parent` and a display message. On explicit retry, pass only `failures.map(f => f.parent)`. Successful pages share a single graph command and undo restores their previous positions. Retrying creates a separate command if it changes the graph. Aborting before commit discards staged results and leaves page positions unchanged.

## Headless operation

Use `new Unravel()` without a container in Node or a host that supplies its own renderer. Graph edits, events, undo, redo, connectors, search helpers and expansion are available immediately. Calling `initialize()` without a container is optional and creates no DOM. Camera controls, picking, layout and physics require an initialized canvas. A headless instance stays headless for its lifetime.

```ts
import { Unravel } from "@unravel/engine";

const engine = new Unravel();
const key = { type: "person", id: "01" };
engine.graph.upsertEntity({ key, record: { name: "Alex" } });
engine.graph.select([key]);
const snapshot = engine.graph.snapshot();
engine.dispose();
```

## Replaceable UI adapters

Pass any subset of `UIAdapters` to the constructor. These are trusted host callbacks supplied in code. Keep them out of JSON configuration. Each call receives the owning `engine`, an `AbortSignal` named `signal` and a copy of the request data. Callbacks run synchronously. Hosts handle asynchronous work, errors and rendering.

| Adapter | Open from code | Mounted trigger and data |
|---|---|---|
| `search` | `engine.ui.search(query)` | Press / on the focused host to open search with an empty query. The host chooses how to search. |
| `contextMenu` | `engine.ui.contextMenu(card, clientPoint)` | Right-click a card or press Shift+F10 on the focused host. Receives the card, ordered selection and viewport coordinates in CSS pixels. A card outside the current selection becomes the sole selection. |
| `details` | `engine.ui.details(target, origin)` | Click a card or link. Receives a card or relationship description and the origin, which defaults to `"canvas"`. Use `"search"` or `"menu"` when opening from another adapter. A search result can include the source entity for inspection outside the graph. |

Each method returns true when dispatched. Missing adapters return false and leave the browser’s native context menu and keyboard shortcuts available. The engine does not issue connector requests on behalf of an adapter. Use the search and expansion helpers above for explicit user actions.

```ts
import { Unravel, type UIAdapters } from "@unravel/engine";

const adapters: UIAdapters = {
  search: ({ query }) => {
    input.value = query;
    input.focus();
  },
  contextMenu: ({ engine, card, signal }) => {
    const button = document.createElement("button");
    button.textContent = "Inspect " + card.title;
    button.onclick = () => {
      engine.ui.close("contextMenu");
      engine.ui.details(card, "menu");
    };
    menu.replaceChildren(button);
    signal.addEventListener("abort", () => button.remove(), { once: true });
  },
  details: ({ target }) => {
    output.textContent = "from" in target ? target.label : target.title;
  },
};

const engine = new Unravel({
  container, adapters, navigation: {},
  display: { cards: config.entities, relationships: config.relationships },
});
await engine.initialize();

engine.ui.replace("details", ({ engine, target }) => {
  const item = "from" in target
    ? engine.graph.getRelationship(target)
    : engine.graph.getEntity(target.key) ?? target.source;
  output.textContent = JSON.stringify(item?.record, null, 2) ?? "";
});
```

Use a dedicated container with a nonzero height and `tabIndex={0}` for keyboard input. The example uses host-owned input, menu and output elements and a validated configuration. Keep each embed’s elements, credentials and connector instances separate. Use text rendering for untrusted values.

Opening the same adapter again, calling `engine.ui.close("details")`, replacing it or disposing the engine aborts its current signal. A replacement affects only that adapter. Pass `undefined` to remove it. Bind cleanup to the signal and check it before applying late responses. Dispose each engine when its host unmounts.

### React example

The [banking preview](../../apps/web/src/Banking.tsx) and [configured workspace](../../apps/web/src/App.tsx) implement all three callbacks. Create an instance inside an effect and dispose that instance in the cleanup. Keep the display configuration stable between renders.

```tsx
import { useEffect, useRef, useState } from "react";
import { Unravel, type MountOptions, type Inspection } from "@unravel/engine";

type Display = NonNullable<MountOptions["display"]>;

export function EmbeddedGraph({ display }: { display: Display }) {
  const host = useRef<HTMLDivElement>(null);
  const [detail, show] = useState<Inspection>();
  useEffect(() => {
    const engine = new Unravel({
      container: host.current!, display, navigation: {},
      adapters: { details: ({ target }) => show(target) },
    });
    engine.graph.upsertEntity({
      key: { type: "person", id: "01" }, record: { name: "Alex" },
    });
    void engine.initialize();
    return () => engine.dispose();
  }, [display]);
  return <>
    <div ref={host} tabIndex={0} style={{ height: 320 }} />
    <output>{detail && ("from" in detail ? detail.label : detail.title)}</output>
  </>;
}
```

### Plain TypeScript example

Open `vanilla.html?adapters` on the production preview. The [example source](../../apps/web/src/embedded.ts) mounts two graphs with overlapping IDs. Search for Henrik on the left. Choose JSON on the right and search for Operations. Remove Henrik through the context menu and undo the removal. The other graph keeps its own presentation, history and selection. [Dark](../images/adapters-dark.png) · [Light](../images/adapters-light.png)

## Save a workspace

Call `await engine.serializeWorkspace(configuration, name)` on a mounted engine with its active configuration. The returned string is version 1.0 JSON. For a custom renderer, call the synchronous `serializeWorkspace({ name, configuration, ...engine.graph.snapshot(), placements, viewport })` with one placement per typed entity key and a viewport containing `x`, `y`, `zoom` and `paused`. Both paths validate against the workspace schema and reject files above 16 MiB.

Serialization leaves history intact. The web app calls `engine.graph.markClean()` when it hands the file to the browser. The browser does not report whether the user completes the download. Store credentials in a session provider. All configuration and record fields are saved as plain text.

## Restore a workspace

Call `parseWorkspace(json, connectorNames)` before changing the current session. REST is available by default. Supply only additional connector names your host implements. The parser checks the version, schema, configuration references, record IDs, graph keys, endpoints, layout and size limits. It throws on failure and sends no requests.

After confirmation, pass the returned object as `workspace` to a new `Unravel` instance. Use its embedded configuration for the display and connector definitions. Enable physics in the display to support pause and resume. Call `initialize()` to render the saved camera and layout. Start with fresh credentials and dispose the replaced instance to cancel pending work.

## Refresh records

Call `await engine.refresh(config, key)` for a typed entity key or a relationship key with endpoints. Use `await engine.refresh(config, undefined, { signal, onProgress })` for the whole graph. The callback receives the completed count and total. Up to four requests run concurrently. Results follow graph order and identify updated, unchanged, skipped, missing and failed records.

Changes commit together once the requests finish. Cancellation, disposal, a concurrent graph edit or insufficient undo capacity prevents the commit. Undo and redo replay the stored data locally. A refresh with no changes leaves history untouched.

## Export a PNG

Call `const { blob, width, height, scale } = await engine.exportPng(2)` on a mounted graph. The returned `image/png` blob can be previewed or downloaded locally. Dimensions are in pixels. The optional argument requests 1 or 2 pixels per world unit and defaults to 2 regardless of display density. The actual scale may be lower for large graphs.

The renderer fits card bounds, curve extrema and labels on a separate canvas with a 40-unit margin at the requested density. Output stays within 8,192 pixels per side and 16 megapixels. The live camera, selection and undo timeline are unchanged. Empty graphs, invalid bounds and encoding failures reject the promise.

## Clear the canvas

Call `engine.graph.clearCanvas()` after confirmation. It returns false for an empty graph. A successful clear removes all entities and incident relationships in one undoable command and keeps the engine, configuration and connectors available. If undo is disabled or the command exceeds the history budget, the method throws and leaves the graph intact. Cancel pending search additions when clearing so that late results cannot repopulate the canvas.
