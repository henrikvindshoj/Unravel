# Roadmap

The release target is v0.1.0. Milestone numbers denote working increments. Review the demo and checks at each boundary. No dates are assumed.

| Milestone | Demonstration | Exit evidence |
|---|---|---|
| M0 Foundation | Empty React shell and plain engine mount | Clean install, passing gates and seeded fixtures |
| M1 Graph engine | Render and settle a fixture | Measured collisions and distinct parallel paths |
| M2 Canvas interaction | Arrange and undo a group drag | Gesture, focus and history tests |
| M3 Configuration | Switch domain by loading JSON | Valid fixtures and path-specific negative tests |
| M4 Data integration | Page and cancel requests | Mocked failure and credential-isolation tests |
| M5 Exploration | Reveal the shared device | Same-type bulk expansion and embedding demos |
| M6 Workspaces | Reopen offline and export | Round trip, refresh and PNG checks |
| M7 Release | Serve a build under a path prefix | Browser matrix, timings, notices and approval |

See [all 54 issues](BACKLOG.md). Complete foundations sequentially. Once interfaces stabilize, independent work may proceed in separate branches after prerequisites merge. Codex implements changes and maintainers review them. Automated issue processing is deferred.

## After v0.1

Prioritize optional password encryption before sensitive production use. Also consider expansion parameters, date/currency formatting, conditional styling, semantic zoom, local graph search and filters, keyboard entity list, grouping, collapse, HTML export, configuration editor, optional proxy, caching and OAuth. Reassess after observing real investigations.

Longer-term options include notes, manual records, additional layouts and connectors, timeline and graph comparisons, analytics, collaboration, WebGL, desktop delivery and plugins. No automatic discovery is planned for v0.1.
