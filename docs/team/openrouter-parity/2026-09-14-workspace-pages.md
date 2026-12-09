# Workspace page reference model

Reference: authenticated OpenRouter workspace, inspected in Chrome on 2026-09-14.
Task: match all workspace pages and their navigation order. This is local UI work.

## Shell and state

- Global header remains separate from the contextual workspace sidebar.
- Sidebar: Back to Account, bordered workspace selector, then Overview, Activity,
  Logs, API Keys, Files (Beta), Guardrails, BYOK, Routing, Presets, Tools,
  Observability, Classifiers (Beta), Settings, in exactly that order.
- A workspace switch changes the workspace context; page selection and workspace
  selection are independent. Activity and Logs retain workspace navigation and
  workspace data scope. Account navigation is restored only by Back to Account.
- Main content starts 28px from the sidebar, with a compact page title, subtitle,
  and optional top-right action. Tables contain their search/filter toolbar.
- Sidebar and content remain readable on narrow screens; controls expose focus,
  selection, expanded, disabled, loading, error, and empty states.

## Observed pages and interactions

- Overview: workspace name/description, dismissible introduction, three weekly
  usage cards, then eight feature links in a three-column grid: API Keys,
  Guardrails, BYOK, Routing, Presets, Tools, Observability, Settings.
- API Keys: search by name or pasted key; columns Key, Guardrails, Expires,
  Last Used, Key usage, Key limit; checkboxes; vertical row menu; muted expired
  rows; limit interval badge and progress bar; count footer; New Key dialog.
- Guardrails: name search and Status filter inside table; Name, Status,
  Policies, Members, API Keys columns; New Guardrail opens a staged full-page
  flow with Basic Info & Assignment, Policies, Review.
- BYOK: Providers/Web Search tabs, search and available-provider list, provider
  detail with prioritized/fallback keys and Save; keys must remain masked.
- Routing: Auto Router (cost tier, model patterns, prevent overrides, Save),
  Default Provider Sort, Default Model. No duplicate routing simulator.
- Presets: one title/subtitle/action, centered empty state and New Preset.
- Tools: Server Tools/Plugins tabs. Server tools grouped by Web Access,
  Multi-Model, Code Execution, Files and Editing, Utilities. Plugins has Web
  Search, PDF Inputs, Response Healing, Pareto Router and configure actions.
- Observability: I/O Logging and Broadcast toggles; I/O settings link;
  destinations are disabled until Broadcast is enabled. Destination list
  includes Google BigQuery between Datadog and Grafana Cloud.
- Files: Files API toggle, refresh/upload actions, folder breadcrumb and empty
  folder state. Upload dialog includes file chooser, folder, Cancel and Upload.
- Activity: Overview/Trends/Explore/Guardrails tabs, date/filter/timezone controls,
  five summary metrics and charts even when there are no requests.
- Logs: Generations/Upstream Requests/Sessions/Videos/Batches tabs, date/filter,
  request table and empty transaction state.
- Classifiers: Beta badge, explanation, left-aligned empty card and Create action.
- Settings: metadata, General, budgets/data, video delivery, Save and deletion.

## Target mapping and limits

- Preserve AI Gateway branding, actual account/workspace data, real backend
  capabilities, authorization and financial semantics. Do not copy reference
  account records or generate fake data to match screenshots.
- Existing Members management stays reachable from workspace settings rather
  than appearing as an extra item in the reference sidebar.
- Existing gateway capabilities may differ from OpenRouter. Unsupported actions
  must not appear to save successfully; document remaining service limitations.
- Never submit reference-site settings, key creation, payment, or deletion.

## Implemented in this pass

- Shared 13-entry navigation in the exact observed order, including Files/Beta
  and Tools. Members remains reachable through Settings. Workspace identity and
  active page persist in the URL; Activity/Logs retain workspace navigation.
- API Keys table search/columns/row presentation/expiry/limit/count/check boxes;
  management credentials no longer appear as inference API keys. Search accepts
  a name, a visible masked identifier or a pasted key without storing plaintext.
- Workspace Overview usage and Activity analytics now query the selected
  workspace. Logs pass the selected workspace to the endpoint. Existing owner
  access restrictions remain; these are not yet all-member team rollups.
- Overview card order, single Routing surface, single Presets surface, provider
  list/detail for supported BYOK providers, Tools tabs/grouping, destination list,
  Classifiers empty state, Files availability surface and Settings grouping.
- Settings budgets use the existing authorized backend upsert. Webhook creation
  uses the existing destination backend, admin authorization and privacy mode.
  Destination list responses expose only id/name/type/enabled to the browser.
- Native modal focus containment/Escape; page navigation avoids hash scrolling
  beneath the fixed header. Language switching preserves the fragment separator
  and uses router navigation so refresh retains the selected workspace page.

## Remaining parity work — do not mark full parity complete

- Workspace file storage and upload service, classifier creation/execution,
  server tool execution, video callbacks and Auto Router cost-tier/pattern
  configuration are absent. Related controls explicitly show unavailable states.
- Guardrail creation still uses the existing name/create then policy/assignment
  flow, not the reference three-step wizard. API key row details retain the
  existing expansion rather than the reference action popover.
- Activity retains existing metric/chart implementations and Logs existing
  supported tabs; their complete reference tab sets are not reproduced yet.
- BYOK lists supported adapters rather than all OpenRouter providers and does
  not implement the reference priority/fallback key-group editor.
- Only Webhook has an implemented destination delivery runtime. Other listed
  destinations remain disabled. Plugins remain request-level features rather
  than new workspace defaults; switches must not imply persistent configuration.
- Settings deletion, reference budget editor details and some typography/layout
  states remain different. Narrow/mobile and dark theme need a fresh visual pass.

## Verification

- Authenticated Chrome opened all 13 local pages and compared their main states
  against the live reference; verified exact sidebar order and no duplicate
  Routing/Presets heading, workspace Activity/Logs navigation, API Keys empty
  columns/search/count, Settings budget form, Guardrail dialog Escape and EN/ZH
  labels. Language switch plus full refresh preserves `workspace_id` and `#api-keys`.
- Three focused Vitest files: 17 tests passed (navigation order/context, key
  search, analytics aggregation, locale URL preservation).
- Workspace budgets and workspace control-plane contract scripts passed.
- Application typecheck and production build passed again after the locale fix.
  No full release gate or deployment.
- Did not create credentials, modify reference settings, submit a budget or
  webhook, upload files, or make a paid request. Budget/webhook UI submission
  still needs an isolated fixture-backed runtime smoke; do not claim it tested.
