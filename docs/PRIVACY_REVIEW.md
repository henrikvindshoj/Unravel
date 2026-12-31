# Production privacy and license review

Reviewed the static application and unbundled engine on 31 December 2026 for issue #51. The production banking preview uses synthetic records. No tracking requests or session credential exposure were observed in the exercised flows.

## Offline evidence

The [sanitized trace](offline-trace.json) comes from Playwright Chromium 161.0.8219.4 and WebKit 27.2 on macOS. Each fresh context loaded the production banking page from loopback. A network guard allowed local document and asset requests and blocked service workers. The test disconnected the context once search was available, then explored Shared device, Payment cycle, Common recipient and Joint account, including paging and undo.

| Observation | Chromium | WebKit |
|---|---:|---:|
| Startup GETs, one document, two scripts and one stylesheet | 4 | 4 |
| Requests after disconnection | 0 | 0 |
| WebSocket attempts | 0 | 0 |
| Cookies, local and session storage entries | 0 | 0 |
| IndexedDB databases and Cache Storage entries | 0 | 0 |

Counts are browser observations for this session. They exclude browser HTTP cache, extensions, host logging and operating system services. The test loads the shell before disconnecting. It does not establish offline cold startup. Reports record request methods and resource types without URLs, headers, bodies or graph records in the trace.

## Data flow and limits

- **Startup.** Inspected both HTML entries and the emitted scripts and styles. The application loads local assets. Vite's preload helper fetches module links. Schema identifiers, SVG namespaces and React diagnostic links are strings in the bundle. No analytics client, runtime CDN, remote fonts or application storage writes were found in the reviewed paths.
- **Configuration.** Local files are read in the browser. Loading an HTTPS configuration URL contacts its host. The production loader omits browser credentials and the referrer, disables caching and rejects redirects. Treat configuration files and their destinations as trusted inputs. Keep secrets out of URLs and configuration values.
- **Investigation.** Configured REST destinations receive the fields mapped into paths, queries and retrieval bodies. Search, expansion, configured detail loading and refresh can send records or identifiers to those destinations. API operators and intermediaries can log them. Review inspection and on-add settings before using a configuration. The banking mock handles its own records locally.
- **Access.** The app holds secrets in memory by API, origin, authentication mode, header and credential name. The REST connector sends the selected header only after resolving the destination. It omits ambient browser credentials and referrers, requests no caching and rejects redirects. Forget, workspace disposal and page hide clear session access. Host-supplied providers and custom connectors require separate review.
- **Outputs.** Clipboard actions copy selected data. PNG exports can reveal visible labels and fields. Plaintext workspace downloads contain embedded configuration and graph snapshots, including records that may have more fields than a card displays. Session credentials and undo history are excluded. This does not redact sensitive fields already present in records or configuration.
- **Scope.** The archived prototype is a separate application. Its embedded icon notices were checked. Its networking and any third-party host integrations are outside the production workflow tests.

The browser tests use synthetic markers to check URL and console exposure, storage before and after a simulated persisted page hide, and workspace downloads and replacement. The two-origin journey checks header separation. Connector tests cover cancellation, redirects, provider failures and echoed values. These checks do not certify every possible configuration or API response.

## Shipped notices

Both `apps/web/dist` and `packages/engine/dist` contain `LICENSE.txt` (Unravel MIT), `icon-licenses.txt` (Lucide ISC and Feather MIT) and `third-party-licenses.md`. Distribute the complete output directory. Previously the web build had Vite's package notices and the prototype's inline icon comment, but neither build shipped a standalone project or icon license.

| Runtime packages reviewed | Declared license | Web bundle | Engine dependency tree |
|---|---|---|---|
| ajv 8.21.0, fast-deep-equal 3.1.5, json-schema-traverse 1.0.0 | MIT | Yes | Yes |
| fast-uri 3.1.9 | BSD-3-Clause | Yes | Yes |
| d3-dispatch 3.0.2, d3-force 3.0.1, d3-quadtree 3.0.2, d3-timer 3.0.2 | ISC | Yes | Yes |
| react and react-dom 19.3.1, scheduler 0.28.0 | MIT | Yes | No |
| require-from-string 2.0.2 | MIT | No | Yes |

Ajv references require-from-string in its standalone Node generator. Vite excludes it from the browser bundle. The engine is compiled with external imports, so its report covers all nine installed runtime dependencies. The web report covers eleven bundled packages. Development-only tools are outside this distribution inventory.

[The build check](../tools/notices.ts) walks installed runtime dependencies, checks reviewed package names and declared licenses, matches the full notice text for each version, and compares the emitted prototype with its source. Review inventory changes on dependency updates. The browser test fetches all three public files and checks the engine report independently.

## Repeat the review

Use a frozen install with Playwright browsers available. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test tests/notices.test.ts tests/credentials.test.ts tests/rest.test.ts tests/load.test.ts tests/workspace.test.ts
PLAYWRIGHT_HTML_OPEN=never pnpm test:browser tests/browser/mock.spec.ts tests/browser/notices.spec.ts tests/browser/workspace.spec.ts tests/browser/journeys.spec.ts --reporter=list,html
pnpm exec playwright show-report
```

Open the four-pattern test in the report and inspect the **Offline network and storage audit** attachment. Use synthetic data only. Recheck the built assets, serving host and configured destinations when changing deployment or integrations.
