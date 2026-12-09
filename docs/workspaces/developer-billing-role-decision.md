# Developer and Billing Workspace Roles — Proposed v1 Decision

**Status:** v1 least-privilege matrix approved by the user on 2026-09-26 for implementation and local/isolated verification; named operational owners and production rollout approval remain pending
**Production effect:** None. This proposal does not add roles, alter authorization, migrate data, grant access, authorize deployment, or authorize production rollout.

## Decision

The approved implementation target adds separate `developer` and `billing` Workspace roles under the v1 least-privilege matrix below. They are **NOT yet production-enabled**: implementation must follow the fail-closed rollout order below, and production role assignment remains unauthorized until the migration, canary, and operator gates pass.

The proposed first release is fail-closed and least-privileged: neither new role is an alias for `admin`; every capability is explicitly allow-listed, and missing or unknown capabilities remain denied.

## Current source-backed behavior

Sources: `src/lib/workspaces.server.ts`, `src/lib/workspaces.ts`, `src/lib/api-keys.server.ts`, `src/lib/byok.server.ts`, `src/lib/chat-runtime-settings.server.ts`, `src/lib/workspace-observability.ts`, `src/lib/billing.server.ts`, `src/lib/credits-api.server.ts`, `src/db/schema.ts`, and `drizzle/0097_workspace_viewer_roles.sql`.

| Current role | Effective behavior |
| --- | --- |
| `owner` | Implicit from `workspace.user_id`; cannot be demoted or removed. Has admin mutation authority and is the only role permitted to delete a Workspace. |
| `admin` | Can change Workspace settings and budgets, invite/remove members, change assignable roles, view/cancel pending invites, create management keys, manage shared BYOK credentials, write Chat runtime settings, and manage Observability destinations. Demotion/removal is blocked while active management keys would make the transition unsafe. |
| `member` | Read-only for Workspace settings, budgets, membership, Chat settings, BYOK administration, Observability administration, and member/invite management. May create an ordinary Workspace API key attributed only to self, but cannot create a management key or attribute a key to another member. |
| `viewer` | Intentionally has the same current read-only authority as `member`, including the same ordinary self-attributed key boundary. Unknown role values fail closed rather than becoming members. |

Account billing endpoints are currently session- or management-key-scoped to the account user; they do not implement a Workspace `billing` role. A new role therefore requires explicit Workspace-scoped queries and response filtering, not an `admin` alias.

## Proposed least-privilege matrix

`Read` means bounded, Workspace-scoped metadata only. Content, secrets, raw prompts/responses, payment instruments, and Provider credentials remain excluded unless separately decided and approved.

| Capability | `developer` v1 | `billing` v1 |
| --- | --- | --- |
| View Workspace profile and member names/roles | Read | Read |
| View callable models, non-content activity, and own key metadata | Read | Deny |
| Create/use ordinary API keys | Own keys only; no management-key bit or other-member attribution | Deny |
| Disable/revoke ordinary API keys | Own keys only | Deny |
| Read or manage shared API keys | Deny | Deny |
| Read or manage BYOK credentials | Deny; no secret, last-four, or routing access | Deny |
| Read usage and cost | Own-key usage plus Workspace aggregate usage without prompt/response content | Workspace aggregate cost, ledger, invoice/receipt status, and reconciliation metadata |
| View billing configuration/payment-method status | Deny beyond a coarse “funded/blocked” inference status | Read-only, masked status; no customer/payment-method identifiers |
| Change budgets, Auto Top-Up, payment methods, or real-funds actions | Deny | Deny |
| Change routing, Guardrails, Chat settings, Observability, or data policy | Deny | Deny |
| Invite/remove members or change roles | Deny | Deny |
| Delete Workspace or transfer ownership | Deny | Deny |

## Proposed v1 boundaries

The following choices were approved for v1 on 2026-09-26. Any later widening requires a new explicit decision, implementation review, and rollout approval.

1. **Shared keys:** denied. Neither role may reveal shared secrets or list, create, rotate, disable, revoke, or otherwise mutate shared keys.
2. **BYOK:** denied. Neither role may read credential metadata, use or select BYOK routing, or change model/user/key allowlists. BYOK remains owner/admin-only.
3. **Billing visibility:** `billing` receives Workspace-scoped, masked, read-only aggregate cost, ledger, invoice/receipt status, reconciliation, and billing-configuration status. Account-wide balances, customer/payment-method identifiers, secrets, inference content, and cross-Workspace data are denied.
4. **Budgets:** mutation is denied. Soft alerts, hard Workspace caps, per-key limits, and Auto Top-Up settings remain owner/admin-only.
5. **Real funds:** denied. Neither role may top up, refund, initiate charges, enable Auto Top-Up, or save/remove payment methods.
6. **Member management:** denied. Invitations, removals, and role assignment remain owner/admin-only.

The `developer` role is limited to ordinary own-key creation/use/revocation, callable-model access, inference, and metadata-only own-key usage plus Workspace aggregate usage. It receives no prompt/response content, shared-key access, BYOK access, billing mutation, member management, or administrative authority.

## Fail-closed rollout gates

1. **Approve the proposed matrix:** this document records the recommended product boundary. Product, security, and finance owners must explicitly approve it; implementation ownership and migration/rollback operators must still be assigned before rollout.
2. **Centralize authorization:** add one typed capability policy; do not scatter role-name comparisons or map either role to `admin`. Unknown roles and missing capability entries deny access.
3. **Expand contracts safely:** update application types, invite/UI/OpenAPI enums, and database constraints with an expand-only migration. Existing rows keep their roles; no automatic promotion or backfill.
4. **Enforce server scope:** authorize from persisted membership on every request. Add Workspace predicates to billing/usage queries and redact secrets, payment identifiers, payloads, URLs, headers, model/generation content, and raw errors.
5. **Test negative paths first:** cover every matrix cell, cross-Workspace isolation, stale-session and concurrent demotion, self-escalation, management-key creation, shared-key/BYOK access, budget/funds mutation, invitation, and unknown-role rejection. Run isolated PostgreSQL replay before any production migration.
6. **Observe before widening:** deploy behind a default-off feature flag, emit metadata-only authorization decisions, and canary with non-production accounts. Enabling role assignment requires explicit operator approval.
7. **Migration gate:** require backup/restore evidence, migration dry run, schema compatibility checks, rollback owner, and a verified application rollback that tolerates the expanded enum. A database rollback must not strand assigned users.
8. **Rollback:** disable assignment and capability flags first; preserve membership/audit history; downgrade only through an approved, reversible mapping after confirming no active keys or financial workflows depend on the role.

## Decision record

- [x] Approve `developer` v1 matrix: own-key/inference and metadata-only usage rights only (user approval, 2026-09-26).
- [x] Approve `billing` v1 matrix: Workspace-scoped, masked, read-only billing visibility only (user approval, 2026-09-26).
- [x] Resolve shared keys, BYOK, budget mutation, real-funds actions, and member management as denied in v1 (user approval, 2026-09-26).
- [ ] Name product, security, finance, migration, and rollback owners.
- [x] Authorize implementation and local/isolated verification separately from production rollout (user approval, 2026-09-26).

Approval of this proposal would not itself authorize implementation, database migration, feature enablement, deployment, or production rollout. Until all separate gates are approved and verified, production authorization remains exactly as it is today.
