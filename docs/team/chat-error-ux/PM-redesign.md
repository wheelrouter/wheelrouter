# Chat Error UX — Consumer-First Redesign Spec

**Status:** Draft for Tech Lead review
**Author:** PM
**Date:** 2026-06-24
**Branch:** `onboarding-wizard`
**Related source:** `src/routes/chat.tsx` lines 818–958 (failure panel), `src/lib/i18n.tsx` lines ~1946–2161 (en) and ~6477–6688 (zh)

---

## 1. Problem Statement

When a chat request fails, the page today renders an operator/support-grade diagnostic dump in place of the conversation. A user who entered an invalid OpenAI API key sees, stacked vertically and all visible at once:

- A "Recovery check / 恢复检查" header with raw backend status text
- Two `<dl>` grids exposing raw fields: `provider_runtime_repair`, `upstream_auth_failed`, `network_error`, endpoint paths, support receipt status
- Five to seven action buttons including "Copy recovery packet", "Review provider env", "API reference"
- A "Support evidence / 支持证据" status block
- A "Request progress / 请求进度" lifecycle timeline

The root cause in the screenshot was a single upstream 401 (invalid API key). The user needed one sentence and one button. They got a debug dump. **This redesign addresses only the presentation layer. All data capture (support-evidence, recovery packet, request lifecycle, provider runtime repair) continues to run silently in the background.**

---

## 2. Design Principles

1. **Consumer-first, one glance.** The default failure view answers: *what went wrong* and *what do I do next* — in plain language, in one short paragraph, with one button.
2. **No raw codes in the default view.** Fields like `upstream_auth_failed`, `network_error`, `provider_runtime_repair.status`, endpoint URLs, and support receipt IDs are never shown by default to a consumer.
3. **Error-in-context, not full-page takeover.** The failure message lives as a bubble/card inside the conversation thread — just above the composer, like a system message — not as a panel that pushes the composer off-screen.
4. **Progressive disclosure.** Operator/support detail is available behind a single "Details / 详情" toggle. Operator-only fields (raw env diagnostics, recovery packet export) are only surfaced in an operator/support UI context, not in the consumer chat view at all.
5. **Data parity.** The backend contracts for `failure-recovery`, `provider-runtime-repair`, `support-evidence`, and `request-lifecycle` are unchanged. The redesign is CSS/JSX only.

---

## 3. Current Structure to Redesign (source reference)

```
chat.tsx:818–958  <section className="chat-failure-recovery">
  chat.tsx:824–833   Header: AlertTriangle + failureRecoveryTitle + failureTitle(kind) + primary action
  chat.tsx:834        <p>{failureBody(kind)}</p>
  chat.tsx:836–888   <div className="chat-provider-runtime-repair">   ← OPERATOR DIAGNOSTIC
    chat.tsx:845       repair message
    chat.tsx:847–881   <dl> provider / status / blocker_code / configured  ← RAW FIELDS
    chat.tsx:882–887   repair CTA href/label
  chat.tsx:889–923   <dl data-chat-failure-diagnostics>                 ← OPERATOR DIAGNOSTIC
    HTTP status / error code / model / provider / support receipt / endpoint
  chat.tsx:924–956   <div className="chat-failure-recovery-next">
    Retry button / next_actions links / refresh provider / copy recovery packet
  chat.tsx:957–958  </section>
```

Everything in the `chat-provider-runtime-repair` div (lines 836–888) and the `data-chat-failure-diagnostics` dl (lines 889–923) is operator/support detail. It must move behind the disclosure toggle or be operator-context-only. The copy-recovery-packet button (line ~940–946) is operator-only and must be removed from the consumer view entirely.

---

## 4. Error Taxonomy → Consumer Message

Each row maps `recovery_kind` (the backend enum) to what the consumer sees.

### 4.1 Invalid / Expired Provider Key (`upstream_auth_failed` / `provider_not_configured`)

| Field | Value |
|---|---|
| **Icon / tone** | 🔑 Lock — calm, not alarming |
| **English title** | Your provider key isn't working |
| **English body** | The AI model couldn't be reached because the provider key is invalid or expired. Fix the key in Settings and try again. |
| **Chinese title** | 服务商密钥无效 |
| **Chinese body** | AI 模型无法连接，因为服务商密钥无效或已过期。请在设置中修复密钥后重试。 |
| **Primary action** | Fix provider key → /settings/providers (button, filled) |
| **Secondary action** | Retry (text button, disabled until key is fixed) |
| **When to show** | `recovery_kind` is `provider_not_configured` OR `provider_runtime_repair.status` is `auth_failed` / `upstream_auth_failed` |

### 4.2 Provider / Network Error (`upstream_unreachable` / `network_error`)

| Field | Value |
|---|---|
| **Icon / tone** | 🌐 Cloud-off — informational |
| **English title** | Couldn't reach the AI provider |
| **English body** | There was a network problem connecting to the AI provider. This is usually temporary — wait a moment and retry. |
| **Chinese title** | 无法连接到 AI 服务商 |
| **Chinese body** | 连接 AI 服务商时出现网络问题，这通常是暂时性的，请稍候后重试。 |
| **Primary action** | Retry (button, filled) |
| **Secondary action** | Check provider status → external status URL (text link) |
| **When to show** | `recovery_kind` is `upstream_unreachable` OR HTTP layer returned network_error |

### 4.3 Rate Limited (`rate_limited`)

| Field | Value |
|---|---|
| **Icon / tone** | ⏱ Clock — calm |
| **English title** | Too many requests |
| **English body** | You've hit the request limit. Wait a moment, then try again. |
| **Chinese title** | 请求过于频繁 |
| **Chinese body** | 已达到请求速率限制，请稍候后重试。 |
| **Primary action** | Retry (button, filled) |
| **Secondary action** | none (or "View limits" → billing/key settings for power users) |
| **When to show** | `recovery_kind` is `rate_limited` |

### 4.4 Insufficient Credits (`billing` / budget guardrail)

| Field | Value |
|---|---|
| **Icon / tone** | 💳 Card — neutral |
| **English title** | Out of credits |
| **English body** | Your account doesn't have enough credits for this request. Add credits to continue. |
| **Chinese title** | 余额不足 |
| **Chinese body** | 账户余额不足，无法完成本次请求，请充值后继续。 |
| **Primary action** | Add credits → /billing (button, filled) |
| **Secondary action** | none |
| **When to show** | `recovery_kind` is `rate_limited` AND blocker context indicates budget, OR `failureAction.openBilling` is the primary next action |

### 4.5 Model Unavailable (`model_scope` / model-level error)

| Field | Value |
|---|---|
| **Icon / tone** | 🤖 Bot-off — neutral |
| **English title** | This model isn't available |
| **English body** | Your key doesn't have access to this model, or the model is temporarily unavailable. Try a different model or update your key. |
| **Chinese title** | 该模型不可用 |
| **Chinese body** | 您的密钥无法访问此模型，或该模型暂时不可用。请尝试其他模型或更新密钥。 |
| **Primary action** | Change model (opens model picker, button, filled) |
| **Secondary action** | Fix key scope → /settings/keys (text link) |
| **When to show** | `recovery_kind` is `model_scope` |

### 4.6 Unknown / Generic (`unknown`)

| Field | Value |
|---|---|
| **Icon / tone** | ⚠ Warning — calm |
| **English title** | Something went wrong |
| **English body** | The request didn't complete. Try again — if this keeps happening, contact support. |
| **Chinese title** | 出现了一些问题 |
| **Chinese body** | 请求未能完成，请重试。如果问题持续出现，请联系支持团队。 |
| **Primary action** | Retry (button, filled) |
| **Secondary action** | Contact support (text link) |
| **When to show** | Fallback for all unrecognized `recovery_kind` values |

---

## 5. Component Layout — New Consumer Error Bubble

The failure state renders **inside the message thread**, as a system-message card, not as a separate panel outside the scroll container.

```
┌──────────────────────────────────────────────────────────┐
│  [icon]  Title (1 line, e.g. "Your provider key isn't   │
│          working")                                        │
│                                                           │
│          Body (1–2 sentences, plain language)             │
│                                                           │
│  [Primary CTA button]   [Secondary text link]            │
│                                                           │
│  ▸ Details / 详情   (collapsed by default)               │
└──────────────────────────────────────────────────────────┘
```

- Card background: neutral surface, left border in error/warning color (no full red background)
- Width: matches message bubble width, does NOT span full viewport
- Composer stays on-screen below the thread; the error card scrolls with history
- On mobile: icon + title stacked above body; buttons full-width

### 5.1 "Details / 详情" Disclosure Panel (collapsed by default)

When expanded, the consumer sees a small read-only summary — enough to self-diagnose or share with support:

| Visible to consumer (expanded) | Visible to operator only |
|---|---|
| Error type (human label, not raw enum) | Raw `recovery_kind` enum value |
| Model name | `provider_runtime_repair` full dl grid |
| Provider name (e.g. "OpenAI") | `upstream_auth_failed` / blocker_code raw string |
| HTTP status code (e.g. "401") | Support receipt action_log_id |
| Timestamp | Endpoint path (`/v1/chat/completions`) |
| | "Copy recovery packet" button |
| | `data-chat-failure-diagnostics` full dl |
| | Support evidence / export links |

The "Details" expansion is a `<details>/<summary>` or equivalent collapsible. It must not auto-open on render.

---

## 6. What Moves Where

| Current element (chat.tsx line) | New location |
|---|---|
| `chat-failure-recovery` section header + title + body (824–834) | Consumer bubble — always visible |
| Retry button (924–930) | Consumer bubble — primary CTA |
| `failurePrimaryAction` next-step link (931–938) | Consumer bubble — secondary link |
| `chat-provider-runtime-repair` dl grid (836–888) | Behind "Details" toggle (consumer-expandable) |
| `data-chat-failure-diagnostics` dl (889–923) | Behind "Details" toggle (consumer-expandable, partial) — raw fields (endpoint, blocker code, support receipt ID) are operator-only |
| "Refresh provider" button (939–945) | Behind "Details" toggle |
| "Copy recovery packet" button (946–953) | Removed from consumer view; keep in operator/support context only |
| `chat-support-evidence` section (960–985) | Silent / operator-only; do not render in consumer chat view |
| `chat.requestLifecycle` timeline | Not shown on failure in consumer view; keep for operator |

---

## 7. i18n Changes Required

New consumer-copy keys to add (English + zh-CN). The existing `chat.failureTitle.*` / `chat.failureBody.*` keys carry operator-grade copy (e.g. "Copy the recovery packet and retry in Playground so support can compare...") and must be supplemented or replaced with consumer-friendly equivalents per Section 4 above.

Recommended approach: add parallel `chat.consumerFailureTitle.*` / `chat.consumerFailureBody.*` key families so existing operator tooling (Playground, support export) can keep the current strings. Frontend picks the consumer keys in the chat view.

No i18n keys for raw field labels (`failureCode`, `failureEndpoint`, `failureSupport`, `providerRuntimeRepairBlocker`, etc.) should be rendered in the consumer default view.

---

## 8. Acceptance Criteria (frontend + QA gate)

These must all pass before the redesign ships:

**AC-1 — Default view is short**
The default failure state renders ≤1 headline + ≤2 sentences of body copy. No raw enum strings (e.g. `upstream_auth_failed`, `network_error`, `provider_not_configured`) are visible without expanding Details.

**AC-2 — One primary action**
Exactly one filled/primary button is visible in the default view. The "Retry" button or context-appropriate CTA (e.g. "Fix provider key") is that button. No more than one additional secondary text link.

**AC-3 — No raw field labels in default view**
The following strings must NOT appear in the DOM without the Details panel being open: `upstream_auth_failed`, `network_error`, `/v1/chat/completions`, `action_log_id`, `support_export_href`, `blocker_code`, `OPENAI_API_KEY`, `运行时修复路径`, `支持证据`, `复制恢复包`, `HTTP 网络`.

**AC-4 — Details panel starts collapsed**
On fresh render of any failure state, the Details disclosure is closed. A user must explicitly click/tap to expand it.

**AC-5 — Composer stays on-screen**
The chat composer input is visible without scrolling after a failure renders on a 1280×800 viewport (desktop baseline). The error card is within the message scroll container, not a full-page overlay.

**AC-6 — Support-evidence capture is silent**
`chat-support-evidence` (chat.tsx:960–985) continues to run and capture data. It must not render any visible element in the consumer chat view. QA: inspect the DOM for `chat-support-evidence`; it may exist hidden but must not be visible.

**AC-7 — Recovery packet is still capturable**
The `copyFailureRecovery()` dispatch (chat.tsx:740–744) still works. The "Copy recovery packet" button is accessible in an operator/support context (e.g. a separate operator sidebar or devtools panel), just not in the consumer bubble. QA: confirm the button exists in DOM with `aria-hidden` or inside an operator-only container.

**AC-8 — All error taxonomy variants tested**
QA smoke tests each `recovery_kind`: `provider_not_configured` / `upstream_auth_failed`, `upstream_unreachable` / `network_error`, `rate_limited`, `model_scope`, `unknown`. Each must show the correct consumer title and CTA.

**AC-9 — Chinese locale parity**
All consumer-visible strings have zh-CN equivalents. No English fallback strings appear in zh-CN locale during a failure.

**AC-10 — No regression on success path**
First-response-proof, usage-ledger, and live request-lifecycle panels continue to function. Only the failure panel layout changes.

---

## 9. Open Questions for Tech Lead

**Q1 (most important): Where does the operator/support detail live if not in consumer chat?**
Option A: Keep the full `chat-provider-runtime-repair` + `data-chat-failure-diagnostics` markup in the DOM, but hidden (`display:none` / `aria-hidden`) and only revealed via the Details toggle or a separate operator panel.
Option B: Conditionally render the operator sections only when an `isOperator` / `isSupport` role flag is present from auth context.
Option C: Move operator-detail rendering entirely to a separate route/panel (e.g. `/operator/chat-debug`).
Recommendation from PM: Option A is lowest risk (zero backend change, preserves existing data-attr selectors used by support automation), but Tech Lead must confirm that support automation scraping the DOM still works with the new collapsed layout.

**Q2: Should "Copy recovery packet" be surfaced in consumer Details, or removed entirely from the chat route?**
The current i18n key `chat.copyFailureRecovery` implies it's consumer-facing. PM recommendation: remove from consumer chat view, surface only in an operator/support export workflow. Needs Tech Lead sign-off.

**Q3: Does the `chat-support-evidence` section (chat.tsx:960–985) need to render any visible element to trigger its capture logic, or is the capture backend-driven?**
If capture is triggered purely by the API response (backend), the section can be `display:none` safely. If capture is triggered by a DOM render side-effect or a `useEffect` in the component, hiding it may break silent capture. Tech Lead to confirm.

**Q4: Is `retry_available` (chat.tsx:1058) safe to display a Retry button without first resolving the provider key issue?**
For `upstream_auth_failed`, retrying without fixing the key will just fail again. Should the Retry button be disabled or replaced with "Fix key first" when `recovery_kind` indicates an auth failure? PM leans toward disabling Retry and making "Fix provider key" the only CTA in that state.

**Q5: Request lifecycle panel — show on failure at all?**
The current panel shows `chat.requestLifecycleStatus.blocked` on failure. PM recommends hiding it entirely in the consumer view on failure (it's a progress indicator, not an error explainer). Tech Lead to confirm no operator contract depends on it being visible in the failure state.

---

## 10. Out of Scope for This Iteration

- Redesign of the success / first-response-proof panel
- Redesign of the usage-ledger panel
- Changes to the backend `failure-recovery`, `support-evidence`, or `request-lifecycle` contracts
- Onboarding or empty-state flows
- Mobile-specific layout beyond the notes in Section 5
