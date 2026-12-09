# Chat reference and implementation

Inspected authenticated OpenRouter Chat in Chrome on 2026-09-14, including view
selector and Room settings. No messages sent or reference data changed.

- Global product header above Chat. Sidebar has Chat title/collapse, New chat,
  room search, count/Select, month-grouped history and bottom workspace selector.
- Chat toolbar: Add Model (Command-J), selected models, List/Side by side,
  retention and room settings. Room settings includes exports, duplication and
  room/model clearing plus message display preferences.
- Empty stage: centered 2-by-2 cards, Flagship models, Best roleplay models,
  Best coding models, Recently used. Provider badges sit at bottom right.
- Horizontal prompt cards sit immediately above the bottom composer; composer
  has a single rounded border, text area, attachment/tools/context/files,
  microphone and purple circular upward send arrow. Disclaimer below.
- Preserve real models, room scope, auth and completion/stop/retry behavior.
  Do not copy reference conversations, invent usage or enable absent services.

Implemented the shared site header, independently scrolling month-grouped room
sidebar, working collapse/restore, selection with batch deletion, and a scoped
workspace selector. The main canvas now has the reference's four card labels,
provider badges, horizontal prompt strip and single-border bottom composer.
Command-J opens model selection; Escape dismisses it. Category cards open a
filtered catalog rather than silently assigning the first model. Recently used
is derived from actual room messages. List renders each message once; Side by
side retains the existing per-model comparison renderer. Both retain retry.

Verified in authenticated Chrome: default English and Chinese views, prompt
insertion/focus, sidebar collapse, coding category model picker, Escape, and
List/Side by side selection. No messages or paid requests were sent. HTTP /chat
returns 200 after using a URL stylesheet import for the new route CSS. TypeScript,
production build, room-controls/streaming contracts and 23 room/model/scope tests
passed. A batch-delete regression verifies that deleting multiple rooms does not
resurrect an earlier selected room. A StrictMode regression covers successful
server hydration: the room state updater now stays pure instead of scheduling
an active-room update during React's replay. This fixed the observed maximum
update depth loop; a fresh authenticated page and sidebar interactions no longer
trigger it. Verified the 390-by-844 narrow viewport with the sidebar collapsed,
all four category cards and the bottom composer visible. Scoped grid minimum
widths and toolbar direction prevent old responsive styles from overflowing.

Remaining differences: product branding/global navigation stays AI Gateway;
badges use provider initials rather than copied logos. Catalog availability and
conversation history remain this account's real data. Roleplay currently filters
text-capable models, not OpenRouter's proprietary ranking. The settings button
opens existing generation parameters; the complete OpenRouter Room settings,
retention dialog, context/file-library tools and voice/file attachments are not
implemented by this pass. Existing attachment/voice affordances stay disabled.
Local preview still uses its pre-existing controlled provider fixture, so this
visual verification does not establish live upstream model access.
