# PRD: OpenRouter Parity Chase

## Current model-scale design package

The scalable, authenticated model-catalog slice is specified separately so
discovery counts cannot be confused with executable capability:

- `MODEL-RUNTIME-CATALOG-PRD.md`
- `MODEL-RUNTIME-CATALOG-HLD.md`
- `MODEL-RUNTIME-CATALOG-LLD.md`
- `MODEL-RUNTIME-CATALOG-TEST-PLAN.md`
- `MODEL-RUNTIME-CATALOG-IMPLEMENTATION-DELIVERY.md`

## Problem Statement

AI Gateway is intended to feel like an OpenRouter-style gateway, but several
high-traffic product paths still diverge from OpenRouter in ways that slow down
evaluation: public navigation is inconsistent, global search is not fully
aligned with the command palette, the homepage information architecture is not
ordered around the same conversion journey, and some documented dashboard or
workspace surfaces are ahead of the current source.

Users should be able to land on the product, recognize the OpenRouter-like
mental model, search globally, compare models, try chat or fusion, understand
pricing, create keys, and manage usage without hitting dead shells or outdated
claims.

## Solution

Build a sustained parity program that improves AI Gateway in hour-sized,
verified slices. Each slice should close a real gap against OpenRouter while
staying honest about the current product scale: 8 real providers and the actual
model catalog are shown as-is rather than inflated to match OpenRouter's public
numbers.

The first phase focuses on public discovery and conversion: top navigation,
global search, homepage ordering, Fusion, Chat, Rankings, Apps, Pricing, Docs,
Enterprise, and footer structure. Later phases deepen signed-in workflows:
workspaces, settings, API keys, billing, privacy, preferences, guardrails, BYOK,
and activity logs.

## User Stories

1. As a first-time visitor, I want the public navigation to match OpenRouter's core destinations, so that I can immediately orient myself.
2. As a first-time visitor, I want Fusion and Enterprise to be visible from the top navigation, so that I can discover those product surfaces without scrolling.
3. As a returning user, I want a consistent global Search / command palette affordance, so that I can jump to pages and models from anywhere.
4. As a developer, I want model search to be available inside global search, so that I can quickly inspect pricing, context, and endpoints.
5. As a developer, I want the command palette to include Docs, API Reference, Pricing, Chat, Fusion, Rankings, Apps, Enterprise, and Dashboard, so that I can navigate by intent.
6. As a buyer, I want pricing to explain credits, BYOK, fees, and enterprise controls clearly, so that I can evaluate cost before sending traffic.
7. As a product evaluator, I want the homepage to show the same journey as OpenRouter: hero, stats, product capabilities, agents/apps, signup or credits flow, and recent updates.
8. As a user, I want visible CTAs for creating an API key, buying credits, trying chat, and exploring models, so that I can reach first success quickly.
9. As a user, I want no fake provider or model counts, so that I can trust the product claims.
10. As a developer, I want Fusion to run real fan-out and synthesis through the gateway, so that I can test multi-model workflows.
11. As a developer, I want Chat to handle provider runtime failures with actionable repair paths, so that local setup failures are understandable.
12. As a model shopper, I want model list and model detail pages with filters, pricing, context, provider endpoints, and playground handoff, so that I can choose a model confidently.
13. As a provider evaluator, I want provider pages and status signals, so that I can understand reliability and policy tradeoffs.
14. As an app builder, I want an app directory and attribution model, so that apps built on the gateway can be discovered.
15. As an operator, I want navigation and discovery contracts, so that parity surfaces do not regress silently.
16. As a signed-in user, I want a clean workspace home distinct from operator dashboard surfaces, so that I can manage my own keys, usage, members, and budgets.
17. As a signed-in user, I want settings for privacy and preferences, so that data policy and notifications are visible and editable.
18. As a billing user, I want credits, ledger, receipts, auto top-up, and low-balance alerts to be real workflows, so that spending is predictable.
19. As a support operator, I want dashboard repair and closeout surfaces to remain available, so that commercial support workflows keep working while consumer UX improves.
20. As a maintainer, I want every parity slice to include a focused check or smoke, so that future autonomous work can safely build on it.

## Implementation Decisions

- Treat OpenRouter parity as a sequence of small vertical slices, not a single
  rewrite.
- Keep top navigation aligned with OpenRouter's public destinations while
  keeping provider discovery available in footer, docs, and model/provider
  surfaces.
- Use the existing command palette as the global Search / keyboard navigation
  primitive instead of adding another search implementation.
- Keep model search inside the command palette and route model hits to model
  detail pages.
- Keep public counts honest and driven from the local catalog.
- Prefer source-level contract scripts for information architecture regressions
  where browser automation is unnecessary.
- Reuse existing TanStack Start routes, i18n keys, HeaderAccountMenu, SiteHeader,
  SiteFooter, gateway model catalog, provider catalog, and public route search
  helpers.
- Do not fabricate missing OpenRouter pages. If a page is not implemented, add
  it only when it can contain useful, truthful product content.
- When docs and source disagree, update docs as part of the slice only if it
  clarifies current behavior.

## Testing Decisions

- Test external behavior: visible nav routes, command palette destinations,
  HTTP page responses, public discovery metadata, OpenAPI contracts, and real
  route handoffs.
- Use focused source contracts for stable information architecture checks such
  as top navigation and footer parity.
- Use HTTP smoke checks for public route availability.
- Use existing route and library unit tests for API behavior, routing policy,
  provider adapters, billing, usage, and guardrails.
- Use browser or DOM checks for interactive workflows such as Fusion, Chat,
  onboarding, dashboard repair, and workspace management.
- Add new checks to aggregate contract runners when they guard a recurring
  parity risk.

## Out of Scope

- Pretending to support OpenRouter's full provider/model scale before real
  adapters and catalog data exist.
- Building payment flows that require real payment authorization in automated
  tasks.
- Bypassing provider API key requirements or external account authentication.
- Replacing the entire dashboard in one pass.
- Copying OpenRouter branding or proprietary content.

## Further Notes

The hourly autonomous task should use this PRD as its north star. Each hour
should pick the highest-value unfinished slice, make code progress, run the
most relevant validation, and report what changed plus the next best slice.

## Delivery Log

### 2026-07-03 08:43 CST — Latest Model Aliases

- Closed the OpenRouter DX gap for latest-model aliases by making dynamic
  aliases discoverable in the model catalog, not only accepted at request time.
- `~vendor/latest`, `~vendor/family-latest`, and the plain
  `vendor/family-latest` form resolve through the shared catalog layer before
  chat routing, while concrete ids such as `mistral/mistral-medium-latest`
  remain untouched.
- `/models` and `/api/v1/models` now expose aliases such as
  `~openai/gpt-latest`, `~openai/gpt-4.1-latest`,
  `~anthropic/claude-latest`, and `~anthropic/claude-opus-latest` only when
  they resolve to real local catalog models.
- Added `model-aliases:check` and wired it into the aggregate contract runner so
  future autonomous work cannot regress request-time or catalog alias behavior.

### 2026-07-03 09:55 CST — Consumer Workbench Home

- Closed the normal-user entrypoint gap by adding a real `/workbench` route
  instead of sending signed-in users to the operator-heavy `/dashboard` by
  default.
- `/workbench` now reuses existing session server functions for workspaces,
  wallet balance, 30-day usage, and API keys, then presents a truthful personal
  home with workspace, budget, key, usage, and SDK connection panels.
- Login, signed-in home navigation, homepage primary CTA, account menu, and
  onboarding completion now land normal users on `/workbench`; explicit
  dashboard anchors remain available for advanced/account sections until those
  controls are fully migrated.
- Added `workbench-home:check` and wired it into the aggregate contract runner
  so the route, default-home redirects, onboarding completion target, and
  operator/dashboard boundary are guarded.

### 2026-07-03 10:50 CST — Workbench Workspace-Scoped Key Creation

- Moved the next OpenRouter `/workspaces` parity slice from read-only summary
  toward action: signed-in users can now create an API key directly from
  `/workbench` for the selected workspace.
- The workbench create form accepts a key name and optional monthly budget,
  submits `workspaceId: activeWorkspace.id`, shows the plaintext `sk-agw_` key
  once, provides a copy action, and refreshes the loader so the new key appears
  in the workspace key list.
- Extended the session `createApiKey` server function to accept workspace and
  budget inputs, while keeping advanced controls out of the workbench MVP.
- Added owner-scoped workspace resolution before key insertion so a session user
  cannot bind a new key to a workspace they do not own.
- Strengthened `workbench-home:check` to guard the create form, one-time secret
  display/copy affordance, server function input contract, owner-scope
  workspace validation, and returned key shape.

### 2026-07-03 11:47 CST — Workbench Workspace Budget Editing

- Continued the OpenRouter `/workspaces` parity path by moving workspace budget
  management into `/workbench` instead of requiring a jump to the operator
  dashboard.
- The workbench now exposes a workspace monthly budget form with save and clear
  actions, reusing the existing session-auth `updateWorkspaceBudget` server
  function and owner/admin-scoped backend validation.
- Successful budget updates refresh the route loader and show inline feedback,
  so the visible workspace budget and API-key creation context stay aligned.
- Strengthened `workbench-home:check` to guard the budget form, save/clear
  handlers, server function call, active workspace id binding, and success
  message hook.

### 2026-07-03 12:47 CST — Workbench Usage Attribution

- Continued reducing normal-user reliance on the operator dashboard by adding
  usage attribution directly to `/workbench`.
- The workbench loader now fetches existing 30-day API-key usage, 30-day model
  usage, and 24-hour provider health in parallel with workspace, wallet, usage,
  and key data.
- The Activity panel now breaks consumption into three user-facing groups:
  by API key, by model, and by provider health, with empty states when no
  usage exists yet.
- Strengthened `workbench-home:check` so future parity work cannot regress the
  usage breakdown back to a single aggregate spend counter.

### 2026-07-03 13:49 CST — Workbench Privacy & Preferences

- Continued migrating signed-in normal-user settings out of the operator
  dashboard by adding a Privacy and Preferences panel to `/workbench`.
- The workbench loader now fetches account-level data policy and preference
  state alongside workspace, usage, wallet, and key data.
- Users can toggle Zero Data Retention for non-frontier models, paid/free model
  training preferences, analytics cookies, low-balance alerts, and chat
  completion notifications directly from the workbench.
- The panel reuses the existing session-auth `getDataPolicy`,
  `updateDataPolicy`, `getPreferences`, and `updatePreferences` functions,
  then refreshes the route loader after saves.
- Strengthened `workbench-home:check` to guard the settings panel, individual
  toggle entrypoints, persisted server function calls, and inline save feedback.

### 2026-07-03 14:57 CST — Workbench Members & Workspace Switching

- Continued the OpenRouter Workspaces parity path by making `/workbench` aware
  of all owned workspaces instead of hard-coding the first workspace forever.
- Added an owner-scoped `listWorkspaceMembers` server function backed by a new
  `listOpenRouterWorkspaceMembersForUser` helper so the workbench can show
  selected-workspace member ids, roles, and counts without exposing other
  users' workspaces.
- Replaced the static workbench workspace badge with a selectable workspace
  switcher and scoped the visible workspace summary, budget form, API-key form,
  key list, and member panel to the selected workspace.
- Added a Team members panel to `/workbench` with an empty state and a
  dashboard handoff link for invite/remove/role-management workflows that
  already exist outside the workbench.
- Strengthened `workbench-home:check` to guard the member loader, switcher
  controls, member panel rows, and backend member-list helper.

### 2026-07-03 15:53 CST — Workbench Member Invite & Remove

- Advanced the Workbench members slice from read-only visibility to a usable
  team-management loop.
- Added session-auth `inviteWorkspaceMember` and `removeWorkspaceMember` server
  functions that reuse the existing admin-gated workspace member backend instead
  of forcing users through management-key API routes.
- The Team members panel now supports invite-by-email with role selection,
  one-time invite-link display for not-yet-registered users, direct success
  feedback for existing users, and remove actions for member rows.
- The workbench refreshes its loader after invite/remove operations so the
  selected workspace member list stays aligned with the database.
- Strengthened `workbench-home:check` to guard invite/remove server functions,
  form hooks, one-time invite-link display, member feedback, and row-level
  remove buttons.

### 2026-07-03 16:53 CST — Workbench Pending Invites

- Completed the next workspace-collaboration loop by making pending email
  invites visible and cancellable from `/workbench`.
- Added admin-scoped `listOpenRouterWorkspaceInvitesForUser` and
  `cancelWorkspaceInviteForUser` helpers over the existing `workspace_invite`
  table, filtering out accepted invites so the workbench only shows actionable
  pending rows.
- Added session-auth `listWorkspaceInvites` and `cancelWorkspaceInvite` server
  functions, keeping normal signed-in users out of management-key-only routes.
- The Team members panel now shows pending invite email, role, reusable accept
  path, and a cancel action; cancelling refreshes the route loader and reports
  whether a row was actually removed.
- Strengthened `workbench-home:check` to guard invite list loading, pending
  invite rows, cancel buttons, backend helpers, and server functions.

### 2026-07-03 17:54 CST — Workbench Member Role Updates

- Completed the remaining minimum team-management control by allowing workspace
  admins to update non-owner member roles directly from `/workbench`.
- Added admin-scoped `updateOpenRouterWorkspaceMemberRoleForUser`, reusing the
  existing role normalizer and mutation gate while explicitly blocking owner
  role changes.
- Added session-auth `updateWorkspaceMemberRole` so signed-in Workbench users
  can update roles without calling management-key-only workspace APIs.
- Member rows now expose an Admin/Member role selector, disable self role edits,
  show inline progress while a role update is running, and refresh the route
  loader after a successful change.
- Strengthened `workbench-home:check` to guard the role-update server function,
  backend helper, owner-protection text, row-level role selector, and handler.

### 2026-07-03 18:56 CST — Workbench Billing Controls

- Started migrating normal-user billing controls from the standalone Billing
  console into `/workbench`, matching the OpenRouter-style expectation that
  account settings expose balance and spend controls near API keys.
- Added session-auth `updateCreditWalletControls` over the existing
  `updateCreditWalletControlsForCurrentUser` server helper, reusing the
  established low-balance and auto-top-up parser.
- Added a Balance and top-up controls panel to `/workbench` showing balance,
  low-balance threshold, auto-top-up status, and payment-method status.
- Users can now edit the low-balance threshold, auto-top-up amount, and
  auto-top-up enablement directly from Workbench; saves refresh the route loader
  and keep the full Billing console linked for Stripe/payment-method flows.
- Strengthened `workbench-home:check` to guard the wallet controls server
  function, form hooks, auto-top-up status formatter, persisted fields, and
  inline save feedback.

### 2026-07-03 19:12 CST — Workbench Recent Ledger

- Continued the Billing-to-Workbench migration by surfacing recent account
  ledger rows next to balance controls instead of forcing users into the full
  Billing console to understand recent top-ups and charges.
- Reused the existing session-auth `listCreditLedger` server function and
  shared billing display formatter so Workbench ledger labels, signed amounts,
  balances, receipt ids, and Stripe receipt links stay consistent with Billing.
- Added a recent ledger panel under `/workbench` balance controls with the last
  five ledger entries, localized empty states, creation timestamps, balance
  after each row, and receipt handoff links when Stripe receipt URLs exist.
- Added responsive ledger row styling so descriptions, amounts, balances, and
  receipt links remain readable in the two-column workbench and mobile layout.
- Strengthened `workbench-home:check` to guard ledger loading, panel selectors,
  row selectors, formatter reuse, and the credits server function path.

### 2026-07-03 19:28 CST — Pricing FAQ Cleanup

- Followed up on the Pricing page cleanup by keeping the removed Usage/model
  rates card out of `/pricing` and replacing that lower-page density with an
  OpenRouter-style grouped FAQ.
- Expanded the Pricing FAQ from one flat billing list into four groups:
  Billing and pricing, Credits and top-ups, BYOK, and Usage and limits.
- Added copy for model rate changes, auto top-up controls, credit/refund
  behavior, BYOK key storage, rate limits, and Enterprise upgrade triggers.
- Added responsive two-column FAQ group styling that collapses to one column on
  narrow screens.
- Added `check-pricing-faq-contract.ts` to guard FAQ group selectors and prevent
  the removed model-rate Usage list from returning.

### 2026-07-03 20:01 CST — Docs Agent SDK Contract

- Continued the OpenRouter developer-docs parity path by turning the Agent SDK
  nav label into a real anchored docs section instead of a generic `/sdk`
  handoff.
- Added an Agent SDK guide that documents the supported agent contract today:
  OpenAI-compatible SDK runtime, gateway-owned routing/billing/BYOK/aliasing,
  app-owned tool execution, state, retries, and recovery.
- Added four Agent SDK cards for tool loop, state, routing controls, and the
  honest boundary that a standalone gateway-owned Agent SDK package remains
  planned.
- Added a runnable-style agent loop example using `tools`, `tool_choice`,
  `role:"tool"`, latest-model aliases, provider routing controls, and
  `response_format`.
- Added responsive `.docs-agent-sdk` / `.docs-agent-grid` styling and
  `check-docs-agent-sdk-contract.ts` to guard the section, example, anchor, and
  one-CTA developer journey behavior.

### 2026-07-03 20:51 CST — SDK Agent Runtime Panel

- Continued the Agent SDK parity thread by adding a concrete Agent runtime
  section to `/sdk`, so the SDK page now matches the Docs Agent SDK anchor.
- Added a runtime panel that explains how to use the OpenAI-compatible SDK as
  the current agent transport while the standalone gateway-owned Agent SDK
  package remains planned.
- Documented the current agent loop contract: `tools`, `tool_choice`,
  app-executed tool calls, `role:"tool"` continuation, latest-model aliases,
  provider routing controls, and max-price controls.
- Added English and Chinese i18n copy for Agent runtime, tool loop, run
  controls, package boundary, and the Docs handoff.
- Added `.sdk-agent-panel` / `.sdk-agent-grid` styling plus
  `check-sdk-agent-runtime-contract.ts` to guard the SDK page section and
  example.

### 2026-07-03 21:20 CST — State of AI Public Surface

- Continued public-site parity by adding `/state-of-ai`, matching the
  OpenRouter footer surface with a local, honest State of AI snapshot.
- The page derives model count, provider count, free-model count, image-input
  coverage, tool-calling coverage, BYOK/provider streaming signals, and max
  context window from `gatewayModels` and `gatewayProviders`.
- Linked the snapshot back to Rankings, Models, Providers, Data Policy,
  Status, and `/datasets/rankings-daily` so claims are traceable to existing
  product surfaces rather than inflated ecosystem numbers.
- Added the State of AI footer entry and sitemap discovery path.
- Added English and Chinese i18n copy, responsive page styling, and
  `check-state-of-ai-contract.ts` to guard the route, links, source counts,
  sitemap entry, footer entry, and traceable data-source links.

### 2026-07-03 21:58 CST — Provider Daily Tokens Parity

- Continued OpenRouter provider-directory parity by changing `/providers` to
  default to a Daily Tokens sort, mirroring OpenRouter's provider discovery
  emphasis on token-weighted usage rather than only model count.
- Extended public provider status aggregation with `totalTokens` from the
  latest completed UTC day, alongside requests, latency, errors, and health.
- Added a Daily Tokens summary card, per-provider completed-day token metric,
  visible token-share bar, and secondary request-share bar.
- Preserved honest local scope: the page still shows the project's 8 provider
  profiles and zero traffic when no completed-day usage exists, rather than
  inventing OpenRouter-scale volume.
- Added English and Chinese i18n copy, small visual styling for the secondary
  provider share bar, and `check-providers-daily-tokens-contract.ts` to guard
  the aggregation, default sort, UI labels, and share metrics.

### 2026-07-03 22:58 CST — App Detail Ranking Context

- Continued OpenRouter Apps parity by enriching public app profile pages with
  ranking context instead of showing only aggregate 30-day stats and headers.
- `/apps/$appId` now loads the same public app rankings used by `/apps` and
  derives the app rank, current 7-day requests, previous 7-day requests, weekly
  growth, and token share from real ranking data.
- Added a ranking-context card with a token-share bar plus links back to the
  global Apps ranking and `/datasets/apps-daily`.
- Kept empty-data behavior honest: when local public app traffic is absent, the
  app directory still reports zero ranked apps and app profiles can show
  "Unranked" rather than fabricated popularity.
- Added English and Chinese i18n copy, lightweight app-ranking styles, and
  `check-app-detail-ranking-context-contract.ts` to guard loader wiring,
  ranking calculations, labels, dataset links, and share bar rendering.

### 2026-07-03 23:58 CST — Provider Detail Endpoint Matrix

- Continued Provider parity by upgrading `/providers/$provider` from a simple
  profile and model list into an endpoint-aware provider detail page.
- The page now derives endpoint rows from `listGatewayModelEndpointRows` for
  every model owned by the provider, then summarizes total endpoints,
  available endpoints, best p50 latency, lowest input/output price,
  shared-credit coverage, BYOK coverage, and ZDR coverage.
- Added an endpoint matrix with model, upstream route, price, latency, privacy,
  billing, Playground handoff, and endpoint JSON links.
- Kept scope honest: endpoint rows are derived from the local 8-provider /
  12-model catalog and existing fallback metadata rather than external
  OpenRouter provider counts.
- Added English and Chinese i18n copy, endpoint summary/table styling, and
  `check-provider-detail-endpoints-contract.ts` to guard endpoint aggregation,
  provider-only Playground handoff, endpoint JSON links, and summary labels.

### 2026-07-04 01:05 CST — Workbench Launch Readiness

- Continued logged-in OpenRouter parity by adding a launch-readiness overview
  to `/workbench`, matching the real product expectation that API keys,
  credits, activity, settings, and workspace access are fast to audit.
- The Workbench now derives readiness from real local state: selected
  workspace budget, workspace-scoped API keys, wallet/payment/auto-top-up
  coverage, ZDR plus low-balance alert preferences, and members/invites.
- Added direct anchors from the readiness cards into the existing Workspaces,
  API Keys, Billing, Settings, and Members panels so users can fix gaps without
  scanning the whole page.
- Preserved honest scope: the readiness panel reports missing local setup
  instead of pretending there are production keys, payments, or team members.
- Added responsive Workbench styling and
  `check-workbench-readiness-contract.ts` to guard the overview marker, anchor
  links, readiness labels, and panel IDs.

### 2026-07-04 02:02 CST — Workbench First Call Handoff

- Continued API Keys and Billing first-success parity by improving the moment
  after a user creates a Workbench API key.
- The one-time secret panel now expands into a first-call handoff with a
  concrete local `curl` request for `/v1/chat/completions`, the generated
  `sk-agw_` key, and the default latest-model alias.
- Added direct next-step links to Chat verification, model selection, and
  Billing credits so the path from key creation to first successful request is
  visible without leaving the Workbench context.
- Kept the production safety note honest: the generated key is still shown
  once, and the inline command tells users to move real production secrets into
  environment variables.
- Added `check-workbench-first-call-contract.ts`, package scripts, and aggregate
  contract wiring so the handoff marker, curl snippet, model alias, and Chat /
  Models / Billing links stay guarded.

### 2026-07-04 02:59 CST — Workbench First Call Recovery

- Continued OpenRouter-style API Keys and Credits parity by turning the
  Workbench first-call handoff into a diagnosable path instead of only a curl
  snippet.
- Added a first-call recovery checklist under the generated-key handoff that
  maps common failure surfaces to actions: `401 invalid_api_key`,
  `402 insufficient_credits`, low-balance auto top-up readiness,
  `429 quota_exceeded`, and `404 model_not_found`.
- The checklist derives credit and auto-top-up readiness from the real wallet
  balance, payment method, auto-top-up settings, low-balance state, and selected
  workspace budget rather than static marketing copy.
- Added direct repair links back to API Keys, Billing credits, Billing auto
  top-up ops, workspace budget, and Models.
- Strengthened `check-workbench-first-call-contract.ts` to guard the recovery
  marker, failure codes, wallet-derived checks, repair links, and recovery
  styles.

### 2026-07-04 03:59 CST — Chat Credits Failure Recovery

- Continued the first-success parity path by moving Billing/credits recovery
  from Workbench setup into the actual Chat request failure surface.
- Chat failure states now render a `data-chat-billing-recovery` grid with
  direct checks for `402 insufficient_credits`, low-balance auto top-up,
  `429 quota_exceeded`, and `404 model_not_found`.
- The grid derives its credits copy from live Chat balance and current request
  cost estimate, then links to Billing credits, Billing auto top-up ops,
  Workbench workspace budgets, and Models.
- Kept operator diagnostics intact: the existing provider runtime repair card,
  support receipt, failure packet copy, and detailed diagnostics remain
  available under the same failure recovery section.
- Strengthened `check-chat-failure-recovery-contract.ts` so the new Billing /
  credits grid, live balance usage, repair links, i18n copy, and styles are
  included in the existing Chat failure recovery contract.

### 2026-07-04 04:59 CST — Playground Billing Recovery

- Continued first-call parity by bringing the same Billing/credits recovery
  path from Chat into `/playground`, the developer-facing request lab.
- Playground failure recovery now classifies common gateway errors into auth,
  credits, quota, model-scope, or unknown recovery kinds instead of only
  surfacing model-scope failures.
- Added a `data-playground-billing-recovery` grid with checks for
  `402 insufficient_credits`, low-balance auto top-up, `429 quota_exceeded`,
  and `404 model_not_found`.
- The grid reads the advisory chat balance endpoint when available, combines it
  with the Playground estimated max request cost, and links directly to Billing
  credits, Billing auto top-up ops, Workbench workspace budgets, and Models.
- Added `check-playground-billing-recovery-contract.ts`, package script wiring,
  aggregate contract wiring, i18n copy, and responsive styles to guard the new
  recovery surface.

### 2026-07-04 05:59 CST — Shared First Call Recovery Core

- Reduced drift across the first-call recovery surfaces by extracting shared
  classification and recovery-item builders into `src/lib/first-call-recovery.ts`.
- Chat, Playground, and Workbench now use the same helper for common recovery
  codes and repair links: `401 invalid_api_key`, `402 insufficient_credits`,
  low-balance auto top-up, `429 quota_exceeded`, and `404 model_not_found`.
- Kept UI copy and layout local to each surface while sharing the risky logic:
  balance/cost formatting, recovery kind classification, standard repair hrefs,
  and ready/action-needed status derivation.
- Added `check-first-call-recovery-contract.ts`, package script wiring, and
  aggregate contract wiring so the shared core and all three consumers remain
  connected.
- Updated Chat, Playground, and Workbench recovery contracts to assert that the
  pages depend on the shared helper instead of re-hardcoding identical error
  codes and Billing links.

### 2026-07-04 06:30 CST — Workbench First Request Checklist

- Accelerated the OpenRouter first-success path by making the Workbench show a
  persistent first-request checklist before a key is created, not only after the
  one-time secret appears.
- The checklist turns the onboarding path into five actionable steps:
  workspace, API key, credits, model, and verification. Each step links directly
  to the local place where it can be fixed: Workspaces, API Keys, Billing,
  Models, or Chat.
- The status is derived from real local state: selected workspace, workspace
  budget, workspace-scoped key count, wallet balance, payment method, auto
  top-up, and low-balance state.
- Added bilingual Workbench copy and responsive CSS for the checklist, keeping
  it compact enough to behave like a control-plane checklist instead of a
  marketing block.
- Added `check-workbench-first-request-checklist-contract.ts`, package script
  wiring, and aggregate contract wiring so the new OpenRouter-style first
  request path remains guarded.

### 2026-07-04 07:20 CST — Fusion Product Contract

- Continued OpenRouter Fusion parity by adding a focused contract for the
  `/fusion` product surface instead of leaving it guarded only by broad public
  discovery checks.
- The contract verifies that Fusion remains a real mixture-of-agents workflow:
  session key acquisition, parallel candidate fan-out through
  `/v1/chat/completions`, candidate failure handling, fuser synthesis, preset
  model selection, custom model chips, and rendered candidate/fused result
  markers.
- It also guards Fusion's public discovery metadata, related Playground /
  Compare / Docs links, OpenAPI alternates, and responsive CSS selectors.
- Added `check-fusion-product-contract.ts`, `fusion-product:check`, and
  aggregate contract wiring so future Fusion work cannot silently regress into
  a static routing explainer.

### 2026-07-04 07:50 CST — Workspace Members OpenAPI Parity

- Closed a concrete OpenRouter OpenAPI parity gap for the Workspaces control
  plane by adding `GET /workspaces/{id}/members`.
- The runtime route now reuses the existing management-key authentication and
  `listOpenRouterWorkspaceMembersForUser` server function, returning the same
  `{ data, total_count }` envelope used by the Workbench member panel.
- The OpenAPI contract now publishes `listWorkspaceMembers` with Workspaces
  tags, bearer security, the workspace id path parameter, JSON response schemas,
  and explicit `200/401/403/404/500` responses.
- The member schema now reflects runtime pagination fields
  `has_more/limit/offset/total_count`, the `owner/admin/member` role model, and
  the `user_ids` item length accepted by the add/remove handlers.
- Added `check-workspace-members-openapi-contract.ts`,
  `workspace-members-openapi:check`, and aggregate contract wiring so this
  management surface stays guarded.

### 2026-07-04 08:20 CST — Models OpenAPI Query Parity

- Continued developer API parity by expanding the root OpenRouter-compatible
  `GET /models` OpenAPI parameter contract from the previous three filters to
  the upstream-style catalog controls: `arch`, `category`, `context`,
  `distillable`, `input_modalities`, `max_price`, `min_price`,
  `model_authors`, `output_modalities`, `providers`, `q`, `region`, `sort`,
  `supported_parameters`, and `zdr`.
- Kept gateway-only query aliases on `/api/v1/models` so internal catalog
  affordances do not leak into the portable `/models` SDK surface.
- Added a runtime compatibility pass so generated SDK clients can send the
  official root parameters without hitting 400s: `context` maps to the existing
  minimum-context filter, `max_price` maps to existing input/output caps,
  `providers` maps recognized gateway provider ids, and upstream-only
  category/input-modality controls are tolerated until fuller catalog semantics
  are implemented.
- Added `check-models-openapi-parameters-contract.ts`,
  `models-openapi-parameters:check`, and aggregate contract wiring so future
  OpenAPI work cannot shrink the `/models` query surface by accident.

### 2026-07-04 08:50 CST — Chat Sampling OpenAPI Parity

- Continued OpenRouter Chat API parity by adding the official sampling fields
  missing from the local `ChatCompletionRequest` schema: `min_p`,
  `reasoning_effort`, `repetition_penalty`, `top_a`, and `top_k`.
- Documented `usage.server_tool_use_details` on chat completion responses so
  server-tool accounting has a compatible OpenAPI slot when upstream/tooling
  starts reporting those details.
- Added schema parity for compare-reported adjacent surfaces: Messages now
  exposes `fallbacks`, and Responses exposes `debug`.
- Runtime already validated `min_p`, `top_a`, `top_k`, and
  `repetition_penalty`; this slice added top-level `reasoning_effort`
  validation and strips it before uncertified provider adapters, matching the
  existing compatibility posture for other OpenRouter-only controls.
- Added `check-chat-openapi-sampling-contract.ts`,
  `chat-openapi-sampling:check`, and aggregate contract wiring to keep the
  schema, runtime validation, and provider adapter behavior aligned.

### 2026-07-04 09:20 CST — Auth Code Workspace OpenAPI Parity

- Continued connected-app / workspace parity by adding `workspace_id` to the
  root OpenRouter-compatible `POST /auth/keys/code` request schema.
- Updated the root response status contract to include `403` so workspace
  authorization failures are documented with JSON error content.
- Synced the route/server body types so the field is accepted at the HTTP
  boundary. The auth-code table does not yet persist this field, so exchange
  inheriting workspace scope remains a follow-up DB/runtime slice rather than a
  hidden claim.
- Added `check-auth-key-code-workspace-contract.ts`,
  `auth-key-code-workspace:check`, and aggregate contract wiring.

### 2026-07-04 09:50 CST — Analytics OpenAPI Base Parity

- Added root OpenRouter-compatible Analytics endpoints for
  `GET /analytics/meta` and `POST /analytics/query`.
- The runtime requires bearer authentication and returns honest empty analytics
  query data until richer persisted analytics are mapped into the upstream
  query vocabulary.
- OpenAPI now documents the upstream-style query request fields
  `metrics/dimensions/filters/granularity/group_limit/limit/order_by/time_range`,
  the `data.metadata` query response envelope, Analytics tags/summaries, and
  official status sets.
- Added `check-analytics-openapi-contract.ts`, `analytics-openapi:check`, and
  aggregate contract wiring.

### 2026-07-04 10:20 CST — Images OpenAPI Base Parity

- Added root OpenRouter-compatible image endpoints for `POST /images`,
  `GET /images/models`, and
  `GET /images/models/{author}/{slug}/endpoints`.
- The runtime now validates the upstream-style image generation body
  (`model`, `prompt`, `n`, `seed`, `size`, `quality`, `output_format`,
  `output_compression`, `input_references`, `provider`, and `stream`) before
  returning an honest 501 until image adapters, pricing, and usage ledgers are
  certified.
- OpenAPI now publishes image generation, image model list, and image endpoint
  schemas with Images tags, official status contracts, path parameters, bearer
  security where needed, and streamable JSON response content for generation.
- Added `check-images-openapi-contract.ts`, `images-openapi:check`, and
  aggregate contract wiring so `/images` parity cannot silently disappear.

### 2026-07-04 10:50 CST — Model Detail OpenAPI Parity

- Added root OpenRouter-compatible `GET /model/{author}/{slug}` for single
  model discovery.
- The runtime reuses the same typed gateway catalog shape as `GET /models`,
  returns `{ data: model }`, supports anonymous public discovery, and respects
  bearer-key model allow-lists when a key is provided.
- OpenAPI now documents the single-model response envelope, optional bearer
  security, `author` and `slug` path parameters, official `200/404/500`
  statuses, Models tag, and upstream summary.
- Added `check-model-detail-openapi-contract.ts`,
  `model-detail-openapi:check`, and aggregate contract wiring.

### 2026-07-04 11:20 CST — Files API Base Parity

- Added root OpenRouter-compatible Files endpoints for `GET /files`,
  `POST /files`, `GET /files/{file_id}`, `DELETE /files/{file_id}`, and
  `GET /files/{file_id}/content`.
- Runtime uses bearer-key authentication and stores uploaded file metadata and
  bytes in local process memory. This is intentionally honest local behavior
  until durable object storage and retention controls are certified.
- OpenAPI now documents the required file metadata shape
  (`created_at/downloadable/filename/id/mime_type/size_bytes/type`), list
  cursor envelope, delete envelope, multipart upload body, content download
  media type, Files tags, summaries, and official status contracts.
- Added `check-files-openapi-contract.ts`, `files-openapi:check`, and aggregate
  contract wiring so the Files API surface stays guarded.

### 2026-07-04 11:50 CST — Benchmarks API Base Parity

- Added root OpenRouter-compatible `GET /benchmarks`.
- Runtime requires bearer-key authentication and returns schema-compatible
  Artificial Analysis or Design Arena rows derived from configured gateway
  models. The citation and source URL clearly identify this as a local catalog
  preview rather than an external benchmark claim.
- OpenAPI now documents the `{ data, meta }` benchmark response envelope,
  required meta fields, benchmark pricing, official query filters
  (`source/task_type/arena/category/max_results`), Benchmarks tag, upstream
  summary, bearer security, and official `200/400/401/429/500` statuses.
- Added `check-benchmarks-openapi-contract.ts`,
  `benchmarks-openapi:check`, and aggregate contract wiring.

### 2026-07-04 12:10 CST — Task Classifications API Base Parity

- Added root OpenRouter-compatible `GET /classifications/task`.
- Runtime requires bearer-key authentication and returns local catalog-derived
  task shares for coding, intelligence, and agentic categories.
- OpenAPI now documents the required `data.as_of`, `data.classifications`,
  `data.macro_categories`, and `data.window_days` envelope, Classifications tag,
  upstream summary, bearer security, and official `200/400/401/429/500`
  statuses.
- Added `check-classifications-openapi-contract.ts`,
  `classifications-openapi:check`, and aggregate contract wiring.

### 2026-07-04 12:25 CST — App Rankings Dataset Base Parity

- Added root OpenRouter-compatible `GET /datasets/app-rankings`.
- Runtime requires bearer-key authentication, reuses the existing dataset quota
  model, aggregates public app attribution over the requested UTC date window,
  and returns official row fields: `app_id`, `app_name`, `rank`,
  `total_requests`, and `total_tokens`.
- Supports OpenRouter query shape for `category`, `subcategory`, `sort`,
  `start_date`, `end_date`, `limit`, and `offset`. `trending` is accepted but
  honestly falls back to local popular ordering until prior-window app growth
  aggregates are stored.
- OpenAPI now documents `getAppRankings`, Datasets tag, upstream summary,
  official `200/400/401/429/500` statuses, JSON dataset headers, and the
  required `{ data, meta }` response envelope.
- Added `check-app-rankings-openapi-contract.ts`,
  `app-rankings-openapi:check`, and aggregate contract wiring.

### 2026-07-04 12:40 CST — Presets Read API Base Parity

- Added root OpenRouter-compatible Presets read endpoints for `GET /presets`,
  `GET /presets/{slug}`, `GET /presets/{slug}/versions`, and
  `GET /presets/{slug}/versions/{version}`.
- Runtime reuses existing preset storage, API-key/session authentication, and
  version history, while adapting Dashboard camelCase rows into OpenRouter
  snake_case response envelopes.
- OpenAPI now documents official operation IDs, Presets tags, summaries,
  pagination/path parameters, API-key security expectations, official
  `200/400/401/404/500` statuses, and required preset/version fields.
- Added `check-presets-openapi-contract.ts`, `presets-openapi:check`, and
  aggregate contract wiring.

### 2026-07-04 12:55 CST — Generation Metadata Data Region Parity

- Added OpenRouter-compatible `data_region` to `GET /generation` metadata.
- Runtime currently returns `data_region: null`, which is honest because the
  local usage ledger does not yet persist provider execution region.
- OpenAPI now marks `data_region` as a required nullable field in
  `generationResponseSchema`, matching OpenRouter's response contract.
- Added `check-generation-data-region-contract.ts`,
  `generation-data-region:check`, and aggregate contract wiring.

### 2026-07-04 13:10 CST — Workspace Members Envelope Parity

- Aligned `GET /workspaces/{id}/members` OpenAPI response requirements with
  OpenRouter's official `{ data, total_count }` envelope.
- Kept local runtime pagination fields (`has_more`, `limit`, `offset`) as
  optional compatibility extensions rather than required SDK fields.
- Updated `check-workspace-members-openapi-contract.ts` so future schema changes
  preserve the official required field list.

### 2026-07-04 13:25 CST — Video Content Media Type Parity

- Aligned `GET /videos/{jobId}/content` success response media type with
  OpenRouter's official `video/mp4` contract.
- Kept the runtime's honest certified-storage guard in place: the route still
  validates `jobId` and `index`, then returns the stable 501 response until
  video object storage is enabled.
- Added `check-video-content-openapi-contract.ts`,
  `video-content-openapi:check`, and aggregate contract wiring so SDK-facing
  generated video downloads do not drift back to generic octet-stream.

### 2026-07-04 13:40 CST — Chat Reasoning Effort Enum Parity

- Aligned `ChatCompletionRequest.reasoning.effort` with OpenRouter's current
  enum by adding the missing `max` value.
- Mirrored the same documented value on the top-level `reasoning_effort`
  compatibility alias. Runtime already accepts forward-compatible string hints
  and strips them before uncertified provider adapters, so this is an SDK/schema
  parity fix rather than a new provider claim.
- Strengthened `check-chat-openapi-sampling-contract.ts` so the `max` effort
  value stays guarded alongside the existing sampling fields.

### 2026-07-04 13:55 CST — Web Search Engine Enum Parity

- Aligned `WebSearchEngine` and `WebSearchPlugin.engine` with OpenRouter's
  current enum by adding the missing `perplexity` value.
- Kept runtime behavior honest: web search plugins still fail fast until
  gateway-side search execution is certified; this slice only fixes the
  SDK/OpenAPI compatibility contract.
- Added `check-web-search-openapi-contract.ts`,
  `web-search-openapi:check`, and aggregate contract wiring so future web
  search schema updates have a focused guard.

### 2026-07-04 14:10 CST — Fusion Preset Enum Parity

- Aligned `FusionPlugin.preset` with OpenRouter's current OpenAPI enum:
  `general-budget`, `general-fast`, and `general-high`.
- Kept the runtime claim narrow: `/fusion` already has real explicit-model
  fan-out and fuser synthesis, while preset execution remains gated until it is
  certified against local model selection and billing behavior.
- Added `check-fusion-openapi-contract.ts`, `fusion-openapi:check`, and
  aggregate contract wiring so Fusion plugin schema parity is guarded
  separately from the product-page contract.

### 2026-07-04 14:25 CST — Provider Enum OpenAPI Parity

- Synced the SDK-facing `ProviderName` enum with OpenRouter's current additions:
  `Decart`, `HeyGen`, `Inferact vLLM`, `Quiver`, `Sakana AI`, `Tenstorrent`,
  and `Wafer`.
- Synced the BYOK provider filter slugs for the same current additions:
  `decart`, `heygen`, `inferact-vllm`, `quiver`, `sakana-ai`, `tenstorrent`,
  and `wafer`.
- Kept the capability claim honest: these are OpenAPI enum compatibility values
  with `x-speakeasy-unknown-values: allow`; they do not imply local adapters or
  credentials exist for every provider.
- Added `check-provider-openapi-enums-contract.ts`,
  `provider-openapi-enums:check`, and aggregate contract wiring so future
  provider-list drift is visible.

### 2026-07-04 14:40 CST — Docs Capability Index Parity

- Added an OpenRouter-style Docs capability index between Agent SDK and the
  detailed capability sections.
- The index now gives direct entry points for Quickstart, Client SDK,
  Agent SDK, MCP, Workspaces, Presets, Plugins, Structured Outputs,
  Tool Calling, Message Transforms, ZDR, BYOK, Guardrails, Router Metadata,
  Logging/Broadcast, and Service Tiers.
- Kept the copy honest by marking planned or gated items as contracts and entry
  points rather than full runtime claims.
- Added `check-docs-capability-index-contract.ts`,
  `docs-capability-index:check`, and aggregate contract wiring so the Docs IA
  does not regress while OpenRouter parity work continues.

### 2026-07-04 14:55 CST — Docs Advanced Guides Parity

- Expanded the Docs capability index into a concrete Advanced Guides section.
- Added concise contract cards for MCP, Message Transforms, Service Tiers,
  Logging/Broadcast, Guardrails, and BYOK so advanced OpenRouter-style docs
  topics have readable bodies rather than only index links.
- Kept runtime boundaries explicit: MCP connector packaging, provider service
  tier behavior, and observability destinations remain documented as contracts
  and settings until certified end-to-end.
- Strengthened `check-docs-capability-index-contract.ts` to guard the new
  advanced guide anchors and contract snippets.

### 2026-07-04 15:10 CST — Docs Advanced Guide Deep Links

- Turned the Advanced Guides cards into actionable deep links rather than
  static descriptions.
- Added or reused anchors for Workbench API keys, Workbench settings, API
  Reference endpoint map, and Pricing BYOK so MCP, Logging/Broadcast,
  Guardrails, BYOK, and Message Transforms cards land on concrete next steps.
- Strengthened `check-docs-capability-index-contract.ts` so the link targets
  stay present as Docs IA evolves.

### 2026-07-04 15:41 CST — Workbench Chat and Playground Verification Entrypoints

- Continued the OpenRouter first-success path by making the Workbench checklist
  expose explicit Chat and Playground verification entrypoints instead of
  relying on the final checklist card alone.
- Added the same Playground handoff to the one-time API key secret panel, so a
  newly generated key can flow to cURL, Chat, Playground, model selection, or
  credits recovery from one place.
- Kept readiness honest: the checklist still derives ready/action-needed state
  from workspace, key, credits, payment, auto-top-up, and low-balance data; the
  new links are navigation affordances, not fake completion.
- Strengthened the Workbench first-request and first-call contracts so the Chat
  and Playground verification links remain guarded.

### 2026-07-04 15:56 CST — Workbench Onboarding Recovery Entrypoint

- Closed the remaining first-success loop gap by adding a Workbench hero link
  back to `/onboarding`.
- The link lets signed-in users resume or re-check the guided Signup / API Key /
  Credits / First request flow from the control console instead of hunting for
  the wizard elsewhere.
- Kept the route honest: Workbench only links to the wizard; `/onboarding`
  remains responsible for server-authoritative resume and already-completed
  redirects.
- Strengthened `check-workbench-readiness-contract.ts` to guard the onboarding
  recovery entrypoint and its hero action styling.

### 2026-07-04 16:11 CST — Fusion Cost and Recovery Panel

- Continued Fusion productization by adding a cost and recovery panel to
  `/fusion`.
- The panel estimates a max-run cost from the local model catalog pricing,
  selected candidate models, the selected fuser, prompt length, and the
  non-streaming `max_tokens: 1024` request shape.
- Added explicit recovery links for failed Fusion runs: test a single model in
  Playground, confirm API keys and credits in Workbench, or read Fusion docs.
- Kept the claim honest: this is a catalog-based estimate and recovery guide,
  not a replacement for actual usage ledger debits.
- Strengthened `check-fusion-product-contract.ts` so the estimate panel and
  recovery links stay present.

### 2026-07-04 16:26 CST — Fusion Failure Classification

- Continued Fusion productization by replacing generic candidate failure text
  with categorized recovery guidance.
- Candidate and fused-answer failures now classify common gateway states:
  authentication, insufficient credits, missing model, rate limit/quota,
  provider/upstream outage, and unknown route failures.
- The UI keeps the raw failure visible while adding a short recovery hint so
  users can decide whether to fix keys, credits, model selection, provider
  health, or candidate count.
- Strengthened `check-fusion-product-contract.ts` to guard the classifier,
  recovery component, status-code coverage, and `data-fusion-error-recovery`
  marker.

### 2026-07-04 16:41 CST — Fusion Run Summary

- Continued Fusion productization by adding a post-run summary above the fused
  answer.
- The summary shows successful candidates, failed candidates, selected fuser,
  and estimated max cost so users can judge Fusion quality and spend without
  reading every candidate card first.
- The values stay client-derived from actual candidate state and the existing
  catalog-based estimate; they do not claim ledger-confirmed billing.
- Strengthened `check-fusion-product-contract.ts` to guard the summary helper,
  DOM markers, and responsive summary styling.

### 2026-07-04 16:56 CST — Fusion Sanitized Summary Copy

- Continued Fusion productization by adding a copyable sanitized run summary.
- The copied JSON includes candidate model ids, fuser model, success/failure
  counts, failed candidate recovery kinds, estimated max cost, and fused status.
- The payload explicitly redacts prompt, candidate answers, fused answer, and
  API key material so it can be used for debug/support handoff without leaking
  user content.
- Strengthened `check-fusion-product-contract.ts` to guard the sanitized object,
  redaction list, copy action marker, and summary action styling.

### 2026-07-04 17:11 CST — Apps Rankings Dataset Export Entry

- Continued the Apps / Rankings closure by exposing the real
  `/datasets/app-rankings` export directly from `/apps`.
- Reused the shared dataset export actions so users can jump to datasets,
  API reference, and the bearer-key request shape without guessing the route.
- Kept the page honest: the entry points to the actual app-rankings dataset and
  existing OpenAPI contract instead of inventing unsupported app metrics.
- Strengthened `check-app-rankings-openapi-contract.ts` so the API, route, and
  public Apps page export entry remain tied together.

### 2026-07-04 17:26 CST — Apps Rankings Dataset Parameter Discovery

- Continued the Apps / Rankings dataset closure by listing the supported
  `/datasets/app-rankings` query parameters directly on `/apps`.
- The public page now surfaces category, subcategory, sort, UTC date window,
  pagination, and export format controls as documented capabilities rather than
  leaving them hidden in OpenAPI only.
- Kept the contract aligned with the real server behavior: `sort=trending` is
  described as a compatibility alias that currently uses local ordering until
  prior-window aggregates are stored.
- Strengthened `check-app-rankings-openapi-contract.ts` to guard the visible
  parameter list and its responsive styling.

### 2026-07-04 17:41 CST — Apps Ranking Row Handoffs

- Continued Apps / Rankings closure by adding row-level handoff actions to app
  rankings on `/apps`.
- Ranking rows now expose the app profile, external app URL, category-filter
  handoff, and scoped dataset rows from the data already available on the
  ranking list.
- Kept the claim honest: model/provider/Playground deep links remain on the app
  profile where top-model aggregate signals are actually loaded.
- Strengthened `check-app-rankings-openapi-contract.ts` so the dataset export,
  visible parameter list, and ranking row handoffs stay coupled.

### 2026-07-04 17:56 CST — App Profile Ranking Export Context

- Continued the Apps / Rankings closure by enriching app profile ranking
  context with category-scoped handoffs.
- App detail pages now link back to the matching Apps ranking filter, expose a
  scoped `/datasets/app-rankings` export when a primary category exists, and
  keep the broader `/datasets/apps-daily` export available.
- Kept dataset claims honest: `apps-daily` does not support app-id filtering, so
  the profile shows category-scoped app rankings rather than pretending to offer
  a per-app daily export.
- Strengthened `check-app-detail-ranking-context-contract.ts` to guard the
  scoped ranking search, dataset href, and visible export note.

### 2026-07-04 18:11 CST — Workbench Console Navigation Map

- Switched back to Workbench parity and added an OpenRouter-style console
  navigation map above the launch-readiness checklist.
- The map links to the real local panels for Workspaces, API Keys, Billing,
  Usage, Settings, Members, and Connect, plus the public Models exploration
  route for model/debug handoff.
- Kept the slice focused on information architecture: no new fake dashboard
  surfaces were introduced, and every card points to an existing route or
  anchor.
- Strengthened `check-workbench-readiness-contract.ts` to guard the nav marker,
  item markers, route anchors, copy keys, and responsive styling.

### 2026-07-04 18:26 CST — Workbench Debug Entrypoint Quartet

- Continued Workbench console parity by expanding the model/debug handoff into
  explicit Chat, Playground, Models, and Docs shortcuts below the console map.
- Reused the public route search allowlists for Models and Playground so the
  quick links do not serialize prompts, API keys, or other sensitive runtime
  state into URLs.
- Kept the slice honest: the shortcuts only point to existing product surfaces,
  while Workbench remains the owner of workspace, billing, member, key, usage,
  and settings controls.
- Strengthened `check-workbench-readiness-contract.ts` to guard the debug link
  marker, all four routes, and responsive styling.

### 2026-07-04 18:41 CST — Workbench Governance Coverage

- Continued Workbench control-console parity by adding a read-only governance
  coverage section inside Settings.
- The section surfaces real local controls for ZDR, training consent, BYOK
  provider discovery, and spend guardrails without pretending Workbench accepts
  raw upstream BYOK secrets.
- BYOK links to the provider catalog filter, privacy/training links stay on the
  settings panel, and guardrails point back to Billing and budget controls.
- Strengthened `check-workbench-readiness-contract.ts` to guard the governance
  marker, BYOK/provider link, billing/settings anchors, copy keys, and styles.

### 2026-07-04 18:56 CST — Workbench Billing Grouped View

- Continued Workbench dashboard parity by splitting Billing into balance
  coverage, auto top-up controls, and ledger/receipt handoff groups.
- Kept the implementation tied to existing wallet, payment method, and credit
  ledger data; no charging, receipt, or Stripe behavior was invented in the
  dashboard surface.
- Added direct handoffs to credit top-up, auto top-up operations, and the
  broader Billing page so users can move from Workbench to account billing
  without hunting through the page.
- Strengthened `check-workbench-home-contract.ts` to guard the new group
  markers, copy keys, and CSS selectors.

### 2026-07-04 19:11 CST — Workbench Usage Triage Groups

- Continued Workbench dashboard parity by turning the Usage breakdown into
  explicit Key, Model, and Provider triage groups.
- Each group now carries a short explanation and a direct handoff to the real
  local surface where the user can act next: API Keys, Models, or Providers.
- Kept the slice grounded in the existing 30-day usage summary, model usage,
  API key usage, and provider health data instead of inventing analytics
  charts.
- Strengthened `check-workbench-home-contract.ts` to guard the group actions,
  explanatory copy keys, and responsive heading/action styles.

### 2026-07-04 19:26 CST — Workbench Usage Row Deep Links

- Continued Workbench usage parity by making model and provider usage rows
  actionable instead of read-only.
- Model usage rows now deep link into `/models` with provider and model query
  filters, while provider health rows link to the typed provider detail route.
- Kept the route handoffs safe by reusing the public Models search allowlist
  and provider route params; no prompts, keys, or attribution state are encoded
  into URLs.
- Strengthened `check-workbench-home-contract.ts` to guard the row-level links,
  copy keys, and compact row-action styles.

### 2026-07-04 19:44 CST — Workbench API Key Usage Handoff

- Continued Workbench usage parity by making API key usage rows actionable.
- Key management rows now expose stable local anchors, and usage rows jump to
  the matching key settings row when an API key id is available.
- Historical usage rows without a key id safely fall back to the API Keys panel
  instead of pretending there is a missing key detail route.
- Strengthened `check-workbench-home-contract.ts` to guard the key anchors,
  fallback handoff, and visible copy.

### 2026-07-04 19:59 CST — Docs Advanced Guide Status Labels

- Continued Docs information-architecture parity by adding visible status
  labels to the Advanced Guides cards.
- The docs now distinguish supported contracts from partial controls and
  planned connector packaging, so OpenRouter-style surface names are not
  presented as fully shipped runtime claims.
- Added bilingual status labels for MCP, Message Transforms, Service Tiers,
  Logging/Broadcast, Guardrails, and BYOK.
- Strengthened `check-docs-capability-index-contract.ts` to guard the status
  marker, status copy, and guide-heading styles.

### 2026-07-04 20:14 CST — Docs Capability Path Checklists

- Continued Docs information-architecture parity by turning capability index
  cards into short action paths.
- Each Quickstart, SDK, Workspaces, BYOK, Guardrails, and adjacent advanced
  capability card now exposes concrete next steps instead of only a paragraph
  and CTA.
- Kept the paths honest by linking the steps to existing local surfaces and
  documenting planned or hint-only items as contracts rather than shipped
  runtime claims.
- Strengthened `check-docs-capability-index-contract.ts` to guard the path
  marker, key English/Chinese checklist copy, and checklist styling.

### 2026-07-04 20:29 CST — Docs Capability Anchor Precision

- Continued Docs information-architecture parity by tightening capability
  index CTAs to specific local anchors.
- Workspaces now lands on Dashboard/Workspaces controls, MCP lands on
  Dashboard/Workspaces API keys, BYOK lands on Pricing BYOK, Guardrails lands
  on the API Reference endpoint map, and Logging/Broadcast lands on
  Dashboard/Workspaces settings.
- This keeps OpenRouter-style docs navigable without inventing separate
  feature pages for surfaces that already exist locally.
- Strengthened `check-docs-capability-index-contract.ts` to guard the new
  anchor hrefs and cross-file anchor availability.

### 2026-07-04 20:44 CST — Fusion Preflight Checklist

- Switched back to Fusion productization and added a visible preflight
  checklist to the existing cost/recovery panel.
- The checklist uses real client state only: candidate count, fuser membership,
  prompt readiness, and estimated max run cost.
- Kept the runtime honest: it does not claim live provider health or guaranteed
  success before the actual fan-out request runs.
- Strengthened `check-fusion-product-contract.ts` to guard the checklist
  marker, readiness conditions, copy keys, and blocked-state styling.

### 2026-07-04 20:59 CST — Fusion Failure Reason Breakdown

- Continued Fusion productization by adding a failure-reason breakdown to the
  post-run summary.
- Candidate failures are grouped by the existing recovery taxonomy: auth,
  credits, model, provider, rate limit, and unknown.
- The sanitized summary now includes the same grouped counts without prompt,
  candidate answer, fused answer, or API key content.
- Strengthened `check-fusion-product-contract.ts` to guard the breakdown
  marker, taxonomy, sanitized payload field, and styles.

### 2026-07-04 21:14 CST — Fusion Failure Recovery CTAs

- Continued Fusion productization by turning failure-reason counts into
  recovery handoffs.
- Auth failures now jump to Dashboard/Workspaces API Keys, credit failures jump
  to Billing, model failures jump to Models, provider failures jump to
  Providers, and rate-limit or unknown failures jump to Playground for
  isolation.
- Kept the sanitized Fusion summary focused on grouped counts only; no prompt,
  candidate answer, fused answer, API key, or UI link text is copied.
- Strengthened `check-fusion-product-contract.ts` to guard the per-kind action
  copy, href map, action marker, and link styling.

### 2026-07-04 21:29 CST — Fusion Contextual Recovery Handoffs

- Tightened Fusion failure recovery handoffs so breakdown actions carry safe
  catalog context when available.
- Model failures now open `/models` with the failed model/provider filters,
  provider failures open `/providers` filtered to the provider id, and
  rate-limit or unknown failures open Playground with the failed model/provider
  preselected for isolation.
- The handoff URLs only use public model ids and provider ids from the local
  catalog; prompt text, API keys, candidate answers, and fused answers remain
  excluded from links and sanitized summaries.
- Strengthened `check-fusion-product-contract.ts` to guard the sample model
  marker, contextual href builder, and allowlisted query keys.

### 2026-07-04 21:44 CST — Workspaces Home Consolidation

- Followed the product direction to remove the standalone Workbench home:
  `/workbench` is now a legacy redirect to `/dashboard`.
- The signed-in homepage, public header, account menu, command palette,
  onboarding completion, docs handoffs, Fusion recovery, Playground recovery,
  and first-call recovery now point users at Dashboard/Workspaces anchors
  instead of the retired Workbench page.
- Dashboard now owns the visible Workspaces home anchors for workspaces,
  API keys, billing, and settings, while the public copy says Workspaces /
  工作空间.
- Removed old Workbench contract scripts and added
  `check-workspaces-home-contract.ts` so future parity work cannot reintroduce
  Workbench as the canonical signed-in home.

### 2026-07-04 22:06 CST — Workspaces Deep-Link Section Routing

- Closed the Workspaces handoff gap where `/dashboard#api-keys`,
  `/dashboard#billing`, and `/dashboard#settings` could land on Dashboard
  without switching to the target panel.
- Dashboard now maps public Workspaces hashes to concrete sections:
  `#api-keys` opens API Keys, `#billing` opens Credits/Billing, and
  `#settings` opens workspace settings.
- Strengthened `check-workspaces-home-contract.ts` so docs, Fusion,
  Playground, onboarding, and recovery links cannot point at inert anchors.

### 2026-07-04 22:09 CST — Workspaces Billing Credits Copy

- Tightened the Workspaces first-success money path by renaming the visible
  Dashboard balance entry from generic Credits to Billing credits.
- The sidebar, first-success card, billing credits title, subtitle, buy label,
  and add CTA now make the balance/top-up purpose explicit.
- Strengthened `check-workspaces-home-contract.ts` to guard the Billing credits
  copy keys alongside the `/dashboard#billing` hash routing.

### 2026-07-04 22:24 CST — Billing Credits i18n Polish

- Moved the remaining visible Billing credits panel copy into the i18n layer:
  account label, crypto toggle, usage/promo links, auto top-up labels, recent
  transactions, enterprise billing CTA, empty state, and payment-method modal.
- Repointed the enterprise billing link to `/enterprise` and usage link to
  `/dashboard#usage` so the panel's secondary actions are real handoffs.
- Strengthened `check-workspaces-home-contract.ts` to guard the new Billing
  credits copy keys and enterprise handoff.

### 2026-07-04 22:39 CST — Billing Credits Panel Anchor

- Made the visible Billing credits panel the concrete `/dashboard#billing`
  target by giving it the `billing` anchor and an explicit
  `data-dashboard-billing-credits-panel` marker.
- Kept the hash router mapping `#billing` to the Credits/Billing credits
  section, so recovery, Docs, and first-success links land on the user-facing
  wallet/top-up panel.
- Strengthened `check-workspaces-home-contract.ts` so future billing slices
  cannot satisfy the contract with an adjacent operator/checkout billing block.

### 2026-07-04 22:54 CST — API Keys Panel Anchor

- Made the visible API Keys panel the concrete `/dashboard#api-keys` target by
  moving the `api-keys` anchor from the inert top-of-page placeholder to the
  actual key management section.
- Added `data-dashboard-api-keys-panel` so recovery, Docs, onboarding, and
  Workspaces first-success handoffs can verify they land on the real panel.
- Strengthened `check-workspaces-home-contract.ts` to reject reintroducing the
  old hidden API Keys placeholder.

### 2026-07-04 23:09 CST — Settings Panel Anchor

- Made the visible Workspace Settings panel the concrete `/dashboard#settings`
  target by moving the `settings` anchor from the inert top-of-page placeholder
  to the actual settings section.
- Added `data-dashboard-settings-panel` so Workspaces home, docs handoffs, and
  recovery links can verify they land on the real settings panel.
- Strengthened `check-workspaces-home-contract.ts` to reject reintroducing the
  old hidden Settings placeholder.

### 2026-07-04 23:24 CST — Account Panel Deep-Link Anchors

- Made `/dashboard#usage`, `/dashboard#privacy`, and
  `/dashboard#preferences` resolve to concrete account panels in the
  Workspaces home instead of relying only on section state.
- Added `data-dashboard-usage-panel`, `data-dashboard-privacy-panel`, and
  `data-dashboard-preferences-panel` markers so recovery and docs links can
  verify they land on real user-facing panels.
- Strengthened `check-workspaces-home-contract.ts` to guard the hash router,
  panel markers, and hidden-placeholder regressions for those account links.

### 2026-07-04 23:39 CST — Logs And Management Keys Anchors

- Made `/dashboard#logs` and `/dashboard#mgmt-keys` resolve to concrete
  Workspaces panels with stable panel markers.
- Added `data-dashboard-logs-panel` and `data-dashboard-mgmt-keys-panel` so
  account navigation, docs, and recovery links can verify they land on real
  user-facing controls.
- Strengthened `check-workspaces-home-contract.ts` to guard the hash router,
  panel markers, and hidden-placeholder regressions for Logs and Management
  keys.

### 2026-07-04 23:54 CST — Profile Panel Deep-Link Anchor

- Made `/dashboard#profile` resolve to the concrete Profile account panel in
  the Workspaces home.
- Added `data-dashboard-profile-panel` so account navigation, docs, and
  recovery links can verify they land on the real profile surface.
- Repointed the Profile usage summary handoff to `/dashboard#usage`, which now
  lands on the verified Usage/Activity panel.
- Strengthened `check-workspaces-home-contract.ts` to guard the hash router,
  profile panel marker, usage handoff, and hidden-placeholder regressions.

### 2026-07-05 00:09 CST — Workspaces Home Panel Anchor

- Made `/dashboard#workspaces` resolve to the concrete Workspaces list panel
  instead of a hidden top-of-page placeholder.
- Added `data-dashboard-workspaces-panel` so public navigation, account menus,
  docs, and recovery links can verify they land on the real signed-in home.
- Strengthened `check-workspaces-home-contract.ts` to reject reintroducing the
  old hidden Workspaces placeholder.

### 2026-07-05 00:24 CST — Heartbeat Direction Sync

- Updated the recurring `hourly-openrouter-parity-development` heartbeat prompt
  to keep the 15-minute cadence while naming Dashboard/Workspaces as the
  canonical signed-in home.
- Clarified in the automation prompt that `/workbench` is only a legacy
  redirect to `/dashboard`, and first-success handoffs should use real
  `/dashboard#...` Workspaces panels.
- Strengthened `check-automation-heartbeat-contract.ts` so stale instructions
  like "from Workbench directly enter" or "P1 Workbench console completeness"
  cannot come back into the active automation.

### 2026-07-05 00:39 CST — Workspaces Developer Wording Cleanup

- Removed stale developer-facing Workbench wording from the signed-in home CTA
  styles, API key monthly cap helper, and workspace spend helper comments.
- Reworded those comments around Dashboard/Workspaces as the current consumer
  home while keeping `/workbench` as a documented legacy redirect.
- Strengthened `check-workspaces-home-contract.ts` so these source comments
  cannot drift back to describing Workbench as the active home or spend panel.

### 2026-07-05 00:54 CST — Router Metadata Docs Anchor

- Closed the Docs capability-index gap where the Router Metadata card linked to
  `#router-metadata` without a concrete target section.
- Promoted the existing router metadata example into a real guide with
  `id="router-metadata"` and `data-docs-router-metadata-guide`.
- Added English and Chinese sidebar entries so developers can navigate directly
  to the metadata guide from the Docs shell.
- Strengthened `check-docs-capability-index-contract.ts` to guard the anchor,
  guide marker, metadata opt-in header, and routing policy example.

### 2026-07-05 01:09 CST — ZDR Docs Anchor

- Closed the Docs capability-index gap where the ZDR card linked to `#zdr`
  without a concrete guide section.
- Promoted the existing zero-data-retention endpoint example into a real ZDR
  guide with `id="zdr"` and `data-docs-zdr-guide`.
- Documented the honest current contract: discover ZDR-capable endpoints, set
  `provider.data_collection = "deny"` plus `provider.zdr = true`, preview with
  routing simulation, and manage privacy handoffs from `/dashboard#privacy`.
- Strengthened `check-docs-capability-index-contract.ts` to guard the ZDR
  anchor, guide marker, endpoint path, routing fields, and privacy handoff.

### 2026-07-05 01:24 CST — Service Tiers Docs Anchor

- Closed the Docs capability-index gap where Service Tiers only pointed to the
  generic request builder.
- Added a concrete `#service-tiers` guide with
  `data-docs-service-tiers-guide`, accepted service_tier values, and a sample
  request using `service_tier: "priority"`.
- Kept the capability honest: service_tier is currently preserved as schema
  evidence and routing intent, not an upstream dedicated SLA guarantee.
- Strengthened `check-docs-capability-index-contract.ts` to guard the guide
  anchor, marker, sample request, bilingual sidebar labels, and SLA boundary.

### 2026-07-05 01:39 CST — Logging Broadcast Docs Anchor

- Closed the Docs capability-index gap where Logging/Broadcast only opened
  Workspaces settings without a dedicated explanation section.
- Added a concrete `#logging-broadcast` guide with
  `data-docs-logging-broadcast-guide`, documenting I/O logging, sampling,
  broadcast destinations, and data-discount logging as current control-plane
  settings.
- Kept the boundary honest: BYOK credentials and raw upstream provider secrets
  stay out of observability copy; diagnostics should use request ids,
  generation ids, selected_route, and support_diagnostic instead.
- Strengthened `check-docs-capability-index-contract.ts` to guard the guide
  anchor, marker, bilingual labels, control list, and secrets boundary.

### 2026-07-05 01:54 CST — Plugins Docs Schema Guide

- Closed the Docs IA gap where Plugins only jumped to the generic request
  builder even though the capability index promised OpenRouter-compatible
  plugin schema.
- Added a concrete `#plugins` guide with `data-docs-plugins-guide`,
  documenting request-level `plugins`, function `tools`, supported local
  schema ids (`web-search`, `web-fetch`, `file-parser`, `response-healing`,
  `context-compression`, `routing`, `fusion`), and response metadata as the
  inspection path.
- Kept the boundary honest: this is the current request/control-plane
  contract, while packaged third-party connector distribution remains a
  tracked follow-up.
- Strengthened `check-docs-capability-index-contract.ts` to guard the
  plugins anchor, marker, bilingual CTA, schema ids, and connector boundary.

### 2026-07-05 02:10 CST — Guardrails Docs Guide

- Closed the Docs IA gap where Guardrails only linked to the API reference
  even though the capability index promised an OpenRouter-style guardrails
  guide.
- Added a concrete `#guardrails` guide with `data-docs-guardrails-guide`,
  documenting the current local control-plane surfaces: `/guardrails`,
  `/api/billing/guardrails`, Dashboard/Workspaces billing, wallet runway,
  active key budget exposure, unlimited key risk, per-key budget/rate findings,
  and `key_support_queues`.
- Kept the boundary honest: current guardrails protect spend, key risk,
  workspace budgets, support review, and Workspaces-documented routing/model
  restrictions; they do not claim a complete external content moderation
  firewall.
- Strengthened `check-docs-capability-index-contract.ts` to guard the
  guardrails anchor, marker, bilingual CTA, evidence fields, billing handoff,
  and product boundary.

### 2026-07-05 02:25 CST — Workspaces Docs Canonical Guide

- Closed the Docs IA gap where Workspaces only deep-linked to Dashboard without
  a docs-side explanation of the signed-in home and panel map.
- Added a concrete `#workspaces` guide with `data-docs-workspaces-guide`,
  documenting Dashboard/Workspaces as the canonical signed-in home and listing
  the real handoff anchors for workspace selection, members, API keys, billing,
  settings, privacy, and preferences.
- Preserved the product direction that `/workbench` is only a legacy redirect
  to `/dashboard`, not a canonical docs target.
- Strengthened `check-docs-capability-index-contract.ts` to guard the
  Workspaces guide anchor, marker, bilingual CTA, Dashboard panel links, and
  legacy-route boundary.

### 2026-07-05 02:40 CST — Presets Docs Guide Anchor

- Closed the Docs IA gap where Presets existed as routing and management
  fragments but the capability index did not land on a dedicated
  OpenRouter-style Presets guide.
- Promoted preset management into a concrete `#presets` guide with
  `data-docs-presets-guide`, documenting compatible creation routes,
  append-only versions, active/disabled/archived lifecycle states, rollback
  handoff, read APIs, bulk archive reconciliation, and `preset_not_found`.
- Kept the privacy boundary explicit: presets store reusable
  system/instruction text and safe request settings, not one-off user messages
  or private customer inputs.
- Strengthened `check-docs-capability-index-contract.ts` to guard the Presets
  guide anchor, marker, bilingual CTA, route list, lifecycle wording, read API,
  reconciliation fields, and storage boundary.

### 2026-07-05 02:55 CST — MCP Docs Handoff Guide

- Closed the Docs IA gap where MCP only deep-linked to Workspaces API keys
  without a docs-side guide explaining the current local-tool handoff.
- Added a concrete `#mcp` guide with `data-docs-mcp-guide`, documenting the
  supported path today: create a scoped Dashboard/Workspaces API key, configure
  an OpenAI-compatible `/v1` base URL in the local tool, and use `GET
/v1/models` for model discovery.
- Kept the boundary honest: Workspaces, model discovery, and scoped keys are
  supported today; packaged MCP connector/server distribution remains planned
  separately.
- Strengthened `check-docs-capability-index-contract.ts` to guard the MCP
  guide anchor, marker, bilingual CTA, base URL example, model discovery call,
  and packaging boundary.

### 2026-07-05 03:11 CST — Message Transforms Docs Guide

- Closed the Docs IA gap where Message Transforms only linked to the API
  reference despite being listed as a first-class OpenRouter-style docs topic.
- Added a concrete `#message-transforms` guide with
  `data-docs-message-transforms-guide`, documenting how Messages, Responses,
  and OpenAI-compatible chat requests normalize into the shared chat runtime.
- Kept the runtime boundary explicit: transforms preserve auth, BYOK, provider
  routing, fallback policy, usage ledger, usage evidence, support diagnostics,
  tool calls, and `response_format`; they are compatibility adapters, not a
  separate model runtime.
- Strengthened `check-docs-capability-index-contract.ts` to guard the guide
  anchor, marker, bilingual CTA, shared-runtime wording, transform boundary,
  and API reference handoff.

### 2026-07-05 03:26 CST — BYOK Docs Guide

- Closed the Docs IA gap where BYOK only landed on Pricing even though the
  capability index promised credential storage, provider filters, usage split,
  shared-credit fallback, and fee policy.
- Added a concrete `#byok` guide with `data-docs-byok-guide`, documenting the
  current Dashboard/Workspaces setup path, `provider.only`, `provider.ignore`,
  `include_byok_in_limit`, masked credential references, shared-credit
  fallback, and `/pricing#byok` as the fee-policy handoff.
- Kept the boundary honest: BYOK is a routing, billing, and credential-vault
  policy; it does not imply every catalog provider has a configured user-owned
  upstream key.
- Strengthened `check-docs-capability-index-contract.ts` to guard the BYOK
  guide anchor, marker, bilingual CTA, key routing fields, vault secrecy,
  fallback behavior, pricing anchor, and provider-coverage boundary.

### 2026-07-05 03:41 CST — Structured Outputs and Tool Calling Guide Contracts

- Closed the Docs contract gap where Structured Outputs and Tool Calling had
  visible guide sections but no stable `data-docs-*` markers for automated
  parity checks.
- Added `data-docs-structured-outputs-guide` and
  `data-docs-tool-calling-guide` to the existing sections without changing
  their anchors.
- Tightened the Tool Calling boundary: the gateway preserves OpenAI-compatible
  `tools[]`, `tool_choice`, role:`tool` round trips, routing, billing, and
  evidence, while the application owns tool execution, idempotency, and
  user-facing retries.
- Strengthened `check-docs-capability-index-contract.ts` to guard structured
  output verified/rejected headers, OpenAI-style error codes, streaming limits,
  tool-call pass-through, and the app-owned execution boundary.

### 2026-07-05 03:57 CST — Fusion Run Configuration Summary

- Returned to P1 Fusion productization and added a visible run configuration
  summary inside the existing cost/recovery panel.
- The new `data-fusion-run-config` surface shows the active preset, candidate
  count, whether the fuser is included in the fan-out set, and whether recovery
  handoff links are ready before users run the multi-model request.
- Added `buildFusionRunConfigItems` so the UI is derived from the same selected
  models, fuser, and preset state that drives fan-out and synthesis.
- Strengthened `check-fusion-product-contract.ts` to guard the helper, DOM
  marker, four config keys, and `.fusion-run-config` styling.

### 2026-07-05 04:12 CST — Fusion Run Blocker Explanation

- Continued Fusion productization by aligning the Run button with the visible
  preflight checklist.
- Added `buildFusionRunBlocker` and a `data-fusion-run-blocker` message so
  users can see why Fusion cannot run yet: too few candidate models, fuser not
  included in the candidate set, empty prompt, or an active run.
- The Run button now disables from the same blocker helper instead of using a
  looser prompt/empty-model check, making the UX match the real fan-out
  requirement of at least two candidates.
- Strengthened `check-fusion-product-contract.ts` to guard the blocker helper,
  DOM marker, localized copy keys, disabled-state expression, and styling.

### 2026-07-05 04:27 CST — Fusion Per-Model Cost Breakdown

- Continued Fusion productization by making the run estimate explain which
  model routes contribute to the total.
- Added `buildFusionCostBreakdownItems` and a
  `data-fusion-cost-breakdown` surface so users can see each selected
  candidate and the fuser with role, provider, and estimated cost before
  sending a multi-model Fusion request.
- Refactored the total estimated max run cost to sum the same per-model
  breakdown items, keeping the headline cost and detailed rows consistent.
- Strengthened `check-fusion-product-contract.ts` to guard the helper, DOM
  markers, localized copy keys, candidate/fuser role tags, and styling.

### 2026-07-05 04:42 CST — Fusion Run Cost Attribution

- Extended the Fusion run summary from raw success/failure counts into cost
  attribution for successful candidate routes, failed candidate routes, and the
  fuser route.
- Added `buildFusionCostAttribution` so the run summary and sanitized support
  payload both derive from the same per-model estimate items.
- Added stable `data-fusion-summary-*-cost` markers and a `cost_attribution`
  block in `ai_gateway.fusion.sanitized_run_summary` to support recovery and
  debugging without exposing prompts, answers, or API keys.
- Updated the summary grid to use responsive `auto-fit` columns so the extra
  metrics remain readable on smaller screens.

### 2026-07-05 04:57 CST — Fusion Failure Recovery Priority

- Turned Fusion failure breakdown from count-only diagnostics into a prioritized
  recovery queue.
- `buildFusionFailureBreakdown` now joins failed candidate routes to the
  per-model cost estimate, sorts failure kinds by estimated failed cost, and
  assigns a visible priority number.
- Added `data-fusion-failure-priority` and `data-fusion-failure-cost` markers
  so the UI can show which auth, credits, model, provider, rate-limit, or
  unknown failure should be handled first.
- Added `estimated_failed_cost_usd` and `priority` to the sanitized failure
  breakdown payload, keeping support handoff useful without exposing prompts,
  candidate answers, fused answers, or API keys.

### 2026-07-05 05:12 CST — Fusion Recovery Handoff Context

- Made Fusion failure recovery links self-explanatory by adding a visible
  handoff target to each failure priority row.
- Added `fusionFailureActionTarget` so auth and credits failures point users to
  Dashboard API Keys or Billing, model failures point to a filtered Models page,
  provider failures point to a filtered Providers page, and rate-limit/unknown
  failures point to Playground with the sample model/provider route.
- Added `data-fusion-failure-handoff` and persisted `handoff_href` plus
  `handoff_target` in the sanitized support summary.
- Kept the handoff URLs on the existing public allowlist so prompts, candidate
  answers, fused answers, and API keys are not serialized into shareable links.

### 2026-07-05 05:27 CST — Apps Ranking Filtered Exports

- Switched back to the P1 Apps / Rankings loop and made the app rankings
  dataset export controls actionable rather than example-only.
- `DatasetExportActions` now builds real JSON, CSV, and optional JSONL export
  links from an allowlisted query object while still showing the bearer-key
  endpoint example.
- `/apps` now passes the current category and search filters into
  `/datasets/app-rankings`, so exported rows match the visible ranking slice.
- Strengthened `check-app-rankings-openapi-contract.ts` to guard the filtered
  query handoff, JSON/CSV/JSONL links, and shared query builder.

### 2026-07-05 05:42 CST — Apps Ranking Discovery Handoffs

- Continued the Apps / Rankings closure by adding app-to-catalog discovery
  handoffs from each ranking row.
- Added `buildAppRankingDiscoveryQuery` and two stable row actions:
  `data-app-ranking-model-search` links to `/models` and
  `data-app-ranking-provider-search` links to `/providers`, both seeded with
  the app title/category search context.
- Kept the attribution boundary honest: current public app rankings do not
  expose true per-app model/provider usage, so these links are labelled as
  discovery search handoffs rather than direct attribution claims.
- Strengthened `check-app-rankings-openapi-contract.ts` to guard the model and
  provider search actions plus their allowlisted search objects.

### 2026-07-05 05:57 CST — Apps Ranking Top Route Attribution

- Upgraded the Apps / Rankings row actions from discovery-only links to real
  usage-derived top route links when attribution exists.
- `listPublicAppRankings` now returns the most common model and provider for
  each public app ranking row using the same `usageEvent` aggregation window as
  requests, tokens, cost, and growth.
- `/apps` now links directly to `/model/$author/$slug` and
  `/providers/$provider` when `topModel` and `topProvider` are present, while
  keeping the previous model/provider search handoffs as honest fallbacks.
- Strengthened `check-app-rankings-openapi-contract.ts` to guard the usage
  aggregation fields, direct model/provider detail links, and fallback search
  links.

### 2026-07-05 06:12 CST — Apps Ranking Dataset Route Attribution

- Extended the app rankings dataset export to carry the same route attribution
  evidence as the public `/apps` ranking rows.
- `/datasets/app-rankings` now includes `top_model` and `top_provider` in JSON,
  CSV, and JSONL exports when the underlying usage rows expose a most-common
  route; otherwise the fields remain `null`.
- Updated the app rankings OpenAPI response schema to require
  `top_model`/`top_provider` as nullable fields, keeping export consumers on a
  stable shape without inventing missing attribution.
- Strengthened `check-app-rankings-openapi-contract.ts` to guard the dataset
  aggregation fields, response mapping, and OpenAPI schema.

### 2026-07-05 06:27 CST — Apps Ranking Token-Weighted Route Export

- Upgraded `/datasets/app-rankings` route attribution from most-common route to
  token-weighted route attribution.
- Added `listAppRouteAttribution`, which groups public app usage by app key,
  model, and provider over the requested dataset window, then selects the model
  and provider with the largest token contribution.
- Added `top_model_tokens` and `top_provider_tokens` to JSON, CSV, and JSONL
  exports so dataset consumers can verify why a top route was selected.
- Kept missing attribution explicit: apps without route evidence still return
  `top_model: null`, `top_provider: null`, and zero token counts rather than
  inferred values.

### 2026-07-05 06:42 CST — Apps Page Token-Weighted Route Attribution

- Brought the public `/apps` ranking page in line with the token-weighted
  dataset export.
- Added `listPublicAppRouteAttribution`, which groups visible public app
  traffic by app key, model, and provider over the same public analytics window
  as the ranking rows.
- `/apps` now prefers the model and provider with the largest token
  contribution for its direct top model/provider links, while keeping search
  fallback links when no route evidence exists.
- Strengthened `check-app-rankings-openapi-contract.ts` so public page
  attribution and dataset export attribution are both guarded by token-weighted
  route helpers.

### 2026-07-05 06:57 CST — Apps Route Evidence Disclosure

- Made the public `/apps` ranking attribution explain itself instead of only
  using top model/provider evidence for links.
- `listPublicAppRankings` now carries `topModelTokens` and `topProviderTokens`
  as serialized token counts alongside the token-weighted route ids.
- Ranking, trending, and category rows now show a compact "Top route by tokens"
  line when route evidence exists, while preserving search fallbacks for apps
  without model/provider attribution.
- Strengthened `check-app-rankings-openapi-contract.ts` to guard the route
  evidence renderer, token markers, compact formatting helper, and CSS.

### 2026-07-05 07:12 CST — App Detail Route Evidence Handoff

- Extended the Apps / Rankings attribution loop from list rows into public app
  profiles.
- `/apps/$appId` ranking context now displays the token-weighted top model and
  provider evidence when the app appears in the public ranking window.
- The app detail evidence links directly to model and provider detail pages
  when route ids are available, while staying hidden for unranked apps or apps
  without route attribution.
- Strengthened `check-app-detail-ranking-context-contract.ts` to guard the
  evidence renderer, token formatting, direct detail links, and localized label.

### 2026-07-05 07:28 CST — App Detail Scoped Ranking Exports

- Upgraded `/apps/$appId` from plain dataset links to actionable scoped export
  controls.
- App profiles now reuse `DatasetExportActions` for `/datasets/app-rankings`
  with JSON, CSV, and JSONL links filtered by the app's public title and
  primary category.
- Kept `/datasets/apps-daily` available as the broader raw daily dataset link,
  while the ranking-context card now gives the same export affordance as the
  public `/apps` directory.
- Strengthened `check-app-detail-ranking-context-contract.ts` to guard the
  scoped export query, dataset export component, JSONL toggle, and detail-page
  export styling.

### 2026-07-05 07:43 CST — Dataset Catalog App Rankings Entry

- Promoted `/datasets/app-rankings` from a hidden endpoint to a first-class
  dataset catalog entry.
- `/datasets` now advertises App rankings alongside model rankings, providers
  daily, and apps daily, including JSON/CSV/JSONL download links and
  DataCatalog structured-data distribution entries.
- Added localized dataset copy that describes the ranking endpoint honestly as
  filterable public app rankings with token-weighted top model/provider
  attribution, separate from the raw apps daily dataset.
- Strengthened `check-public-discovery-contract.ts` to guard the new catalog
  path, localized keys, and attribution token fields.

### 2026-07-05 07:58 CST — Docs Public Dataset App Rankings Coverage

- Updated the public Docs dataset section so `/datasets/app-rankings` is
  documented alongside daily model, provider, and app datasets.
- Added a JSONL curl example for category-filtered app rankings and documented
  the token-weighted `top_model`/`top_provider` attribution evidence fields.
- Revised localized public dataset copy to distinguish daily exports from the
  filterable app-ranking endpoint instead of implying every dataset is daily.
- Strengthened `check-docs-capability-index-contract.ts` to guard the
  app-ranking dataset example, token evidence fields, and filterable ranking
  wording.

### 2026-07-05 08:13 CST — Docs App Attribution Closed Loop

- Expanded the Docs App Attribution section from a header example into a full
  operator path.
- The guide now links to Dashboard registration, the public Apps directory, and
  `/datasets/app-rankings` export, then shows how `HTTP-Referer`,
  `X-OpenRouter-Title`, and `X-OpenRouter-Categories` feed public app ranking
  and detail pages.
- Documented that `/apps`, `/apps/$appId`, and `/datasets/app-rankings` are the
  public surfaces fed by attribution headers, while missing or private
  attribution stays out of public rankings.
- Strengthened `check-docs-capability-index-contract.ts` to guard the
  attribution CTA labels, category header example, public routes, and privacy
  boundary wording.

### 2026-07-05 08:28 CST — Docs First Success Checklist

- Added a first-success checklist to Docs Quickstart so new users can follow
  Signup, Dashboard/Workspaces, API Key, Billing credits, Models, and
  Chat/Playground verification in one flow.
- Kept `/dashboard` and `/dashboard#...` as the canonical signed-in handoff
  targets; `/workbench` remains documented only as a legacy redirect.
- Added localized copy for API Key creation, billing credit confirmation,
  model selection, and first request verification.
- Strengthened `check-docs-capability-index-contract.ts` to guard the checklist
  renderer, Dashboard anchors, localized labels, and first-request wording.

### 2026-07-05 08:43 CST — Dashboard Workspaces First Success Checklist

- Mirrored the Docs first-success flow inside the signed-in
  Dashboard/Workspaces home instead of reviving `/workbench`.
- Added a compact checklist for Signed in, Workspace ready, API Key, Billing
  credits, Models, and Chat/Playground verification, with direct Dashboard hash
  handoffs for API Keys and Billing.
- Kept the existing action strip for API Keys, Billing credits, Models, Chat,
  and Playground so the next step is visible without leaving Workspaces.
- Strengthened `check-workspaces-home-contract.ts` to guard the checklist
  renderer, step markers, Dashboard anchors, localized labels, and model /
  playground links.

### 2026-07-05 08:58 CST — Dashboard Workspaces Readiness-Aware Checklist

- Upgraded the Workspaces first-success checklist from static guide text to
  readiness-aware status cards.
- Each checklist step now renders `Ready`, `Next`, or `Pending` from the same
  `personalOnboardingReadiness`, wallet, key, model, and first-request evidence
  already loaded by Dashboard.
- API Key and Billing steps still hand off to the real Dashboard panels, while
  Models and Playground stay public-route links with no secret state serialized.
- Strengthened `check-workspaces-home-contract.ts` to guard the state/status
  markers, status localization, and readiness evidence sources.

### 2026-07-05 09:13 CST — Dashboard Workspaces First Request Evidence Strip

- Added a Workspaces evidence strip that appears only after Chat or Playground
  first-success evidence is present.
- The strip shows the source, model, and generation / response evidence id, then
  hands users to Dashboard Usage, Billing credits, and API Keys panels.
- Kept the evidence conditional so the checklist does not fake a completed
  first request for users who have not actually run one.
- Strengthened `check-workspaces-home-contract.ts` to guard the evidence strip,
  panel handoff actions, and localized evidence labels.

### 2026-07-05 09:28 CST — Dashboard Evidence-Aware Panel Handoffs

- Upgraded Workspaces first-request evidence actions to preserve the generation
  or response id in Dashboard URLs.
- Usage, Billing credits, and API Keys panels now display a first-request
  evidence focus strip when opened with `?generation=...` or `?response=...`.
- Kept the user inside `/dashboard` / `/dashboard#...` for the signed-in
  control-plane handoff while avoiding prompt or API key serialization.
- Strengthened `check-workspaces-home-contract.ts` to guard the evidence URL
  builder, search param reader, and receiving panel focus markers.

### 2026-07-05 09:43 CST — Dashboard Evidence Row Matching

- Added real row matching for Dashboard first-request evidence handoffs.
- Usage now highlights the matching recent activity row when `?generation=...`
  is present and the generation is visible in the current Dashboard window.
- Billing credits now highlights a likely credit ledger row by matching usage
  cost and timestamp, while clearly showing a non-match state if the current
  ledger window does not contain the row.
- Strengthened `check-workspaces-home-contract.ts` to guard usage / billing
  match markers, shared evidence matching variables, and localized match copy.

### 2026-07-05 09:58 CST — Dashboard Billing Exact Evidence Matching

- Upgraded Billing credits evidence matching from cost/time inference to prefer
  exact `creditLedger.usageEventId === usageEvent.generationId` references.
- Kept the previous cost/timestamp matcher only as a clearly labeled fallback
  when legacy ledger rows lack usage references.
- Billing focus copy now distinguishes exact, inferred, and not-found states so
  operators know whether they are looking at a direct ledger reference.
- Strengthened `check-workspaces-home-contract.ts` to guard the exact match
  expression, fallback matcher, match-kind state, and localized exact/inferred
  copy.

### 2026-07-05 10:13 CST — Billing Ledger Generation Filter

- Added a `generation` query filter to `/api/billing/ledger` so support tools
  and Dashboard handoffs can fetch the exact debit row for a first request even
  when that row is outside the current Billing credits page.
- Exposed `usage_event_id` on JSON and CSV ledger rows, and returned
  `generation_filter` in the list envelope for machine-readable evidence.
- Kept current-page CSV links on `/api/billing/ledger` carrying the same
  generation filter while leaving broader `/api/billing/export` reports as
  date/type exports.
- Updated API Reference and OpenAPI docs, then added
  `check-billing-ledger-generation-contract.ts` to guard the backend, docs, and
  Dashboard handoff contract together.

### 2026-07-05 10:28 CST — Dashboard Remote Ledger Evidence Recovery

- Connected Dashboard Billing evidence focus to the new paginated ledger API by
  loading `/api/billing/ledger?type=debit&generation=...&limit=1` through a
  server function when a Dashboard URL carries `?generation=...`.
- Added a distinct `remote_exact` match state so the Billing focus panel can
  report an exact API-backed ledger match even when the row is outside the
  currently visible transaction page.
- Kept visible-row highlighting scoped to rows actually rendered in Dashboard,
  and added an explicit exact-ledger query link for recovery / support review.
- Strengthened both Workspaces home and Billing ledger generation contracts to
  guard the client helper, loader query, remote exact state, and localized copy.

### 2026-07-05 10:43 CST — Dashboard Usage Metadata Recovery

- Upgraded Dashboard Usage evidence focus from a binary current-window
  matched/not-found state to a `metadata_recovery` state for generation ids.
- When the recent activity table does not contain the focused generation, the
  Usage focus panel now links directly to `/api/v1/generation?id=...` so support
  and first-run users can inspect the exact OpenRouter-style generation metadata
  record.
- Kept visible activity-row highlighting scoped to rows actually rendered in
  Dashboard, while preserving the signed-in `/dashboard?generation=...#usage`
  handoff as the canonical Workspaces route.
- Strengthened the Workspaces and Billing ledger generation contracts to guard
  the metadata recovery marker, link, and localized copy.

### 2026-07-05 10:58 CST — Dashboard Generation Metadata Summary

- Added a session-scoped `getGenerationMetadata` server function backed by
  current-user usage rows so Dashboard can summarize generation evidence without
  requiring a Bearer key or exposing prompt / completion bodies.
- Dashboard Usage focus now shows model, cost, token count, and status from the
  OpenRouter-style generation metadata payload when `?generation=...` is present.
- Kept `/api/v1/generation?id=...` as the detailed recovery link while making
  the signed-in Dashboard handoff useful at a glance.
- Strengthened the Workspaces contract to guard the current-user metadata helper,
  focus summary marker, and localized metadata labels.

### 2026-07-05 11:13 CST — Dashboard API Key Evidence Attribution

- Extended the session-scoped generation metadata payload with non-secret
  API-key and workspace attribution fields: `api_key_id`, `api_key_name`,
  `workspace_id`, and `workspace_name`.
- Dashboard API Keys focus now summarizes which key and workspace produced the
  first-request generation evidence, without exposing plaintext secrets.
- Kept the existing generation id focus and Usage / Billing evidence handoffs
  unchanged, so `/dashboard?generation=...#api-keys` is now a useful signed-in
  recovery view rather than a bare id.
- Strengthened `check-workspaces-home-contract.ts` to guard the attribution
  fields, API Keys focus summary marker, and localized fallback copy.

### 2026-07-05 11:29 CST — Dashboard First Request Receipt Spine

- Added a shared `dashboard_first_request_receipt` object inside Dashboard to
  unify the first-request evidence id, usage metadata link, billing ledger link,
  billing match state, usage match state, API-key attribution, and workspace
  attribution.
- Wired Usage, Billing, and API Keys focus strips to the shared receipt fields
  while keeping their existing panel-specific copy and row highlighting.
- Added `data-dashboard-first-request-receipt` markers to all three focused
  panels so smoke / contract tests can treat the Dashboard evidence handoff as
  one receipt surface instead of three unrelated panels.
- Strengthened `check-workspaces-home-contract.ts` to guard the receipt object,
  receipt markers, and shared Usage / Billing / API Key field reads.

### 2026-07-05 11:44 CST — Dashboard Receipt Focus Renderer

- Added `renderDashboardFirstRequestReceiptFocus` as a shared Dashboard helper
  for the first-request evidence focus shell.
- Usage, Billing, and API Keys now share the same receipt marker, section marker,
  evidence id rendering, and focus shell while keeping their panel-specific
  summaries and recovery links.
- This reduces duplicate JSX around the first-success receipt and makes the next
  extraction into a standalone component smaller and safer.
- Updated `check-workspaces-home-contract.ts` to guard the shared renderer and
  the three section calls instead of three independent hard-coded focus shells.

### 2026-07-05 11:59 CST — Dashboard First Request Receipt Copy Payload

- Extended `dashboard_first_request_receipt` with signed-in Dashboard deep links
  for Usage, Billing, and API Keys, plus a support next-action marker for the
  first-request recovery flow.
- Added a `Copy receipt` action to the shared receipt focus shell so support or
  a recovering user can hand off one JSON payload containing evidence id,
  match states, workspace attribution, API-key attribution, and recovery links.
- Kept the payload secret-free: it includes API key id/name metadata but never
  copies plaintext key material.
- Updated `check-workspaces-home-contract.ts` to guard the copy affordance,
  receipt payload fields, localized copy, and dashboard handoff markers.

### 2026-07-05 12:14 CST — Playground Dashboard Receipt Handoff

- Changed Playground first-success support handoff links to use canonical
  `/dashboard?generation=...#usage|billing|api-keys` receipt targets instead of
  sending signed-in recovery through the older standalone Activity / Billing
  pages.
- Updated the visible Playground support actions to point at the same Dashboard
  receipt sections that the copied redacted handoff stores.
- Removed the now-unused Playground first-success Activity / Billing URL helpers
  so the first-request support packet has a single Dashboard-first recovery path.
- Strengthened `check-workspaces-home-contract.ts` so Playground must keep the
  Dashboard receipt helper, visible receipt anchors, and localized handoff copy.

### 2026-07-05 12:29 CST — Chat Dashboard Receipt Handoff

- Extended Chat first-success evidence with Dashboard receipt links for Usage,
  Billing, and API Keys using `/dashboard?response=...#usage|billing|api-keys`.
- Updated the Chat first-success evidence card so its visible recovery actions
  open the Dashboard receipt sections instead of the older standalone Activity /
  Billing pages.
- Updated Dashboard's Chat first-success reader to prefer `dashboard_hrefs` and
  backfill those links for older localStorage evidence payloads.
- Strengthened `check-workspaces-home-contract.ts` across the Chat hook, Chat
  route, and Dashboard reader so Chat / Playground / Workspaces now share the
  same Dashboard-first receipt recovery pattern.

### 2026-07-05 12:44 CST — Receipt Source Context

- Added a `receipt_source=chat|playground` query marker to Chat and Playground
  Dashboard receipt links.
- Dashboard now reads and validates `receipt_source`, shows it on the focused
  receipt strip, and includes it in the copied `dashboard_first_request_receipt`.
- Existing receipt URLs without a source marker continue to work; older Chat
  localStorage evidence is backfilled with `receipt_source=chat` when Dashboard
  reads it.
- Strengthened the Workspaces contract to guard the source query, source display
  marker, localized source label, and Chat / Playground source handoff strings.

### 2026-07-05 12:59 CST — Workspaces Receipt Source Handoff

- Extended the Dashboard/Workspaces first-success evidence card with a typed
  `receiptSource` field derived from the latest Playground or Chat evidence.
- Usage, Billing, and API Keys actions from the Workspaces card now preserve
  `receipt_source=playground|chat`, so the focused receipt strip and copied
  receipt payload keep the same source context as direct Chat / Playground links.
- Updated `check-workspaces-home-contract.ts` to guard the Workspaces source
  handoff fields and source-aware `buildDashboardFirstSuccessEvidenceHref` calls.

### 2026-07-05 13:14 CST — Receipt Section Copy Context

- Extended the Dashboard receipt copy action so copied
  `dashboard_first_request_receipt` JSON includes `receipt_section` with the
  focused panel: `usage`, `billing`, or `api-keys`.
- Added a `data-dashboard-first-request-receipt-section` marker to the shared
  receipt strip, matching the section passed into the copy handler.
- Strengthened `check-workspaces-home-contract.ts` to guard section-aware copy
  payloads and the focused-section marker.

### 2026-07-05 13:30 CST — Receipt Section Deep Link

- Added `receipt_section_href` to copied `dashboard_first_request_receipt`
  payloads so support can open the exact Dashboard section the user copied from.
- Added `getDashboardFirstRequestReceiptSectionHref` to map `usage`, `billing`,
  and `api-keys` to the already-generated Dashboard receipt deep links.
- Strengthened `check-workspaces-home-contract.ts` to guard the section href
  field and helper.

### 2026-07-05 13:45 CST — Docs Dashboard Handoff Map

- Added a Dashboard handoff map near the top of Docs so OpenRouter-style topics
  such as Workspaces, API Keys, Billing credits, Usage, BYOK, Guardrails,
  Presets, Plugins, ZDR/privacy, Models, Chat, and Playground point to the
  current real control surface.
- Kept Docs honest by linking planned or partial guide topics to the existing
  Dashboard/Chat/Playground/model catalog surfaces instead of claiming hidden
  runtime coverage.
- Strengthened `check-docs-capability-index-contract.ts` to guard the handoff
  map, its `data-docs-dashboard-handoff` markers, localized copy, and canonical
  Dashboard-first targets.

### 2026-07-05 13:59 CST — Fusion Failure Recovery Handoff

- Continued Fusion productization by adding a copyable
  `ai_gateway.fusion.failure_recovery_handoff` payload to the failed-candidate
  breakdown.
- The handoff is separate from the full sanitized run summary and focuses on
  actionable recovery: failure kind, priority, failed candidate count, estimated
  failed cost, sample model/provider, and Dashboard/Models/Providers/Playground
  repair links.
- Kept the payload secret-free by redacting prompt text, candidate answers,
  fused answer, and API key material.
- Strengthened `check-fusion-product-contract.ts` to guard the failure handoff
  copy action, JSON object shape, recovery surfaces, sample route metadata, and
  supporting styles.

### 2026-07-05 14:14 CST — Fusion Playground Recovery Prefill

- Tightened the Fusion failure recovery path so rate-limit and unknown-route
  handoffs to Playground now reuse the shared `createPlaygroundSearch`
  allowlist.
- Preserved sample model and provider routing intent through
  `fusion_recovery=1`, `model`, and `provider_only`, which lets Playground open
  directly in the single-model retry state it already supports.
- Extended the copied `ai_gateway.fusion.failure_recovery_handoff` payload with
  a `playground_prefill` block for Playground-targeted failures while keeping
  prompt, answers, and API keys redacted.
- Strengthened `check-fusion-product-contract.ts` so Fusion recovery links stay
  on the safe public Playground query contract instead of hand-rolled URL state.

### 2026-07-05 14:29 CST — App Ranking Top Route Replay

- Continued Apps / Rankings parity by adding a direct Playground replay action
  to App detail ranking context.
- The action appears next to the token-weighted top route evidence and preloads
  only safe routing intent through `createPlaygroundSearch`: top model and
  top provider as `provider_only`.
- This closes the loop from public app ranking attribution to model detail,
  provider detail, dataset export, and now single-route Playground verification.
- Strengthened `check-app-detail-ranking-context-contract.ts` to guard the
  replay link, localized label, safe query builder, and supporting layout.

### 2026-07-05 14:45 CST — Apps List Top Route Replay

- Extended the App detail top-route replay pattern to the `/apps` ranking list.
- Each ranked app with a token-attributed top model now exposes a `Try top
route` action that opens Playground with only the safe model/provider routing
  intent from `createPlaygroundSearch`.
- Kept app discovery secret-free: the list action does not serialize prompts,
  API keys, raw headers, or private app traffic into the URL.
- Strengthened `check-app-rankings-openapi-contract.ts` so the Apps ranking
  surface must keep the model/provider/detail/dataset links plus the new
  Playground replay handoff.

### 2026-07-05 14:59 CST — Dashboard Workspaces Control Center

- Added a Workspaces home control center so signed-in users can jump directly
  into Guardrails, BYOK, Privacy, Preferences, Presets, Plugins, Observability,
  and Settings from the canonical Dashboard surface.
- Kept the panel honest by showing local counts and status signals from the
  existing workspace data: guardrail policies, BYOK credentials, presets,
  configured plugins, observability toggles, and active workspace name.
- Strengthened `check-workspaces-home-contract.ts` to guard the control-center
  markers, all eight control entries, real status sources, localized copy, and
  responsive styles.

### 2026-07-05 15:14 CST — Dashboard Control Center Recovery Actions

- Added a recovery action row under the Workspaces control center for the three
  most common post-signup operations: API Keys, Billing credits, and Usage.
- Each action stays inside the canonical Dashboard surface and opens the real
  existing panel (`api-keys`, `credits`, or `usage`) instead of sending users
  back to legacy Workbench or a fake setup screen.
- Strengthened `check-workspaces-home-contract.ts` to guard the action markers,
  panel targets, localized copy, and responsive action layout.

### 2026-07-05 15:29 CST — Dashboard Control Center Share Links

- Converted the control-center recovery actions from local state buttons into
  shareable Dashboard hash links: `/dashboard#api-keys`, `/dashboard#billing`,
  and `/dashboard#usage`.
- Reused the existing Dashboard hash reader so `#billing` still opens the real
  credits panel while support links remain copyable and refresh-safe.
- Strengthened `check-workspaces-home-contract.ts` to guard the Dashboard link
  contract, hash targets, billing-to-credits mapping, and link styling.

### 2026-07-05 15:44 CST — Dashboard Control Center Card Share Links

- Converted the eight Workspaces control-center cards into Dashboard hash links
  so Guardrails, BYOK, Privacy, Preferences, Presets, Plugins, Observability,
  and Settings can be copied, opened in a new tab, and refreshed safely.
- Extended the Dashboard hash reader to cover the workspace-level controls that
  previously only opened through local state.
- Strengthened `check-workspaces-home-contract.ts` to guard the card link
  contract, hash mappings, and link-style card CSS.

### 2026-07-05 15:59 CST — Dashboard Control Center Support Handoff

- Added a copyable `dashboard_control_center_handoff` payload to the
  Workspaces control center for support and recovery workflows.
- The payload is secret-free and includes the active workspace id/name, all
  Dashboard control surface links, local status counts, recovery action links,
  and a next-action hint.
- Strengthened `check-workspaces-home-contract.ts` to guard the handoff object,
  clipboard path, data markers, localized copy, safe surface links, and styling.

### 2026-07-05 16:14 CST — Docs Control Center Handoff

- Updated Docs so the Dashboard handoff map includes the Workspaces control
  center as a real control surface, not just prose.
- Extended the Workspaces guide with direct links for Guardrails, BYOK,
  Presets, Plugins, Observability, Settings, and the copyable
  `dashboard_control_center_handoff` support payload.
- Strengthened `check-docs-capability-index-contract.ts` to guard the docs
  copy, Dashboard control-center markers, support handoff object, and
  cross-file Dashboard source contract.

### 2026-07-05 16:29 CST — Docs First-Success Recovery Handoff

- Added a seventh Docs first-success checklist step for recovery handoff when
  signup, API key, billing, model selection, or first request verification gets
  stuck.
- The new step points to `/dashboard#workspaces` and tells users to copy the
  secret-free `dashboard_control_center_handoff` from the Workspaces control
  center.
- Strengthened `check-docs-capability-index-contract.ts` to guard the recovery
  step, localized copy, Dashboard target, and handoff payload language.

### 2026-07-05 16:44 CST — Docs Recovery Handoff Markers

- Added stable `data-docs-first-success-step` markers to every Docs
  first-success checklist item, including `recovery-handoff`.
- Strengthened the Docs contract so the recovery checklist step must map to the
  Dashboard control-center handoff UI, copy button, status marker, JSON object,
  and clipboard writer.
- This makes the Docs recovery path verifiable across Docs and Dashboard instead
  of relying only on matching prose.

### 2026-07-05 16:59 CST — Dashboard Handoff Docs Backlink

- Added `docs_first_success_step: "recovery-handoff"` and
  `docs_recovery_href: "/docs#first-success"` to the copied
  `dashboard_control_center_handoff` payload.
- Strengthened both Workspaces and Docs contracts so the Dashboard support
  handoff can point operators back to the exact Docs recovery checklist step.
- This closes the loop between Docs recovery guidance and the signed-in
  Dashboard control surface.

### 2026-07-05 17:14 CST — Fusion Recovery Dashboard Backlink

- Extended `ai_gateway.fusion.failure_recovery_handoff` with
  `dashboard_control_center_href`, `docs_recovery_href`, and
  `docs_first_success_step` so failed Fusion runs can route operators back to
  the Workspaces control center and Docs recovery checklist.
- Added Dashboard control center and Docs first-success recovery to the
  `recovery_surfaces` list while keeping prompt text, candidate answers, fused
  answer, and API keys redacted.
- Strengthened `check-fusion-product-contract.ts` to guard the new recovery
  backlinks and surfaces.

### 2026-07-05 17:29 CST — Fusion Visible Recovery Backlinks

- Added visible recovery links to the Fusion failure handoff action row for the
  Dashboard control center and Docs first-success recovery checklist.
- The links use `/dashboard#workspaces` and `/docs#first-success`, matching the
  copied `ai_gateway.fusion.failure_recovery_handoff` payload.
- Strengthened `check-fusion-product-contract.ts` to guard the visible data
  markers, hrefs, and localized labels.

### 2026-07-05 17:44 CST — Fusion Route Failure Handoff

- Added per-failure-kind route handoff copying inside the Fusion failure
  breakdown so auth, credits, model, provider, rate-limit, and unknown failures
  can each produce a focused `ai_gateway.fusion.failure_route_handoff` payload.
- Each route handoff keeps prompts, candidate answers, fused answers, and API
  keys redacted while preserving priority, failed-cost estimate, sample
  model/provider, target href, Dashboard control center link, and Docs recovery
  checklist backlink.
- Strengthened `check-fusion-product-contract.ts` to guard the route-level copy
  UI, error marker, payload object, and localized copy states.

### 2026-07-05 18:15 CST — Fusion Failure Next-Fix Guidance

- Added per-failure-kind `nextFix` guidance to the Fusion failure breakdown so
  every failed route now tells the operator exactly whether to rotate an API
  key, add credits, replace a model, switch provider, reduce candidates, or
  inspect the sample route in Playground.
- Threaded the same guidance into sanitized run summaries, whole-run failure
  handoffs, and route-level `ai_gateway.fusion.failure_route_handoff` payloads
  so visible recovery guidance and copied support artifacts stay aligned.
- Strengthened `check-fusion-product-contract.ts` to guard the visible
  `data-fusion-failure-next-fix` marker and copied `next_fix` field.

### 2026-07-05 18:30 CST — Playground Failure Next-Fix Guidance

- Added a `next_fix` field to `playground_failure_recovery` so failed
  Playground first-call attempts include one plain-language repair instruction
  alongside structured `next_actions`.
- Surfaced the same guidance in the Playground failure panel with
  `data-playground-failure-next-fix`, covering auth, credits, quota,
  model-scope, and unknown failures without exposing API keys or raw prompts.
- Strengthened `check-playground-billing-recovery-contract.ts` to guard the
  payload field, visible marker, localized copy, and compact recovery styling.

### 2026-07-05 18:46 CST — Chat Failure Next-Fix Handoff

- Added `next_fix` to `chat_failure_recovery` so copied Chat support packets
  now carry the same plain-language repair instruction pattern used by
  Playground and Fusion.
- Surfaced the same guidance in the Chat failure recovery panel with
  `data-chat-failure-next-fix`, covering invalid platform keys, model-scope
  blocks, provider runtime gaps, rate limits, upstream failures, and unknown
  failures.
- Strengthened `check-chat-failure-recovery-contract.ts` to guard the source
  packet field, visible marker, localized copy, and compact recovery styling.

### 2026-07-05 19:01 CST — Dashboard Next-Fix Recovery Sources

- Added a Workspaces control-center recovery row that links directly to Chat,
  Playground, and Fusion as the three live sources of `next_fix` guidance.
- Extended `dashboard_control_center_handoff` with `recovery_next_fixes` so
  support packets identify the exact UI markers and payload objects behind
  Chat, Playground, and Fusion failure recovery.
- Strengthened `check-workspaces-home-contract.ts` to guard the visible
  Dashboard row, source links, handoff fields, localized copy, and responsive
  control-center styling.

### 2026-07-05 19:16 CST — Docs Next-Fix Recovery Sources

- Extended the Docs first-success `recovery-handoff` step with direct source
  cards for Chat, Playground, and Fusion next-fix recovery artifacts.
- The Docs checklist now names the concrete payload objects:
  `chat_failure_recovery`, `playground_failure_recovery`, and
  `fusion_failure_route_handoff`, linking back to the live pages that generate
  those support packets.
- Strengthened `check-docs-capability-index-contract.ts` to guard the Docs UI,
  localized copy, compact styling, and Dashboard control-center source markers.

### 2026-07-05 19:34 CST — Command Palette Recovery Sources

- Added global command-palette entries for the Workspaces recovery control
  center, Chat failure next-fix, Playground failure next-fix, Fusion route
  handoff, and Docs first-success recovery checklist.
- Recovery commands are searchable by `recovery`, `next fix`, and `handoff`, so
  users can jump from any page to the live support artifact source instead of
  hunting through individual product surfaces.
- Strengthened `check-command-palette-contract.ts` to guard the recovery source
  markers, hash hints, searchable recovery keywords, and the Playground target.

### 2026-07-05 19:52 CST — Removed Workspaces Control Center Block

- Removed the oversized Workspaces control-center panel from Dashboard because
  it duplicated existing sidebar and Dashboard section navigation.
- Removed its copyable `dashboard_control_center_handoff` UI, local state,
  styling, and command-palette shortcut so the first screen stays focused on
  real onboarding actions.
- Updated `check-workspaces-home-contract.ts` and
  `check-command-palette-contract.ts` so future parity work does not recreate
  this redundant block.

### 2026-07-05 19:57 CST — Google OAuth Registration Entry

- Made Google OAuth the documented social sign-in/sign-up provider for local
  and production environments by adding `VITE_AUTH_SOCIAL_PROVIDERS="google"`,
  `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` to the env examples.
- Updated enterprise identity copy and deployment docs to describe the real
  Better Auth Google OAuth flow and the required
  `<BETTER_AUTH_URL>/api/auth/callback/google` redirect URI.
- Added `check-auth-google-contract.ts` and wired it into `contracts:check` so
  the server provider config, auth UI provider button, env examples, docs, and
  contract aggregator stay aligned.

### 2026-07-05 20:09 CST — Auth UI Type Blocker Cleanup

- Added a local Better Auth UI plugin-extension adapter so auth plugin views,
  fallback views, captcha components, and auth buttons can be consumed without
  widening the upstream `AuthPluginBase` type.
- Fixed the sign-up verification toast to use the current `verifyEmail`
  localization key and made slider additional fields handle both scalar and
  array value callbacks.
- Re-ran the focused TypeScript feedback loop for `src/components/auth` and
  confirmed the registration/login type-error cluster is clear.

### 2026-07-05 20:22 CST — Developer API Type Blockers

- Cleared the next TypeScript blocker cluster for developer API surfaces:
  Calendar class names, rerank/video positive integer guards, API-key audit
  metadata serialization, BYOK list-envelope tests, and `/openapi.yaml`
  serialization.
- Kept the OpenRouter BYOK list contract aligned with runtime pagination fields
  (`has_more`, `limit`, `offset`) and the management-key lookup shape.
- Verified the focused OpenAPI YAML and BYOK tests plus the filtered TypeScript
  loop for the touched files.

### 2026-07-05 20:36 CST — Dashboard Home Label And Key Shape Cleanup

- Renamed the signed-in top navigation entry from Workspaces to Home while
  keeping `/dashboard` as the canonical logged-in landing page.
- Updated the Dashboard profile and workspace API-key summaries to use the
  current key response shape (`disabledAt`, `keyPrefix`, `keyLast4`) instead of
  legacy plaintext-key fields.
- Updated the workspace table description to read the real top-level
  `description` field and verified the old API-key field TypeScript errors are
  gone.

### 2026-07-05 20:44 CST — Preset Detail Serialization Type Blocker

- Tightened Preset detail and audit-event JSON types to `JsonValue`/`JsonObject`
  so TanStack server functions can safely return Preset detail payloads.
- Kept persisted preset config and audit metadata behavior unchanged while
  making parsed config and metadata explicitly serializable for Dashboard
  Presets and `/api/presets` consumers.
- Verified the focused TypeScript feedback loop for Presets is clear and the
  Presets server/control-plane tests pass.

### 2026-07-05 20:48 CST — Dashboard API Key Receipt Nullability Cleanup

- Cleared the Dashboard API-key first-success receipt TypeScript cluster by
  introducing render-safe view models for allowed-model preview, next-model
  preflight, created-key receipt, first-chat receipt, and models probe receipt.
- Preserved the existing create-key, Chat handoff, Playground handoff, and
  smoke-test UI behavior while making nullable receipt fields explicit at the
  render boundary.
- Verified the focused Dashboard TypeScript loop for the create-key receipt
  region is clear and the auth-key-code workspace contract still passes.

### 2026-07-05 20:57 CST — Dashboard TypeScript Feedback Closure

- Removed stale Dashboard API-key risk/lifecycle helper functions that were no
  longer wired into the current Workspaces console UI.
- Cleared the remaining `src/routes/dashboard.tsx` TypeScript feedback so the
  signed-in Dashboard can be used as the next clean surface for OpenRouter
  parity work.
- Verified the full focused Dashboard TypeScript filter is empty and the
  auth-key-code workspace contract still passes.

### 2026-07-05 21:09 CST — Auth Code Workspace Propagation

- Fixed the OpenRouter-style `/auth/keys/code` workspace handoff so
  `workspace_id` is validated for the current user, stored on the short-lived
  auth code, and passed through when the exchanged API Key is created.
- Added the `api_key_auth_code.workspace_id` migration and deployment migration
  entries so connected-app keys can inherit workspace attribution, budgets, and
  usage grouping instead of silently becoming unassigned keys.
- Strengthened `check-auth-key-code-workspace-contract.ts` to assert the full
  public-contract-to-schema-to-exchange chain, then verified the contract and
  focused TypeScript filter for the touched files.
- Added `src/lib/api-keys.server.test.ts` to prove a connected-app auth code
  stores the resolved workspace id and the exchanged API Key inherits it.

### 2026-07-05 21:27 CST — Docs Four-Tier IA And Advanced Guide Contract

- Tightened the OpenRouter-style Docs information architecture so the top
  integration table matches the rendered four-tier story: raw API, Client SDK,
  Agent SDK contract, and OpenAI drop-in.
- Added Presets and Plugins to the advanced-guide contract summary alongside
  MCP, Message Transforms, Service Tiers, Logging/Broadcast, Guardrails, and
  BYOK, while keeping planned connector/package boundaries explicit.
- Updated the parity PLAN to stop claiming there is no Agent SDK story; the
  truthful status is that agent contract docs exist and the standalone package
  remains pending.

### 2026-07-05 21:42 CST — Dashboard Billing Stripe Setup Handoff

- Replaced the Dashboard Billing Credits modal's fake card-number/CVC/country
  form and inert Google Pay tab with the real Stripe-hosted payment-method setup
  action wired to `/api/billing/payment-method/setup`.
- Added copy that makes the boundary explicit: raw card details are collected by
  Stripe Checkout, not rendered or stored by AI Gateway Dashboard.
- Strengthened `check-workspaces-home-contract.ts` so the modal must call the
  real setup handler and the old fake card placeholders cannot return.

### 2026-07-05 21:57 CST — Auth Code Workspace Error Envelope

- Normalized invalid `workspace_id` failures for `/auth/keys/code` and
  `/api/v1/auth/keys/code` into an OpenAI-compatible
  `workspace_not_found` error envelope instead of letting a raw thrown
  `Response` escape the route.
- Added a focused server test proving unknown workspaces are rejected before an
  auth code row is stored.
- Extended the auth-code workspace contract so both public routes must keep the
  stable 404 `invalid_request_error` branch.

### 2026-07-05 22:02 CST — Dashboard Workspace Slug Copy Cleanup

- Removed the misleading create-workspace hint that described slugs as
  `/workspaces/<slug>` page URLs; `/workspaces` is reserved for API/control
  plane routes, while the signed-in user surface remains Dashboard/Workspaces.
- Reframed the slug as a workspace API identifier stored in Dashboard metadata,
  keeping the UI honest without inventing a public workspace detail route.
- Strengthened `check-workspaces-home-contract.ts` so the legacy URL hint cannot
  return while `/workbench` stays a redirect and `/dashboard` remains canonical.

### 2026-07-05 22:12 CST — Command Palette Home Entry Alignment

- Aligned the command palette with the updated signed-in navigation: the
  `/dashboard` primary entry is now `Home`/`首页` instead of another
  `Workspaces` label.
- Kept the Dashboard alias available for power users while removing the stale
  `nav-workspaces` command id that made Dashboard look like a standalone
  Workspaces page.
- Extended the Workspaces home contract to guard the command palette home entry
  and prevent the old `nav-workspaces` shortcut from coming back.

### 2026-07-05 22:27 CST — Signed-In Home CTA Anchor Alignment

- Updated the standalone home page navigation and primary signed-in CTA to use
  `Home`/`首页` for `/dashboard`, matching the shared header and command
  palette.
- Tightened home page feature cards so Usage and BYOK land on
  `/dashboard#usage` and `/dashboard#byok` instead of a generic Dashboard page.
- Extended the Workspaces home contract to guard both the signed-in home label
  and the anchored Dashboard feature-card handoffs.

### 2026-07-05 22:43 CST — First-Success Checklist Static Signed-In Step

- Removed the last misleading bare `/dashboard` action from the Dashboard
  first-success checklist by making the `Signed in`/`已登录` item a static
  completed-state label instead of a link.
- Kept actionable checklist steps anchored to real surfaces such as Workspaces,
  API Keys, Billing, Models, Chat, and Playground.
- Extended the Workspaces home contract and CSS so future checklist updates
  preserve the non-clickable signed-in status row while keeping the visual
  hierarchy intact.

### 2026-07-05 22:58 CST — Playground First-Success Dashboard Receipt Links

- Added Dashboard receipt links directly to the Playground first-success
  evidence payload so copied support evidence includes `#usage`, `#billing`,
  and `#api-keys` handoffs without relying on the outer support wrapper.
- Reused the same evidence-level Dashboard links when building the
  Playground support handoff, preventing drift between copied evidence and
  operator packets.
- Strengthened the Workspaces home contract so Playground evidence must keep
  generation-aware Dashboard receipt anchors with `receipt_source=playground`.

### 2026-07-05 23:13 CST — Chat First-Success Copy Context

- Brought Chat first-success evidence copying closer to Playground by attaching
  `copied_at` and `page_url` to the clipboard payload.
- Kept the existing Chat evidence object unchanged while making copied support
  packets easier to trace back to the exact browser page and copy time.
- Strengthened the Workspaces home contract so Chat copied evidence keeps both
  Dashboard receipt anchors and copy-context metadata.

### 2026-07-05 23:18 CST — Chat Stored Evidence Backfill

- Fixed a Chat recovery edge case where older browser-local first-success
  evidence without `dashboard_hrefs` could be loaded and then crash the Chat
  receipt links.
- `readStoredFirstSuccessEvidence` now validates the stored payload, backfills
  Dashboard `#usage`, `#billing`, and `#api-keys` receipt links from
  `response_id`, and supplies safe defaults for legacy optional fields.
- Extended the Workspaces home contract so Chat must preserve this backfill path
  before model expansion resumes.

### 2026-07-05 23:33 CST — Architect Sprint Operating Model

- Added the `openrouter-parity-architect` Codex skill with two mandatory
  planning phases: Superpower mode ranks the highest-leverage blocker, and
  Superspecs mode turns that blocker into executable acceptance gates.
- Updated the 15-minute OpenRouter parity automation to use the architect flow
  before implementation, with stability-first ordering: production build,
  TypeScript, package-script reliability, real DB/session/provider smoke, then
  existing-surface OpenRouter parity.
- Locked the next six sprint sequence to `Make It Run`, `Auth Reality Check`,
  `Provider Reality Check`, `Billing / Usage Ledger`, `OpenAI-compatible
Gateway Hardening`, and only then broader OpenRouter parity expansion.
- Explicitly paused model/provider expansion, static card piling, and
  marketing polish until existing user paths can build, typecheck, authenticate,
  create API keys, call a provider, record usage, and show billing evidence.
