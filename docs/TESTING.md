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

## Banking fixtures

Call `createBankingFixture()` from [banking.ts](../apps/web/src/demo/banking.ts) to obtain fresh synthetic records. The default seed is 42. A different unsigned 32-bit integer changes the background payment destinations and amounts while preserving IDs and the eight scenario payments. Dates use UTC, and amounts are whole Danish kroner. No data is generated on import.

The 1,940 records comprise 100 customers, 20 companies, 180 accounts, 1,500 payments, 80 devices and 60 addresses. Resolve each payment's senderAccountId and receiverAccountId through accounts, then follow ownerIds to customers or companies. Joint account A180 is reserved for the ownership path. The future mock connector will adapt these normalized records to endpoint response shapes. The archived prototype keeps its existing dataset.

| Investigation | Reproducible path |
|---|---|
| Shared device | Henrik Larsen (U101) and Peter Madsen (U103) use MacBook Pro D001. |
| Circular transfers | P401–P403 go from U101 to U102 to U103 and back to U101. |
| Common recipient | P404–P406 connect U104, U105 and U106 to Strand Design (C003). |
| Indirect link | U107 pays C001 via P407 and U108 pays C002 via P408. Both companies own A180. |

Run `pnpm test banking.test.ts` to check the counts, IDs, seed behaviour, references and paths without any API access.

## Offline graph fixtures

Run `pnpm benchmark:fixtures 42` from the repository root or use `node tests/performance/benchmark.ts 42` directly with Node 24 or 26. The runner needs no external services or dependencies. The optional unsigned 32-bit seed defaults to 42. Run from a clean checkout so the recorded revision identifies the measured code.

The [generator](../tests/performance/graph.ts) accepts `mvp` or `exploratory` and returns plain entities and directed links. A ring makes every entity reachable. Each entity has two more distinct outgoing links selected by seed. This regular topology provides reproducible input for later engine tests. It does not model banking activity or highly connected hubs.

| Scale | Entities | Links | Generation median | JSON serialization median |
|---|---:|---:|---:|---:|
| MVP | 1,000 | 3,000 | 0.1950 ms | 0.1867 ms |
| Exploratory | 10,000 | 30,000 | 1.6726 ms | 1.7843 ms |

The [seed 42 baseline](fixture-baseline.json) records the source revision, Node version, hardware, platform, raw times, UTF-8 byte counts and SHA-256 fingerprints. Each size runs three warmups and five measured iterations. Timings use performance.now() and exclude hashing and file output. The tests compare the graph fingerprints and check the report structure without timing thresholds. Keep the report and table together when intentionally changing the dataset.

These figures cover fixture preparation only. Browser rendering, physics, frame times and memory remain separate release benchmarks. Run `pnpm test tests/performance` for the focused regression suite.
