# Managed usage receipt recovery

Date: 2026-09-21. Status: implemented and locally verified; production
scheduler remains disabled by default.

Managed text and image requests persist a pending `usage_event` before native
dispatch and retain the native instance, environment, origin, user, key, and
WheelRouter request identifiers. After native returns its correlation header,
WheelRouter stores that identifier and performs a bounded receipt poll.

The bounded poll now has one shared completion path. If the native usage row is
delayed, absent, malformed, or temporarily unavailable, the associated token
reservation is moved to `pending_reconciliation` even when the first lookup
throws. The durable managed-recovery job later polls that already-dispatched
request. It does not replay inference, create a second native debit, or invent a
zero-cost receipt.

Receipt settlement remains idempotent: reconciliation locks the usage row,
accepts the exact native receipt tuple only, settles the token hold in the same
transaction, and treats an identical finalized receipt as complete. A changed
receipt remains an error instead of rewriting financial evidence.

Local verification covers a receipt that appears on a later immediate poll, a
receipt that remains pending through the bounded poll, and a failed first
lookup that still persists recovery state. No real provider request, paid call,
production scheduler, deployment, or commit was performed.

## Lost native response headers

`POST /api/internal/managed-native-binding` is the narrow operator path for a
request whose native correlation response header was lost. It is independently
disabled by default and requires a dedicated Bearer secret when enabled. The
operator must provide the WheelRouter generation/request tuple, managed
instance/environment, native user/key ownership tuple, and exact native request
id. Before writing the binding, WheelRouter asks native for that exact
request/user/key tuple and requires exactly one valid receipt.

The write is serialized with a PostgreSQL transaction advisory lock, rechecks
the immutable local ownership tuple under row lock, rejects reuse by another
generation, and treats an identical prior binding as idempotent. It then calls
the existing receipt reconciler. It never searches by time or model, never
replays inference, and never writes a synthetic zero-cost receipt. Responses
contain only state names and omit all supplied identifiers.
