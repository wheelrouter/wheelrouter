# TypeScript SDK release checklist

This checklist is a release-planning contract for `@wheelrouter/sdk`. It does
not authorize a release. **Publishing requires explicit user authorization in
the current task immediately before any registry-changing command is run.** A
completed checklist, passing automation, or prior approval for another release
is not authorization to publish.

## Current release boundary

- The package is currently `private: true` and version `0.0.0`.
- **The current private `0.0.0` package is not publishable.** Do not remove the
  private flag or choose a release version without an approved release plan.
- Local builds and package archives are offline evidence only. They do not
  prove npm publication, production readiness, or Provider compatibility.

## 1. Approve the release contents

- [ ] Obtain explicit user authorization for this exact package, version,
  registry, and release channel. Stop if the authorization is absent or
  ambiguous.
- [ ] Select a non-placeholder semantic version and record why its major,
  minor, or patch level is appropriate.
- [ ] Update the changelog with user-visible changes, fixes, and known limits.
- [ ] Add migration notes for every breaking or behavior-changing update, or
  state explicitly that no migration is required.
- [ ] Confirm the generated OpenAPI operation and type sources are current and
  that handwritten compatibility surfaces have not been weakened.

## 2. Verify the source and package offline

- [ ] Start from the intended clean Git revision. Review all tracked and
  untracked changes; do not package unrelated local work.
- [ ] Run the focused SDK tests, contract checks, clean package build, and
  project plus scripts TypeScript checks. All must pass without ignored
  failures.
- [ ] Create and inspect only an offline/dry-run tarball before publication.
  Use the repository's local package archive check; do not contact or upload to
  a registry during this step.
- [ ] Persist the reviewed tarball and its reviewed-artifact JSON together in
  an empty caller-owned output directory. Require exclusive `0600` regular
  files, no overwrite, cleanup of partial output, and record both file SHA-256
  values plus the plan digest. The artifact-file digest is an external receipt
  and must not be inserted into the artifact itself.
- [ ] Confirm the archive contains the README, runtime ESM, source maps,
  declarations, and declaration maps expected by package exports.
- [ ] Confirm the archive contains **no secrets, credentials, `.env` files,
  source files, tests, fixtures, repository configuration, or build caches**.
- [ ] Require the publish guard to validate the archive member list against an
  exact allowlist: package metadata and README plus the declared `dist/`
  runtime, declarations, and maps only. Reject `.env` or other secret-shaped
  files, `src/`, tests, undeclared files, and every absolute or path-traversal
  member in both dry-run and publish modes before any npm command.
- [ ] Reject an archive whose manifest does not declare the exact supported
  `files` allowlist (`dist` and `README.md`), even when the archive happens to
  contain built output. A checksum match does not override this content gate.
- [ ] Install or import the unpacked archive in an isolated temporary directory
  with network access disabled and confirm the documented root export works.

## 3. Verify npm identity and ownership

These checks may require registry access and therefore belong only to an
explicitly authorized release session. Never print tokens or authentication
responses into logs or artifacts.

- [ ] Verify the intended npm registry and exact package name; reject lookalike
  registries, scopes, and package names.
- [ ] Verify the authenticated npm identity and that it has approved ownership
  or publish permission for the package scope.
- [ ] Verify npm authentication uses the approved short-lived or CI credential,
  with required two-factor authentication (2FA) and provenance enabled.
- [ ] Verify the package ownership, maintainers, access level, provenance
  issuer, and release tag match the approved release plan.
- [ ] Ensure credentials are supplied by the approved secret store and are not
  written to source, package contents, shell history, logs, or generated files.

## 4. Authorized publication gate

- [ ] Run `pnpm sdk:typescript:publish:guard -- --dry-run --tarball <path>
  --release-plan <plan.json> --reviewed-artifact <artifact.json>
  --reviewed-worktree <clean-worktree>` to produce an offline, non-authorizing
  reviewed binding. Legacy raw package/version/digest/registry/tag arguments
  are rejected so they cannot conflict with the reviewed evidence.
  Dry-run must not contact npm and does not authorize a later publish.
- [ ] Publish only the already reviewed tarball whose SHA-256 digest was
  approved. The publish guard must not rebuild or substitute the artifact.
- [ ] Reconfirm explicit user authorization immediately before the publishing
  command. If anything changed after approval, stop and request approval again.
- [ ] For that one authorized operation only, invoke the guard with `--publish`
  and `--authorize-sdk-publish`, plus the same reviewed tarball, release plan,
  reviewed artifact, and clean reviewed worktree. Package/version, registry,
  dist-tag, tarball digest, and archive summary must come from that bound
  evidence rather than additional command-line values. This acknowledgement is
  a fail-closed safety gate; it does not replace explicit authorization in the
  current task.
- [ ] The guarded npm invocation must pin the reviewed tarball and include the
  exact registry and tag plus `--access public`, `--provenance`, and
  `--ignore-scripts`. Stop rather than publishing a private or `0.0.0` archive.
- [ ] Treat `typescript_sdk_publish_tarball_contents_rejected` as a fixed,
  non-secret blocker. Do not print rejected member names or archive contents;
  inspect and rebuild the package offline instead.
- [ ] Reinspect the final dry-run tarball and its checksum; publish exactly that
  reviewed artifact and no locally rebuilt substitute.
- [ ] Record only non-secret evidence: package name, version, dist-tag,
  provenance result, artifact checksum, and registry response identifier.
- [ ] Verify installation and import from the registry without exercising real
  Provider traffic, production credentials, payments, or destructive API-key
  operations.

## 5. Rollback and deprecation plan

- [ ] Before publishing, name the release owner and document the response for a
  broken package: stop promotion, mark the affected version deprecated with a
  safe replacement message, and publish a corrected new version.
- [ ] Do not overwrite or silently reuse a published version. Treat unpublish
  as an exceptional registry-policy decision requiring separate explicit user
  authorization.
- [ ] Define the support and deprecation window, consumer notification path,
  compatibility test, and criteria for removing a deprecated surface.
- [ ] Preserve the reviewed tarball checksum, changelog, migration notes, and
  non-secret provenance evidence for audit and rollback investigation.

## Remaining external prerequisites

Real publication remains blocked until an explicitly authorized release
session verifies registry ownership or package-scope publish permission, the
approved 2FA policy, and trusted provenance configuration. Neither the offline
guard, its tests, nor a successful dry-run proves those external controls.
