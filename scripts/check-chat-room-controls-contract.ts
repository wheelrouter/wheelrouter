import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const checkedAt = new Date().toISOString();
const jsonArtifactPath =
  ".artifacts/automation/openrouter-chat-room-controls-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-room-controls-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-room-controls-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  chatSidebar: readFileSync("src/components/chat/ChatSidebar.tsx", "utf8"),
  roomSettingsMenu: readFileSync(
    "src/components/chat/RoomSettingsMenu.tsx",
    "utf8",
  ),
  sessionHistoryControl: readFileSync(
    "src/components/chat/SessionHistoryControl.tsx",
    "utf8",
  ),
  displayPreferencesDialog: readFileSync(
    "src/components/chat/DisplayPreferencesDialog.tsx",
    "utf8",
  ),
  displayPreferences: readFileSync(
    "src/lib/chat/display-preferences.ts",
    "utf8",
  ),
  roomImportReviewDialog: readFileSync(
    "src/components/chat/RoomImportReviewDialog.tsx",
    "utf8",
  ),
  roomPortability: readFileSync(
    "src/lib/chat/room-portability.ts",
    "utf8",
  ),
  roomMarkdown: readFileSync(
    "src/lib/chat/room-markdown.ts",
    "utf8",
  ),
  chatReferenceStyles: readFileSync(
    "src/components/chat/chat-reference.css",
    "utf8",
  ),
  chatSidebarFocus: readFileSync(
    "src/components/chat/use-chat-sidebar-focus.ts",
    "utf8",
  ),
  useChatRooms: readFileSync("src/lib/chat/use-chat-rooms.ts", "utf8"),
  chatRoomsRoute: readFileSync("src/routes/api/chat/rooms.ts", "utf8"),
  chatRoomsServer: readFileSync("src/lib/chat-rooms.server.ts", "utf8"),
  chatHistoryExportServer: readFileSync(
    "src/lib/chat-history-export.server.ts",
    "utf8",
  ),
  chatHistoryExportRoute: readFileSync(
    "src/routes/api/chat/rooms/export.ts",
    "utf8",
  ),
  chatRoomRetention: readFileSync(
    "src/lib/chat-room-retention.server.ts",
    "utf8",
  ),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  openapiContract: readFileSync("src/lib/openapi-contract.server.ts", "utf8"),
  openapiCheck: readFileSync("scripts/check-openapi-contract.ts", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
  smoke: readFileSync("scripts/smoke/chat-rooms-sync.ts", "utf8"),
  styles: readFileSync("src/styles.css", "utf8"),
};

const assertions: Array<Assertion> = [];

record("chat_history_saving_is_an_explicit_session_control",
  includesAll(source.chatRoute, [
    "<SessionHistoryControl",
    "historySavingEnabled",
    '"chat.sessionHistoryExistingUnchanged"',
  ]) && includesAll(source.sessionHistoryControl, [
    'role="switch"',
    "aria-checked={enabled}",
    'aria-live="polite"',
    'data-chat-session-history="control"',
    'data-chat-session-history="delete"',
    'role="alertdialog"',
  ]) && includesAll(source.useChatRooms, [
    "historySavingEnabled = true",
    't("chat.roomSyncSessionOnly")',
    "if (!historySavingEnabled)",
    "deleteAllSavedRooms",
    "JSON.stringify({ all: true })",
  ]) && includesAll(source.i18n, [
    '"chat.sessionHistoryTitle": "Save chat history"',
    '"chat.sessionHistoryDisabled": "Session only"',
    '"chat.sessionHistoryTitle": "保存聊天记录"',
    '"chat.sessionHistoryDisabled": "仅本次会话"',
    '"chat.sessionHistoryDelete": "删除已保存历史"',
  ]),
  pick(source.chatRoute, "<SessionHistoryControl"));

record("signed_in_users_can_export_all_accessible_chat_history",
  includesAll(source.chatRoute, [
    "signedIn={Boolean(userId)}",
    '"chat.sessionHistoryExport"',
  ]) && includesAll(source.sessionHistoryControl, [
    'fetch("/api/chat/rooms/export"',
    'credentials: "same-origin"',
    'data-chat-session-history="export"',
    'aria-live="polite"',
  ]) && includesAll(source.chatHistoryExportServer, [
    "exportChatHistoryForCurrentAccount",
    "includes_api_keys: false",
    "includes_authorization_headers: false",
    "includes_deleted_rooms: false",
  ]) && includesAll(source.chatHistoryExportRoute, [
    "private, no-store",
    "content-disposition",
  ]),
  pick(source.chatHistoryExportRoute, "content-disposition"));

record("chat_history_retention_is_explicit_scoped_and_scrubbed",
  includesAll(source.chatRoomRetention, [
    "CHAT_ROOM_RETENTION_DAYS",
    "status: 'disabled'",
    "reason: 'not_configured'",
    "scopeFilter(scope)",
    "messagesJson: '[]'",
    "modelIds: '[]'",
    "title: ''",
  ]),
  pick(source.chatRoomRetention, "createChatRoomRetentionScrubPatch"));

record("chat_route_has_room_rename_action",
  includesAll(source.chatSidebar, [
    "data-chat-room-rename",
    "data-chat-room-title-input",
  ]) && includesAll(source.useChatRooms, [
    "startRoomRename",
    "commitRoomRename",
  ]),
  pick(source.chatSidebar, "data-chat-room-rename"));

record("chat_route_has_room_delete_action",
  includesAll(source.chatSidebar, [
    "data-chat-room-delete",
    "data-chat-room-action-status",
  ]) && includesAll(source.useChatRooms, [
    "deleteRoom",
    'method: "DELETE"',
  ]),
  pick(source.chatSidebar, "data-chat-room-delete"));

record("chat_route_exposes_room_settings_actions", includesAll(source.chatRoute, [
  "<RoomSettingsMenu",
  "onDuplicateRoom={duplicateActiveRoom}",
  "onClearModels={clearActiveRoomModels}",
  "onClearChat={clearActiveRoomMessages}",
  "setIsParamsPanelOpen(true)",
]) && includesAll(source.useChatRooms, [
  "duplicateActiveRoom",
  "clearActiveRoomModels",
  "clearActiveRoomMessages",
]), pick(source.chatRoute, "<RoomSettingsMenu"));

record("chat_room_settings_confirms_destructive_actions", includesAll(source.roomSettingsMenu, [
  'data-chat-room-settings-trigger="true"',
  'data-chat-room-settings-menu="true"',
  'data-chat-room-settings-confirmation={confirmation}',
  'setConfirmation("clearModels")',
  'setConfirmation("clearChat")',
  'event.key !== "Escape"',
]), pick(source.roomSettingsMenu, "data-chat-room-settings-confirmation"));

record("chat_room_settings_are_localized", includesAll(source.i18n, [
  '"chat.roomSettings"',
  '"chat.roomSettingsParameters"',
  '"chat.roomSettingsDuplicate"',
  '"chat.roomSettingsClearModels"',
  '"chat.roomSettingsClearChat"',
  '"chat.roomSettingsConfirmClearModels"',
  '"chat.roomSettingsConfirmClearChat"',
  '"已清空聊天记录"',
]), pick(source.i18n, "chat.roomSettings"));

record("chat_room_settings_open_display_preferences", includesAll(source.roomSettingsMenu, [
  'data-chat-room-settings-action="display-preferences"',
  'disabled={actionDisabled(disabled, "displayPreferences")}',
  "onOpenDisplayPreferences();",
]) && includesAll(source.chatRoute, [
  "onOpenDisplayPreferences={() =>",
  "setIsDisplayPreferencesOpen(true)",
  "<DisplayPreferencesDialog",
  "open={isDisplayPreferencesOpen}",
]), pick(source.roomSettingsMenu, 'data-chat-room-settings-action="display-preferences"'));

record("chat_display_preferences_dialog_is_accessible_and_controlled", includesAll(source.displayPreferencesDialog, [
  'aria-modal="true"',
  'role="dialog"',
  'event.key === "Escape"',
  'document.addEventListener("keydown", keepFocusInDialog)',
  'checked={value.density === "comfortable"}',
  'checked={value.density === "compact"}',
  'checked={value.lineWidth === "standard"}',
  'checked={value.lineWidth === "wide"}',
  'type="radio"',
  "onChange={() => onChange(",
]), pick(source.displayPreferencesDialog, 'aria-modal="true"'));

record("chat_transcript_exposes_display_preference_attributes", includesAll(source.chatRoute, [
  'data-chat-transcript="true"',
  "data-chat-display-density={displayPreferences.density}",
  "data-chat-display-line-width={displayPreferences.lineWidth}",
]), pick(source.chatRoute, "data-chat-display-density"));

record("chat_display_preferences_storage_is_scoped_and_allowlisted", includesAll(source.displayPreferences, [
  "chatDisplayPreferencesStorageKeyForScope(",
  "encodeURIComponent(userId)",
  "encodeURIComponent(workspaceId)",
  "const normalizedPreferences = normalizeChatDisplayPreferences(preferences)",
  "JSON.stringify(normalizedPreferences)",
  'density: "comfortable" | "compact"',
  'lineWidth: "standard" | "wide"',
]) && includesAll(source.chatRoute, [
  'userId ?? "guest"',
  'workspaceId ?? "default"',
  "readChatDisplayPreferences(",
  "writeChatDisplayPreferences(",
]), pick(source.displayPreferences, "chatDisplayPreferencesStorageKeyForScope"));

record("chat_display_preferences_are_localized_in_english_and_chinese", includesAll(source.i18n, [
  '"chat.displayPreferences": "Display preferences"',
  '"chat.displayDensityComfortable": "Comfortable"',
  '"chat.displayDensityCompact": "Compact"',
  '"chat.displayLineWidthStandard": "Standard"',
  '"chat.displayLineWidthWide": "Wide"',
  '"chat.displayPreferences": "显示偏好"',
  '"chat.displayDensityComfortable": "舒适"',
  '"chat.displayDensityCompact": "紧凑"',
  '"chat.displayLineWidthStandard": "标准"',
  '"chat.displayLineWidthWide": "宽屏"',
]), pick(source.i18n, '"chat.displayPreferences": "显示偏好"'));

record("chat_display_preference_css_is_transcript_scoped", includesAll(source.chatReferenceStyles, [
  '.chat-reference-page .chat-transcript[data-chat-display-line-width="standard"]',
  '.chat-reference-page .chat-transcript[data-chat-display-line-width="wide"]',
  '.chat-reference-page .chat-transcript[data-chat-display-density="compact"]',
  "max-width: 920px",
  "max-width: 1280px",
]) && !source.chatReferenceStyles.includes(
  ':not(.chat-transcript)[data-chat-display-density="compact"]',
), pick(source.chatReferenceStyles, 'data-chat-display-line-width="wide"'));

record("chat_room_portability_uses_a_versioned_allowlist", includesAll(source.roomPortability, [
  '"wheelrouter.chat_room_export"',
  'const rootKeys = new Set(["object", "version", "exported_at", "room"])',
  "maxImportBytes = 1024 * 1024",
  'const messageKeys = new Set([',
  "createChatRoomExportFilename",
]) && !includesAll(source.roomPortability, [
  '"generationId"',
  '"toolCalls"',
  '"authorization"',
]), pick(source.roomPortability, "wheelrouter.chat_room_export"));

record("chat_room_markdown_download_excludes_runtime_metadata", includesAll(source.chatRoute, [
  "onGetMarkdown={getActiveRoomMarkdown}",
  "serializeChatRoomMarkdown(activeRoom)",
]) && includesAll(source.roomSettingsMenu, [
  'data-chat-room-settings-action="get-markdown"',
  "onGetMarkdown()",
]) && includesAll(source.roomMarkdown, [
  "serializeChatRoomMarkdown",
  "createChatRoomMarkdownFilename",
  'message.status !== "pending"',
]), pick(source.roomMarkdown, "serializeChatRoomMarkdown"));

record("chat_room_import_review_has_a_modal_keyboard_contract", includesAll(source.chatRoute, [
  "<RoomImportReviewDialog",
  'role="status"',
  'aria-live="polite"',
  'aria-atomic="true"',
]) && includesAll(source.roomImportReviewDialog, [
  'role="dialog"',
  'aria-modal="true"',
  'event.key === "Escape"',
  'event.key !== "Tab"',
  "focusableSelector",
  'document.addEventListener("keydown", keepFocusInDialog)',
  "returnFocusRef.current?.focus()",
  'document.body.style.overflow = "hidden"',
]), pick(source.roomImportReviewDialog, "returnFocusRef"));

record("chat_route_preserves_keyboard_editing", includesAll(source.useChatRooms, [
  "handleRoomTitleKeyDown",
  'event.key === "Enter"',
  'event.key === "Escape"',
]), pick(source.useChatRooms, "handleRoomTitleKeyDown"));

record("chat_rooms_api_exposes_delete", includesAll(source.chatRoomsRoute, [
  "DELETE: async",
  "deleteChatRoomForRequest",
  "chatRoomsUnavailableResponse",
]), pick(source.chatRoomsRoute, "DELETE: async"));

record("chat_rooms_server_returns_delete_receipt", includesAll(source.chatRoomsServer, [
  "deleteChatRoomForRequest",
  "chat_room_delete_receipt",
  "eq(chatRoom.userId, session.user.id)",
]), pick(source.chatRoomsServer, "chat_room_delete_receipt"));

record("chat_rooms_server_scrubs_the_selected_scope", includesAll(source.chatRoomsServer, [
  "chat_room_delete_all_receipt",
  "deleted_count: written.length",
  "messagesJson: '[]'",
  "modelIds: '[]'",
  "title: ''",
  "chatRoomScopeFilter(session.user.id, scope.workspaceId)",
]), pick(source.chatRoomsServer, "chat_room_delete_all_receipt"));

record("chat_rooms_do_not_store_keys", includesAll(source.chatRoomsServer, [
  "stores_api_keys: false",
  "stores_authorization_headers: false",
  "stores_messages: true",
]), pick(source.chatRoomsServer, "stores_api_keys"));

record("chat_room_controls_are_localized", includesAll(source.i18n, [
  '"chat.roomRename"',
  '"chat.roomRenameSave"',
  '"chat.roomRenameCancel"',
  '"chat.roomDelete"',
  '"chat.roomDeletedLocalOnly"',
  '"会话已删除"',
]), pick(source.i18n, "chat.roomRename"));

record("chat_room_controls_have_scannable_css", includesAll(source.styles, [
  ".chat-room-row",
  ".chat-room-open",
  ".chat-room-actions",
  ".chat-room-title-edit",
  ".chat-room-action-status",
]), pick(source.styles, ".chat-room-row"));

record("chat_sidebar_exposes_the_current_room", includesAll(source.chatSidebar, [
  "const isActiveRoom = room.id === activeRoomId",
  "aria-current={isActiveRoom ? 'page' : undefined}",
]), pick(source.chatSidebar, "aria-current"));

record("chat_mobile_sidebar_is_a_dismissible_drawer", includesAll(source.chatSidebar, [
  'id="chat-room-sidebar"',
  'aria-controls="chat-room-sidebar"',
  "aria-expanded={expanded}",
]) && includesAll(source.chatRoute, [
  'window.matchMedia("(max-width: 640px)")',
  "mobileSidebar",
  'data-chat-sidebar-scrim="true"',
  "setSidebarCollapsed(true)",
  'aria-expanded={false}',
]) && includesAll(source.chatReferenceStyles, [
  ".chat-reference-page .chat-workbench .chat-sidebar-scrim",
  "background: rgb(0 0 0 / 28%)",
]), pick(source.chatRoute, "data-chat-sidebar-scrim"));

record("chat_mobile_sidebar_restores_focus_by_exit_intent", includesAll(source.chatSidebarFocus, [
  "destination === 'sidebar'",
  "sidebarCloseButtonRef.current?.focus()",
  "sidebarOpenButtonRef.current?.focus()",
  "composerInputRef.current?.focus()",
]) && includesAll(source.chatRoute, [
  'requestFocusAfterSidebarChange("opener")',
  'requestFocusAfterSidebarChange("sidebar")',
  'requestFocusAfterSidebarChange("composer")',
  "closeButtonRef={sidebarCloseButtonRef}",
  "ref={sidebarOpenButtonRef}",
  "inputRef={composerInputRef}",
]), pick(source.chatSidebarFocus, "pendingDestinationRef"));

record("chat_mobile_sidebar_traps_tab_without_modalizing_desktop", includesAll(source.chatSidebarFocus, [
  "sidebarCollapsed || !trapFocus",
  "event.key === 'Escape'",
  "pendingDestinationRef.current = 'opener'",
  "event.key !== 'Tab'",
  "sidebar.querySelectorAll<HTMLElement>(sidebarFocusableSelector)",
  "event.shiftKey && activeElement === first",
  "!event.shiftKey && activeElement === last",
  "!sidebar.contains(activeElement)",
]) && includesAll(source.chatSidebar, [
  "aria-modal={modal || undefined}",
  "role={modal ? 'dialog' : undefined}",
  "ref={sidebarRef}",
]) && includesAll(source.chatRoute, [
  "useChatSidebarFocus(",
  "sidebarCollapsed,",
  "mobileSidebar,",
  "dismissMobileSidebar,",
  "modal={mobileSidebar && !sidebarCollapsed}",
]), pick(source.chatSidebarFocus, "keepTabFocusInSidebar"));

record("chat_room_actions_remain_visible_and_touchable_without_hover", includesAll(source.chatReferenceStyles, [
  "@media (hover: none), (pointer: coarse)",
  ".chat-reference-page .chat-room-actions",
  "opacity: 1",
  ".chat-reference-page .chat-workbench .chat-room-actions button",
  "min-width: 44px",
  "min-height: 44px",
]), pick(source.chatReferenceStyles, "@media (hover: none), (pointer: coarse)"));

record("chat_empty_room_state_uses_the_available_sidebar_height", includesAll(source.chatSidebar, [
  'className="muted"',
  'data-chat-room-empty="true"',
]) && includesAll(source.chatReferenceStyles, [
  '.chat-room-list > [data-chat-room-empty="true"]',
  "min-height: 100%",
  "place-items: center",
]), pick(source.chatReferenceStyles, 'data-chat-room-empty="true"'));

record("openapi_documents_chat_room_delete", includesAll(source.openapiContract, [
  '"/api/chat/rooms"',
  "chat_room_delete_receipt",
  "Delete a signed-in Chat room",
]), pick(source.openapiContract, "chat_room_delete_receipt"));

record("openapi_check_guards_chat_room_delete", includesAll(source.openapiCheck, [
  "chatRoomsPath",
  "chat_room_delete_receipt",
  "delete",
]), pick(source.openapiCheck, "chat_room_delete_receipt"));

record("chat_rooms_smoke_verifies_delete", includesAll(source.smoke, [
  "delete_chat_room_status",
  "delete_chat_room_object",
  "chat_room_delete_receipt",
  "origin: new URL(baseUrl).origin",
]), pick(source.smoke, "delete_chat_room_object"));

record("package_exposes_controls_contract", includesAll(source.packageJson, [
  '"chat-room-controls:check"',
  "scripts/check-chat-room-controls-contract.ts --json",
]), pick(source.packageJson, "chat-room-controls:check"));

record("contract_aggregator_runs_controls_contract", includesAll(source.checkContracts, [
  "Chat room controls contract",
  "scripts/check-chat-room-controls-contract.ts",
]), pick(source.checkContracts, "Chat room controls contract"));

record("heartbeat_contract_tracks_controls_contract", includesAll(source.heartbeatContract, [
  "chatRoomControlsContract",
  "data-chat-room-rename",
  "Chat room controls",
]), pick(source.heartbeatContract, "chatRoomControlsContract"));

record("runtime_preflight_runs_controls_contract", includesAll(source.runtimePreflight, [
  "chatRoomControlsContract",
  "checkChatRoomControlsContract",
  "chat_room_controls_contract",
]), pick(source.runtimePreflight, "chat_room_controls_contract"));

const failedAssertions = assertions.filter((assertion) => !assertion.passed);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: "openrouter",
  checked_at: checkedAt,
  entry_urls: ["/chat", "/api/chat/rooms"],
  object: "chat_room_controls_contract",
  ready: failedAssertions.length === 0,
  status: failedAssertions.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
};

writeArtifacts(artifact);

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
} else {
  process.stdout.write(
    `chat-room-controls contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  );
}

if (!artifact.ready) {
  process.exitCode = 1;
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function includesAll(sourceText: string, needles: Array<string>) {
  return needles.every((needle) => sourceText.includes(needle));
}

function pick(sourceText: string, needle: string) {
  const index = sourceText.indexOf(needle);

  if (index === -1) {
    return null;
  }

  return sourceText.slice(Math.max(0, index - 80), index + needle.length + 160);
}

function writeArtifacts(value: typeof artifact) {
  writeJson(jsonArtifactPath, value);
  writeMarkdown(markdownArtifactPath, value);
  writeCsv(csvArtifactPath, value.assertions);
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMarkdown(path: string, value: typeof artifact) {
  const lines = [
    "# Chat Room Controls Contract",
    "",
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...value.assertions.map((assertion) => `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<Assertion>) {
  const rows = [
    "name,passed",
    ...value.map((assertion) => `${escapeCsv(assertion.name)},${assertion.passed}`),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function escapeCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
