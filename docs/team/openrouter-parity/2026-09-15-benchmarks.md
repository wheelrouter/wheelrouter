# Benchmarks reference and implementation — 2026-09-15

## Reference evidence before editing

Read-only public SSR HTML fetched from https://openrouter.ai/benchmarks on 2026-09-15. Native Chrome is occupied by the user; this agent does not control it. DOM structure and source classes provide the reference; interactive filter behavior and visual acceptance remain for root.

Header content: Benchmarks heading, descriptive paragraph, summary 8 benchmarks / 2,455,032 task evaluations / last run Sep 15, 2026. API card at right links to official API docs. Category pills in order All, Agents, Media, Reasoning, Search. Group order Agents & tools, Media, Reasoning, Search. Desktop row grid is minmax(0,1fr) plus three 160px metric columns. Columns are Benchmark, Quality, Value, Speed; Media substitutes sample thumbnails for Quality. Rows link to official detail pages. Scores show value then winning provider/model and optional reasoning setting. Small metadata shows number of models and available last-run date. Mobile DOM uses stacked row information and compact metric cards. Footer links model rankings and full model list.

Observed rows: tau2-bench-airline, media/images, media/videos, gpqa-diamond, browsecomp, deepsearchqa, hle, widesearch. Their measurements and thumbnails are extracted from the real SSR response, not computed from local catalog capabilities. Source/date attribution is retained. Image assets remain remote URLs, with no copying of user/session data.

## Local mapping and independent states

New browser page retains shared AI Gateway navigation. Category selection is the only directory filter, defaults All, and changes visible groups; URL query carries the category for reload/back navigation. EN/zh-CN copy and dates are explicit. Rows navigate to real official details since no local measurement-detail pages exist. API card links to official benchmark API documentation; local catalog-preview JSON remains a separate documented capability and is not represented as authentic measurements.

Existing `/benchmarks` is an authenticated JSON API. Preserve it for requests without explicit HTML Accept, Authorization, application/json, and `format=json`. Only explicit browser HTML navigation receives the directory. Do not alter server benchmark response schemas, synthetic-preview labeling, authentication, or OpenAPI contract.

## Planned verification

Focused category/source and content-negotiation tests; existing benchmarks OpenAPI contract; TypeScript; root browser acceptance. No external inference, configuration mutation, commit, or deployment.

## Verification completed

- Three focused Vitest tests pass: mouse/keyboard category filtering; authoritative detail/source links and media quality absent rather than fabricated; preservation of no-Accept, wildcard, JSON, format=json and bearer API negotiation.
- Existing `benchmarks-openapi:check` passes without changing the API implementation or OpenAPI schema.
- Local HTTP: explicit `Accept: text/html` returns 200; `Accept: application/json` returns the existing 401 `missing_api_key` response when no key is provided.
- Snapshot refresh script executed successfully against the public SSR source. Stored values are source summaries, not locally measured performance. Dates are formatted with an explicit UTC timezone for stable SSR.
- Parent owns final integrated TypeScript/build and browser comparison. No commit or deployment performed.

Root screenshot review supplied the category visual details: fully rounded filter pills, lavender active background, and teal/orange/pink/blue category icons; these were applied along with green/purple/amber metric labels. The page declares the existing Plus Jakarta Sans asset locally. Removed the GET context cast and use inferred request/next parameters directly.

Final root verification: Safari rendered all groups and real media thumbnails;
clicking Media displayed only its group and changed the URL to ?view=media,
then All restored the full directory. Removed duplicate shell top padding after
visual inspection. Added colored metric icons and adjusted heading/meta sizes.
The route uses an inferred inline GET handler so TanStack's next result type is
preserved. Final integrated typecheck and production build both pass. Desktop
layout checked against the supplied screenshot; no mobile screenshot acceptance
is claimed for this slice.
