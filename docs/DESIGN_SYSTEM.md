# Desktop design system

![Opening canvas](images/home.png)

Use the preserved [prototype](../prototypes/unravel-v1.html) for interaction reference. The following tokens and measurements are implementation defaults and may be refined after visual review.

| Token | Dark default | Light |
|---|---|---|
| Canvas | #101317 | #f4f7f9 |
| Dot | #303740 | #ced8e0 |
| Panel | #1b2026 | #ffffff |
| Border | #333b44 | #d5dce2 |
| Text | #eef3f6 | #172733 |
| Secondary | #a1acb9 | #546373 |
| Accent | #69e0c3 | #08765e |
| Relationship | #778797 | #738295 |

Use system sans at 14 px, labels at 12 px and semibold titles at 15 px. Use system tabular digits for zoom and counts. Keep floating panels 18–20 px from viewport edges, with 14 px corners, a one-pixel border and a restrained shadow. Anchor dots to world coordinates, nominal pitch 24 px.

## Controls

Top left opens workspace actions. Centre global search above the canvas. Top right holds undo, redo, physics and settings. Bottom left shows live counts. Bottom right holds zoom, reset and fit. Avoid permanent sidebars. Keep menus within screen bounds and restore focus on dismissal. Allow ordinary browser focus indicators.

Keep counts and camera controls visible from 1024 px. Use two rows of scenarios below 1200 px and compact spacing up to 1359 px. Use a three-pixel focus outline, inset where a panel clips its children. The workspace menu supports arrow keys, Home, End and Escape.

[Dark theme at 1024 px](images/controls-dark.png) · [Light theme at 1440 px](images/controls-light.png)

## Graph

![Shared device](images/expanded.png)

Measure card content, initially bounding width to 176–280 px and height to 76–220 px. Use a tinted icon tile, type text, title, subtitle and optional ordered fields. Expose overflow on hover or inspection. Draw arrowheads at edges. Keep labels visible on a canvas-coloured backing. Use separate quadratic curves for parallel links. Hit-test both labels and paths.

Use a thicker focus outline for selection and a pin glyph for fixed cards. Fade non-neighbours on hover. Briefly emphasize a new shared connection with a gold stroke and increased weight. Move new cards out from the source over about 300 ms, fade removal over 180 ms and ease camera changes. Reduced motion skips transitions and shows settled positions without animated ticks. Loading remains local to the source with visible cancel and retry actions.
