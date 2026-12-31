# Desktop accessibility review

Reviewed the production banking preview on macOS 27.3 on 31 December 2026 for issue #50. The checks cover the synthetic preview and common workspace controls. They do not establish full accessibility conformance.

## Installed browser smoke tests

I operated the installed applications through macOS computer control and checked focus in the native accessibility tree. These were interactive checks outside the Playwright suite. No independent human or screen reader review was performed.

| Browser | Observations |
|---|---|
| Safari 27.3 | Shared device opened with seven entities and six connections. Payment cycle showed six of each. Switched to light, used Zoom in and Fit graph, and inspected the rendered cycle. Shift-Tab from the workspace button reached Graph canvas. Option-Tab returned to the button. Up opened the last item and Escape returned to the trigger. Pause disabled replay and Resume restored it. |
| Microsoft Edge 159.0.4402.72 | Shared device exposed the named graph and seven entities. Payment cycle switched to six entities and six connections. Activated light theme, Zoom in and Fit graph. Escape followed by Up reopened the menu on Back to home. Down wrapped to Search records. |

In each browser, I activated Search records with Return, typed P1900, and used Down and Return. The payment inspector showed Outside this view and focused Close details. Escape returned focus to the empty search field. The graph stayed at six entities and six connections.

On this Mac, use Option-Tab in Safari to include buttons in keyboard navigation. The smoke tests did not use a physical trackpad or change system motion settings. Selecting arbitrary graph cards by keyboard remains outside the current scope. Search provides keyboard access to individual records. Custom configuration colors need their own review.

## Automated checks and screenshots

Playwright 1.66.1 targets Chromium 161.0.8219.4, Firefox 162.0.1 and WebKit 27.2. Run the following after installing the browsers. Use the Quality workflow for the Linux three-browser run.

```sh
pnpm build
pnpm test:browser tests/browser/controls.spec.ts tests/browser/discovery.spec.ts tests/browser/physics.spec.ts tests/browser/context.spec.ts tests/browser/workspace-menu.spec.ts
```

The controls suite checks keyboard entry, arrow navigation, wraparound, Escape, search and inspector focus. It samples computed text and focus colors and checks the configured banking line colors against the canvas background. The graph container now exposes a named group in both workspace modes. Up and End open the last available menu entry. The raw JSON panel also uses the workspace focus ring.

| Contrast sample | Dark | Light | Minimum used |
|---|---:|---:|---:|
| Shortcut on focused menu row | 4.93 | 5.11 | 4.5 |
| Teal line against canvas | 4.85 | 3.57 | 3 |
| Purple line against canvas | 5.22 | 3.32 | 3 |

The previous light ratios were 4.45, 2.94 and 2.70 respectively. Ratios compare solid colors before antialiasing. The controls suite also checks the status, search placeholder, selected scenario and focus outline. Motion tests emulate both preferences, switch preferences while paused and verify history, replay and discovery behavior.

The images below are automated captures of Payment cycle at 1440 × 900 with reduced motion and focus on Open workspace. Each browser's captures are attached to the controls test in the Playwright report.

![Dark workspace menu with keyboard focus in Chromium](images/accessibility-dark.png)

![Light workspace menu with keyboard focus in WebKit](images/accessibility-light.png)
