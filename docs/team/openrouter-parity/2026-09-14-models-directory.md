# Models directory reference — 2026-09-14

Reference: user screenshots plus native Chrome inspection of https://openrouter.ai/models.

Layout: global header, 260 px left filter rail starting immediately below header;
right content with Models/Compare/Discover Models heading row, then search, newest
sort, variants, pinned and list/table controls. Output tabs order: All, Text,
Image, Video, Speech, Transcription, Embeddings, Rerank, Audio. Cards have model
identity, description, then author/date/context/input/output pricing.

Interaction evidence: input modality checkboxes allow multiple selections;
variants are All variants, Standard, Free, Extended, Thinking, Batch. Per-model
pin controls and top pinned filter. Left sections in the supplied order.

Public snapshot refreshed successfully at 2026-09-14T15:45:28.499Z: 602 unique
models across output modalities. This is distinct from the screenshot's Chat
picker count and does not establish gateway callability or live inference.

Implementation and verification results will be appended after validation.

## Implemented

- Rail starts below site header; scoped catalog CSS keeps other pages intact.
- Heading actions, search/sort/variants/pinned/view toolbar, reference modality
  order, card title/description/author/date/context/pricing and compact table.
- Multi-input intersection, context and price thresholds, tokenizer series,
  every published supported parameter, model age, author, free/standard/extended/
  thinking/batch variants, clear filters, model-ID copy, persistent local pins.
- Count provenance and eligibility/live-verification disclosures remain present,
  but are collapsed and no longer dominate discovery rows.
- API refresh revalidates browser cache. Public snapshot is 602; the signed-in
  preview union is 608 after six distinct local entries. Do not hardcode 514.
- Dates use explicit formatting/UTC to avoid the observed SSR hydration warning.

## Verification

Native Chrome verified refreshed English and Chinese pages, current newest rows,
search yielding one DeepSeek alias, pin selection and compact table. At 390 px,
responsive layout entered; complete mobile visual acceptance remains pending
because the docked device preview was clipped. Desktop mode restored.
43 focused tests passed across 7 files, TypeScript and production build passed.
No live model inference, payment, account changes or deployment performed.

## Remaining parity gaps

Discounts, categories, distillation eligibility, data-retention policy and region
routing lack provider metadata in the existing normalized public catalog; their
sections explain that limitation and do not fabricate filtering results. Series
uses the published tokenizer family. Discover Models is a local modality chooser,
not OpenRouter's separate discovery experience. Provider logos still use initial
fallbacks, the reference's weekly token volume is not available, and compact table
is not a full replica of all OpenRouter table columns. These differences mean the
page must not be described as fully identical or fully feature-complete.
