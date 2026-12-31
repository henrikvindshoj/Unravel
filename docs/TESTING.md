# Test plan

| Layer | Evidence |
|---|---|
| Vitest | Identity, cycles, duplicate records, reversible commands, boundary validation and deterministic layouts |
| Testing Library | Search, focus return, keyboard operation, menu eligibility and failure states |
| MSW | Two independent origins, pagination variants, abort, stale results, credential separation and retry |
| Playwright | Chromium, Firefox and WebKit workflows, round trips, visual baselines and PNG capture |
| Manual | Real Safari and Edge, keyboard, macOS trackpad and reduced motion |

Run deterministic tests offline with synthetic data. Reject unexpected requests. For screenshots freeze physics and animation and record viewport, pixel ratio and seed. Include 1024×768 and 1440×900, both themes, long values, parallel links, a loading state and a failed request. Compare against design direction, not pixel equality with the old prototype.

Benchmark the same seed at 1,000/3,000 and 10,000/30,000 entities/links. Report browser, hardware, pixel ratio, viewport and build revision. Separate cold mount, fit, settling duration, frame-time percentiles during scripted pan/zoom and peak memory where available. Repeat five times after warmup. Establish a reviewed timing budget from measured baselines. Do not infer frame rate from graph size.

Release rehearsal starts empty, follows two customers to one device, undoes and redoes the expansion, saves, reopens with network disabled, inspects, refreshes explicitly and exports. Confirm undo resets, credentials are absent and no requests occur during restore.

## Running the suites

Run `pnpm test` for Vitest. Use the .test.ts or .test.tsx suffix. Component tests opt into jsdom with a file directive and use Testing Library. The shell component test stubs canvas drawing and ResizeObserver. Playwright exercises the real canvas.

From the repository root, after a frozen install, run

```sh
pnpm exec playwright install --only-shell chromium firefox webkit
pnpm build
pnpm test:browser
```

On Linux CI, add `--with-deps` to the browser installation command. Playwright starts a temporary Vite preview on 127.0.0.1:4173. Leave the port free. Rebuild after changing application source. Append `--project=firefox` to run a single engine. These tests cover the built shell, theme change, resizing and plain TypeScript navigation. They do not replace release testing on Safari or Edge.

## Network isolation

Vitest installs the MSW Node server in tests/network.ts for each test file. Register synthetic handlers within a test using server.use, as in tests/network.test.ts. Handlers reset after each test. Keep tests sharing these handlers sequential. Unexpected requests fail teardown even if the caller catches the error.

Use the .spec.ts suffix for Playwright and import test and expect from ./fixtures inside tests/browser. The context blocks service workers and permits only local static resources by default. Mock future API calls explicitly with page.route and synthetic responses. The browser guard aborts and records unexpected HTTP requests and checks the list after each test. To verify either guard, temporarily add a test that catches the rejection from an unmocked fetch. Confirm the test fails with “Unexpected HTTP requests” and discard the temporary test.

## Entity menus

Run `pnpm test:browser tests/browser/context.spec.ts` after building. Check single and grouped selection, mixed-type restrictions, keyboard focus, undoable pinning and removal, and menu bounds after dragging a card into each viewport corner. The configured workspace case intercepts synthetic requests and checks that opening a menu sends nothing. Compare the [single](images/context-dark.png) and [same-type](images/context-light.png) menus.

## Federated search

Run `pnpm test tests/search.test.ts` for abort propagation, mapping validation, cursor recovery, deduplication and grouped history. The browser suite in `tests/browser/search.spec.ts` checks offline selection across type filters, stale continuations and two configured endpoints using intercepted synthetic responses. Confirm that typing sends no live requests before submission and retry calls only the failed endpoint.

## Empty start and navigation

Run `pnpm test:browser tests/browser/onboarding.spec.ts` against a fresh build. The suite checks all three starting points by keyboard under the network guard, local summary review without mounting a graph, Escape and focus return, and cancellation or confirmation of scenario and home navigation. The unload test checks cancellation of the event. Actual browser prompts depend on browser settings and prior user interaction. See the [light home screen](images/start-light.png) and [discard prompt](images/discard-light.png).

## Banking fixtures

Call `createBankingFixture()` from [banking.ts](../apps/web/src/demo/banking.ts) to obtain fresh synthetic records. The default seed is 42. A different unsigned 32-bit integer changes the background payment destinations and amounts while preserving IDs and the eight scenario payments. Dates use UTC, and amounts are whole Danish kroner. No data is generated on import.

The 1,940 records comprise 100 customers, 20 companies, 180 accounts, 1,500 payments, 80 devices and 60 addresses. Resolve each payment's senderAccountId and receiverAccountId through accounts, then follow ownerIds to customers or companies. Joint account A180 is reserved for the ownership path. The [mock connector](../apps/web/src/demo/mock.ts) serves these records in memory. Run `pnpm test tests/mock.test.ts` for configured requests and isolation checks. The browser test in `tests/browser/mock.spec.ts` disconnects the network after loading the app and follows all four paths under the request guard. The archived prototype keeps its existing dataset.

| Investigation | Reproducible path |
|---|---|
| Shared device | Henrik Larsen (U101) and Peter Madsen (U103) use MacBook Pro D001. |
| Circular transfers | P401–P403 go from U101 to U102 to U103 and back to U101. |
| Common recipient | P404–P406 connect U104, U105 and U106 to Strand Design (C003). |
| Indirect link | U107 pays C001 via P407 and U108 pays C002 via P408. Both companies own A180. |

Run `pnpm test banking.test.ts` to check the counts, IDs, seed behaviour, references and paths without any API access.

Run `pnpm test tests/details.test.ts` to verify request counts by policy, replay, identity checks and stale response handling. The offline browser test in `tests/browser/details.spec.ts` also checks that a failed manual request leaves payment fields visible and retry succeeds.

## Offline graph fixtures

Run `pnpm benchmark:fixtures 42` from the repository root or use `node tests/performance/benchmark.ts 42` directly with Node 24 or 26. The runner needs no external services or dependencies. The optional unsigned 32-bit seed defaults to 42. Run from a clean checkout so the recorded revision identifies the measured code.

The [generator](../tests/performance/graph.ts) accepts `mvp` or `exploratory` and returns plain entities and directed links. A ring makes every entity reachable. Each entity has two more distinct outgoing links selected by seed. This regular topology provides reproducible input for later engine tests. It does not model banking activity or highly connected hubs.

| Scale | Entities | Links | Generation median | JSON serialization median |
|---|---:|---:|---:|---:|
| MVP | 1,000 | 3,000 | 0.1950 ms | 0.1867 ms |
| Exploratory | 10,000 | 30,000 | 1.6726 ms | 1.7843 ms |

The [seed 42 baseline](fixture-baseline.json) records the source revision, Node version, hardware, platform, raw times, UTF-8 byte counts and SHA-256 fingerprints. Each size runs three warmups and five measured iterations. Timings use performance.now() and exclude hashing and file output. The tests compare the graph fingerprints and check the report structure without timing thresholds. Keep the report and table together when intentionally changing the dataset.

These figures cover fixture preparation only. See the [interactive benchmark](PERFORMANCE.md) for rendering, picking, physics, frame times and memory. Run `pnpm test tests/performance` for the focused regression suite.

## Offline recovery checks

Run `pnpm test tests/recovery.test.ts` for cancellation, concurrent requests, stale results and request failures. Browser tests in `tests/browser/recovery.spec.ts` exercise the built banking preview without an external API.

Append `&recovery=slow`, `&recovery=timeout`, `&recovery=401`, `&recovery=403`, `&recovery=429`, `&recovery=500` or `&recovery=malformed` to `?banking`. Search for **Payment** and choose **Load more**. Only the first continuation per scenario simulates an interruption. The slow example takes five seconds. The timeout example exceeds the 30-second deadline. **Renew demo session** retries the simulated 401 without requesting credentials. No example sends data over the network.

## GitHub domain check

Run `pnpm test tests/github.test.ts` offline. The [repository search](../tests/fixtures/github/repositories.json) and [issue list](../tests/fixtures/github/issues.json) fixtures preserve a subset of the documented response shapes with fictional values. The test uses [github.json](../configurations/github.json) and the public engine exports. Search returns an envelope with `items`. The [issues endpoint](https://docs.github.com/en/rest/issues/issues#list-repository-issues) returns an array that can include pull requests. The mapping retains the `pull_request` field on the issue record.

Expect four entities and four directed links. The repository and author deliberately share a numeric ID. Their types keep them separate. Both results share an author, and replaying a row adds no duplicate links. A null user invalidates the batch because the opened link requires an author.

### Optional live response check

Run these two read-only requests manually, outside CI, if you want to compare public response shapes. They contact GitHub directly without credentials. They do not exercise an Unravel REST connector or change the banking preview.

```sh
curl -q -i 'https://api.github.com/search/repositories?q=repo%3Amicrosoft%2Fvscode&per_page=1'
```

Check that the first item has a numeric `id`, `owner.login` of `microsoft` and `name` of `vscode`. Use those two text fields for the configured issues path.

```sh
curl -q -i 'https://api.github.com/repos/microsoft/vscode/issues?page=1&per_page=20'
```

Look for numeric `id` and `number`, a title, and nested `user.id` and `user.login` on a populated row. Record only whether the shapes match. Keep live data out of fixtures and logs.

Unauthenticated [search](https://docs.github.com/en/rest/search/search#rate-limit) allows up to 10 requests per minute. The [core limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) is 60 requests per hour per IP. Inspect each response's `x-ratelimit-resource` and `x-ratelimit-remaining`. Stop on 403 or 429. Respect `retry-after` in seconds or wait until `x-ratelimit-reset` (Unix seconds) when the quota is exhausted. Do not retry automatically.

## Expansion pages

Run `pnpm test:browser tests/browser/expansion.spec.ts` against the built app. In Shared device, open U101’s payments from the card menu. Follow P401 to U102, then return to U101 in search. Compare the first ten rows in [dark](images/expansion-dark.png) and [light](images/expansion-light.png) themes. Load the remaining seven payments and verify that undo removes just those seven. Redo restores 25 entities and 24 connections.

## Bulk expansion

Run `pnpm test tests/bulk.test.ts` for concurrency, cancellation, stale parents, cursor history and consolidation. Run `pnpm test:browser tests/browser/bulk.spec.ts` after building. Compare the [success panel](images/bulk-dark.png) and [partial failure](images/bulk-light.png) using `?banking&recovery=bulk`. The mock fails Peter’s first customer action once per scenario. Retry should leave Henrik’s page unchanged.

## Floating inspectors

Run `pnpm test:browser tests/browser/inspector.spec.ts` against the built app. The suite captures clipboard writes inside the test page and simulates unavailable clipboard access. It checks ordered fields, long literal text, nested JSON, dismissal, search focus and the raw record before and after loading payment details. In **Parallel transfers**, inspect P420, P1547 and P672 individually and compare their IDs, amounts and accounts. See the [customer fields](images/inspector-dark.png) and [transfer JSON](images/inspector-light.png).

## Discovery and graph changes

Run `pnpm test tests/motion.test.ts tests/events.test.ts tests/expansion.test.ts` for fade timing, interrupted removals, parallel links, event ordering and request counts. Run `pnpm test:browser tests/browser/discovery.spec.ts` after building to exercise the offline address example with and without reduced motion. Check the [dark](images/discovery-dark.png) and [light](images/discovery-light.png) highlights. Only the new link should stand out, and undo and redo should leave it unhighlighted.

## Host adapters

Run `pnpm test tests/adapters.test.ts` to check headless use, independent replacement, signal cancellation, input isolation and disposal. After building, run `pnpm test:browser tests/browser/adapters.spec.ts` to check the React search shortcut and the plain TypeScript example at `vanilla.html?adapters`. Compare the [dark](images/adapters-dark.png) and [light](images/adapters-light.png) versions. Confirm a change in one graph leaves the other graph’s selection, output and undo state intact.

## Workspace downloads and restoration

Run `pnpm test:browser tests/browser/workspace.spec.ts` after building. In the banking preview, move a card, pan, then open **Unravel → Save workspace**. Compare [dark](images/save-dark.png) and [light](images/save-light.png). Check the downloaded file offline and review its summary from the home screen. The configured workspace test checks that synthetic session credentials stay out of the download. The engine tests in `tests/workspace.test.ts` validate the file schema, round trip records and layout, and cover invalid graphs and file size limits.

Try **Unravel → Open workspace** after editing the graph. Compare the [dark](images/open-dark.png) and [light](images/open-light.png) dialogs. Verify that a broken file disables replacement and that closing preserves redo. Confirm a valid replacement offline and save again. The two files should match except for the timestamp. Check that the first edit can be undone back to the restored graph.

## Refresh

Run `pnpm test:browser tests/browser/refresh.spec.ts` after building. Compare the [request review](images/refresh-dark.png) and [results](images/refresh-light.png) in Shared device. Verify that a pinned card and its neighbours keep their coordinates through refresh, undo and redo. The restored REST case cancels an incomplete batch before testing a mix of successful, missing and failed responses. Engine coverage in `tests/refresh.test.ts` includes endpoint matching, stale revisions and undo capacity.

## PNG export

Run `pnpm test:browser tests/browser/png.spec.ts` against a production build. Compare the [dark](images/png-dark.png) and [light](images/png-light.png) previews. Pan and zoom until a card is offscreen. Verify that both resolutions include the entire graph, especially the loop and curved labels in Parallel transfers. The tests decode the downloaded image, inspect the background and margins, and compare the saved camera and layout before and after export. See `tests/png.test.ts` for image limits and extreme aspect ratios.

## Workspace menu

Run `pnpm test:browser tests/browser/workspace-menu.spec.ts` after building. Compare the [menu](images/workspace-menu-dark.png) and [clear confirmation](images/workspace-menu-light.png). Check keyboard navigation past disabled actions, cancellation, single-step undo and redo, and an empty workspace saved and reopened offline. In a configured workspace, verify that clearing keeps the session credential and that going home warns about unsaved changes.

## End-to-end investigation journeys

Run the two journeys against a production build in Chromium, Firefox and WebKit.

```sh
pnpm build
PLAYWRIGHT_HTML_OPEN=never pnpm test:browser tests/browser/journeys.spec.ts --reporter=list,html
pnpm exec playwright show-report
```

- Follow a payment from an empty workspace through two simulated APIs. Reopen the downloaded file offline in a fresh application session and verify that credentials and undo history are absent. Reconnect for a partial refresh, then undo, redo and export offline.
- Open the banking preview, disconnect and clear the graph. Add U101 and U103, expand both together and inspect each connection to the single shared device D001. Verify undo and redo before exporting.

Both tests load the application shell before disconnecting. They exercise offline investigation with synthetic data. Cold startup without a server and manual Safari and Edge checks are separate concerns.

Download the `playwright-report-<attempt>` artifact from the GitHub Actions run within 14 days. Extract it and run `pnpm exec playwright show-report <extracted-directory>`. Filter by `journeys.spec.ts` and open each result to inspect the exported graph PNG.

## Desktop accessibility

See the [desktop review](ACCESSIBILITY.md) for installed browser observations, automated contrast and motion checks, screenshots and known limitations.

## Privacy and runtime licenses

Follow the [production review](PRIVACY_REVIEW.md) to reproduce the offline network trace and verify the notices in both build outputs.

## Guide verification

Follow [the setup and examples](EXAMPLES.md) in a fresh clone. Run `pnpm test:examples` to exercise the shipped JSON configurations and compile the TypeScript and React excerpts against the public workspace package. The compiler supplies host declarations for the excerpts. The executable fixture tests and real browser journeys check behavior separately.

After building, leave port 4173 available for Playwright's temporary server and run the walkthrough checks.

```sh
pnpm exec playwright install --only-shell chromium
pnpm test:browser tests/browser/expansion.spec.ts tests/browser/adapters.spec.ts tests/browser/journeys.spec.ts tests/browser/workspace.spec.ts --project=chromium
```

## Static hosting

Follow the [distribution checks](DISTRIBUTION.md#verify-the-distribution) for root and project paths, module loading and offline exploration.
