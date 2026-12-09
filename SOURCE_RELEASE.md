# Source-only MIT release

This repository starts from a new reviewed source snapshot. It does not include
private deployment Git history, raw logs, backups, local environment files or
provider credentials. The private production repository remains separate.

Initial source baseline: `0a92dde` from the private implementation history,
with publication-only sanitization: template infrastructure identifiers,
synthetic local email, private operational-history documents excluded, no
production CD, and upstream model-description bodies removed pending permission.
These changes affect this public source copy only, not the live service.

MIT applies to WheelRouter-owned code. Preserve third-party licenses in
`THIRD_PARTY_NOTICES.md` and `docs/licenses/`. Local fixture credentials/TLS
keys are synthetic test material and must not be used in production.

The source is usable for development, not a claim of complete upstream,
payment, production OAuth or security certification. See README for checks.

Local validation of the publication candidate: 686 test files passed, 8411
tests passed / 15 skipped; application and script typechecks passed, Node and
Worker builds passed. Operational artifact checks are documented separately
from the explicit public source-contract subset. Hosted private provider/login
and payment acceptance is not claimed by these source checks.
