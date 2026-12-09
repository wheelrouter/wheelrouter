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
  ".artifacts/automation/openrouter-chat-first-request-layout-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-chat-first-request-layout-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-chat-first-request-layout-contract.csv";

const source = {
  chatRoute: readFileSync("src/routes/chat.tsx", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
  modelTabs: readFileSync("src/components/chat/ModelTabs.tsx", "utf8"),
  modelPicker: readFileSync(
    "src/components/chat/ModelPickerModal.tsx",
    "utf8",
  ),
  modelPickerStyles: readFileSync(
    "src/components/chat/model-picker.css",
    "utf8",
  ),
  modelPickerMessages: readFileSync(
    "src/components/chat/model-picker-messages.ts",
    "utf8",
  ),
  composer: readFileSync("src/components/chat/Composer.tsx", "utf8"),
  emptyState: readFileSync("src/components/chat/EmptyState.tsx", "utf8"),
  compareColumns: readFileSync("src/components/chat/CompareColumns.tsx", "utf8"),
  compareColumnsStyles: readFileSync(
    "src/components/chat/compare-columns.css",
    "utf8",
  ),
  chatReferenceStyles: readFileSync(
    "src/components/chat/chat-reference.css",
    "utf8",
  ),
  heartbeatContract: readFileSync(
    "scripts/check-automation-heartbeat-contract.ts",
    "utf8",
  ),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  runtimePreflight: readFileSync(
    "scripts/check-automation-runtime-preflight.ts",
    "utf8",
  ),
};

const assertions: Array<Assertion> = [];
const chatTopbarRule = cssRule(
  source.chatReferenceStyles,
  ".chat-reference-page .chat-topbar",
);
const chatCatalogStatusRule = cssRule(
  source.chatReferenceStyles,
  ".chat-reference-page .chat-catalog-status",
);
const mobileChatStyles = source.chatReferenceStyles.slice(
  source.chatReferenceStyles.indexOf("@media (max-width: 640px)"),
);
const mobileChatTopbarRule = cssRule(
  mobileChatStyles,
  ".chat-reference-page .chat-topbar",
);
const mobileChatComposerRule = cssRule(
  mobileChatStyles,
  ".chat-reference-page .chat-composer-shell",
);

record("chat_empty_state_is_first_request_launch_surface", includesAll(source.emptyState, [
  'data-chat-empty-state="true"',
]) && includesAll(source.chatRoute, [
  "EmptyState",
  "<ModelTabs",
  "onPickCategory",
  "onUsePrompt",
]), pick(source.emptyState, "data-chat-empty-state"));

record("chat_launch_actions_give_user_paths", includesAll(source.modelTabs, [
  'data-chat-add-model-tab="true"',
  'aria-controls="chat-model-picker"',
  'aria-expanded={modelPickerOpen}',
  'aria-haspopup="dialog"',
  "onClick={onAdd}",
]) && includesAll(source.chatRoute, [
  "<ModelTabs",
  "modelPickerOpen={isModelPickerOpen}",
  "onPickCategory",
  "setIsModelPickerOpen",
  "addModelToRoom",
]), pick(source.modelTabs, "data-chat-add-model-tab"));

record("chat_catalog_status_stays_in_topbar_flow", includesAll(source.chatRoute, [
  '<header className="chat-topbar">',
  'className="chat-catalog-status"',
  "<ModelSelectionStatus",
]) && includesAll(chatTopbarRule, [
  "display: flex",
  "flex-wrap: wrap",
  "position: relative",
]) && includesAll(chatCatalogStatusRule, [
  "flex: 1 0 100%",
  "min-width: 0",
]) && !chatCatalogStatusRule.includes("position: absolute")
  && !chatCatalogStatusRule.includes("top: 100%"), pick(source.chatReferenceStyles, ".chat-catalog-status"));

record("chat_model_picker_has_accessible_structure", includesAll(source.modelPicker, [
  "aria-label={t('chat.addModel')}",
  'data-chat-model-picker="true"',
  'id="chat-model-picker"',
  'role="dialog"',
  'data-chat-model-picker-search="true"',
  "aria-label={t('chat.modelPickerSearch')}",
  'aria-live="polite"',
  'aria-controls="chat-model-picker-filters"',
  'id="chat-model-picker-filters"',
  "data-chat-model-picker-option={model.id}",
  "data-chat-model-picker-selected",
  'data-chat-model-picker-close="true"',
  "aria-label={text.close}",
  "closeAndRestoreFocus",
  "pickAndRestoreFocus",
  "onClick={() => pickAndRestoreFocus(model.id)}",
  "onBlur={(event) =>",
  "event.relatedTarget",
  "event.currentTarget.contains(nextTarget)",
  "restoringTriggerFocus.current",
  "'[data-chat-add-model-tab]'",
  ".focus()",
]) && includesAll(source.modelPickerMessages, [
  "'chatPicker.close': 'Close model picker'",
  "'chatPicker.close': '关闭模型选择器'",
]), pick(source.modelPicker, "data-chat-model-picker"));

record("chat_model_picker_owns_vertical_scroll", includesAll(source.modelPickerStyles, [
  ".chat-model-picker-panel.chat-picker-compact",
  "display: flex",
  "flex-direction: column",
  "overflow: hidden",
  ".chat-picker-compact .chat-model-picker-list",
  "flex: 1 1 auto",
  "min-height: 0",
  "overflow-y: auto",
  "overscroll-behavior: contain",
]), pick(source.modelPickerStyles, ".chat-model-picker-list"));

record("chat_model_picker_is_bounded_on_narrow_screens", includesAll(source.modelPickerStyles, [
  "@media (max-width: 640px)",
  "width: calc(100vw - 24px)",
  "max-width: calc(100vw - 24px)",
  "max-height: calc(100dvh - 132px)",
  ".chat-picker-compact .chat-picker-filters",
  "flex-wrap: nowrap",
  "overflow-x: auto",
  "overscroll-behavior-inline: contain",
]), pick(source.modelPickerStyles, "@media (max-width: 640px)"));

record("chat_model_picker_close_is_compact_and_touch_safe", includesAll(source.modelPickerStyles, [
  "button.chat-picker-close",
  "width: 32px",
  "height: 32px",
  "button.chat-picker-close:hover",
  "button.chat-picker-close:focus-visible",
  "@media (pointer: coarse)",
  "min-height: 44px",
  "width: 44px",
  "height: 44px",
]), pick(source.modelPickerStyles, "button.chat-picker-close"));

record("chat_launch_shows_model_selection", includesAll(source.emptyState, [
  'data-chat-category-card={id}',
  "flagship",
  "roleplay",
  "coding",
  "reasoning",
]), pick(source.emptyState, "data-chat-category-card"));

record("chat_model_cards_are_actionable_and_selectable", includesAll(source.emptyState, [
  "data-chat-category-card",
  "onPickCategory",
]) && includesAll(source.chatRoute, [
  "onPickCategory",
  "addModelToRoom",
]), pick(source.emptyState, "data-chat-category-card"));

record("chat_prompt_suggestions_are_tagged", includesAll(source.emptyState, [
  'data-chat-prompt-suggestion="true"',
  "onUsePrompt",
]) && includesAll(source.chatRoute, [
  "onUsePrompt",
  "setPrompt",
]), pick(source.emptyState, "data-chat-prompt-suggestion"));

record("chat_composer_explains_request_path", includesAll(source.composer, [
  "data-chat-composer",
  "data-chat-send",
  "data-chat-attach",
  "data-chat-balance",
]) && includesAll(source.chatRoute, [
  "data-chat-composer-request-strip",
  "chat.composerEndpoint",
  "chat.composerKeyReady",
  "chat.composerSendHint",
]), pick(source.composer, "data-chat-composer"));

record("chat_layout_css_has_new_empty_state_surface", includesAll(source.chatRoute, [
  "chat-reference.css?url",
  'rel: "stylesheet"',
  "href: chatReferenceCss",
]) && includesAll(source.chatReferenceStyles, [
  ".chat-empty-state",
  ".chat-add-model",
  ".chat-category-grid",
  ".chat-send-button",
  ".chat-composer-shell",
]), pick(source.chatReferenceStyles, ".chat-empty-state"));

record("chat_layout_css_has_mobile_guardrails", includesAll(source.chatReferenceStyles, [
  "@media (max-width: 640px)",
  ".chat-category-grid",
  ".chat-composer-shell",
  ".chat-stage",
]), pick(source.chatReferenceStyles, "@media (max-width: 640px)"));

record("chat_mobile_topbar_overrides_the_global_column_stack", includesAll(mobileChatTopbarRule, [
  "flex-direction: row",
  "flex-wrap: wrap",
  "align-items: center",
  "gap: 8px",
]) && includesAll(mobileChatStyles, [
  ".chat-reference-page .chat-add-model kbd",
  "display: none",
  ".chat-reference-page .chat-selected-models",
  "display: flex",
  "flex: 1 1 96px",
  "max-width: min(180px, 45vw)",
  "overscroll-behavior-inline: contain",
]) && includesAll(source.chatReferenceStyles, [
  "@media (pointer: coarse)",
  ".chat-reference-page .chat-workbench .chat-add-model",
  "min-height: 44px",
]), pick(mobileChatStyles, ".chat-reference-page .chat-topbar"));

record("chat_mobile_composer_respects_safe_area_and_wraps_actions", includesAll(mobileChatComposerRule, [
  "margin-bottom: max(10px, env(safe-area-inset-bottom, 0px))",
  "width: calc(100% - 24px)",
]) && includesAll(mobileChatStyles, [
  ".chat-reference-page .chat-composer-toolbar",
  "flex-wrap: wrap",
  "row-gap: 4px",
  ".chat-reference-page .chat-composer-toolbar-left",
  "flex: 1 1 auto",
  "min-width: 0",
  ".chat-reference-page .chat-composer-toolbar-right",
  "flex: 0 0 auto",
  "margin-left: auto",
]), pick(mobileChatStyles, ".chat-reference-page .chat-composer-shell"));

record("chat_compare_css_targets_rendered_message_surfaces", source.compareColumns.includes(
  "import './compare-columns.css'",
) && includesAll(source.compareColumnsStyles, [
  '[data-chat-compare-columns="multi"]',
  "[data-chat-compare-column-messages]",
  ".chat-message-turn",
  ".chat-response-card",
  "max-width: none",
  "width: 100%",
]) && !source.compareColumnsStyles.includes(".chat-bubble"), pick(source.compareColumnsStyles, ".chat-message-turn"));

record("chat_compare_css_has_independent_horizontal_scroll", includesAll(source.compareColumnsStyles, [
  '[data-chat-compare-columns="multi"]',
  "display: grid",
  "grid-auto-flow: column",
  "overflow-x: auto",
  "overscroll-behavior-x: contain",
  "scroll-snap-type: x proximity",
]), pick(source.compareColumnsStyles, "overflow-x: auto"));

record("chat_compare_css_keeps_swipeable_columns_on_narrow_screens", includesAll(source.compareColumnsStyles, [
  "@media (max-width: 760px)",
  "grid-auto-columns: calc(100% - 24px)",
  "grid-auto-flow: column",
  "overflow-x: auto",
  "scroll-snap-type: x mandatory",
  "width: 100%",
]), pick(source.compareColumnsStyles, "@media (max-width: 760px)"));

record("chat_compare_css_respects_reduced_motion", includesAll(source.compareColumnsStyles, [
  "@media (prefers-reduced-motion: reduce)",
  '[data-chat-compare-column-streaming-indicator="true"]',
  "animation: none",
  "opacity: 1",
  "transform: none",
]), pick(source.compareColumnsStyles, "@media (prefers-reduced-motion: reduce)"));

record("chat_first_request_copy_is_localized", includesAll(source.i18n, [
  '"chat.addModel": "Add Model"',
  '"chat.categoryFlagship": "Flagship"',
  '"chat.composerPlaceholder": "Start a new message..."',
  '"Preview models are available. Sign in to send messages',
  '"chat.addModel": "添加模型"',
  '"chat.categoryFlagship": "旗舰"',
  '"chat.composerPlaceholder": "开始新消息..."',
  '"可以先预览和选择模型；登录后即可发送消息',
]), pick(source.i18n, '"chat.addModel": "Add Model"'));

record("package_exposes_first_request_layout_contract", includesAll(source.packageJson, [
  '"chat-first-request-layout:check"',
  "scripts/check-chat-first-request-layout-contract.ts --json",
]), pick(source.packageJson, "chat-first-request-layout:check"));

record("contract_aggregator_runs_first_request_layout_contract", includesAll(source.checkContracts, [
  "Chat first-request layout contract",
  "scripts/check-chat-first-request-layout-contract.ts",
]), pick(source.checkContracts, "Chat first-request layout contract"));

record("heartbeat_contract_tracks_first_request_layout_contract", includesAll(source.heartbeatContract, [
  "chatFirstRequestLayoutContract",
  "data-chat-empty-state",
  "Chat first-request layout",
]), pick(source.heartbeatContract, "chatFirstRequestLayoutContract"));

record("runtime_preflight_runs_first_request_layout_contract", includesAll(source.runtimePreflight, [
  "chatFirstRequestLayoutContract",
  "checkChatFirstRequestLayoutContract",
  "chat_first_request_layout_contract",
]), pick(source.runtimePreflight, "chat_first_request_layout_contract"));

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
  entry_urls: ["/chat", "/dashboard#api-key-create", "/models"],
  object: "chat_first_request_layout_contract",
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
    `chat-first-request-layout contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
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

function cssRule(sourceText: string, selector: string) {
  const selectorIndex = sourceText.indexOf(selector);
  const openingBraceIndex = sourceText.indexOf("{", selectorIndex);
  const closingBraceIndex = sourceText.indexOf("}", openingBraceIndex);

  if (selectorIndex === -1 || openingBraceIndex === -1 || closingBraceIndex === -1) {
    return "";
  }

  return sourceText.slice(selectorIndex, closingBraceIndex + 1);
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
    "# Chat First-Request Layout Contract",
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
    "assertion,passed",
    ...value.map((assertion) => `${csv(assertion.name)},${assertion.passed}`),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function csv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
