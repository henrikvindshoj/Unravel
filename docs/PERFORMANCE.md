# Interactive performance

The v0.1 target is 1,000 entities and 3,000 relationships. The larger case is exploratory. These measurements describe a synthetic graph in one browser on one machine.

## Results

Headless Chromium 161.0.8219.4 on macOS 27.3, Apple M5 Pro, 24 GiB RAM. The viewport was 1440 × 900 CSS pixels at device pixel ratio 1. The [raw observations](interactive-baseline.json) identify the measured build by its Git revision. The benchmark bundles the public engine with Vite in production mode. It excludes React, application startup and network activity.

| Measurement | 1,000 / 3,000 | 10,000 / 30,000 |
|---|---:|---:|
| Load | 10.5 ms | 95.7 ms |
| Cold mount | 27.6 ms | 191.7 ms |
| Settle | 2,371.3 ms | 11,219.9 ms |
| Fit | 27.1 ms | 139.0 ms |
| Card pick | 4.25 µs | 31.00 µs |
| Relationship pick | 40.50 µs | 67.50 µs |
| Pan and zoom p50 | 20.9 ms | 61.1 ms |
| Pan and zoom p95 | 24.8 ms | 128.7 ms |
| Pan and zoom p99 | 37.6 ms | 144.9 ms |
| Peak sampled JS heap | 44.5 MiB | 357.8 MiB |

The initial comparison on `83e7395` used the same MVP workload. Skipping offscreen paths, arrows and labels reduced the observed p95 frame interval from 28.8 to 24.8 ms. The median stayed at 20.9 ms and p99 was essentially unchanged (37.5 versus 37.6 ms). Settling took 2.39 seconds before and 2.37 seconds after. Small changes can reflect scheduling noise. Both runs hit 51 cards and 83 relationships per grid. Only drawing is culled. Picking, layout and fit still use the full scene.

At the exploratory scale, the p95 frame interval exceeded 120 ms and sampled heap use grew about eightfold. Picking stayed below 0.1 ms per query on average, but the grid hit more cards and links (202 and 198 respectively). Hits can terminate a scan early. Prioritize rendering and layout work before raising the supported size.

## Timing budget

For repeat runs on comparable hardware, investigate an MVP median mount or fit above 40 ms, settling above 3 seconds, median per-query time above 0.1 ms per kind, or p95 frame interval above 33.3 ms. These review thresholds allow headroom over the first baseline. Repeat a breach on the same machine and compare with the previous build before attributing a regression. CI checks the calculations and visibility rules without gating on wall time. The larger graph has no release budget.

## Reproduction

Use a clean checkout with the workspace toolchain and Playwright Chromium installed. Close other intensive tasks and run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install --only-shell chromium
pnpm benchmark:interactive
```

The runner intercepts browser requests and serves only its local HTML and JavaScript. It prints summaries and writes `tests/performance/dist/report.json`. Copy the report before the next build. Use `pnpm test tests/performance tests/relationships.test.ts` for focused checks.

- Each scale uses seed 42 for the [fixture](../tests/performance/graph.ts) and force layout, one discarded warmup and five fresh pages. All links have arrowheads and captions. Each card displays a title and type.
- Load includes engine construction and a single graph batch after fixture preparation. Cold mount times initialization through the first synchronous canvas draw. Settling runs from there through the frame where physics becomes idle. Fit measures an immediate fit through its next animation frame. Both graphs reach the minimum zoom of 0.12, so the entire graph may extend beyond the screen.
- Each picking pass queries a 20 × 20 grid in CSS pixels after fit. Report the median of five per-query averages separately for cards and relationships. Misses count toward time.
- Each settled graph pans sinusoidally by up to 150 screen pixels at the initial scale and zooms from fit to three times fit and back over 40 steps. Frame times run from applying a camera change through the next animation frame callback after the renderer. Nearest-rank percentiles pool all 200 steps. They measure scheduling and canvas work, excluding any guarantee of physical display presentation.
- Other timings use the median trial. Memory is the largest sampled Chromium JS heap reading across settling and camera steps with precise memory information enabled. It includes fixtures, excludes GPU and native process memory, and can miss transient peaks. Missing readings remain null.
