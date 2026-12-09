# Model detail data diagnosis — 2026-09-15

Applied `diagnosing-bugs`; read project AGENTS/current-state/CONTEXT. Scope: model detail data/helper/tests only, no catalog snapshot or page-route edits. No inference request or credentials were used.

## Feedback loop and observed evidence

`npm test -- src/lib/openrouter-model-detail-diagnostics.server.test.ts` initially failed 2/2: a compressed-body intermediary fixture returned 502 instead of a model; malformed endpoint JSON shape was reported as available with an empty list. Existing model-detail suite had 12 passing tests and did not catch either condition. Live local `/api/discovery/models/deepgram/aura-2` returned 502, whereas a public official GET requesting identity encoding returned 200.

Ranked hypotheses were sent before experiments: (1) compression negotiation/intermediary decoding, (2) HTTP 429/5xx swallowed as absence, (3) schema shape swallowed as empty, (4) transport/timeout. A separate ordinary Node GET decoded both gzip and identity successfully, so this does **not** establish universally broken gzip at OpenRouter. The exact local development handler recovered after its JSON requests adopted `Accept-Encoding: identity`: aura-2 200/one endpoint; flux.2-pro 200 with generic and image endpoint facts both available; Claude Sonnet Latest 200 with official Sonnet 5 alias target. Evidence supports fixing this development fetch path; there was no retained byte-level trace from the earlier 502.

## Public data contract

`src/lib/openrouter-model-detail.ts` exports:

- `isOpenRouterAliasId(id)` for the catalog's virtual `~provider/model` alias identity.
- `readOpenRouterAliasFact(id, rawModel)` and `OpenRouterAliasFact`: `{ kind: 'alias', id, target: { id, name } | null, source }`.
- `OpenRouterEndpointFact`: `{ state: 'available' | 'empty' | 'unavailable' | 'not_applicable', reason, upstreamStatus }`. Failure reasons are fixed `not_found`, `rate_limited`, `upstream_error`, `invalid_json`, `invalid_schema`, `transport_error`, `timeout`; alias non-applicability uses `alias`.

The existing handler adds `data.alias`, `data.endpointFacts`, and image-only `data.imageEndpointFacts`, preserving `endpoints`, `endpointsAvailable`, `imageEndpoints`, and `imageEndpointsAvailable`. `unavailable` does not mean empty. A structurally valid upstream empty list is `empty`; aliases are `not_applicable` and skip ordinary provider endpoint calls. Temporary partial failures are `no-store` instead of caching an unavailable state for the normal discovery interval. Model-level errors retain their existing HTTP/error message and add a safe fixed code/status.

Official model detail explicitly supplies `alias_target: { name, slug }`. Observed Claude Sonnet Latest points to `{ name: 'Anthropic: Claude Sonnet 5', slug: 'anthropic/claude-sonnet-5' }`. No target is inferred from canonical slug, zero prices, or model family names. Invalid/missing target metadata remains null. Target IDs are constrained to provider/model identifiers, not arbitrary URLs. The alias component owner received this interface.

The snapshot normalizer does not preserve alias_target, and aliases contain model-like prices/parameters inherited in public catalog data; this explains why a generic model detail renderer cannot infer the required alias presentation. UI ownership remains with root/alias agent. They should branch on alias identity even before metadata finishes loading and avoid virtual-model parameter/provider cards.

## Modalities and statistics

Text, embeddings, audio, speech, and transcription architecture/pricing objects remain source facts without conversion into token units. Missing pricing fields remain missing, never invented zero. Image output independently fetches the existing official image endpoints schema (top-level `endpoints`) and preserves endpoint billing units; generic endpoints use `data.endpoints`. Existing image tests retain independent failure behavior.

Official alias endpoint data has an actual empty endpoint list. Neither model/detail nor endpoints exposes the reference Top models token/share statistics in the checked payload. The alias agent observed 3.6B/100% in the live public UI, but no reliable structured API source was established; a direct HTML request was 403. No token/share values are hardcoded or represented as live. Top models remains an explicitly unavailable statistic until its source is integrated.

## Verification

Focused final counts and integration status are reported to root. Tests cover identity negotiation, malformed schema, true empty, 429/404/503/401, invalid JSON, transport/timeout sanitization, official alias target, invalid-target non-inference, modality/pricing preservation, image billing units, and non-caching failures. No raw credentials, response bodies, exception messages, provider calls, deployment, or catalog snapshot changes.

Final offline snapshot audit (no additional official requests): 602 entries, 18 `~` aliases, 584 non-alias entries. All 18 aliases output text; none has a preserved alias_target in the normalized snapshot, so the audit verifies classification, not 18 live target resolutions. Six non-alias Router tokenizer entries remain distinct: openrouter/auto, auto-beta, bodybuilder, free, fusion, pareto-code. Output membership counts (overlapping): text447, image54, embeddings37, video29, speech18, transcription21, audio4, rerank7. Pricing contains prompt/completion on all602, but also image42, image_output52, image_token35, audio38, audio_output2, overrides70; prompt/completion zeros alone must not imply free image/audio service. Raw fields are preserved without inventing units.

`readOpenRouterEndpointFact(unknown)` is available for route parsing: it returns only validated state/reason/status fields or null, strips extra properties, and rejects inconsistent availability/status pairs. An additional regression caught nullable alias metadata falsely classifying a concrete model; this now requires a known virtual ID or a valid explicit target. Final focused suite: 12 existing handler tests +18 diagnostics/modality tests +9 safe-fact/snapshot tests =39 passing tests.

## Independent route/UI review

Read-only implementation review covered `ModelAliasDetail.tsx`, the model detail route/parser, parent models head metadata, modality Quick Start, and safe Markdown rendering. Two reproducible findings were handed to the route owner and fixed there:

- An image endpoint with object-shaped `pricing` reached the rendered `.map` projection and crashed. The parser now narrows each price row, marks invalid schema unavailable, and cannot represent the invalid response as an available empty result.
- An image endpoint 429 was hidden by a successful empty generic endpoint list. Image-output pages now use image endpoint facts first and render the fixed rate-limit message.

The independent two-file loop initially had two failing tests and one passing route-switch test. After the owner's fixes, it has five passing tests, including Auto/Free router presentation without a LATEST chip, ordinary Providers section, or substituted concrete ID. Switching Sonnet Latest to Opus Latest while the second request is pending removes the previous description and target immediately. The parent keyed detail instance prevents stale cross-route state.

Actual local HTTP checks of Sonnet Latest, Claude Opus 4.1, and Gemini 2.5 Pro Preview preserved the requested model's title and exact canonical path, with one canonical each. Alias snippets, compare/playground/chat links, copy and pin use the original ID; target navigation alone uses the verified target. Target URLs stay under the local models route. No credentials are embedded, metadata errors do not surface raw transport messages, and Markdown creates React elements rather than raw HTML. Text/embedding runtime examples retain their modality; unsupported image/audio/video variants do not claim executable support. This is a bounded code/render review, not inference or commercial-provider certification.

Final focused review command: `npm test -- src/routes/-model-detail-review.test.ts src/routes/-model-detail-review-render.test.tsx src/components/models/ModelAliasDetail.test.tsx src/components/models/ModelDescription.test.tsx src/routes/-models-runtime-detail.test.ts src/components/model-quick-start.test.ts src/lib/openrouter-model-detail.test.ts src/lib/openrouter-model-detail.server.test.ts src/lib/openrouter-model-detail-diagnostics.server.test.ts` — **9 files, 67 tests passed**. Root owns final application typecheck/build. No snapshot or gateway model IDs were changed; the 607-entry audit manifest remains intact.
