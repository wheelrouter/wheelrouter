# WheelRouter contributor guide

WheelRouter is a TanStack Start / React / Drizzle / PostgreSQL application with
an OpenAI-compatible gateway and optional Cloudflare Workers deployment.

- Use TypeScript types and validation at external boundaries.
- Keep routes thin; put reusable business logic in domain/server modules.
- Keep provider-specific behavior in provider adapters.
- Preserve money/ledger records and unknown usage/cost states; never fabricate refunds.
- Update Drizzle schema and SQL migrations together; never edit applied historical SQL.
- Local tests must use disposable databases, synthetic users and fake upstreams.
- Keep API keys, credentials and local `.env` files out of commits and logs.
- Use targeted tests, application/script typechecks and build checks for changes.
- Public CI must never receive private production deployment credentials.
- Do not deploy, publish packages, change permissions or contact paid providers unless explicitly authorized.

This public source snapshot has no private deployment history, raw artifacts or
production credentials. Production operation is managed separately.
