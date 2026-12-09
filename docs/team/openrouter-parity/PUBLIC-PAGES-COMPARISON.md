# OpenRouter Parity — Public Pages Comparison

- Date: 2026-06-29
- Branch: `visual-redesign-openrouter`
- Method: live OpenRouter (logged in) accessibility-snapshot vs local routes
  (`src/routes/*`). Screenshots time out locally (5s MCP cap + dev paint), so
  structure was compared via a11y trees.
- Authed/dashboard pages (Profile, Activity, Logs, Credits, Management Keys,
  Privacy, Preferences, Workspaces + 10 workspace sub-pages) were compared and
  largely fixed earlier this session — see git log + memory. This doc covers the
  **public** surfaces.

Severity: **P1** visible parity gap · **P2** polish · **P3** long-tail.

---

## Top nav / footer (global)
- **Nav**: OR = Models · Fusion · Chat · Rankings · Apps · Docs (+ Search ⌘K, account switcher). Local SiteHeader = Models · Providers · Chat · Rankings · Apps · Pricing · Docs.
  - Gap: OR has a **global Search (⌘K)** command palette and a **Fusion** nav slot; local lacks both. OR drops Providers/Pricing from top nav (they live in footer). (P2)
- **Footer**: OR has 4 columns (Product/Company/Developer/Connect) with many links (Enterprise, Labs, Blog, Careers, State of AI, Data, Status, social). Local footer is lighter. (P2)

---

## 1. Home `/` — index.tsx (~627 lines)
| Area | OpenRouter | Local | Gap |
|---|---|---|---|
| Hero | "The Unified Interface For LLMs" + Get API Key / Explore Models | hero + 3-step + CTAs | aligned; copy/visual differs (P2) |
| Stats | **usage** metrics: 100T tokens · 10M users · 70+ providers · 400+ models | **capability** stats: SDK/providers/models/BYOK | OR leads with traction numbers (P2) |
| Feature cards | 4 **richly illustrated** cards (provider favicon cloud, routing viz, perf graph, data-policy viz) | 4 text feature blocks | local lacks the illustrations (P2) |
| Featured Models | 3 cards w/ **token volume + weekly trend %** (Claude Opus 4.8 2.0T +3%…) | 4 model cards (pricing) | OR shows traction/trend, local shows price (P2) |
| Featured Agents | 3 real apps w/ preview images (Replit, Hermes, Kilo) | 3 app rankings (fallback placeholders) | local uses `fallbackAgents()` placeholders (P1) |
| Onboarding | 3-step visual band (OAuth icons / credits chart / masked key) | folded into hero | OR has a dedicated illustrated band (P2) |
| Blog | Recent Blog Posts (3) | Announcements | local has no blog (P3) |

Verdict: structurally close; gaps are illustration richness + real featured-agent data.

## 2. Models `/models` — models.tsx (~1307 lines) — **biggest layout divergence**
- **OR**: left **filter sidebar** (~17 collapsible groups: Input Modalities, Context length, Prompt/Output pricing, Series, Categories, Supported Parameters, Distillable, ZDR, In-Region Routing, Model age, Tool Calling, Inactive Models, Artificial Analysis, Design Arena, Providers, Model Authors) + main column with search, "Newest" sort, Compare link, **grid/list toggle**, and **output-modality chips with live counts** (Text 339 · Image 37 · Embeddings 26 · Audio 4 · Video 16 · Rerank 4 · Speech 9 · Transcription 10) + model list.
- **Local**: horizontal toolbar (search + provider/capability/sort dropdowns + price range + quick filters + active-filter chips) + **comparison table (9 cols)** + card list.
- Gaps (P1): no left filter sidebar; no output-modality chips-with-counts; no benchmark facets (Artificial Analysis / Design Arena); local catalog is client-only over the static `gatewayModels` (~12) vs OR's 400+. The comparison-table approach is a reasonable alternative but visually diverges from OR's sidebar+list.

## 3. Rankings `/rankings` — rankings.tsx (~736 lines)
- **OR**: interactive chart (**Linear/Log** toggle + time-window) + **Market Share by model author** + **~24 per-use-case category rankings** (Classification, Content Writing, Conversation, Roleplay, Summarization, Translation, Math, Code Generation, Debugging, Frontend & UI, Code Review, Tool Dispatch, Multi-step Planning, …) + Share-of-spend selector.
- **Local**: 6 facets (top/market/tools/images/imageOutput/audio) + summary grid + simple list. imageOutput/audio are "coming soon".
- Gaps (P1): no interactive linear/log time-series chart; no per-use-case category rankings (OR's signature feature); much thinner. Needs charting + per-category usage aggregation.

## 4. Chat `/chat` — chat.tsx (~1463 lines)
- Component tree already OpenRouter-style (CompareColumns, ModelTabs, ModelPickerModal, AdvancedParamsPanel, Composer, EmptyState). Remaining item is the long-standing **CSS density polish** (the parity PLAN.md ⭐1 / P0). Blocked from pixel-verification by screenshot timeouts; needs visual QA.

## 5. Pricing `/pricing` — pricing.tsx (lighter pass)
- Local `pricingPlans()` is flagged **incomplete** in code (Explore inventory). OR pricing centers on credits + per-model token pricing. Gap: finish plan definitions; verify per-token table parity. (P1)

## 6. Providers `/providers` (lighter pass)
- Local: summary grid + filters + provider cards (status/latency/error/feature badges). OR providers page is a denser catalog. Likely a density pass like /models. (P2)

## 7. Apps `/apps` (lighter pass)
- OR: Featured/Trending apps with **preview images** + categories + create flow. Local: rankings list + create form (login). Gap: preview imagery + real featured data (P2).

## 8. Docs / API Reference / SDK / Examples (lighter pass)
- Local has `/docs`, `/api-reference`, `/sdk`, `/examples`. OR fronts a 4-tier IA (raw API · Client SDK · **Agent SDK** · OpenAI drop-in). Gaps: no Agent SDK tier; `examples.tsx` has a hardcoded Railway `baseUrl` (should be the canonical domain). (P2)

---

## Prioritized backlog (public pages)
1. **[P1] Home**: replace `fallbackAgents()` placeholders with real app-ranking data; add feature-card illustrations.
2. **[P1] Models**: add a left filter sidebar + output-modality chips-with-counts to match OR layout (or consciously keep the table and tighten density).
3. **[P1] Rankings**: interactive linear/log time chart + per-use-case category rankings (needs per-category usage rollups + a chart primitive — can reuse `activity-charts.tsx`).
4. **[P1] Chat CSS density polish** (PLAN.md ⭐1; needs working screenshots / visual QA).
5. **[P1] Pricing**: finish `pricingPlans()`.
6. **[P2]** Global ⌘K search; footer parity; Providers/Apps density + preview imagery; Agent SDK docs tier; fix `examples.tsx` baseUrl.

Note: many gaps are **data/illustration depth** (OR has 400+ models, real traction metrics, blog, app previews) rather than missing structure. The local front-end mirrors OR's IA; the deltas are richness + a few layout choices (models sidebar, rankings categories).
