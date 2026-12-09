# OpenRouter Parity — Per-Page Gap Backlog (multi-agent audit)

- Date: 2026-06-29
- Method: 6 parallel agents diffed each public page's local route against a live
  OpenRouter accessibility snapshot; a synthesis pass deduped + prioritized.

## 1. Overall

| Page | State | Notes |
|------|-------|-------|
| **providers** | Mostly aligned | cards should link to detail pages |
| **apps** | Largely aligned | filter/pagination/percentage polish |
| **pricing** | Simplified | mostly UI/i18n expansion, no arch change |
| **home** | Content diverged | missing showcase + onboarding sections |
| **rankings** | Substantially diverged | needs charts, sub-routes, leaderboard/task/viz |
| **models** | Most diverged | toolbar→sidebar refactor + many filters |

Heaviest lifts: **models** (sidebar refactor) and **rankings** (chart sections). providers/apps/pricing are quick.

## 2. Prioritized gaps (P1 first)

| Page | Gap | Effort | Needs backend? | Files |
|------|-----|--------|----------------|-------|
| models | toolbar→sidebar layout refactor | L | Yes | models.tsx, styles.css |
| models | left collapsible filter panel | L | Yes | models.tsx, styles.css |
| models | output-modality quick-filters + counts | M | Yes | models.tsx, styles.css |
| models | input-modalities / context-length filters | M | mixed | models.tsx, styles.css |
| rankings | type nav tabs (Image/Embeddings/…) | L | No | rankings.tsx (+sub-routes) |
| rankings | "Top Models" usage chart (Linear/Log) | L | Yes | rankings.tsx, new chart cmp |
| rankings | "LLM Leaderboard" section | M | Yes | rankings.tsx, new cmp |
| home | provider-logos showcase | M | No | index.tsx, styles.css |
| home | featured-models cards (tokens/trend) | M | Yes | index.tsx, styles.css |
| home | stats metrics | M | Yes | index.tsx, styles.css |
| home | 3-step onboarding section | L | Yes | index.tsx, styles.css |
| providers | provider cards → clickable detail pages | M | Yes | providers.tsx, provider.$id.tsx |
| pricing | pricing matrix +15 feature rows | L | Yes | pricing.tsx, i18n.tsx |
| apps | date/time filter for Global Ranking | M | Yes | apps.tsx, usage*.ts |
| apps | pagination in Global Ranking | M | No | apps.tsx |

(Plus many P2/P3 model filters, rankings viz sections, pricing FAQ/CTAs, home nav/search/feature-card polish — see workflow transcript.)

## 3. Shared-file conflict note
- Each page route file is touched only by its own page → cross-page work parallelizes.
- **`src/styles.css`** + **`src/lib/i18n.tsx`** are the collision points → serialize edits / append-only blocks.
- Within models, the **sidebar refactor must land first**; within rankings, the **nav-tab/sub-route split first**.

## 4. Quick wins (pure UI, small, no screenshot gating) — do first
- pricing: Hero 8→2 CTAs (S); Matrix bottom CTA row (S); Final "Ready To Get Started?" section (S)
- home: feature cards → clickable/visual (M); search styling (S)
- apps: trending growth % (S); category "View all →" link (S); Global Ranking pagination (M)

> Note: "Home/Fusion" nav links were flagged but local has no /fusion page — skip (avoid dead links).
