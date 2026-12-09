# WheelRouter

An OpenRouter-style AI gateway built with TanStack Start, React, Better Auth,
Drizzle and PostgreSQL. Website: https://wheelrouter.com.

## Features

- OpenAI-compatible model discovery and chat APIs, including JSON/SSE responses.
- Provider adapters, routing policies, retries and optional fallback.
- Better Auth identity/session flows and gateway API-key management.
- Usage and cost accounting, credits/ledger foundations and billing integrations.
- Public model/provider catalog, dashboard and English/Simplified Chinese UI.
- Optional Cloudflare Workers deployment through Hyperdrive to PostgreSQL.

These are source capabilities, not a promise that every provider, payment or
OAuth flow is configured in a fresh install. Upstream accounts, mail, OAuth and
billing each require your own configuration and acceptance tests.

## Local development

Use Node.js 24, pnpm matching `packageManager` in `package.json`, and Docker.

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
# Set local-only auth/encryption secrets and a local PostgreSQL URL.
docker compose up -d postgres
# Docker binds PostgreSQL only to 127.0.0.1:55479.
# Set DATABASE_URL to postgresql://postgres:password@127.0.0.1:55479/wheelrouter.
MIGRATION_DATABASE_URL="$DATABASE_URL" node scripts/apply-sql-migrations.mjs
pnpm dev
```

The migration command reads environment variables; export your local
`DATABASE_URL` first or run it with the included dotenv CLI. Never use the
example password or fixture credentials for public deployment. Never run
production migrations using a local demo command without reviewing the SQL.
Public registration is disabled in the example configuration; explicitly
review the invitation/identity settings before enabling it.

## Verification

```sh
pnpm test
pnpm typecheck:all
pnpm build
pnpm build:cloudflare
```

Some historical internal source-contract/acceptance scripts refer to private
operator documents or raw artifacts which are intentionally not distributed.
They are not production certification and may require your own fixtures.
The public CI configuration documents the checks exercised on this snapshot.
PostgreSQL integration tests require explicitly configured disposable databases;
paid inference, OAuth consent and billing tests are not performed by default.

## Deployment

`wrangler.jsonc` is a template, not the production configuration. Set your own
canonical origin, account, Hyperdrive ID, database, secrets and routes. The
all-zero Hyperdrive ID must be replaced before deployment. No production
Secrets or automatic production CD are included in this repository.

## Repository scope

This is a reviewed source-only snapshot published separately from private
production Git history. It intentionally excludes local `.env` files, backups,
raw `.artifacts`, unreviewed design materials and historical operational logs.
The existing private deployment repository is not transferred or overwritten.
Old API-key prefixes and migration table names are preserved protocol identifiers.

## License

WheelRouter-owned code is provided under the [MIT License](LICENSE). Dependencies,
fonts and third-party material retain their own licenses and notices. See
[third-party notices](THIRD_PARTY_NOTICES.md). Optional Sub2API is a separate
LGPL-licensed upstream service, not re-licensed as MIT by this project.
