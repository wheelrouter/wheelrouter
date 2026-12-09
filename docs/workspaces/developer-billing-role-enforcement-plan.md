# Developer/Billing Workspace Role Enforcement Plan

**Decision status:** v1 least-privilege matrix approved by the user on 2026-09-26; named product, security, finance, migration, and rollback owners remain pending

**Implementation status:** implementation and local/isolated verification authorized; production migration, role assignment, deployment, and enablement remain unauthorized

**Safety rule:** central capability enforcement must land and be verified before either persisted role enum is expanded.

## Approved v1 outcome

- `developer` may read basic Workspace/member metadata, execute inference with an explicitly owned ordinary key, manage only that key, and read own-key usage plus a content-free Workspace aggregate.
- `billing` may read Workspace-scoped aggregate cost, ledger, invoice/receipt status, reconciliation metadata, and masked payment configuration status.
- Both roles are denied shared-key access, BYOK/provider settings, routing/Guardrails/Chat settings, Observability, invitations/member changes, Workspace settings, budget mutation, ownership transfer, Workspace deletion, and all real-funds/payment-method/Auto Top-Up actions.
- Unknown roles, missing capability entries, disabled rollout flags, stale membership, ambiguous Workspace lookup, and scope mismatches deny access.
- No endpoint may infer authorization from a client role, session-cached role, UI state, `api_key.user_id`, or account ownership alone. The persisted membership must be re-read at the operation boundary and locked for security-sensitive writes.

## Critical precondition: do not expand the enum first

Adding `developer` or `billing` to `WORKSPACE_ROLES` today would make them pass general membership checks before their narrower permissions exist. That would create concrete overgrants:

1. `createApiKeyForUser` in `src/lib/api-keys.server.ts` treats every non-owner/non-admin member tier alike. It blocks management keys and other-member attribution, but still permits an ordinary self-attributed Workspace key. A newly recognized `billing` membership would therefore accidentally gain key creation and inference authority.
2. `listApiKeysForUser`, `getApiKeyForUser`, and the key mutation helpers combine `apiKey.userId === actor` with general Workspace access. Enum expansion without capability checks could expose or mutate billing-user-created keys and makes the intended developer-own-key rule implicit rather than enforced.
3. `listOpenRouterWorkspaceMembersForUser`, `getOpenRouterWorkspaceForUser`, Chat settings reads, Workspace file access, and some Workspace Observability reads authorize any recognized membership. They must be reviewed individually instead of inheriting a generic “member” tier.
4. `buildBillingUsageVisibilityFilter` in `src/lib/usage.server.ts` grants shared usage only to owner/admin. Merely adding `billing` to the role set would not grant the proposed billing read; replacing the admin comparison with a broad member check would overgrant developers/viewers.
5. Billing/credits handlers in `src/lib/billing.server.ts` and `src/lib/credits.server.ts` are account-user scoped. Reusing the billing member's `userId` would read that person's wallet rather than the selected Workspace, while substituting the Workspace owner's user id would expose account-wide funds and receipts.
6. BYOK helpers in `src/lib/byok.server.ts`, settings in `src/lib/chat-runtime-settings.server.ts`, and Observability mutations in `src/lib/workspace-observability.ts` contain direct role/admin gates. Broad role-set edits or an `admin` alias would bypass the proposed denials.

Therefore the rollout order is: **capability policy -> enforcement conversions -> negative tests -> application contract expansion -> database constraint expansion -> assignment flag**.

## Phase 1 — Central capability policy (default deny)

Create a single server-owned policy module, proposed as `src/lib/workspace-capabilities.ts`, and make it the only source of role-to-capability decisions.

- Define a closed `WorkspaceCapability` union with separate operations rather than broad domains, including:
  - `workspace.profile.read`, `workspace.members.read`, `workspace.members.manage`, `workspace.settings.manage`, `workspace.delete`;
  - `keys.own.read`, `keys.own.create`, `keys.own.disable`, `keys.own.revoke`, `keys.shared.read`, `keys.shared.manage`, `keys.management.create`;
  - `inference.execute`, `usage.own.read`, `usage.workspace.aggregate.read`;
  - `billing.workspace.read`, `billing.settings.masked.read`, `billing.budgets.manage`, `billing.payment_methods.manage`, `billing.real_funds.manage`;
  - `byok.read`, `byok.manage`, `provider.settings.manage`, `chat.settings.manage`, `guardrails.manage`, `observability.read`, `observability.manage`, `invitations.manage`.
- Implement `hasWorkspaceCapability(role, capability)` as an exhaustive, immutable table. Unknown roles/capabilities and absent entries return false. Do not use a permissive default branch.
- Implement `resolveWorkspaceCapabilityForUser(userId, workspaceIdOrSlug, capability)` in `src/lib/workspaces.server.ts`. It must use `resolveWorkspaceRoleForUser`, preserve 404 indistinguishability for inaccessible Workspaces, and return the canonical Workspace id plus persisted role only when allowed.
- Add a transactional/locking form for writes, replacing direct role comparisons in races: `requireWorkspaceCapabilityForUser(executor, userId, workspaceId, capability, { lockMembership: true })` or an equivalent deep server helper.
- Keep `requireWorkspaceAdminForUser` temporarily as a compatibility wrapper over explicit capabilities; remove or narrow call sites incrementally. It must never be extended to include `developer` or `billing`.
- Convert `src/lib/workspace-role-decision.ts` from proposal-only evidence only after explicit approval and policy tests prove the selected matrix. Do not make the proposal parser itself a runtime authorization dependency.
- Add `WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED`, parsed strictly as a default-false server setting. A second default-false assignment flag may be used if read-path canarying must precede invitation/role assignment. Invalid values fail startup/readiness rather than enabling access.

**Gate:** exhaustive matrix tests cover every role/capability pair and assert unknown role/capability denial before `WORKSPACE_ROLES` changes.

## Phase 2 — Persisted role and Workspace resolution

Files/functions:

- `src/lib/workspaces.server.ts`
  - Expand `WORKSPACE_ROLES`, `WorkspaceRole`, `ASSIGNABLE_INVITE_ROLES`, `normalizeStoredRole`, `normalizeStoredAssignableRole`, and `normalizeInviteRole` only after Phase 1.
  - Change `listOpenRouterWorkspacesForUser`, `getAccessibleWorkspaceRowForUser`, `resolveWorkspaceRoleForUser`, `getMutableWorkspaceForUser`, member/invite list functions, and all member-role mutations to call explicit capabilities.
  - Preserve owner immutability, non-member 404 behavior, ambiguous-slug rejection, locked re-read during role change, active management-key downgrade blockers, and prevention of self-escalation.
  - Add role-change validation so only owner/admin can assign the new roles and no actor can promote itself through a stale membership row.
- `src/lib/workspaces.ts`: expand `WorkspaceAssignableRole` only when server enforcement and feature flags exist.
- `src/db/schema.ts`: update comments/types but keep the database authority in SQL checks.
- New expand-only migration, expected next slot `drizzle/0104_workspace_developer_billing_roles.sql` (renumber if another migration lands first): replace both checks so members accept `owner/admin/member/viewer/developer/billing` and invites accept `admin/member/viewer/developer/billing`. Do not rewrite existing rows or backfill roles.
- `scripts/apply-sql-migrations.mjs`: register the migration after 0103.

Migration compatibility order:

1. Deploy application code that understands the roles but keeps assignment disabled and capabilities default-denied.
2. Apply the expand-only constraints.
3. Verify old application rollback can safely encounter new rows; if it cannot, assignment must remain disabled until rollback-compatible parsing is deployed.
4. Enable assignment only for a non-production canary Workspace.

Database rollback must not simply restore the old check while new-role rows exist. Disable assignment first, inventory rows/invites, revoke unsafe sessions/keys, map roles only with owner approval, and preserve audit history.

## Phase 3 — API-key and inference enforcement

Primary file: `src/lib/api-keys.server.ts`.

- `createApiKeyForUser`: require `keys.own.create`; require `keys.management.create` for `canManageKeys`; require `keys.shared.manage` for another member's `creatorUserId`. A `billing` caller must be rejected before plaintext key generation/persistence and before audit side effects.
- Transaction branch in `createApiKeyForUser`: after locking Workspace/membership, re-evaluate the same capabilities. Do not compare raw role strings after the lock.
- `listApiKeysForUser` / `filterRowsByWorkspaceAccess`: return only developer-owned key metadata for `keys.own.read`; never expose key prefix/last-four for other members or management/shared keys. Billing gets no key list.
- `getApiKeyForUser`, `resolveApiKeyIdForUser`, and hash lookup helpers: distinguish own-key capability from shared-key capability without leaking target existence.
- `assertWorkspaceMutationAccess`, `revokeApiKeyForUser`, `setApiKeyDisabledForUser`, monthly cap/control updates, and management-key API paths: re-read locked membership, assert target `creatorUserId`/ownership, and require the operation-specific capability. Developer can disable/revoke only own ordinary keys; cannot change budgets or convert a key into management scope.
- `src/lib/api-key-management-api.server.ts`, `src/routes/api/keys.ts`, `src/routes/api/v1/keys*.ts`, and `src/routes/v1/keys*.ts`: map capability denial to stable 403 envelopes without revealing another key.
- Inference authentication (`src/lib/openai-compatible.ts` and gateway entry points): authorize the presented key's persisted Workspace/key scope; do not authorize a developer merely because the session has that role. Revoked/disabled keys and membership demotion must fail on the next request.

Required race tests: developer demotion/removal versus create, revoke, disable, and inference; management-bit escalation; other-member attribution; Workspace-switch confusion; personal-key versus Workspace-key scope; unknown persisted role.

## Phase 4 — Workspace billing read model and redaction

Do not bolt Workspace billing onto account-user functions. The current schema is account-centric: `credit_wallet`, `credit_ledger`, `billing_customer`, and `billing_credit_order` are keyed by `user_id`; only `usage_event` has immutable `workspace_id`. First define a read-only Workspace billing projection.

- `src/lib/usage.server.ts`
  - Replace the hard-coded owner/admin branch in `buildBillingUsageVisibilityFilter` with capability-derived predicates.
  - Developers: `usage_event.workspace_id = selectedWorkspaceId` **and** key/creator ownership for own detail, plus a separately shaped aggregate that omits model, provider, generation, prompt/completion, error, route-attempt, app/session/trace, and raw request identifiers.
  - Billing: selected Workspace aggregate only. Never widen to every Workspace administered by the account when a concrete Workspace was requested.
- `src/lib/credits.server.ts`
  - Add separate Workspace-scoped read functions rather than passing another user's id into `getBillingGuardrailsForUser`, `getBillingInvestigationForUser`, `listCreditLedgerPageForUser`, `getBillingSettingsObservabilityForUser`, or `getCreditSummaryForUser`.
  - Every query must begin with the selected canonical Workspace id and join immutable `usage_event.workspace_id`. Ledger rows lacking a provable Workspace link are omitted, not heuristically attributed.
  - Return aggregate amounts/status only. Omit `account_user_id`, API key names/ids unless explicitly approved, model/provider/generation details, descriptions, external ids, Stripe customer/session/payment-intent/charge/invoice ids, receipt URLs, payment-method ids, raw errors, and support remediation mutation links.
- `src/lib/billing.server.ts`
  - Keep checkout, payment-method setup, Auto Top-Up, off-session attempts, refunds/disputes, and settings mutation on `billing.real_funds.manage`/`billing.payment_methods.manage`; v1 policy denies both roles.
  - Add a masked Workspace payment-read projection only if ownership can be proven without exposing the owner's account. Allowed states should be coarse enums such as configured/not-configured/blocked and test/live environment; never return identifiers or client secrets.
- `src/routes/api/billing/**` and `src/routes/billing.tsx`
  - Require an explicit `workspace_id`, canonicalize it server-side, and use Workspace-specific response schemas for billing-role reads.
  - Hide or disable every mutation control for billing/developer, but treat UI gating as presentation only; server denial remains authoritative.
  - CSV/JSON/Markdown/ticket serializers must consume the redacted DTO rather than delete fields after serializing an account snapshot.

If Workspace ledger/receipt attribution cannot be proved from current columns, stop at usage aggregates and record a separate schema decision. Do not infer Workspace ownership from today's key or owner relationship.

## Phase 5 — Explicit denials for sensitive control planes

- `src/lib/byok.server.ts` and `src/lib/byok-api.server.ts`: replace `credentialManagementScope` and `readCredentialWorkspaceAccess` raw role checks with `byok.read/manage`. Both new roles deny list/get/create/update/revoke, including masked last-four, allowlists, routing status, and fallback order.
- `src/lib/chat-runtime-settings.server.ts`: use `chat.settings.manage` in `resolveWriteScope`; ensure response `can_write` derives from capability. Decide whether the read response itself reveals routing/tool/data-policy configuration; v1 should deny the new roles or return a separately approved coarse projection.
- Workspace settings/budgets/member/invite functions in `src/lib/workspaces.server.ts`: use the respective mutation capabilities; never reuse a broad admin/member-tier helper.
- Guardrails and provider/settings APIs (`src/lib/guardrails-api.server.ts`, Provider Channel/dashboard APIs, presets where Workspace-scoped): require explicit capabilities and deny both roles in v1.
- `src/lib/workspace-files.server.ts` and Chat history/export modules: audit generic membership checks. Unless separately approved, billing must not read files/history and developer access must not expose other members' content.
- `src/lib/workspace-observability.ts` and `src/lib/observability-destinations*.server.ts`: require `observability.read` for destination/history/audit reads and `observability.manage` for create/update/enable/delete. Both roles deny in v1. This closes the current general-membership list path before enum expansion.

## Phase 6 — Invitation, UI, CLI, and OpenAPI contracts

- Dashboard: update `readWorkspaceAssignableRole`, invitation and role-change selects, role labels/hints, and member rendering in `src/routes/dashboard.tsx`; add localized strings in `src/lib/i18n.tsx`. Unknown client values must continue falling to the least-privileged value, while the server rejects malformed assignment.
- Server functions: update `src/lib/workspaces.ts` request types only after assignment is flag-gated.
- CLI: update `MEMBER_ROLES`, response parsing, frozen `role_counts`, and tests in `src/lib/gateway-cli-workspace-members.ts`; audit chat-settings CLI assumptions that `can_write === owner/admin`.
- OpenAPI: update member and invitation enums and descriptions in `src/lib/openapi-contract.server.ts`, generated artifacts, API reference copy, and `scripts/check-workspace-members-openapi-contract.ts`. Document capability behavior, not “member-tier” shorthand.
- Invitation acceptance in `src/lib/workspaces.server.ts`: revalidate that the invited role remains enabled at acceptance time; a role disabled after email delivery must fail closed without consuming or silently downgrading the invite.
- UI sections and navigation must be capability-shaped. If the proposal is approved, billing sees only the selected read-only billing page; developer sees own keys/allowed usage. BYOK, Provider settings, member management, Observability, budgets, and payment actions must not be rendered for either role.

## Phase 7 — Negative-first verification

Unit/contract coverage must include:

- exhaustive policy matrix for owner/admin/member/viewer/developer/billing plus unknown/missing values;
- billing cannot create any API key, invoke inference, list key metadata, or revoke/disable another key;
- developer can create/use/revoke one own ordinary key but cannot set `can_manage_keys`, attribute another creator, read shared keys, mutate caps, or retain access after demotion/removal;
- both roles denied BYOK, Provider/routing, settings, Guardrails, Observability, invitations, members, budgets, Workspace delete, Auto Top-Up, checkout, saved-card, off-session charge, refund, and payment-method mutation;
- billing responses are pinned to one Workspace and exclude all sensitive fields named above across JSON, CSV, Markdown, CLI, support, and audit projections;
- cross-Workspace ids/slugs/keys/ledger rows return 404 or stable denial without existence leakage;
- stale session/client role and concurrent role change cannot win against the persisted locked role;
- disabled feature/assignment flags and old app/new database combinations remain fail-closed;
- invitation creation, resend, acceptance, expiry, cancellation, and role update obey the new enum and flags;
- OpenAPI/generated SDK contract and Dashboard/CLI role counts remain deterministic.

Run focused Vitest and contract scripts first. Do not use test count growth as acceptance; each test must prove a proposed matrix cell, redaction invariant, isolation boundary, or race.

## Phase 8 — Isolated PostgreSQL validation

Before starting containers, check disk capacity and existing isolated PostgreSQL availability. Do not delete user data or resize storage.

1. Apply all migrations through the proposed role migration to a fresh isolated database; confirm 0103 remains present and this migration is additive.
2. Replay migration from the current pre-role schema with existing owner/admin/member/viewer rows and pending invites; verify no row rewrite.
3. Assert database rejection of unknown roles and owner in invite rows.
4. Exercise two Workspaces with identical-looking users/keys and prove cross-Workspace isolation for role resolution, own keys, usage aggregates, billing projections, invites, BYOK, settings, and Observability.
5. Run concurrent demotion/removal versus key create/use/revoke and billing read transactions; verify the locked persisted role wins.
6. Verify developer removal is blocked or reconciled when active owned keys exist according to the chosen lifecycle, then confirm revoked keys cannot authenticate.
7. Verify rollback rehearsal: assignment disabled, new-role rows inventoried, approved reversible mapping applied if required, and old constraints restored only after no incompatible rows remain.

This is isolated database evidence only. It must not be reported as migration of the running application or production database.

## Phase 9 — Feature flag, canary, observability, and rollback

- Keep role recognition/assignment default-off in production. Separate flags for policy recognition, assignment, developer inference, and billing read may be warranted; all must fail closed when absent or malformed.
- Emit metadata-only authorization events: timestamp, environment, Workspace id or irreversible hash, actor id/hash, persisted role, capability id, allow/deny, policy version, and stable reason code. Never emit keys, secrets, payloads, URLs, headers, payment identifiers, model/generation content, or raw errors.
- Canary in a non-production Workspace with synthetic members and no real funds/provider credentials. Monitor denial/allow counts, cross-scope attempts, stale-role conflicts, and serializer redaction failures.
- Production enablement requires named product/security/finance/migration/rollback owners, migration backup/restore evidence, approved canary results, and a time-bounded change window.
- Rollback order: disable assignment and role-specific capability flags; revoke affected sessions/keys where needed; preserve audit/history; stop new-role invites; inventory active rows/workflows; apply an approved reversible role mapping; only then consider restoring old database constraints/application code.

## Required implementation sequence and stop conditions

1. Central capability module and exhaustive tests.
2. Convert sensitive server enforcement points while roles are still unassignable.
3. Add Workspace-scoped, redacted billing/usage projections; stop if attribution is not provable.
4. Add UI/CLI/OpenAPI contracts behind default-off assignment.
5. Add the expand-only migration and isolated PostgreSQL evidence.
6. Canary, then separately authorize production migration and enablement.

Stop and request a new decision if implementation would require shared-key visibility, BYOK use, detailed model/generation billing rows, account-wide wallet access, budget mutation, payment-method/real-funds actions, or a destructive role downgrade. None of those are included in the proposed v1 matrix.
