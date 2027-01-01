# Configuration 1.0

This is the production contract. The archived prototype uses a separate inline dataset. Start with [banking](../../configurations/banking.json) for the desired API shapes or [GitHub](../../configurations/github.json) for multi-entity mapping. The bank hostname is illustrative. Neither sample contains credentials.

Run the [fixture walkthrough](../EXAMPLES.md) to compare the same payment mapped as a card or a connection, and see two row aliases share an author. It also covers missing credentials, paging and recovery.

## Search endpoints

Each entry in `search` declares a request and its result mapping. Provide a distinct `label` to identify a failed endpoint. **All types** queries every entry. Selecting a type limits requests to entries that map that type. One checked result adds the entire mapped row, including any associated entities and links. Review API origins before submitting a query. See the [offline banking configuration](../../apps/web/src/demo/preview.json) for six search definitions with their own cursors.

## Loading and validation

Choose a local file or a direct public HTTPS link in [Load configuration](../images/load-dark.png). The app reads up to 1 MiB of UTF-8 JSON, validates it and presents a [review before replacement](../images/load-light.png). Only confirmation switches to a fresh empty graph. Cancelling discards the candidate. A cancelled download cannot replace a later selection.

The engine exports `loadConfiguration(source, { signal, connectors })`. Supply a File or Blob for local use, or a string for HTTPS. Both options are optional. The promise resolves to a validated configuration without modifying the workspace. Abort the signal to cancel. A `ConfigurationLoadError` carries a message and an `errors` array with field diagnostics when available.

URL loading performs a single GET without cookies, HTTP authentication, referrer or redirect following. The server must allow cross-origin reads through CORS when hosted on another origin. URLs with embedded user information or fragments are rejected. Use public links without tokens or private data. The loader never contacts APIs listed in the loaded document.

Call `validateConfiguration` from `@unravel/engine` with parsed JSON. It returns an empty array for a configuration that passes schema and reference checks, or a list of `{ path, message }` errors. For example, a missing link identity points to `$.entities.customer.actions.payments.map.links[0].id`. Indexes start at zero. Names containing punctuation use quoted brackets.

The engine compiles the bundled draft 2020-12 schema with Ajv on first use and reuses the validator. It leaves the input unchanged and never fetches a document’s `$schema` URL. Only the chosen authentication and pagination variants contribute field errors.

The [banking preview](../../apps/web/src/demo/preview.json) validates its bundled settings before generating synthetic data. The preview registers the local `mock` connector for the demo API. Its configured actions and detail requests resolve against synthetic data. The reserved bank.invalid URL is only used to construct requests in memory. See example errors in [dark](../images/configuration-dark.png) and [light](../images/configuration-light.png) mode.

### References and template scopes

After the schema check succeeds, the engine checks every search, action, details request and refresh. Names are case-sensitive. A failed lookup reports the field path and the names available in that scope. See the [dark](../images/references-dark.png) and [light](../images/references-light.png) preview examples.

- The default connector is `rest`. Pass additional trusted names with `validateConfiguration(data, { connectors: ["mock"] })`. These names apply to that call only. Validation never registers or invokes a connector.
- Map entity and link types must exist in the corresponding configuration dictionaries. Link endpoints must name entity aliases in the same map. Entity actions, details and entity refresh may also reference `$source`. Search and relationship refresh have no source card.
- Search endpoints and JSON body values may use only `{{query}}`. Entity requests use the source record. Relationship refresh uses the relationship record. Base URLs and JSON keys are literal.
- Record templates allow dot paths such as `{{owner.login}}` in request values, entity titles and subtitles, and relationship labels. The root `query` is reserved for search. Expressions, unmatched delimiters and prototype access are rejected.

The engine cannot determine which fields exist on a future API record from a card’s display properties. Check required values when resolving a request. Passing validation does not authorize network access. Transport must still verify origins, headers and credentials.

## Entities and relationships

Entity keys identify types. The id property points to an own-property path within the mapped record. Titles and subtitles use double braces around field paths. A missing display value becomes empty. Missing identity or request variables are errors. Ordered property descriptors control card and details visibility independently. Values render as text. Use built-in icon names and six-digit colours. A relationship declares label, direction, stroke and optional fields. Use a configured stable transaction ID to keep multiple edges separate.

### Resolving display text

The engine exports three helpers for JSON records.

- `resolvePath(record, "ownership.joint")` returns the original value or `undefined` for an unavailable path. It reads only enumerable own data properties. A numeric segment can address an array element. It skips getters, inherited properties and the reserved segments `__proto__`, `prototype` and `constructor`.
- `interpolateRecord(record, "{{ownership.names}}")` substitutes text once. Values containing markup, dollar signs or additional braces stay literal. Render the result with a text API. Missing, null and non-scalar values contribute empty text. Numbers and booleans retain their string representations, including `0` and `false`.
- `resolveFields(record, properties)` keeps the supplied order and visibility flags, including repeated paths with distinct labels. It omits fields hidden on both surfaces. The preview uses an em dash for an empty row value and the entity ID for a missing title.

For example, the banking preview shows `ownership.ids` on account cards and in details. It shows `ownership.joint`, `payments.sent` and `payments.received` only in details. A direct transfer resolves its own label and fields from the relationship record.

## APIs and requests

Each API has an HTTPS base URL and optional registered connector name, defaulting to REST. Use authentication type none, bearer or apiKey. For bearer and apiKey specify a credential lookup name. For apiKey also provide a header. Never put secrets in configuration. Show the resolved origin before prompting. A leading slash in endpoint appends to the API base path. Reject scheme changes, protocol-relative paths, traversal and foreign origins, including after URL resolution. The REST connector rejects all redirects and omits browser cookies. The [access example](../../configurations/banking-access.json) uses the same lookup name on two fictional origins. The two values remain independent. Enter a raw bearer token or API key using printable ASCII without spaces. Custom key headers must start with a letter and use letters, digits, hyphens or underscores. Use a dedicated header such as `X-API-Key`. Browser-controlled and reserved transport headers are rejected. See [runtime credentials](../integration/README.md#runtime-credentials).

Search requests use the reserved query variable. Entity actions use the source record. Resolve dot-separated segments using own properties only. Disallow prototype keys and encode interpolated path and query values once. Default method GET. POST is for read operations only. Choose only endpoints documented as read-only by the provider. The engine cannot infer server-side effects. GET requests cannot include a body. For POST, a complete placeholder such as `{"filter":"{{criteria}}"}` preserves the JSON type of the supplied value. Embedded placeholders in strings require scalar values. Substitution runs once. Missing variables, unsafe keys and bodies larger than 1 MiB fail before dispatch. See [public REST requests](../integration/README.md#public-rest-requests). Use resultsPath to select an array or singleton and totalPath for an optional total. Absent resultsPath selects the whole response.

## Mapping

Call `normalizeResults(configuration, request.map, rows, sourceKey)` from `@unravel/engine` after validating the configuration. Pass an array of parsed result objects, wrapping a single result in an array. Omit the source key for search. The function returns `{ entities, relationships }` without editing the graph or making requests. To commit, batch entity upserts before relationship upserts. The graph checks that referenced source cards still exist.

Map each result independently. Entity aliases select either the result or a nested record via path. Each link references two aliases or the existing $source card. Search has no source. The optional link path selects the raw link record relative to the result. Resolve its id and label there. Action names are local to the type and require display labels.

Aliases expire at the end of each row. Each configured ID must resolve to a nonblank string or safe integer. Integers become strings and string IDs retain leading zeroes. Repeated identities keep their first position and the last complete record. Link identity includes both ordered endpoints, link type and link ID. This preserves parallel transactions, reverse links and self-loops.

An incomplete row rejects the whole call with a `MappingError` containing a zero-based `row` and a `path` identifying the mapping or record field. Rows must be plain JSON objects. The engine allows up to 1 MiB per row measured as compact UTF-8 JSON and up to 64 nested containers below the root. It rejects prototype keys and accessors.

For example, the banking payments action maps this item to a payment linked to its sender. The transfers action maps the nested receiver to a customer and uses the outer item as the edge.

```json
{"id":"P401","amount":"1250","date":"2026-11-24","receiver":{"id":"U102","name":"Alice Holm","city":"Copenhagen"}}
```

Set `entities.<type>.details.request` to retrieve supplemental fields for one typed ID. Omit the entire `details` block for records that need no extra request. The optional `details.policy` determines when the request runs.

| Policy | Trigger | Banking example |
| --- | --- | --- |
| `inspect` (default) | Each time the inspector opens | Customer account count |
| `add` | Before committing a new graph entity, once per addition | Account payment total |
| `manual` | Only when the user chooses **Load details** | Payment reference |

Inspection and manual results last only for the open inspector. Additions include the resolved fields in the graph record, so undo and redo need no further request. On failure, existing fields remain visible and the user can retry.

Declare a `refresh` request on each entity or relationship type you want to update. See the customer definition in [banking.json](../../configurations/banking.json). Template variables come from the stored record. Supply a complete replacement record in a single result row. The mapped type and ID must match. Connections also require matching typed endpoints in the same direction. Other mapped records are ignored.

A 404, 410 or empty result marks the record missing. Mismatched identities, multiple results and request failures leave existing data intact. Records without a refresh mapping are skipped. The banking demo uses its local records for all six entity types and accepts older demo files that predate refresh mappings.

## Pagination

| Type | Parameters | Stop rule |
|---|---|---|
| page | parameter, limit, start defaults to 1 | Short page or total reached |
| offset | parameter, limit, start defaults to 0 | Increment by returned count until exhausted |
| cursor | parameter and cursorPath, optional limit | Missing or empty token |
| next | nextPath | Missing or empty URL |
| local | size | Last local slice |

The default size is 20. For page and offset requests set distinct query names in `parameter` and `limit`. For example, `{"type":"page","parameter":"p","limit":"per_page","start":0}` requests pages 0, 1, 2 and so on. Offset requests advance by the number of rows returned. A nonzero starting offset counts against the reported total.

For page and offset modes, set `totalPath` on the request to read a non-negative integer from the response, for example `meta.count`. Without a total, a short page ends the batch. A full final page may require one more user-initiated request to establish that no rows remain. With a known total an offset request can continue through short batches. An empty response array always ends the batch.

Without pagination, or with `{"type":"local"}`, the engine fetches once and slices the returned rows locally. Only the active batch holds overflow. A new search or expansion starts a fresh batch. See [loading results](../integration/README.md#loading-results).

### Cursor and next URL examples

For a response such as `{"items":[{"id":"U101"}],"meta":{"after":"a+/="}}`, set `resultsPath` to `items` and use the following pagination object.

```json
{"type":"cursor","parameter":"after","cursorPath":"meta.after","limit":"take","size":20}
```

The first request sends `take=20`. Each subsequent **Load more** sends the returned string in `after`, encoded once. Omit `limit` if the server controls page size. Preserve whitespace and punctuation in tokens. Supply the original string without URL encoding.

For a response containing `links.next`, use `{"type":"next","nextPath":"links.next"}`. The link supplies the entire next GET URL, including its query. Relative references resolve against the previous page URL. An absolute URL must stay on the configured HTTPS origin and beneath its base path. For example, with base `https://bank.example.test/api`, a root-relative link must include `/api/`. Protocol-relative links, embedded credentials, fragments and traversal are rejected.

For both modes the continuation determines whether more rows are available, even after an empty or short page. Missing, null and empty-string continuations end the batch. Repeated continuations and malformed links reject that page without advancing. Each new batch starts with its own history. No continuation is followed automatically.

## Layout spacing

The web app automatically moves unpinned cards when you expand a JSON workspace. It tries to leave straight paths open, then bends connections around remaining obstacles. Pin cards to keep their positions. Pause physics to arrange the graph manually. Reduced motion skips the animated transition.

The optional top-level `layout` object accepts these defaults in world units.

```json
{
  "layout": {
    "spacing": 88,
    "connectionSpacing": 14
  }
}
```

Set `spacing` from 0 to 200 for the minimum gap between movable cards. Set `connectionSpacing` from 0 to 100 for preferred clearance around paths and labels. More space can mean smaller text when fitting the whole graph. Crossings can remain, especially with pinned cards or [large graphs](../ARCHITECTURE.md).
