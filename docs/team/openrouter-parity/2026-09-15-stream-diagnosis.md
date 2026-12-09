# Chat stream diagnosis — 2026-09-15

## Result and limits

Fixed a reproducible Chat reader framing defect: a complete SSE response using
CR line endings was rejected as `incomplete_stream_response`. The browser
reader now recognizes CR in addition to LF and CRLF, matching the line-ending
forms already handled by the gateway streaming usage reader. Missing `[DONE]`
still produces an error; this change does not turn interrupted streams into
successful generations or change their accounting.

This does **not** establish the cause of the earlier intermittent free-model
failure. The retained body capture is the successful attempt, not the failing
attempt. No evidence establishes an environment, balance, or provider fault.

## Feedback loop and experiments

Command:

```sh
npm test -- src/lib/chat/chat-stream-framing.test.ts src/lib/chat/use-chat-completion.test.ts
```

The test passes bytes through the actual `readChatCompletionStream` and
`validateChatCompletionStream` functions used by Chat. Fixtures have assistant
content, valid usage, and terminal evidence; controls deliberately omit terminal
evidence. No networking, credentials, database, or external charges are needed.

Before the fix, the existing 10 tests passed. The new framing matrix produced
the exact error for CR streams while its LF, CRLF, empty, and truncated controls
passed their expected assertions. The minimized differing input was the line
ending; generation content, usage, and `[DONE]` were identical.

Ranked hypotheses were sent to the coordinating agent before further probes:

1. CR line/event boundaries are not recognized. Changing only CR to LF should
   restore success.
2. Byte partitioning affects text decoding or terminal-buffer processing.
   Delivering the CR response in one chunk should restore success.
3. Terminal/usage content is invalid. Identical LF terminal/usage content should
   fail too.

The additional single-chunk CR test still failed with the exact error, leaving
two failing tests out of six. LF and CRLF already passed, including multi-byte
Unicode split one byte at a time. This confirmed hypothesis 1 for this fixture
and falsified hypotheses 2 and 3. The Chat reader now normalizes line endings
while retaining whether the previous decoded chunk ended in CR, so a following
LF cannot be mistaken for an empty line. This also preserves mixed line endings
without regex backtracking incorrectly splitting one CRLF into two newlines.
No adapter, billing, Stripe, or preview configuration was changed.

## Verification

- Focused regression: 2 test files, 25 tests passed after the fix. Eight legal
  pairs of LF/CRLF/CR line endings dispatch content before EOF even when each
  byte arrives separately. The ninth raw pair, CR followed by LF, is one CRLF
  line ending; a dedicated open-stream test confirms it does not dispatch until
  the following empty line. Empty and
  truncated responses retain `incomplete_stream_response`; canonical upstream
  errors and tool-call handling remain covered by the existing reader tests.
- Replayed `preview.local/free-stream-probe-body.bin` through the actual reader
  with one byte per chunk: 51,345 bytes, 130 JSON chunks, `[DONE]`, and successful
  validation. A temporary local test performed the replay and was removed;
  neither capture contents nor credentials were copied into tracked fixtures.
- `git diff --check` passed. No debug logging remains. Full release checks were
  not run for this isolated parser change.

## Remaining historical diagnosis

To identify the historical intermittent failure, the next recurrence needs a
sanitized failed-response capture or equivalent boundary evidence: received byte
count, response content type/encoding, parsed event count, presence of terminal
evidence, upstream error status/code, and correlated generation identity. A
successful retry alone cannot distinguish a truncated upstream response from an
encoding, transport, or parser failure. No new external inference was attempted
in this diagnosis, and automatic inference retries were not added.

A framing matrix at the browser-facing parser boundary would have prevented the
CR defect. The new regression covers that boundary directly; a broader parser
replacement is unnecessary for this fix.
