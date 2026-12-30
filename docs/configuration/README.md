# Configuration 1.0

This is the production contract. The archived prototype uses a separate inline dataset. Start with [banking](../../configurations/banking.json) for the desired API shapes or [GitHub](../../configurations/github.json) for multi-entity mapping. The bank hostname is illustrative. Neither sample contains credentials.

## Loading and validation

Call `validateConfiguration` from `@unravel/engine` with parsed JSON. It returns an empty array for a structurally valid configuration, or a list of `{ path, message }` errors. For example, a missing link identity points to `$.entities.customer.actions.payments.map.links[0].id`. Indexes start at zero. Names containing punctuation use quoted brackets.

The engine compiles the bundled draft 2020-12 schema with Ajv on first use and reuses the validator. It leaves the input unchanged and never fetches a document’s `$schema` URL. Only the chosen authentication and pagination variants contribute field errors.

The [banking preview](../../apps/web/src/demo/preview.json) validates its bundled settings before generating synthetic data. Its search runs locally. The API and request declarations illustrate the required structure and are never dispatched. See example errors in [dark](../images/configuration-dark.png) and [light](../images/configuration-light.png) mode.

### Further checks before enabling requests

Structural validation alone cannot verify references, resolve templates or authorize network access. The following requirements also apply when implementing configuration loading and transport.

Use the [JSON Schema](../../schemas/config.schema.json) locally. Its canonical ID is a resolver key. Register schemas in memory without remote resolution. A workspace contains one configuration. Validate all references before transport. Reject unknown keys, unsafe headers, unresolved aliases, executable expressions, missing stable IDs and unsupported connectors. Errors identify the failing JSON path, expected value and known alternatives.

## Entities and relationships

Entity keys identify types. The id property points to an own-property path within the mapped record. Titles and subtitles use double braces around field paths. A missing display value becomes empty. Missing identity or request variables are errors. Ordered property descriptors control card and details visibility independently. Values render as text. Use built-in icon names and six-digit colours. A relationship declares label, direction, stroke and optional fields. Use a configured stable transaction ID to keep multiple edges separate.

## APIs and requests

Each API has an HTTPS base URL and optional registered connector name, defaulting to REST. Use authentication type none, bearer or apiKey. For bearer and apiKey specify a credential lookup name. For apiKey also provide a header. Never put secrets in configuration. Show the resolved origin before prompting. A leading slash in endpoint appends to the API base path. Reject scheme changes, protocol-relative paths, traversal and foreign origins, including after URL resolution. Disable redirects for authenticated requests. Never send browser cookies by default.

Search requests use the reserved query variable. Entity actions use the source record. Resolve dot-separated segments using own properties only. Disallow prototype keys and encode interpolated path and query values once. Default method GET. POST is for read operations only. Substitute JSON body variables as values, never by constructing JSON source. Use resultsPath to select an array or singleton and totalPath for an optional total. Absent resultsPath selects the whole response.

## Mapping

Map each result independently. Entity aliases select either the result or a nested record via path. Each link references two aliases or the existing $source card. Search has no source. The optional link path selects the raw link record relative to the result. Resolve its id and label there. Action names are local to the type and require display labels.

For example, the banking payments action maps this item to a payment linked to its sender. The transfers action maps the nested receiver to a customer and uses the outer item as the edge.

```json
{"id":"P401","amount":"1250","date":"2026-11-24","receiver":{"id":"U102","name":"Alice Holm","city":"Copenhagen"}}
```

Detail requests default to inspection when a request is declared. Set policy to add or manual to change this. Refresh uses the explicit refresh request in the record context. Report unsupported refresh rather than silently fetching adjacent records.

## Pagination

| Type | Parameters | Stop rule |
|---|---|---|
| page | parameter, limit, start defaults to 1 | Short page or total reached |
| offset | parameter, limit, start defaults to 0 | Increment by returned count until exhausted |
| cursor | parameter and cursorPath, optional limit | Missing or empty token |
| next | nextPath | Missing or empty URL |
| local | size | Last local slice |

Default size is 20. Without pagination use local slices. Keep overflow within the active batch only. Refuse repeated continuations and next URLs outside the configured API. Never advance on failure. On a new explicit expansion fetch fresh data.
