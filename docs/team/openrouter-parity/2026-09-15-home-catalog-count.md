# Homepage public catalog count

The homepage previously labeled `gatewayModels.length` (18) as “Models catalogued”, making the runtime registry appear to be the entire public catalog.

`buildHomeStats` now counts the exact model-ID union of the checked-in OpenRouter discovery snapshot and `gatewayModels`, matching the `/models` directory's unified catalog. Current values: 602 discovery IDs + 18 gateway IDs − 13 overlapping IDs = **607 public catalog models**. No additional remote request is introduced. EN/ZH labels explicitly say Public catalog models / 公开目录模型.

The wired-provider statistic remains `gatewayProviders.length` = **10**, rather than the larger public discovery provider count. Public catalog presence does not certify dispatchability, workspace credential access, funding, or successful inference. The discovery catalog is a checked-in snapshot, not a claim of live upstream availability.

Verification: `npm test -- src/routes/-index.stats.test.ts` — 2 tests passed. The model statistic is compared against the existing `buildUnifiedModelCatalog` output, including discovery-only, local-only, and overlapping IDs; provider count is compared with the runtime registry. A real HTTP GET of localhost home returned HTML containing 607 / Public catalog models and 10 / Providers wired. No layout, hero, card design, user data, or provider configuration changed.
