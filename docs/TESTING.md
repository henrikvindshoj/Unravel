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
