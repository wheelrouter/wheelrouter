# Third-party notices

The MIT License at the repository root covers WheelRouter-owned material only.
It does not relicense dependencies, upstream programs, fonts or external data.
Retain the respective notices when redistributing those components.

## Better Auth UI

`@better-auth-ui/core@1.6.27` and `@better-auth-ui/react@1.6.27` identify upstream
commit `acf434ad3dace480c6976c9565cf90232ed15c55`. The MIT LICENSE at that exact
commit is preserved in `docs/licenses/better-auth-ui/LICENSE`, with provenance
in the adjacent README. npm's missing license field is not an inferred grant.

## Fonts

The bundled Manrope and Plus Jakarta Sans files are licensed under SIL OFL 1.1.
Their copyright and license texts are preserved in `public/fonts/Manrope-OFL.txt`
and `public/fonts/plus-jakarta-sans-LICENSE.txt`. They are not MIT assets.
OFL Reserved Font Name and modified-font obligations still apply to derivatives.
Unreviewed design-exploration font files are not included in this snapshot.

## Optional Sub2API integration

Sub2API is an independently distributed upstream service. The pinned version
is 0.2.18 at commit `ac1b8f1271be0d674fa6f074403c1410f30a3a81` under LGPL v3.
This repository supplies integration/protocol adapters and references, not an
upstream source checkout or an upstream container image binary. Do not assume
that a root MIT license changes Sub2API's license. If redistributing, modifying
or linking covered upstream content, provide the applicable source, notices
and replacement/relinking rights as required by its own license.

## Other dependencies and external metadata

Use `pnpm-lock.yaml` and `services/independent-candidate/go.mod` / `go.sum` to
identify exact dependencies. Dependencies include MIT, BSD, ISC, Apache-2.0,
MPL-2.0 and other licenses; fonts/data may use OFL and CC-BY. Generate the actual
build's dependency inventory and retain applicable licenses/NOTICE files when
distributing compiled Node/Worker bundles or container images. The source-only
repository does not distribute installed `node_modules` or binary dependencies.

External catalog/model metadata and specification fixtures preserve their
upstream provenance. Third-party product names remain their owners' marks.
WheelRouter does not imply upstream endorsement or grant a license to those marks.

## Test fixtures

Static TLS keys and certificates under integration tests are isolated loopback
fixtures, not provider API credentials. Do not use them for real services.
Example passwords/keys in tests and `.env.example` are synthetic placeholders;
operators must supply their own secrets without committing them.

## Catalog description boundary

This initial snapshot deliberately removes external model-description prose
from the embedded discovery snapshot where redistribution permission was not
confirmed. IDs and factual catalog parameters remain. Any operator refreshing
third-party catalog data must review its applicable terms and provenance.
