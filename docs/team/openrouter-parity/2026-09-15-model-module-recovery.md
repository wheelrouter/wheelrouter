# Models development module recovery — 2026-09-15

The supplied screenshot and development log show a rejected dynamic import for
`models.tsx?t=1789474101306&tsr-split=component`. The same client URL failed at
21:51:10, 21:51:27, 21:51:37 and 21:51:43. Its timestamp corresponds to a
20:08:21 model-pricing edit and HMR update. No contemporaneous server transform
or optimized-dependency failure was present in those log entries. This supports
a stale client import failure as a hypothesis, but does not establish the
original network failure's cause.

The exact split-module URL and all 18 direct imports returned HTTP 200 with
JavaScript content during diagnosis. A fresh Chrome navigation to
`/models?locale=en`, after completing Google login, rendered 609 account-merged
models. Typing DeepSeek returned 24 results with working model links and pin
controls, establishing client hydration and filtering rather than SSR alone.
The old error page was not used to claim that every historical HMR cause is fixed.

During concurrent Fusion editing a missing CSS dependency separately broke
server imports, including login. All dependencies were created and the route
stylesheet moved to an explicit `?url` head link. The login route immediately
returned HTTP 200 without a restart, followed by a successful Google callback.
Agents were instructed to create dependencies before connecting route imports.
No cache purge, storage reset, account mutation or speculative automatic-reload
workaround was introduced.
