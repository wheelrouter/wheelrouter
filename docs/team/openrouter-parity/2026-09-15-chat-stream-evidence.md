# Local Chat stream evidence — 2026-09-15

## Behavior

Chat now retains a small diagnostic record when a streaming response fails.
It is attached to the existing failure recovery packet, stored under the existing
account/workspace-scoped local storage key, displayed within the existing
collapsed Details section, and included by the existing user-initiated Copy
recovery packet action. No additional request or automatic retry is introduced.

The reader records only these fields:

| Field | Meaning |
| --- | --- |
| `received_bytes` | Byte length delivered by the browser Response body reader |
| `data_event_count` | Nonempty data-containing SSE blocks consumed by the reader, including terminal and malformed data blocks |
| `parsed_json_count` | Successfully parsed JSON data frames; excludes DONE and malformed JSON |
| `done_received` | Whether the reader observed `[DONE]` |
| `content_type` | Allowlisted media type, `other`, or `null` when absent; parameters are discarded |
| `content_encoding` | Allowlisted encoding, `other`, or `null` when absent |
| `transport_error` | Fixed `read_failed`, `aborted`, or `null` |

The surrounding recovery packet's existing `response_id` links the evidence to
the canonical gateway generation. Missing identity is not invented. Byte counts
refer to bytes exposed by fetch, which may already be decompressed; an encoding
header does not prove that compressed bytes reached the parser.

No prompt, output, stream body, exception message, URL, auth header, or arbitrary
header map is added to this diagnostic record. Unknown media types and encodings
are reduced to `other`, never copied verbatim. The automatic support-evidence
upload explicitly removes `stream_diagnostics` before serialization; its
existing fields remain unchanged. New stream details are available only through
the local recovery/UI/explicit clipboard path.

## Failure semantics

The reader catches failures only at `reader.read()`, preserves the counters and
already observed generation/content/usage, and returns a failed diagnostic
state. Validation still rejects the response, even if DONE was observed before
the transport failed. The existing request lifecycle handles it as:

- `network_error`, HTTP diagnostic status 0, blocked lifecycle for read failure;
- `request_cancelled`, status 499, cancelled lifecycle for AbortError;
- `incomplete_stream_response`, status 502, for normal EOF without DONE,
  including an SSE response with no body.

Native read-error messages are replaced with fixed diagnostic messages, so URLs
or credentials embedded in an exception do not reach the recovery packet,
history message, or support upload. No missing usage value is replaced with
zero. Backend settlement, reservations, balances, cancellation propagation, and
retry policy are unchanged.

## Verification

The initial reader evidence tests failed in all five cases: absent metadata and
unhandled native read exceptions. After implementation, reader, hook lifecycle,
and component tests (5 files, 36 tests) verify byte/event counts, DONE, malformed data, safe header
categories, truncated streams, missing bodies, read failure, abort, error after
DONE, generation correlation, local restoration, lack of automatic diagnostic
upload, and lack of automatic retries. Existing CR/LF/CRLF framing tests remain
in the same focused suite.

```sh
npm test -- src/lib/chat/chat-stream-evidence.test.ts src/lib/chat/use-chat-stream-evidence.test.tsx src/components/chat/StreamDiagnostics.test.tsx src/lib/chat/chat-stream-framing.test.ts src/lib/chat/use-chat-completion.test.ts
```

Application typecheck passed. Streaming response and request lifecycle contracts
passed (20/20 and 14/14). The failure recovery contract initially exposed an
existing quote-sensitive import expectation. During integration, the coordinating
agent corrected it to accept either quote style and verified 23/23 passed.
No live browser or external inference was performed in this slice;
the presentation is covered by a component test inside a closed Details element.

This makes the next recurrence more diagnosable; it does not establish the cause
of the historical intermittent failure. It neither captures raw failed payloads
nor measures the provider-to-gateway transport boundary.
