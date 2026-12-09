# Public source documentation

This source-only snapshot excludes private agent checkpoints, test execution
artifacts, production deployment history, and account-specific operational
records. It is not a production deployment or acceptance bundle.

## Maintained references

- [Project overview and local setup](../README.md)
- [Third-party notices](../THIRD_PARTY_NOTICES.md)
- [Preserved license evidence](./licenses/README.md)
- [Architecture decisions](./adr/0001-native-fallback-and-independent-candidate.md)
- [TypeScript SDK preview](./sdk/typescript-preview.md)
- [Stripe webhook behavior](./stripe-webhooks.md)
- `architecture/`, `team/`, `research/`, and `ui/` contain dated design
  references, not evidence that a feature shipped or a production service is ready.
- `billing/`, `providers/`, and `workspaces/` describe contracts and safety
  boundaries; they contain no authorization to operate a live account.

## Documentation safety

Use synthetic accounts and example domains. Supply your own credentials outside
source control. Do not commit environment files, credential references, cloud
resource identifiers, customer data, session state, or runtime artifacts.
Some historical references point to operational records intentionally omitted
from this public snapshot; do not restore private records to resolve those links.
