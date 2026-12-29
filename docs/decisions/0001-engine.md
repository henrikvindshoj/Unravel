# ADR 0001 · One portable engine

Accepted for v0.1. A React application and one strict TypeScript engine share a pnpm workspace. The host can replace presentation adapters and register trusted connectors. This lets embedded consumers choose their own framework. Keep internal boundaries explicit and test them before splitting packages.

Canvas 2D handles labels and cards, HTML handles interactive overlays and D3-force handles layout with custom rectangle collisions. The trade-off is manual hit testing and accessibility support. Revisit WebGL only after benchmarking. REST access is client-side, so APIs must permit browser access. Keep the prototype as a reference and reuse only reviewed standalone pieces.
