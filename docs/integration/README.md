# Proposed public API

These signatures describe the target for X08. They are illustrative until the implementation reaches that issue.

```ts
const engine = new Unravel({ container, configuration, theme: "dark",
  credentials: provider, adapters: { search, contextMenu, details } })
engine.registerConnector("mock", mockConnector)
await engine.initialize()
const off = engine.on("relationshipDiscovered", ({ relationship }) => show(relationship))
await engine.addEntity("customer", "123")
await engine.expand("customer", "123", "payments")
engine.fitToScreen()
engine.pausePhysics()
engine.undo()
off()
engine.dispose()
```

Construction binds only the mount element. Registration is allowed before initialization. Provide a host-owned connector implementing execute(request, signal) returning a promise of normalized transport response data. Connectors are trusted application code and cannot be loaded by configuration. Fail duplicate registrations and unknown connector names explicitly.

| Event | Payload |
|---|---|
| entitySelected | Typed keys, primary key or null |
| graphChanged | Transaction ID and added, changed and removed keys |
| relationshipDiscovered | New relationship and existing endpoint keys |
| requestFailed | Request ID, safe error category and retryability |
| viewportChanged | World centre and zoom |

Callbacks run after consistent state commits. An unsubscribe function detaches one observer. Disposal aborts requests, unregisters listeners and releases renderer and layout resources. No global selection or credential store. Supply plain TypeScript and React lifecycle examples with the public implementation.
