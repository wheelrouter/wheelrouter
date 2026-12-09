# OpenRouter Chat tools reference model
Date: 2026-09-19

Evidence: the user's authenticated OpenRouter `/chat` screenshots. The images
show the composer add-content menu and the server-tools panel. Hidden behavior
and server execution are not inferred from the screenshots.

## Reference hierarchy

1. The composer keeps a quiet bottom toolbar: add content, server tools, voice,
   and send.
2. Add content opens a compact menu above the composer with Attach files,
   Generate image, and Create Artifact.
3. Server tools opens a taller panel above the toolbar. Its header contains a
   documentation link and Configure; rows contain an icon, title, description,
   state control, and optional detail affordance.
4. The visible reference rows are Web Search, Web Fetch, Image Generation,
   Datetime, Fusion, Advisor, Subagent, and Shell.
5. Add-content and server-tools panels are mutually exclusive, dismiss on
   outside click or Escape, and preserve the existing composer layout.

## WheelRouter capability mapping

- `Configure` opens the existing inference-parameter controls.
- `Fusion` links to WheelRouter's existing `/fusion` workspace.
- File attachment, image generation, artifacts, web tools, advisor, subagent,
  and shell remain visibly unavailable until Chat has a complete server
  execution and persistence contract. Their controls are disabled rather than
  presenting false success states.
- No fake enabled-tool count is shown.
