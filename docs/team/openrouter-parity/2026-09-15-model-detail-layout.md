# Model detail reference and implementation — 2026-09-15

## Evidence recorded before implementation

User supplied matching DeepSeek Latest alias screenshots. The UI agent also
opened the live alias, `openai/gpt-4o-mini`, and
`meta/muse-voice-transcribe-1.0` in Safari at 1132×768. Reference captures:
`/tmp/agw-model-text-reference-desktop.jpg` and
`/tmp/agw-model-audio-reference-desktop.jpg`.

- Global navigation remains separate from model identity/actions and section navigation.
- Normal text: compact logo/title, slug/copy/pin; Compare, Playground and Get API Key.
  Description initially clamped with independent Show more state. Small horizontal
  modality, price, context, released and knowledge-cutoff facts. Divider then
  sticky vertical section links and continuously rendered content.
- Audio transcription: the same shell, with modality, hourly price and release
  facts; no meaningless context card. Provider columns depend on published units.
- Latest alias: LATEST and actual target chip alongside identity; description,
  divider, Quick Start left and real target usage right. No ordinary fact cards
  or Provider section navigation. Alias target must come from the public API,
  not be copied from screenshot text.
- Local controls retain actual catalog/callable separation and capability gates;
  AI Gateway branding and existing working routes remain. Missing statistics
  stay unknown, and a public listing does not establish permission to invoke it.
- Narrow layouts must wrap identity/actions/facts, keep readable content, and
  provide horizontally scrollable section links rather than clip the page.

The full inventory audit separately checks every URL. HTTP/SSR checks do not
constitute per-page visual acceptance. Browser validation and remaining differences
will be added after implementation.

## Changes and follow-up evidence

The full local URL audit exposed five titles resolved through runtime aliases
instead of their exact public model identity. The route now prioritizes exact
discovery metadata. The parent catalog head no longer emits a second canonical,
locale alternates or catalog JSON-LD for a nested detail page.

Live Auto/Free inspection also confirmed a router presentation: Quick Start and
Top models, without LATEST badges or normal Provider navigation. The shared
Quick Start component now supports an explicit router variant. Missing router
membership and usage numbers are not fabricated.

Ordinary pages retain vertical sections, with smaller headings, official brand
assets already used by the catalog, compact facts, published knowledge cutoff,
optional secondary tariffs, and persistent public pins. Zero/absent context does
not produce a meaningless card. Real Compare, Playground and API-key links are
retained. Provider Markdown descriptions render safe React elements instead of
literal link syntax or untrusted HTML.

Additional 390px reference evidence: ordinary model Compare/Playground actions
are fixed at the bottom; Get API Key is hidden there. Facts remain two equal
columns, and section selection collapses to a select. These adjustments followed
same-viewport browser comparison, replacing the earlier inferred horizontal nav.

Independent review reproduced malformed image pricing causing `.map` to throw,
and image rate limiting being hidden by an empty generic endpoint response.
The parser now validates the image-price boundary and prioritizes the relevant
image endpoint status. A keyed detail component prevents old model descriptions,
endpoints or alias targets from appearing during navigation. Dedicated rendered
regressions exercise both failure reporting and model changes.

## Verified scope and remaining parity gaps

The UI agent inspected all six current router IDs individually (Auto, Auto Beta,
Bodybuilder, Free, Fusion, Pareto Code). They use the router presentation, while
all 18 virtual Latest aliases use the alias presentation. The six IDs are an
observed set, not an inference from the tokenizer string.

| Type | Browser evidence and implemented correction | Remaining gap |
| --- | --- | --- |
| Latest alias | Exact target from model API, LATEST/copy/pin, Quick Start and separate usage column; desktop/mobile EN/ZH | Real token/share statistics have no integrated structured source |
| Router | All six official pages inspected; Quick Start without LATEST or fixed-target claim | Router membership tables, traffic ranking and Auto Beta Image API tab |
| Text | Compact facts, description links, pins, desktop section nav and 390px select; loaded provider state | Full reference provider-column split, routing-mode controls and embedded Playground behavior |
| Audio transcription | No empty context; no token throughput column; Muse Voice's publicly observed hourly unit uses current API rates | Other units stay unknown unless their sources establish them |
| Embeddings | Only Get API Key in hero, no token-throughput column | Full reference input-price/provider column layout |
| Image/video | Readable identity/facts, correct known image units, no token-throughput column, malformed-price and failure-state regressions | Reference first-screen image/video generation panel and additional published video pricing |
| Gateway-only IDs | All five URLs checked by the inventory audit | Retain their existing gateway-specific detail layout; no exact official URL for some local aliases |

Root independently inspected saved desktop alias/text and mobile text/audio
screenshots. A desktop overlap found during live verification was fixed by
restoring the shared fixed header's 56px shell offset. Local text/audio EN/ZH
390×844 checks cover two-column facts, fixed actions, chapter selection and
horizontal scrolling limited to the provider table. The alias component checks
cover copy, pin toggling, keyboard code tabs, panel open/close and Escape.
These are representative type/state checks, not 607 browser visual comparisons.

Final integration checks: 11 focused Vitest files / 103 tests passed, including
independent parser/render regressions; application and scripts typechecks passed;
Node and Cloudflare production builds passed; `git diff --check` passed. Logs:
`/tmp/agw-model-final-tests.log`, `/tmp/agw-model-final-typechecks.log`,
`/tmp/agw-model-final-node.log`, `/tmp/agw-model-final-worker.log`.

No inference, payment, account linking, catalog mutation, commit, push or
deployment was performed in this model-page slice. The public catalog's
visibility and a user's callable models remain separate evidence scopes.
