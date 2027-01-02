# Follow a payment and connect your own data

Use the banking preview to explore a graph immediately. Use the fixture tests to change a JSON mapping or integrate the engine without sending data to a live API.

## Build from a fresh clone

Use Git, Node.js 24 or later and pnpm 11.25.0, the version pinned in [package.json](../package.json). If pnpm is missing, install it with `npm install --global pnpm@11.25.0`. Run these commands in a terminal.

```sh
git clone https://github.com/henrikvindshoj/Unravel.git
cd Unravel
pnpm install --frozen-lockfile
pnpm test:examples
pnpm build
pnpm --filter @unravel/web preview --host 127.0.0.1 --port 4174 --strictPort
```

Open [the home screen](http://127.0.0.1:4174/) while the server is running. Stop it with Ctrl+C. If 4174 is busy, use another free port in the command and links. After editing the app or bundled preview JSON, rebuild and reload. The fixture tests read files directly.

## Follow one payment in the browser

Choose **Open banking preview**. Start in **Shared device** with 7 entities and 6 connections. The [bundled configuration](../apps/web/src/demo/preview.json) and [local connector](../apps/web/src/demo/mock.ts) serve synthetic records. No sign-in is needed. The walkthrough works offline after the app has loaded.

| Action | Expected result |
|---|---|
| Right-click Henrik Larsen (U101) and choose **Outgoing payments**. | The first ten payments bring the graph to 17 entities and 16 connections. |
| Search for `P401`, click its result name and choose **Receiving customer**, then **Add all**. | The receiver U102 joins the graph. The count is 18 entities and 17 connections. |
| Search for `U101` and click its name. | Open **Outgoing payments**. The first ten payments are already checked. |
| Choose **Load more** in the list, then **Add all (7)**. | The last seven payments bring the graph to 25 entities and 24 connections. |
| Choose **Undo**, then **Redo**. | The count returns to 18, then 25. Neither step requests more data. |

Clicking a result name inspects it. Checking the box selects it for addition. The [browser test](../tests/browser/expansion.spec.ts) follows this sequence.

## Try a configuration file

From home choose **Load configuration** and select [banking-access.json](../configurations/banking-access.json). Review the API origins and choose **Start empty workspace**. Open the bank token prompt, check the destination, then cancel. These are placeholder servers. Do not enter real credentials. Use the fixture tests below to simulate a successful request.

For your own API, copy [banking.json](../configurations/banking.json), replace the API base URL with a trusted HTTPS endpoint, and match the search path and `resultsPath` to the response. Set each entity's `id` to a stable field. Check the [configuration reference](configuration/README.md) before adding actions. Load the copy, review the origin and start a workspace. Enter a query and press Enter. The API must allow the app origin through CORS. A file opened in the app can contact real services, including the GitHub sample.

## Run the developer examples

Run `pnpm test:examples` from the repository root. Start with [the executable examples](../tests/examples.test.ts). Each test loads a configuration through the public engine, selects a single fixture result, and disposes its own instance. The HTTP fixtures run only in the tests. Unexpected network requests fail the suite. The [integration reference](integration/README.md) explains the individual calls.

### Payment cards and offset paging

[banking.json](../configurations/banking.json) maps search results from `items`. The test searches for Henrik and adds U101. Creating the payments expansion sends no request. The first call to `loadMore()` sends `offset=0&limit=20`. The second starts at 20 and returns one remaining row. The short page ends the batch. Following P401's **Receiver** action gives 23 entities and 22 connections.

The two page sizes in this guide are intentional. The browser preview slices 17 local payments in groups of ten. The REST test generates 21 payments and uses offsets of 20. Both wait for the user to request the next page. The [cursor example](configuration/README.md#cursor-and-next-url-examples) also runs against a fixture and verifies that `a+/=` arrives encoded exactly once.

### Direct connections and authentication

[banking-access.json](../configurations/banking-access.json) represents that same payment as a **Direct transfers** link. Compare the mappings for a row with an outer payment ID and a nested receiver.

| Mapping | Source | Destination | Link ID |
|---|---|---|---|
| `payments` in banking.json | `$source` is customer U101 | `result` is payment P401 from the whole row | P401 |
| `transfers` in banking-access.json | `$source` is customer U101 | `result` is customer U102 from `receiver` | P401 |

The bank search uses a bearer token. The transfer request uses the partner's `X-Partner-Key`. Both declarations use the lookup name `session`, but each has a different API and origin. The test confirms that a missing partner key stops dispatch, then sets a synthetic key and retries the same action. Only the partner header goes to the partner. The result is one transfer between two customers.

In a host, use [runtime credentials](integration/README.md#runtime-credentials) after confirming each destination. Keep values out of JSON, source control and URLs. Clear the session on teardown. Saved workspaces exclude session credentials but retain configuration and full records.

### Multiple aliases and a custom connector

The GitHub test copies [github.json](../configurations/github.json) and assigns the connector name `fixture`. It registers a handler with `engine.registerConnector` and passes `engine.connectors.names` to `loadConfiguration`. Omitting the trusted name fails validation. The handler checks the endpoint template, variables and page parameters, honors cancellation and returns local JSON. Configuration files cannot install a connector.

Search finds [example-lab/atlas](../tests/fixtures/github/repositories.json). Its **Issues and pull requests** action maps each [row](../tests/fixtures/github/issues.json) twice. The alias `result` selects the issue and `author` selects its nested `user`. The links run from `$source` to `result` and from `author` to `result`. Both rows share author 101. Repository 101 remains distinct because identity includes the type. Expect four entities and four connections.

### Embed the graph

The workspace app imports `@unravel/engine` from [the local package](../packages/engine/package.json). Open [Two embedded graphs](http://127.0.0.1:4174/vanilla.html?adapters). Find Henrik under Household. Choose JSON under Business and find Operations. Remove Henrik through the context menu and undo. The Business output stays unchanged. Compare [plain TypeScript](../apps/web/src/embedded.ts) with the [React host](../apps/web/src/Banking.tsx). The [adapter tests](../tests/browser/adapters.spec.ts) exercise both hosts.

## Troubleshooting

| Symptom | Check or recovery |
|---|---|
| A file loads but the canvas is empty | A configuration defines a workspace. Search and add a result, or open the banking preview for seeded data. |
| Unknown connector | Register it in the host before loading, then pass the registered names to validation. Only the bundled banking preview provides its demo connector automatically. |
| Search succeeds but mapping fails | Check the envelope at `resultsPath`, the row index, nested alias paths and IDs. A missing author rejects the entire GitHub page. Fix the data and retry. |
| A page repeats or Load more ends early | Reuse the same batch, check the configured query names and verify whether the API returns a total, a token or a next URL. Never pre-encode the cursor. |
| No request or a 401 | Confirm the API and origin in Settings. Set the required token or key and explicitly retry. For 403, check permissions. |
| Network error | Check HTTPS, the base path and CORS, including authorization headers. Use the final endpoint directly because redirects are rejected. |
| Only the example tests work | The simulated servers exist only inside the test process. Use the bundled preview or configure an API you control. |


## Browse and manage connections

Open **Direct transfers** in the details for U101. The first ten transfers appear in the list. Choose **Load more** to see the remaining three. Loading pages and checking boxes leave the canvas unchanged. The list retains loaded pages while you inspect this card. Switching cards starts a fresh list from the first page.

- Check the transfers you want and choose **Add selected**. **Add all** adds the remaining loaded connections. **Select all** toggles the loaded list, including existing connections.
- Reopen the list and uncheck a transfer marked **On canvas**. Choose **Remove** to remove that connection. If you also checked new transfers, **Apply changes** commits both operations together.
- The inspected card, pinned cards and cards with other connections stay on the canvas. Unpinned endpoints left without connections are removed. These changes affect only the workspace.
- **Cancel** or Escape discards pending selections. **Undo** reverses the last confirmed change. Right-click expansion adds a page immediately and tracks its own position.

## Filter loaded connections

Open **Outgoing payments** for U101. **All fields** searches text in displayed labels, scalar fields on the related records and links, and nested values referenced by configured properties or templates. Plain text matches part of a value, ignoring case. With wildcards the pattern matches the whole value. Use `?` for one character and `*` for zero or more. For example, `A?ice*` finds Alice Holm and Alice Berg.

Choose a field for more precise comparisons. Numeric JSON values support equal, greater, less and inclusive comparisons. Try **Amount** → **Greater than** → **5000**. ISO dates and timestamps support on, before, after and inclusive day comparisons. The comparison uses the calendar date written in the record. Mixed types and numeric strings are treated as text.

Filtering runs locally. **Load more** applies the same filter to the next batch. **Select matches** and **Add matches** affect only matching rows. Earlier selections remain pending even if hidden, and the explorer shows their count. Clear the filter to review all pending changes before applying them.

## Expand one more level

Find Peter Larsen (U183) in the banking preview. Add his **Outgoing payments** above DKK 5000. Under **Outgoing payments**, choose **Expand** beside **Payment · 5 on canvas**. Leave all five checked or choose a subset, then check **Receiving customer**, **Receiving company** or both.

- **Preview** loads one page per selected payment and action. Filter the combined list, load more or add selected rows. Each row starts with the payment ID. Existing links stay checked.
- **Expand all** follows all pages for the selected actions. This can make many requests. Cancel before completion to leave the graph unchanged.
- Both paths stop after one level. Shared receivers appear once with separate links. One **Undo** reverses the addition.

The group includes matching links anywhere on the canvas, including outside the viewport. It excludes payments that were only previewed. Unravel matches the configured link type, direction and endpoint types, so actions with identical mappings share a group of candidates. Each expandable target type has its own control.

## Layout after expansion

The banking scenarios start with arranged examples. When you add a card or a connection, Unravel releases the starting positions and uses the same layout settings as a configured workspace. Unpinned cards can move while the engine reduces crossings and routes links around cards. Dense graphs and pinned cards can still limit the available paths.

The camera follows the graph as it settles. On desktop it reserves room for the open inspector and uses the full width again when you close it. Opening and closing details without expanding preserves your manual view. Pan or zoom to take control while the graph moves.
