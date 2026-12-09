# OpenRouter Parity — Gap Analysis & Improvement Plan

- Date: 2026-06-25
- Branch: `onboarding-wizard`
- Owner: @Architect (task #14, planning only — no code)
- Status: Draft — for Tech Lead (`main`) review and ROADMAP application
- Reference target: openrouter.ai (live site, 2026-06-25)

---

## 0. Sources & honesty note

OpenRouter's website is **closed source**. What is publicly verifiable:

- **Live site (WebFetch):** home, `/models`, `/rankings`, `/chat`, `/docs/quickstart`
  render and were characterized directly. Authenticated surfaces (`/credits`,
  `/activity`, `/settings`, `/chat` logged-in) are **gated** — WebFetch only
  returns the public nav shell. Those surfaces below are characterized from
  OpenRouter docs + prior ROADMAP notes + general product knowledge and are
  flagged **(inferred)**.
- **GitHub `OpenRouterTeam` (public):** `typescript-sdk`, `python-sdk`, `go-sdk`,
  `typescript-agent` (Agent SDK), `ai-sdk-provider` (Vercel AI SDK provider),
  `docs` (MDX), `openrouter-examples`, `awesome-openrouter`, `skills`,
  `multimedia-explorer`. **Only client SDKs / tooling / docs are open** — the
  routing core, billing, and web app are NOT public. Any claim about their
  backend internals is inference from API behavior, not source.

Live-site facts worth recording (vs. our ROADMAP's 2026-05-28 snapshot):

- Home top nav is now: **Models · Fusion · Chat · Rankings · Apps · Enterprise ·
  Pricing · Docs**. Footer adds **Labs, Providers, Data, State of AI, Status**.
- Headline metrics now read **400+ models, 70+ providers, 100T monthly tokens,
  10M+ users**. Onboarding pitched as 3 steps: **Signup → Buy Credits → Get API Key**.
- Docs now front-load **four integration tiers**: raw API, Client SDKs (TS/Py),
  **Agent SDK** (multi-turn + tools), OpenAI-SDK drop-in. Latest-model **aliases**
  (`~openai/gpt-latest`) are a first-class documented feature.
- Rankings facets: Top Models (weekly), Market Share by creator, Tool Calls,
  Images, Image Output. (We already mirror most; "Image Output" is new.)

---

## 1. Gap Analysis

Severity: **P0** = blocks/should-block parity claim or core self-serve journey ·
**P1** = visible parity gap a user/dev will hit · **P2** = polish/long-tail ·
**P3** = enterprise/future. Gap kind: **Missing / Partial / Divergent**.

### 1a. Frontend (pages / UX)

| OpenRouter surface | Our route / state | Gap kind | Notes | Severity |
|---|---|---|---|---|
| Home (hero, metrics, featured, nav search) | `/` (index.tsx) — built, model search box, featured | Partial | Metrics & nav present; visual polish + "Fusion" nav slot below | P2 |
| `/models` catalog (filter, compare, cards, detail) | `/models`, `/compare`, model detail | Partial | Strong backend metadata; **catalog CSS/density not yet OpenRouter-tight** | P1 |
| `/chat` playground (multi-model side-by-side) | `/chat` + `src/components/chat/*` (B, **shipped**) | Partial | Component tree real (CompareColumns, ModelTabs, ModelPickerModal, AdvancedParamsPanel, fan-out, streaming, rooms). **CSS polish to OpenRouter parity is the open item** (the current active task) | **P0** |
| `/rankings` (models, market share, tool calls, images) | `/rankings` | Partial | Missing **Image Output** facet; apps ranking present | P2 |
| `/activity` (req/tokens/cost/latency, filters, charts) | `/activity` + `/api/v1/activity` | Partial | API exists; **user-facing charts/visual analytics thin** (inferred OR has richer charts) | P1 |
| `/credits` + spend settings (balance, top-up, auto-top-up, invoices) | `/billing`, `/credits`, `/pricing` | Partial | Stripe test flow + ledger; **auto-top-up + budget-alert UI not surfaced** (inferred) | P1 |
| `/settings` (account, keys, limits, privacy) | `/dashboard` with Workspaces anchors; `/workbench` legacy redirect | Partial | **Dashboard/Workspaces is now the signed-in home**. It exposes workspace, key, billing, and settings anchors; remaining gap is making those controls feel less operator-flavored. | P1 |
| Onboarding (Signup → Credits → Key) | `/onboarding` 5-step wizard (A, **shipped**) | **Done** | Wizard shell + 5 steps wired to readiness engine. Mark done | — |
| Workspaces / "my gateway" home (OR `/workspaces`) | `/dashboard#workspaces`; `/workbench` redirects to `/dashboard` | **Done (v1 redirect)** | Signed-in nav, command palette, docs, Fusion recovery, and onboarding handoffs land on Dashboard/Workspaces anchors. | — |
| `/apps` directory + app detail | `/apps`, `/apps_.$appId` | Partial | Built; attribution headers wired | P2 |
| `/docs` (4 integration tiers, Agent SDK) | `/docs`, `/api-reference`, `/sdk`, `/examples` | Partial | Agent contract docs and four-tier IA are present; standalone Agent SDK/package remains pending | P1 |
| Provider pages | `/providers` | Partial | Good metadata; visual density gap | P2 |
| `/enterprise`, `/data`, `/labs`, `/status`, `/fusion` | all present (static-ish) | Partial | Marketing-complete; runtime features later | P3 |

### 1b. Backend (API surface / routing / catalog / billing)

| OpenRouter capability | Our module / endpoint | Gap kind | Notes | Severity |
|---|---|---|---|---|
| OpenAI-compatible chat/completions | `/v1/chat/completions` (+ aliases), `src/lib/ai`, adapters | Partial | Core live + streaming; structured-output response conformance is enforced for JSON and SSE. A gateway-managed tool execution loop remains separate from client tool-call pass-through. | **P0** |
| Tool calling (execution loop) | request-shape validation only | Missing | OR ships an Agent SDK around this; we validate but don't certify pass-through | P1 |
| Structured outputs (JSON Schema response) | `gateway-core/structured-output-conformance`, `gateway-core/structured-output-stream`, provider adapters | Complete | JSON object/schema responses are enforced for JSON and SSE; malformed, truncated, unsupported, and non-conformant outputs fail closed | Done |
| Latest-model **aliases** (`~vendor/model-latest`) | model catalog | Missing | OR feature; cheap, high-DX win | P1 |
| Provider routing (order/only/ignore/sort/max_price/zdr) | `src/lib/routing-policy` | Partial | Broad parity already; runtime telemetry-based sort started | P2 |
| Prompt / response caching | usage-event accounting + short-TTL cache | Partial | Accounting + explicit-key cache; **eviction + streaming cache pending** | P2 |
| Credits wallet + Stripe + auto-top-up | `src/lib/billing-ledger`, Stripe test | Partial | Ledger solid; **auto-top-up + low-balance alerts pending**; prod Stripe keys unset | P1 |
| API key mgmt / provisioning / limits | `/v1/key`, mgmt keys | Partial | Strong; OR-style hashes/usage windows present | P2 |
| Activity / usage analytics API | `/v1/activity` | Partial | 30-day endpoint grouping; per-model/provider rollups thinner | P1 |
| Workspaces / teams / roles / invites | `workspaces-api.server`, `workspace_member` | Partial | CRUD + member add/remove; **invite-by-email + roles>owner pending** | P2 |
| BYOK vault | `src/routes/byok`, encrypted vault | Partial | Vault + selection; free-allowance/fee policy documented | P2 |
| Guardrails / observability export delivery | control-plane storage only | Missing(runtime) | CRUD exists; **runtime enforcement + trace delivery workers pending** | P3 |
| Agent SDK / generated client SDKs | OpenAPI contract only | Missing | OR ships TS/Py/Go SDK + Agent SDK + Vercel provider; we have OpenAPI source-of-truth | P2 |
| Enterprise (SSO/SAML/SLA/policy enforcement) | marketing page only | Missing | Future | P3 |

---

## 2. Prioritized Improvement Plan

Sizing: **S** ≤1 focused slice · **M** 2–4 slices · **L** multi-week / new subsystem.

### ⭐ Do these first (highest leverage, 5–8)

1. **[FE · S] Finish `/chat` CSS polish to OpenRouter parity.** The current active
   task. Component structure (B) is correct but CSS is incomplete beyond the
   empty-state fix. Audit every `src/components/chat/*` against OpenRouter's
   dense side-by-side layout: CompareColumns grid/scroll, ModelTabs, Composer,
   AdvancedParamsPanel, MessageBubble spacing, ModelPickerModal. **Unblocks the
   P0 "普通用户怎么用中转站" mainline.**
2. **[FE · M] Make Dashboard/Workspaces feel like the consumer settings home.**
   `/workbench` is retired as a standalone page and redirects to `/dashboard`.
   Next slices should reduce operator-flavored clutter around the signed-in
   Workspaces anchors: account, keys, spend, privacy, preferences, connect.
   **Resolves the P1 "no consumer settings home" divergence without reviving
   Workbench as a canonical route.**
3. **[BE · S] Latest-model aliases (`~vendor/model-latest`).** Add alias
   resolution in the model catalog + `/v1/chat/completions` model parsing.
   Documented OR feature, small surface, real DX value, easy to certify.
4. **[FE+BE · M] Activity analytics for end users.** Turn `/activity` from an
   API into a real charted page: requests/tokens/cost/latency over time, grouped
   by model/provider/key, with the existing `/v1/activity` data + per-model
   rollups. Pairs with the Dashboard/Workspaces usage anchor.
5. **[BE · M] Tool-calling pass-through certification.** We validate tool request
   shape but don't certify the round-trip. Certify OpenAI/Anthropic tool-call
   pass-through end to end (adapter cert tests). Foundation for an Agent story.
6. **[FE · S] Auto-top-up + low-balance alert UI in billing/Workspaces.**
   Backend ledger exists; surface auto-top-up preference + low-balance
   threshold. Closes a visible OR billing-parity gap on the self-serve money
   loop.
7. **[FE · S] Catalog/provider page density pass.** Tighten `/models` and
   `/providers` to OpenRouter scannable density (cards, columns, filters). High
   visibility, contained CSS work, reuses the chat polish vocabulary.
8. **[Docs · S] Add an Agent / tool-calling docs tier + structured-outputs page.**
   Mirror OR's 4-tier docs IA (raw API · Client SDK · Agent SDK · OpenAI drop-in)
   even if the Agent SDK itself is "planned" — set the IA now.

### Frontend changes (sequenced)

| # | Item | Route/module | Size | Depends on |
|---|---|---|---|---|
| F1 | Chat CSS parity polish (⭐1) | `src/components/chat/*` | S | — |
| F2 | Dashboard/Workspaces = consumer settings home; nav split (⭐2) | `/dashboard`, root nav | M | `/workbench` redirects |
| F3 | Activity charted analytics page (⭐4 FE half) | `/activity` | M | B6 |
| F4 | Auto-top-up + low-balance UI (⭐6) | `/billing`, `/dashboard#billing` | S | B5 |
| F5 | Models/Providers density pass (⭐7) | `/models`, `/providers` | S | F1 vocab |
| F6 | Rankings: add Image Output facet | `/rankings` | S | — |
| F7 | Onboarding wizard polish post-ship (analytics, zh-CN audit) | `/onboarding` | S | A shipped |

### Backend changes (sequenced)

| # | Item | Module | Size | Depends on |
|---|---|---|---|---|
| B1 | Latest-model aliases (⭐3) | `src/lib/ai` catalog + model parse | S | — |
| B2 | Tool-calling pass-through cert (⭐5) | `provider-adapters`, cert tests | M | — |
| B3 | Structured-outputs response enforcement (completed 2026-09-23) | `gateway-core`, adapters; conformance + route + stream tests | Done | B2 |
| B4 | Per-model/provider activity rollups (⭐4 BE half) | `observability`, `/v1/activity` | M | — |
| B5 | Auto-top-up + low-balance alert engine | `billing-ledger`, Stripe | M | prod Stripe |
| B6 | Streaming cache + cache eviction job | response cache | M | — |
| B7 | Workspace invite-by-email + roles | `workspaces-api.server` | M | — |
| B8 | Guardrail/observability runtime enforcement | guardrails, observability | L | — |

Recommended order: **F1 → B1 → F2 → B4 → F3 → B2 → F4/B5 → F5/F6 → B3 → rest.**
(Polish the now-live mainline first, land cheap high-DX aliases, then build the
analytics + tooling depth.)

---

## 3. ROADMAP.md Update Proposal (exact edits for Tech Lead to apply)

> @Architect did **not** edit ROADMAP.md. Apply these.

### 3a. Add a release-history entry (after the current top `v0.10.0-alpha.7` note)

**Insert** a new "Current post-release working notes" bullet group recording B/A/C:

```md
- Front mainline (普通用户前台主线) B→A→C landed three consumer surfaces:
  - **B — Chat playground refactor (shipped):** `/chat` rebuilt into an
    OpenRouter-style multi-model comparison playground. New component tree in
    `src/components/chat/*` (CompareColumns, ModelTabs, ModelPickerModal,
    AdvancedParamsPanel, Composer, MessageBubble, ChatSidebar, EmptyState) and
    hooks in `src/lib/chat/*` (use-chat-completion, use-chat-rooms,
    use-advanced-params, use-session-chat-key, cost-estimate). Zero-friction
    first chat (auto hidden platform key), model fan-out, advanced params,
    balance + cost estimate. Remaining: full CSS parity polish.
  - **A — Onboarding wizard (shipped):** `/onboarding` 5-step modal wizard
    (Welcome/AccountType, ApiKey, Billing, Survey, Done) in
    `src/components/onboarding/*`, wired to `getPersonalOnboardingReadinessForUser`
    so a new user leaves with a working `sk-agw_` key. Design in
    `docs/team/onboarding-wizard/`. Security R1: plaintext key isolated to a
    dedicated `key-reveal` endpoint.
  - **C — Workspaces home (shipped, v1, now consolidated):**
    Dashboard/Workspaces anchors are the signed-in "my gateway" home.
    `/workbench` is kept only as a legacy redirect to `/dashboard`; historical
    C design docs remain in `docs/team/workbench/`.
```

### 3b. OpenRouter Parity Matrix (§ line ~906) — row edits

- **Chat playground** row, `Current status`: change target/status to reflect B.
  - *Before (Current status):* "Public `/chat` product entry added; Playground supports streaming, model picker, request summary..."
  - *After (append):* "...**`/chat` now rebuilt into an OpenRouter-style multi-model comparison playground** (`src/components/chat/*`): side-by-side CompareColumns fan-out, model tabs, searchable ModelPickerModal, advanced params panel, streaming, account-synced rooms, balance + cost estimate. Remaining parity item is final CSS density polish."
  - `Target`: `v0.7/v0.10` → `v0.10 (shipped, polish)`

- **Workspaces** row, `Current status`: append:
  - "...**Dashboard/Workspaces is the signed-in home (v1)**: workspace, API key, billing, and settings anchors are reachable from nav, command palette, onboarding, docs, Fusion, and Playground; `/workbench` redirects for legacy links."

- **Personal user first-success flow** (Feature Parity Matrix, §~1747): append:
  - "...**Onboarding wizard `/onboarding` (A) shipped**: 5-step Welcome→ApiKey→Billing→Survey→Done wired to the readiness engine; new users leave holding a working `sk-agw_` key."

### 3c. Feature Parity Matrix (§ line ~1734) — status changes

| Row | Before | After |
|---|---|---|
| Personal user first-success flow | (long "Started…") target `v0.7/v1.0` | prepend **"Onboarding wizard shipped (A);"** keep target, note funnel now has a real front-end |
| Workspaces/teams | "Started with … CRUD …" target `v0.8/v0.13` | append **"Dashboard/Workspaces home shipped; `/workbench` legacy redirect;"** invites/roles still planned |
| (new row) **Chat playground (consumer)** | — | add row: **"Shipped — OpenRouter-style multi-model comparison `/chat` (B); CSS polish remaining"**, target `v0.10` |

### 3d. Near-Term Backlog (§ line ~1770) — add/re-prioritize

**Add (in priority order):**

```md
- [P0] Finish /chat CSS parity polish to OpenRouter density (B follow-up).
- [P1] Make Dashboard/Workspaces the canonical signed-in consumer home; keep
  `/workbench` only as a legacy redirect.
- [P1] Latest-model aliases (~vendor/model-latest) in catalog + chat model parse.
- [P1] User-facing /activity analytics (charts: req/tokens/cost/latency by
  model/provider/key) + per-model activity rollups.
- [P1] Tool-calling pass-through certification (adapter cert tests).
- [P1] Auto-top-up + low-balance alert (engine + billing/Workspaces UI).
- [x] Structured-outputs response-conformance enforcement for JSON and SSE,
  covered by the focused `structured-output-conformance:check` gate (completed
  2026-09-23).
- [P2] Models/Providers page density pass; Rankings Image Output facet.
- [P2] Workspace invite-by-email + roles beyond owner.
```

**Keep but de-prioritize** existing backlog items (provider channel schema,
package extraction) below the consumer-mainline items above.

---

## 4. Open Questions for Tech Lead

1. **Workspaces vs. operator dashboard split:** `/workbench` is no longer the
   default user home; it redirects to `/dashboard`. The remaining IA decision is
   how far to separate consumer Workspaces sections from operator-only controls
   inside Dashboard.
2. **Aliases scope:** do we resolve `~vendor/model-latest` purely in our catalog,
   or also accept OpenRouter's exact alias syntax for drop-in compatibility?
3. **Agent SDK:** OR ships a first-class Agent SDK. Do we want an Agent docs tier
   + (later) a generated Agent SDK on our roadmap, or stay OpenAI-drop-in only
   for v1.x?
4. **Tool calling depth:** certify **pass-through** only (provider does the loop),
   or build a gateway-side tool-execution loop? Pass-through is the smaller,
   safer v1.
5. **Stripe prod keys** are still unset (per Current State). Auto-top-up (⭐6/B5)
   can't be verified end-to-end until configured — is that a blocker or do we
   build behind a readiness flag?
6. **Version cut:** B/A/C shipping suggests a `v0.11` "consumer mainline" release.
   Want me to draft the v0.11 entry once these matrix edits are applied?
```

---

*Prepared by @Architect. Plan only — no code, no ROADMAP edits applied.*
