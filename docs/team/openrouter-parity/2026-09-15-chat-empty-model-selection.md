# Chat empty model selection

## Reference evidence and intended states

The parent agent inspected the user’s OpenRouter selected-model reference and confirmed that the last selected model can be removed. The selected-model strip remains above the existing conversation; clearing selection does not delete the room or its messages. Adding a model restores a callable selection. Normal sending requires a selected, available model.

The implementation must preserve an explicit `modelIds: []` through local storage, account sync, and server readback. A missing, non-array, or invalid-only value must not become a valid empty selection. Existing authentication, workspace ownership, monotonic sync, and deletion tombstones remain in force.

## Verification

54 focused tests passed across client/server persistence, dispatch, and model toolbar; full TypeScript check passed. The parent agent owns route wiring and browser verification.

## Duplicate-model reference correction

A subsequent live reference inspection by the parent confirmed that the fourth quick action duplicates the selected model, rather than copying its ID. Each duplicate needs independent selection identity, remove/hide/color/reasoning actions, response columns, and request history. Canonical model IDs remain unchanged in upstream requests. Optional modelInstances and message modelInstanceId extend the existing room contract; legacy arrays and messages continue to work. The existing JSON storage column can carry a versioned selection object without a database migration. Maximum selection remains four instances.


## Duplicate implementation verification

- Client/server room tests cover explicit empty arrays, rejection of malformed selections, duplicate IDs and canonical-ID mismatches, instance persistence, independent removal, and preserved message history.
- Duplicate fan-out tests verify two distinct pending/reply identities, identical canonical upstream model IDs, separate instance histories/reasoning settings, and targeted retry.
- Toolbar tests verify Duplicate invokes the owner action and is disabled at the four-instance cap. Free-model recovery atomically replaces the entire selection, including duplicates.
- Picker pins receive an account/workspace-scoped storage key from the route.
- 61 focused tests passed across rooms (client/server), selection, reasoning and toolbar. Existing completion/scope regression run with rooms/selection/reasoning: 41 tests passed. Full project TypeScript check passed; `git diff --check` clean. The parent owns final browser parity and integrated build.
- Parameters remain the existing shared panel; color, response visibility and reasoning toggles use instance identity. No paid requests, credentials, schema migrations, or production state changes were used for verification.


## Review follow-up

The comparison-column grouping is now instance-aware with one selected model, preventing a hidden/removed sibling’s history and pending indicator from appearing under the remaining model. Zero selection preserves history. Failure recovery persists `model_instance_id` for HTTP and streaming/network failures; global Retry restores that same instance rather than substituting the original canonical-model selection. Three grouping regressions and a persisted duplicate-retry regression pass (26 affected tests including existing dispatch/completion/scope coverage).
