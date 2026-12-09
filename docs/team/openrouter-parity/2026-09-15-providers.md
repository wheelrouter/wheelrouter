# Providers reference model — 2026-09-15

## Evidence before implementation

The parent agent inspected the live OpenRouter `/providers` page in Chrome and
provided the matching user screenshot. Anonymous server-rendered HTML fetched
from `https://openrouter.ai/providers` contains 85 provider records, including
policy flags, retention duration, policy links, headquarters, icons, and daily
and monthly token volumes. Counts will be derived from those records.

The global product header is separate from the provider directory. The page has
a fixed-width left filter rail and a flexible content region. The rail groups
are Training, Retention, Policies, Access, and Headquarters. The first four are
expanded; Headquarters starts collapsed. Independent checkbox groups filter
training, retention, policy availability, BYOK/moderation, and headquarters.

The content has a Providers heading and Compare action, then Search, the visible
and total count, and List/Table buttons. Table is the observed default. Columns
are Provider, Trains, Retention, BYOK, Headquarters, Terms of service, Privacy
policy, Daily tokens, Monthly tokens. Daily tokens is descending by default.
Provider names and policy links navigate; sortable headings change order; filters
and search change only results; list/table state does not reset selected filters.
The rail and wide table need independent overflow on small viewports.

## Mapping and intentional differences

OpenRouter public data is an explicitly attributed snapshot, separate from
AI Gateway's local provider catalog and latest completed UTC-day usage. Imported
providers link to OpenRouter provider profiles; local providers retain the
existing `/providers/$provider` detail routes. Imported availability/BYOK flags
do not claim local configuration or account access. Local monthly usage and
undocumented retention durations remain unknown rather than invented.

The parent controls browser verification. Implementation and check results will
be appended after the route is ready. No account changes, credentials, or live
upstream inference are part of this UI task.

## Implementation

- Rebuilt the directory with the observed rail order, collapsible groups,
  checkbox counts, table/list views, search, country labels, public policy links,
  and sorting. Default order is daily tokens descending. The final Models column
  is retained beyond the monthly token column, as observed in the public HTML.
- Added `/providers/compare` with two empty provider selectors, searchable picker,
  duplicate prevention, up to four columns, removal, and Highlight best. Sections
  follow Overview → Privacy and data handling → Access and documents. Selections
  use a shareable `providers=openai,tencent` query rather than the reference's
  path segments. The picker traps keyboard focus and closes with Escape.
- The existing gateway provider resources and routes remain available in an
  expandable resources section. JSON content negotiation and provider status
  loading remain unchanged. Public provider records do not replace backend
  runtime configuration.
- The public snapshot contains 85 records. Derived counts match the live page:
  training 4/81, retention 48/12/25, terms/privacy 79/80, BYOK/moderation 69/6.
  Public snapshot dates and attribution remain visible. Gateway monthly usage,
  free-model counts, and unpublished moderation/retention details remain unknown.
- Parent browser feedback at 1280 px was applied: 223 px sidebar, 14 px table
  type, approximately 42 px rows, compact search with its count outside, and
  list/table controls aligned right. Search inputs disable browser autofill.

## Snapshot refresh

```sh
node node_modules/tsx/dist/cli.mjs scripts/sync-openrouter-providers.ts --check
node node_modules/tsx/dist/cli.mjs scripts/sync-openrouter-providers.ts
```

The first command validates without writing. The second anonymously fetches the
same official public SSR data and writes a validated snapshot with `sourceUrl`
and `fetchedAtUtc`. No cookies, account APIs, secrets, screenshot values, or
manual token totals are used. Empty/malformed data and duplicate provider IDs
fail before a replacement is written. Review the snapshot diff after refreshing.

## Verification

- `node node_modules/typescript/bin/tsc --noEmit --pretty false`: passed.
- `node node_modules/vitest/vitest.mjs run src/components/providers/provider-directory.test.tsx`:
  4 passed. Covers within-group OR / across-group AND filters, unknown-value sort
  ordering and source isolation, search/view behavior, compare duplicate checks,
  shareable selection query, highlight and removal.
- Snapshot refresher standalone strict TypeScript with Node types: passed.
- Live `--check` on 2026-09-15: 85 validated providers; no snapshot write.
- Final browser interaction and visual review is coordinated by the parent.
