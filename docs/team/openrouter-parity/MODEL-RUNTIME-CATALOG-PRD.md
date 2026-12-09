# PRD: Extensible Runtime Model Catalog

- Date: 2026-07-16
- Status: Implementation in progress; product review required
- Owner: Product + AI Gateway lead
- Related: `MODEL-RUNTIME-CATALOG-HLD.md`, `MODEL-RUNTIME-CATALOG-LLD.md`,
  `MODEL-RUNTIME-CATALOG-TEST-PLAN.md`

## 1. Problem and outcome

AI Gateway has 18 verified static models, while OpenRouter exposes a much larger
user-specific catalog. Copying hundreds of model rows into source would make the
count look competitive without proving that those models are callable. The
product needs an extensible catalog that adds models only when an authenticated
user has a scoped upstream credential and the upstream reports those models as
available to that credential.

The first vertical slice adds OpenRouter as a BYOK-only runtime catalog source.
It must support more than 300 eligible rows without changing the trustworthy
18-model static fallback, inventing provider counts, or exposing a platform
OpenRouter key.

## 2. Users and roles

| Role              | Need                                                          | Permission boundary                                            |
| ----------------- | ------------------------------------------------------------- | -------------------------------------------------------------- |
| Anonymous visitor | Inspect the stable public gateway catalog                     | Static catalog only; no credential lookup or upstream request  |
| Account user      | Discover models available through their OpenRouter BYOK key   | Own account credentials only                                   |
| Workspace member  | Use models allowed by the workspace credential policy         | Active workspace membership and credential policy              |
| API-key caller    | List and invoke only models permitted by the gateway key      | API-key account/workspace scope and `allowedModels` both apply |
| Operator          | Diagnose provider readiness without reading plaintext secrets | Status and safe metadata only                                  |

Plaintext upstream keys are encrypted at rest and may only cross the server-side
catalog/adapter boundary. They must not appear in list responses, logs, docs, or
client state.

## 2.1 Capability vocabulary

Every count and UI claim must use one of these terms:

- **Discovered**: present in a public source snapshot; not a callability claim.
- **Eligible**: returned by the current user's `/models/user` result and local
  policy intersection; still not proof that inference succeeded.
- **Live verified**: a real provider request succeeded and produced attributable
  usage evidence at a recorded time.

Model counts must identify the source, filters, and observation time. The
deterministic 305-row fixture proves scale handling only.

## 3. User journey

1. A signed-in user stores an OpenRouter credential in Dashboard BYOK settings.
2. The user creates or selects a gateway API key scoped to the intended account
   or workspace.
3. `GET /v1/models` authenticates that gateway key and asks each enabled runtime
   catalog source for scoped models.
4. The OpenRouter source calls `GET /api/v1/models/user` with the user's
   OpenRouter key, validates rows, applies local allow-lists, and unions them
   with the 18 static models.
5. The user sends the exact returned model ID to `/v1/chat/completions`.
6. Routing selects only a matching OpenRouter BYOK credential; there is no
   shared/platform fallback. Usage is retained, but the local credits wallet is
   not debited for guaranteed external-BYOK inference.
7. If catalog retrieval fails, the remote rows disappear and the stable static
   catalog remains usable.

## 4. Acceptance criteria (Given / When / Then)

| ID    | Given                                                                        | When                                   | Then                                                                                            |
| ----- | ---------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| AC-01 | No authenticated context or no scoped OpenRouter credential                  | Models are listed                      | Exactly the static catalog is returned and no OpenRouter network call occurs                    |
| AC-02 | A scoped credential whose `/models/user` result has 300+ eligible rows       | Models are listed                      | All unique eligible rows are returned as callable runtime models with exact IDs                 |
| AC-03 | Multiple credentials with different `allowedModels`                          | Catalogs are combined                  | The union includes only rows allowed by each credential and local static IDs win collisions     |
| AC-04 | A runtime model has expired, lacks text input/output, or has invalid pricing | The response is mapped                 | The row is rejected rather than advertised as callable                                          |
| AC-05 | A runtime model ID is selected                                               | Chat is dispatched                     | The exact ID and scoped OpenRouter BYOK key reach `/chat/completions`                           |
| AC-06 | `OPENROUTER_API_KEY` exists but no user BYOK key is selected                 | Chat is dispatched                     | Request fails closed with `openrouter_byok_required`; platform key is not used                  |
| AC-07 | A request is guaranteed OpenRouter external BYOK                             | Preauthorization runs                  | Local current-cost wallet/spend gates do not block; request usage/cost facts are still recorded |
| AC-08 | OpenRouter catalog is unavailable or malformed                               | Models are listed                      | Remote source fails closed, secrets are not exposed, and static models remain                   |
| AC-09 | An OpenRouter runtime ID is checked in readiness UI                          | A recovery link is built               | The exact model ID is preserved in the Playground link                                          |
| AC-10 | Anonymous discovery                                                          | Public endpoints are called repeatedly | No user-specific OpenRouter catalog is fetched or cached                                        |
| AC-11 | Public discovery snapshot and verified local inventory                        | A user opens `/models`                  | One exact-ID union is shown with honest available/discovery-only status; routing truth is unchanged |
| AC-12 | A user or old link opens `/models/reference`                                  | The route resolves                      | It redirects to canonical `/models` without maintaining a second catalog UI                     |

## 5. Success measures

- A deterministic fixture with at least 305 eligible rows passes list and exact
  dispatch tests.
- Zero requests to OpenRouter are made without authenticated scoped BYOK.
- Static fallback remains 18 until the verified static inventory changes.
- A real-key smoke, when authorized, records the returned eligible count and a
  successful receipt without persisting the secret.
- Catalog latency is bounded by an 8-second source timeout and a five-minute
  credential-scoped cache.

## 6. Non-goals and honest claims

- This slice does not claim that 300+ models were called individually.
- It does not provide an AI Gateway-funded OpenRouter platform key.
- It does not copy OpenRouter's private implementation or claim its routing,
  provider-selection, transforms, or billing semantics are fully reproduced.
- It does not broaden embeddings, image, audio, or video routing; initial
  eligibility requires text input and text output.
- It does not turn the public 344-row discovery snapshot into callable routing
  truth. Public display and authenticated callable catalogs are united on one
  page but remain separate concepts and APIs.

## 7. Product review gate (DR1)

Reviewers must confirm the role matrix, BYOK-only commercial boundary, exact
acceptance criteria, and non-goals before treating requirements as locked.
Until that review is recorded, status remains `Implementation in progress`.

## 8. Public reference baseline

- OpenRouter model list and filters:
  <https://openrouter.ai/docs/api/api-reference/models/get-models>
- User-policy model list:
  <https://openrouter.ai/docs/api/api-reference/models/list-models-user>
- BYOK routing behavior:
  <https://openrouter.ai/docs/guides/overview/auth/byok>
- Usage accounting:
  <https://openrouter.ai/docs/cookbook/administration/usage-accounting>

These references define public interface/behavior comparisons only; no private
implementation is copied.
