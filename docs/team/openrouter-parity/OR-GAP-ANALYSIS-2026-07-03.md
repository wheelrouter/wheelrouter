# OpenRouter Parity — Architect Gap Analysis

- Date: 2026-07-03
- Method: 5 parallel domain-architect agents (gateway-core, discovery, chat/fusion,
  account/workspace, developer/enterprise) + live browse of openrouter.ai.
- Scope: the **delta** — what OpenRouter offers that we lack or implement more
  shallowly. Shipped parity is intentionally NOT re-listed.
- Supersedes the P1 items of `PAGE-GAPS-TEAM-AUDIT.md` / `PUBLIC-PAGES-COMPARISON.md`
  (their "add sidebar / charts / leaderboard / category rankings" items have shipped).

---

## TL;DR — the shape of the gap

We have broad **surface** parity: nearly every OR page exists, the OpenAI-compatible
API is complete, and the routing/validation config surface is genuinely strong. The
real gaps cluster into five themes:

1. **Execution ≠ validation (gateway core).** Several headline inference features are
   validated and billed-aware but **stripped at the adapter boundary** before reaching
   upstream — so they are silent no-ops end to end.
2. **Org & Teams multi-seat.** Invite/remove/role/budget backends + OpenRouter-compat
   REST routes exist, but there is **no UI, no invite-accept route, no editable RBAC,
   no org billing**. This is the single biggest product hole.
3. **NET-NEW platform pieces** we don't have at all: **MCP server**, **Agent SDK**,
   **OAuth consent/authorize page** (the PKCE exchange backend exists but has no
   user-facing front door, so third-party app auth can't complete).
4. **Chat/Fusion depth:** a real **Presets** system, editable **system prompt**,
   **multimodal attachments**, and a **web-search toggle** are the defining OR extras
   we lack.
5. **Discovery depth:** **time-series charts** (throughput/latency/uptime, rankings
   time-range) are a systemic hole; the model corpus (~12 vs 400+) and task rankings
   (5 categories vs ~24 tasks) are thin.

---

## P0 — Correctness (looks done, isn't)

| # | Gap | Evidence | Why P0 |
|---|-----|----------|--------|
| C1 | **Adapter strips inference features before upstream.** `cache_control`, `reasoning`/`include_reasoning`, `web_search_options`, `transforms`, `plugins`, `prompt_cache_key`, `modalities`, `image_config` are destructured and dropped. | `src/lib/provider-adapters/chat-completions.server.ts:208-236` | Prompt caching, reasoning control, and web search are validated (and look supported) but never execute → silent no-op; users believe a feature works when it doesn't. |
| C2 | **OAuth PKCE has no consent page.** Key-exchange endpoint is real, but there's no user-facing `/auth?callback_url=…` approval screen. | `src/routes/api/v1/auth/keys/code.ts` (exists) · no consent route | The third-party-app OAuth flow cannot complete end-to-end; the backend is stranded. |

---

## P1 — Big product gaps

### Gateway core (execution)
- **Real prompt caching** — translate `cache_control` into Anthropic `cache_control:{type:ephemeral}` + `anthropic-beta`, auto-insert breakpoints for auto-caching providers. (currently stripped, C1)
- **Web search execution** — `:online` shortcut + `web` plugin: call Exa/native, inject results pre-dispatch, attach citation `annotations`, per-search billing. (validated then stripped; `chat-request-validation.ts:30,2274`)
- **Reasoning pass-through** — forward `reasoning.effort/max_tokens/exclude` for certified routes; normalize reasoning output. (stripped; `adapter:212,221`)

### Org & Teams (multi-seat) — biggest single hole
- **Members / invite / remove / roles UI** — backends exist (`workspaces.server.ts:577` `inviteWorkspaceMemberByEmailForUser`, `/workspaces/$id/members/{add,remove}.ts`), **zero dashboard UI**, no invite-accept route, RBAC (`workspaceMember.role`) is derived not editable/enforced.
- **Org-scoped billing / shared credit pool / seats** — all billing keyed to `user.id`; no seat concept or org invoicing.
- **Org-wide usage rollup** across members.

### Developer platform (NET-NEW)
- **Hosted MCP server** (`mcp.*/mcp`) — OR exposes ~8 tools (models-list/get, benchmarks, model-endpoints, chat-send, docs-search, rankings-daily, app-rankings). We already own all this data; we lack only the MCP transport. **Highest-leverage NET-NEW.**
- **Agent SDK** (`@openrouter/agent`) — tools, approval gates, cost-limit stop conditions. We market "planned" packages (`sdk.tsx:45`); none published.

### Chat / Fusion
- **Presets system** (saved system-prompt + model set + params + routing; shareable/versioned; usable as `model` via `@preset/slug`). **One feature that closes both chat and fusion gaps.** Missing entirely.
- **Editable system prompt** per room (currently only a hardcoded language instruction).
- **Multimodal attachments** (images/PDF) — composer `Paperclip` is a disabled placeholder.
- **Web-search toggle** in composer.

### Discovery
- **Time-series charts** — model-detail per-endpoint throughput/latency/**uptime graphs**, provider uptime charts, and a **rankings time-range selector** (Today/Week/Month). Systemic: we show point-in-time numbers where OR shows trends. (`$model.tsx:373-376`, `rankings.tsx:167`)
- **Per-use-case task rankings** — OR ~24 tasks (Roleplay/Coding/Translation…); we have 5 model *categories*.

---

## P2 — Depth / polish

| Area | Gap |
|---|---|
| Gateway | Plugin/transform execution: **file-parser (PDF OCR)**, **moderation**, **middle-out** compaction — known ids that hard-reject (only `auto-router` runs). **Zero-completion insurance** (no empty-response refund path). **Automatic provider failover** for a single model on 5xx (today only caller-supplied `models[]`). |
| Models | Price **range sliders** (we use number inputs), **benchmark facets** (Artificial Analysis / Design Arena), **grid/list toggle**, "Newest"/token-trend sort, per-card token volume + trend %. Corpus depth (~12 static models). |
| Providers | Provider-detail **uptime/throughput charts**, ToS/privacy/status links (today badges-only). |
| Apps | App **preview imagery/screenshots**, time-range / new-vs-top toggle. |
| Account | **Provisioning-keys** management UI (flag modeled `is_provisioning_key`, no endpoint/page). **Per-workspace budget UI** (backend+REST exist, unwired). BYOK 60+ provider catalog (~8 today). Logs tabs/histogram. |
| Fusion | Streaming fused output (currently blocks on `Promise.all`), persisted **history rail**, saved/shareable presets, advanced params. |
| Chat | More params (top_k, freq/presence penalty, min_p, seed, stop, reasoning effort), message **edit/branch/fork**, **share conversation**. |

---

## P3 — Long-tail / marketing / enterprise

- **State-of-AI report** page (high-visibility PR asset) · **Works-With-OpenRouter** partner/integration directory · Labs **Cost Simulator** + **Spawn**.
- **MetaMask / onchain USDC** signup+pay (crypto Coinbase path intentionally 410-deprecated like OR).
- **SSO / SAML**, org-wide audit-log UI, enforced org preferences (enterprise).
- Model-detail "Apps using this model", provider policy links, ZDR/EU region-lock data residency.

---

## Recommended sequencing (architect view)

1. **Fix C1 first (P0).** It's a correctness/honesty issue and cheap relative to impact:
   make the adapter forward (per-provider) the params it currently strips, starting with
   Anthropic `cache_control` + reasoning. Nothing else on this list matters if the core
   silently no-ops.
2. **Presets system (P1).** Single highest product ROI — closes chat + fusion gaps and
   adds an API surface (`@preset/slug`) at once.
3. **Org & Teams UI (P1).** Backends already exist; this is mostly front-end + an
   invite-accept route + editable RBAC. Biggest perceived-completeness win.
4. **MCP server (P1, NET-NEW).** We own the data; a thin MCP transport over the existing
   models/rankings/docs/generation surfaces is high-leverage and on-trend.
5. **Time-series charts (P1 discovery)** + **chat multimodal** as parallel polish tracks.
6. P2/P3 as capacity allows; several (provisioning-keys UI, per-workspace budget UI) are
   cheap "backend exists, wire the UI" items.

---

## What we already match (do NOT rebuild)

OpenAI-compatible API surface (`/v1/*`), provider routing config (order/only/ignore/sort/
max_price/quant/require_parameters/data_collection/nitro/floor), structured-output
conformance, tool-calling passthrough, model-array `models[]` fallback, model catalog +
provider directory + rankings (stacked chart/log toggle/trend arrows) + apps leaderboard,
chat fan-out compare + model picker + rooms sync + streaming, Fusion mixture-of-agents,
API reference / quickstart / datasets API / `/llms.txt`, fiat Stripe checkout + auto-top-up,
BYOK create/list/revoke, guardrails CRUD + assignment, per-key credit limits + reset,
data-policy toggles.

*Per-domain full tables archived in the 5 agent transcripts for this session.*
