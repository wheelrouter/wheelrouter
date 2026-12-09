# Chat model picker reference — 2026-09-15

Evidence: user screenshot `codex-clipboard-ba2d6f34-2572-476d-ab9a-96f1e4d5eb7d.png`, inspected before edits. Parent owns live-browser evidence and validation.

The Add Model control anchors a compact single-column popover around 480 CSS px wide. Its first row contains a bordered search input and result count, followed by an independent funnel button. The funnel expands a second row with Input, Output, Provider dropdowns, Free and Hide Unavailable toggles. Only the model list scrolls; month headings remain sticky within it. Rows show model identity and selection state and choose the actual model. There is no permanently visible second detail column in this reference state.

Independent state: open/closed; search query; filter row expanded/collapsed; selected input/output/provider; free on/off; hide unavailable on/off; selected model IDs. Collapsing filter controls does not clear filters. Filters combine across dimensions; clearing restores the actual catalog. Missing release dates must not be presented as invented month headings. Free requires real zero input/output pricing and excludes virtual auto-router entries. Hide Unavailable must consume explicit availability metadata and cannot equate presence in a catalog with live execution verification.

The parent owns chat catalog parsing and chip controls. This task changes picker components, scoped styles and local tests; it does not configure providers or send inference requests.

## Implementation and checks

The picker now has the compact one-column structure and functional Input,
Output, Provider, Free and Hide Unavailable controls. Parent-controlled Free
state integrates with the existing insufficient-credit recovery flow. Availability
hides only explicit `false` records; unknown state remains visible. Month groups
use actual catalog timestamps and undated models have a neutral group label.
Search/filter state survives collapsing the filter toolbar. Escape/outside-click
close and model-row arrow navigation remain available.

`ChatModelIcon` / `getChatModelIconUrl` are shared with selected chips. The small
`model-brand-icons.json` lookup contains 89 actual icon URLs extracted from the
existing official Providers/Benchmarks snapshots and anonymous official Models
HTML on 2026-09-15. It does not construct or guess logo paths. Missing brands or
failed images show a neutral text monogram. No asset downloads were required.
New UI strings use `chatPicker.*` keys registered in the project i18n layer.

Four targeted tests pass: actual combined filtering and virtual-router free
exclusion; explicit-vs-unknown availability; chronological/undated grouping;
expand/collapse, real selection and clearing empty results. TypeScript passed
before parallel ModelTabs changes; subsequent checks had only the other agent's
in-progress ModelTabs unused-variable errors. Parent coordinates final browser
comparison and integrated typecheck.

Parent's subsequent live Safari inspection confirmed a right-edge “Pin model”
star on row hover. The picker now provides that separate action, a collapsible Pinned (n) group
while retaining the model in its chronological month group, and user/workspace-scoped persistence through the optional
`storageKey` prop. Pinning never selects the model. All active filters apply
before grouping. Missing storage access degrades to in-session pins; no storage
key means no persistence. The new fifth test verifies these behaviors and scope
switching. Five picker tests pass.

A further live Safari check corrected the earlier inferred pin layout: a pinned
model also remains in its original month group, both stars can unpin it, and the
result count remains the unique filtered model count. The Pinned (n) heading
collapses only its own group. Tests now verify both presentations, unchanged
unique counts, collapse/expand, and unpinning from the chronological row.
