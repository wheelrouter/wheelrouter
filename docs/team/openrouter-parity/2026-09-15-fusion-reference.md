# Fusion reference reconstruction — 2026-09-15

## Before implementation: live reference

Safari https://openrouter.ai/fusion, native window1132×768, signed out. Screenshot `/tmp/agw-fusion-reference-desktop.jpg` and AX inspected before changes. Global56px header is separate from Fusion context sidebar. Sidebar is ~220px: Fusion title + independent collapse, New fusion, Search runs, 0 runs, No runs yet. Collapse produces46px rail with toggle/new controls and recenters the main content; `/tmp/agw-fusion-reference-collapsed.jpg`.

Main area has centered28px Model Fusion + small blue beta badge and one-line subtitle. A~630px unified composer contains Quality/Budget/Fast/Custom pills, Models row with removable chips + Add Model, Synthesizer row, separator, large prompt textarea and bottom toolbar/send. No cost dashboard above prompt. Quality initially selects3 latest aliases; Custom clears candidates while keeping synthesizer. Budget changes candidates but leaves synthesizer. Add Model opens searchable centered modal with model list and detail preview; Escape restores selector trigger (`/tmp/agw-fusion-reference-picker.jpg`). More menu exposes reasoning effort + temperature; web search, attachment and prompt refinement controls are present. Blank prompt disables send. No request was sent.

Independent states: sidebar expanded/rail; run search; selected run/new draft; preset; candidate IDs; synthesizer; picker open/search/selection; prompt; running/completed/failed; cost details. Global navigation is not part of run sidebar. Main and history scroll independently. Mobile behavior will be checked when Safari is next available; it is not yet an observed claim.

## Target mapping and intentional differences

Keep AI Gateway branding, current server-authenticated Fusion orchestration, measured billing evidence and failure recovery. Only supported text-output catalog models are offered; catalog selection is not proof of account access. Run history is actual page-memory results only, reset by user/workspace identity, never fabricated or stored across accounts. Cost estimates, preflight, recovery and older routing documentation remain accessible in collapsed details. Composer toolbar exposes actual cost/details and documentation; unsupported web search, attachments or refinement will not be simulated. Synthesizer is independent of candidates; both menus validate against the supported text-output catalog. No paid API/browser run is authorized by UI validation.

## Implemented behavior and checks

The independent sidebar collapses to rail on desktop, to a context bar on mobile, with searchable real in-memory run history. The unified composer retains preset selection, removable candidate chips, searchable accessible model dialog, independent Synthesizer selection, prompt and send. Custom clears candidates while preserving synthesizer, and switching presets no longer changes the synthesizer. The local candidate and synthesizer menus currently contain17 text-output gateway catalog models; they do not claim parity with the full official/account-callable catalog.

Cost/preflight/recovery and developer material remain in details; estimates are still visible in the composer toolbar. Backend request body and orchestration, billing evidence, candidate/judge failure recovery and sanitized handoff functions remain unchanged. Historical result snapshots restore without replay, and editing run configuration starts a draft so old measured results cannot be attributed to a new selection. User/workspace scope changes remount page state; an unmounted run cannot dispatch the subsequent judge or repopulate another scope's history. No localStorage history is written.

Verification:4 Vitest files /19 tests passed, Fusion product contract and Fusion OpenAPI contract passed. New tests cover independent synthesizer (not required among candidates), Custom/preset preservation, non-text exclusion, mocked candidate+judge results, history restore without replay, workspace clearing and user draft clearing. These tests use local mocks, not real billed calls. Existing orchestration and cost-evidence tests remain green. Typecheck has no Fusion errors; one concurrently edited Cost Simulator test had a temporary typing error handed to its owner.

### Viewport correction

An earlier claim of localhost85% zoom was inferred from CSS-width versus screenshot-pixel ratios, rather than directly read from settings. It is not reliable historical evidence. The attempted CSS enlargement to compensate was reverted. Final Safari Settings → Websites → Page Zoom explicitly showed localhost100%, openrouter.ai100%, and default100%; View → Actual Size was disabled. Native screenshots can have capture scaling, so their CSS/pixel ratio alone must not be called browser zoom. Final comparison uses the same Safari window and explicitly verified website settings. The official390 screenshot showed top context navigation (not a left rail), which informed the mobile layout correction.

Workspace request correction: the selected workspace is forwarded to every candidate and judge call as an encoded `workspace_id` query parameter. Absence preserves the existing default request URL; an explicit empty/invalid value is forwarded for backend rejection, never silently changed to default. Tests verify all4 mocked requests use the non-default workspace, and empty/slash-containing invalid scope cannot fall back. This is routing context only; server authorization/billing checks remain authoritative.


## Final browser evidence

Native files are JPEG1132×768. Mobile images include Safari's390×844 CSS viewport with responsive preview scaling shown by the UI; website zoom was explicitly verified100% for both localhost and OpenRouter. Final local screenshots:

- `/tmp/agw-fusion-final-100-desktop-en.jpg`
- `/tmp/agw-fusion-final-100-desktop-zh.jpg`
- `/tmp/agw-fusion-final-100-mobile-en.jpg`
- `/tmp/agw-fusion-final-100-mobile-zh.jpg`

Verified default sidebar / collapsed rail / mobile context bar and expanded overlay, blank-send disabled, Custom removing candidates while preserving synthesizer, searchable picker focus/search/exact selection, selected model added without changing synthesizer, cost/recovery expansion, mobile shared navigation open/Escape-close with restored focus. No whole-page horizontal overflow or unreachable send control was observed at390. No real Fusion inference was sent; completed-history and scope behavior use explicit test mocks.

Root supplied a compact single-row mobile header only for the three tools; Fusion follows its56px height and900px breakpoint. Intentional remaining differences: actual17-model local text catalog instead of601 official choices; simplified picker without official global filters/detail metrics; in-memory history instead of server persistence; real cost/docs toolbar instead of unsupported web search/attachment/refinement controls. This is not a claim that all official features or model access have been implemented.

Safari was released to the homepage agent after final capture, responsive mode exited and settings closed. Developer menu remains temporarily1 per root's handoff instruction; original value0 was communicated to that agent for final restoration. No Chrome, commit, push or deployment operation was performed in this slice.
