import { buildCompareColumns } from "#/lib/chat/compare-columns";
import { getModelInstances, modelInstanceKey } from "#/lib/chat/model-instances";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  Bot,
  BotOff,
  CheckCircle2,
  Clock,
  CloudOff,
  Copy,
  KeyRound,
  Lock,
  Send,
  Sparkles,
  Square,
} from "lucide-react";

import { Composer } from "#/components/chat/Composer";
import { AdvancedParamsPanel } from "#/components/chat/AdvancedParamsPanel";
import { CompareColumns } from "#/components/chat/CompareColumns";
import {
  EmptyState,
  PromptSuggestions,
  type ChatCategory,
} from "#/components/chat/EmptyState";
import { ChatSidebar } from "#/components/chat/ChatSidebar";
import { ModelTabs } from "#/components/chat/ModelTabs";
import { ModelPickerModal } from "#/components/chat/ModelPickerModal";
import { ModelSelectionStatus } from "#/components/chat/ModelSelectionStatus";
import { RoomSettingsMenu } from "#/components/chat/RoomSettingsMenu";
import { RoomImportReviewDialog } from "#/components/chat/RoomImportReviewDialog";
import { DisplayPreferencesDialog } from "#/components/chat/DisplayPreferencesDialog";
import { SessionZdrControl } from "#/components/chat/SessionZdrControl";
import { SessionHistoryControl } from "#/components/chat/SessionHistoryControl";
import { useCallableModels } from "#/lib/chat/use-callable-models";
import { SiteHeader } from "#/components/site-header";
import { ChatWorkspaceSelector } from "#/components/chat/WorkspaceSelector";
import { MessageBubble } from "#/components/chat/MessageBubble";
import { StreamDiagnostics } from "#/components/chat/StreamDiagnostics";
import { getChatModelIconUrl } from "#/components/chat/ChatModelIcon";
import { PanelLeft } from "lucide-react";
import chatReferenceCss from "../components/chat/chat-reference.css?url";
import { useChatRooms } from "#/lib/chat/use-chat-rooms";
import type { ChatRoom } from "#/lib/chat/use-chat-rooms";
import {
  createChatRoomExportFilename,
  parseChatRoom,
  serializeChatRoom,
  type ChatRoomImportErrorReason,
} from "#/lib/chat/room-portability";
import {
  createChatRoomMarkdownFilename,
  serializeChatRoomMarkdown,
} from "#/lib/chat/room-markdown";
import {
  isChatBillingFailure,
  isInsufficientChatCredits,
  isFreeChatModel,
} from "#/lib/chat/error-presentation";
import { InsufficientCreditsDialog } from "#/components/chat/InsufficientCreditsDialog";
import {
  useChatCompletion,
  type ChatFailureKind,
  type ChatGatewayModel,
  type ChatProviderPreflight,
  type ChatRequestLifecycle,
  type ChatUsageLedgerResult,
} from "#/lib/chat/use-chat-completion";
import { useAdvancedParams } from "#/lib/chat/use-advanced-params";
import {
  estimateChatRequestCostMicroUsd,
  formatCostEstimateUsd,
} from "#/lib/chat/cost-estimate";
import {
  buildFirstCallRecoveryItems,
  classifyFirstCallFailure,
  type FirstCallRecoveryItem,
} from "#/lib/first-call-recovery";
import { useI18n } from "#/lib/i18n";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import { parseWorkspaceSearchId } from "#/lib/workspace-navigation";
import { authClient } from "#/lib/auth-client";
import {
  acceptedChatAttachmentKinds,
  type ChatAttachment,
} from "#/lib/chat/chat-attachments";
import { useChatRuntimeSettings } from "#/lib/chat/use-chat-runtime-settings";
import { useChatSidebarFocus } from "#/components/chat/use-chat-sidebar-focus";
import {
  defaultChatDisplayPreferences,
  readChatDisplayPreferences,
  writeChatDisplayPreferences,
  type ChatDisplayPreferences,
} from "#/lib/chat/display-preferences";

const chatDashboardHandoffStorageKey = "ai-gateway-chat-dashboard-key-handoff";

export function chatDashboardHandoffStorageKeyForScope(
  userId: string,
  workspaceId?: string,
) {
  return `${chatDashboardHandoffStorageKey}:v2:${encodeURIComponent(userId)}:${workspaceId ? encodeURIComponent(workspaceId) : "default"}`;
}

type ChatDashboardKeyHandoff = {
  created_at: string;
  endpoint: "/v1/chat/completions";
  handoff_secret_storage?: "server_session";
  key_last4?: string | null;
  key_source?: "ai_gateway_server_session";
  model: string;
  object: "chat_dashboard_key_handoff";
  prompt: string;
  source: "dashboard_api_key_create";
  user_id: string;
  workspace_id: string | null;
};

type ChatSearch = {
  workspace_id?: string;
};

export const Route = createFileRoute("/chat")({
  validateSearch: (search: Record<string, unknown>): ChatSearch => {
    const workspaceId = parseWorkspaceSearchId(search.workspace_id);
    return workspaceId ? { workspace_id: workspaceId } : {};
  },
  head: () => {
    const description =
      "OpenRouter-style WheelRouter chat workspace for creating local rooms, selecting gateway models, and sending real OpenAI-compatible chat completion requests.";

    return {
      links: [
        { rel: "stylesheet", href: chatReferenceCss },
        {
          href: "/chat",
          rel: "canonical",
        },
        ...createLocaleAlternateLinks("/chat"),
        {
          href: "/playground",
          rel: "related",
          title: "WheelRouter Playground",
        },
        {
          href: "/openapi.json",
          rel: "alternate",
          title: "WheelRouter OpenAPI JSON",
          type: "application/json",
        },
        {
          href: "/openapi.yaml",
          rel: "alternate",
          title: "WheelRouter OpenAPI YAML",
          type: "application/yaml",
        },
      ],
      meta: [
        {
          title: "WheelRouter Chat",
        },
        {
          name: "description",
          content: description,
        },
        {
          property: "og:title",
          content: "WheelRouter Chat",
        },
        {
          property: "og:description",
          content: description,
        },
        {
          property: "og:type",
          content: "website",
        },
        {
          name: "twitter:card",
          content: "summary",
        },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            applicationCategory: "AIApplication",
            description,
            isPartOf: {
              "@type": "WebSite",
              name: "WheelRouter",
            },
            name: "WheelRouter Chat",
            url: "/chat",
          }),
        },
      ],
    };
  },
  component: ChatPage,
});

function ChatPage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const workspaceId = search.workspace_id;
  const { data: session } = authClient.useSession();
  const userId = session?.user.id;
  const handoffStorageKey = userId
    ? chatDashboardHandoffStorageKeyForScope(userId, workspaceId)
    : null;
  const catalog = useCallableModels(workspaceId);
  const runtimeSettings = useChatRuntimeSettings(workspaceId);
  const [resolvedWorkspaceId, setResolvedWorkspaceId] = useState<string>();
  // Dashboard handoff is a non-room concern, but the room initializer needs it
  // synchronously on first render to build the initial room. Read it lazily so
  // useChatRooms receives the same value the old single init effect computed.
  const [rawDashboardHandoff, setDashboardHandoff] =
    useState<ChatDashboardKeyHandoff | null>(() =>
      typeof window === "undefined" || !handoffStorageKey || !userId
        ? null
        : readStoredDashboardHandoff(handoffStorageKey, userId, workspaceId),
    );
  const storedDashboardHandoffForScope =
    typeof window !== "undefined" && handoffStorageKey && userId
      ? readStoredDashboardHandoff(handoffStorageKey, userId, workspaceId)
      : null;
  const dashboardHandoff =
    rawDashboardHandoff &&
    rawDashboardHandoff.user_id === userId &&
    rawDashboardHandoff.workspace_id === (workspaceId ?? null)
      ? rawDashboardHandoff
      : storedDashboardHandoffForScope;
  const [prompt, setPrompt] = useState("");
  const datetimeEnabled = runtimeSettings.datetimeEnabled;
  const enabledServerTools = useMemo(
    () => (datetimeEnabled ? [{ type: "openrouter:datetime" as const }] : []),
    [datetimeEnabled],
  );
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const dismissMobileSidebar = useCallback(
    () => setSidebarCollapsed(true),
    [],
  );
  const {
    composerInputRef,
    requestFocusAfterSidebarChange,
    sidebarCloseButtonRef,
    sidebarOpenButtonRef,
    sidebarRef,
  } = useChatSidebarFocus(
    sidebarCollapsed,
    mobileSidebar,
    dismissMobileSidebar,
  );
  const [viewMode, setViewMode] = useState("list");
  const [freeModelsOnly, setFreeModelsOnly] = useState(false);
  const [modelColors, setModelColors] = useState<Record<string, string | undefined>>({});
  const [hiddenModels, setHiddenModels] = useState<Record<string, boolean>>({});
  const [reasoningEnabledByModel, setReasoningEnabledByModel] = useState<Record<string, boolean>>({});
  const [dismissedCreditsFailure, setDismissedCreditsFailure] = useState<
    string | null
  >(null);
  const [pickerCategory, setPickerCategory] = useState<ChatCategory | null>(
    null,
  );
  const [providerPreflight, setProviderPreflight] =
    useState<ChatProviderPreflight | null>(null);
  const providerPreflightRequestRef = useRef(0);
  const [isCheckingProvider, setIsCheckingProvider] = useState(false);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [modelPickerSearch, setModelPickerSearch] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [isParamsPanelOpen, setIsParamsPanelOpen] = useState(false);
  const [isDisplayPreferencesOpen, setIsDisplayPreferencesOpen] =
    useState(false);
  const [sessionZdrEnabled, setSessionZdrEnabled] = useState(false);
  const historyScopeKey = `${userId ?? "guest"}:${workspaceId ?? "default"}`;
  const [historySavingPreference, setHistorySavingPreference] = useState({
    enabled: true,
    scopeKey: historyScopeKey,
  });
  const historySavingEnabled =
    historySavingPreference.scopeKey === historyScopeKey
      ? historySavingPreference.enabled
      : true;
  useEffect(() => {
    setHistorySavingPreference((current) =>
      current.scopeKey === historyScopeKey
        ? current
        : { enabled: true, scopeKey: historyScopeKey },
    );
  }, [historyScopeKey]);
  const closeDisplayPreferences = useCallback(
    () => setIsDisplayPreferencesOpen(false),
    [],
  );
  const [displayPreferences, setDisplayPreferences] =
    useState<ChatDisplayPreferences>(defaultChatDisplayPreferences);
  const [pendingRoomImport, setPendingRoomImport] = useState<ChatRoom | null>(
    null,
  );
  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 640px)");
    function syncMobileSidebar() {
      setMobileSidebar(mediaQuery.matches);
      if (mediaQuery.matches) setSidebarCollapsed(true);
    }
    syncMobileSidebar();
    mediaQuery.addEventListener("change", syncMobileSidebar);
    return () => mediaQuery.removeEventListener("change", syncMobileSidebar);
  }, []);
  useEffect(() => {
    setDisplayPreferences(
      readChatDisplayPreferences(
        userId ?? "guest",
        workspaceId ?? "default",
      ),
    );
  }, [userId, workspaceId]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [balanceMicroUsd, setBalanceMicroUsd] = useState<number | null>(null);

  const {
    params: advancedParams,
    setParam,
    setSeed,
    setStop,
    setSystemPrompt,
    reset: resetParams,
  } = useAdvancedParams();

  const {
    rooms,
    setRooms,
    activeRoomId,
    setActiveRoomId,
    roomSearch,
    setRoomSearch,
    editingRoomId,
    editingRoomTitle,
    setEditingRoomTitle,
    roomActionStatus,
    roomSyncStatus,
    activeRoom,
    visibleRooms,
    createRoom,
    duplicateActiveRoom,
    branchRoom,
    clearActiveRoomModels,
    clearActiveRoomMessages,
    startRoomRename,
    cancelRoomRename,
    commitRoomRename,
    handleRoomTitleKeyDown,
    deleteRoom,
    deleteAllSavedRooms,
    addModelToRoom,
    removeModelFromRoom,
    duplicateModelInRoom,
    appendMessages,
    replaceMessage,
  } = useChatRooms({
    dashboardHandoff,
    defaultModelId: catalog.models[0]?.id,
    historySavingEnabled,
    t,
    workspaceId,
    onRoomCreated: () => {
      setPrompt("");
      setIsModelPickerOpen(false);
    },
  });

  useEffect(() => {
    const storedDashboardHandoff =
      handoffStorageKey && userId
        ? readStoredDashboardHandoff(handoffStorageKey, userId, workspaceId)
        : null;

    setDashboardHandoff(storedDashboardHandoff);
    setPrompt(storedDashboardHandoff?.prompt ?? "");
  }, [handoffStorageKey, t, userId, workspaceId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      block: "end",
      behavior: "smooth",
    });
  }, [activeRoomId, rooms]);

  async function fetchBalance() {
    try {
      const response = await fetch("/api/chat/balance");
      if (!response.ok) {
        return;
      }
      const json = (await response.json()) as {
        balance_micro_usd: number;
        balance: number;
      };
      setBalanceMicroUsd(json.balance_micro_usd);
    } catch {
      // Non-fatal: balance display is advisory
    }
  }

  useEffect(() => {
    void fetchBalance();
  }, []);

  const selectedInstances = useMemo(() => activeRoom ? getModelInstances(activeRoom) : [], [activeRoom]);
  const selectedModels = useMemo((): ChatGatewayModel[] => {
    return selectedInstances
      .map((instance): ChatGatewayModel | undefined => {
        const model = catalog.models.find((model) => model.id === instance.modelId);
        return model ? { ...model, instanceId: instance.id } : undefined;
      })
      .filter((model): model is ChatGatewayModel => model !== undefined);
  }, [selectedInstances, catalog.models]);
  const acceptedAttachmentKinds = useMemo(
    () => acceptedChatAttachmentKinds(selectedModels),
    [selectedModels],
  );
  const selectedModelIds = useMemo(
    () => new Set(activeRoom?.modelIds ?? []),
    [activeRoom],
  );
  const unavailableIds = [...selectedModelIds].filter(
    (id) => !catalog.models.some((model) => model.id === id),
  );
  const modelSelectionReady =
    catalog.status === "ready" &&
    selectedModels.length > 0 &&
    unavailableIds.length === 0;
  const primaryModel = modelSelectionReady ? selectedModels[0] : undefined;
  const displayedModelId = activeRoom?.modelIds[0] ?? "";
  const primaryProviderPreflight = providerPreflight?.providers[0] ?? null;
  const modelPickerCatalog = useMemo((): ChatGatewayModel[] => {
    const models = new Map<string, ChatGatewayModel>()
    for (const model of catalog.discoveryModels) models.set(model.id, model)
    // The account-eligible record always wins over public discovery metadata.
    for (const model of catalog.models) models.set(model.id, model)
    return Array.from(models.values())
  }, [catalog.discoveryModels, catalog.models])
  const modelPickerResults = useMemo((): ChatGatewayModel[] => {
    const query = modelPickerSearch.trim().toLowerCase();
    return modelPickerCatalog
      .filter((model) => !freeModelsOnly || isFreeChatModel(model))
      .filter(
        (model) =>
          !pickerCategory ||
          pickerCategory === "flagship" ||
          (pickerCategory === "coding"
            ? model.categories.includes("coding")
            : pickerCategory === "reasoning"
              ? model.categories.includes("reasoning")
              : model.categories.includes("text")),
      )
      .filter((model) => {
        if (!query) return true;
        return modelSearchText(model).includes(query);
      });
  }, [
    modelPickerSearch,
    modelPickerCatalog,
    pickerCategory,
    freeModelsOnly,
  ]);
  // Platform key is auto-provisioned; always treat it as ready.
  const gatewayKeyReady = true;
  const providerReady =
    primaryProviderPreflight?.status === "ready" ||
    primaryProviderPreflight?.status === "checking_skipped";
  const firstRequestReadyCount = [
    Boolean(primaryModel),
    gatewayKeyReady,
    providerReady,
  ].filter(Boolean).length;

  const {
    isSending,
    lastEvidence,
    lastFailure,
    requestLifecycle,
    lastSupportReceipt,
    supportReceiptStatus,
    usageLedgerResult,
    sendPrompt,
    stopCurrentRequest,
    retryLastFailedRequest,
  } = useChatCompletion({
    activeRoom,
    rooms,
    primaryModel,
    modelSelectionReady,
    availableModels: catalog.models,
    primaryProviderPreflight,
    selectedModels,
    params: advancedParams,
    reasoningEnabledByModel,
    serverTools: enabledServerTools,
    sessionZdrEnabled,
    prompt,
    setPrompt,
    t,
    appendMessages,
    replaceMessage,
    setActiveRoomId,
    setStatus,
    userId,
    workspaceId,
    attachments,
    clearAttachments: () => setAttachments([]),
  });

  useEffect(() => {
    setAttachments([]);
  }, [activeRoomId, workspaceId]);

  // Regenerate: re-run the room's last user prompt for one model, appending a
  // fresh reply without duplicating the user message (reuseLastUserMessage).
  const regenerateMessage = useCallback(
    (modelId?: string, modelInstanceId?: string) => {
      if (!activeRoom || isSending) return;
      const lastUser = [...activeRoom.messages]
        .reverse()
        .find((m) => m.role === "user");
      if (!lastUser) return;
      void sendPrompt(lastUser.content, {
        modelId,
        modelInstanceId,
        reuseLastUserMessage: true,
        roomId: activeRoom.id,
      });
    },
    [activeRoom, isSending, sendPrompt],
  );

  const balanceLabel = useMemo(() => {
    if (balanceMicroUsd === null) return "";
    return t("chat.balanceLabel").replace(
      "{balance}",
      formatCostEstimateUsd(balanceMicroUsd),
    );
  }, [balanceMicroUsd, t]);

  const costEstimateMicroUsd = useMemo(() => {
    if (!prompt.trim() || !primaryModel) return null;
    return estimateChatRequestCostMicroUsd({
      model: primaryModel,
      promptText: prompt,
      maxTokens: advancedParams.maxTokens,
    });
  }, [prompt, primaryModel, advancedParams.maxTokens]);

  const costLabel = useMemo(() => {
    if (costEstimateMicroUsd === null) return null;
    return t("chat.costLabel").replace(
      "{cost}",
      formatCostEstimateUsd(costEstimateMicroUsd),
    );
  }, [costEstimateMicroUsd, t]);

  const isBalanceInsufficient = useMemo(() => {
    if (balanceMicroUsd === null || costEstimateMicroUsd === null) return false;
    return (
      costEstimateMicroUsd > 0 &&
      (balanceMicroUsd <= 0 || costEstimateMicroUsd > balanceMicroUsd)
    );
  }, [balanceMicroUsd, costEstimateMicroUsd]);
  const chatBillingRecoveryItems = useMemo(
    () =>
      lastFailure
        ? buildChatBillingRecoveryItems({
            balanceMicroUsd,
            costEstimateMicroUsd,
            failure: lastFailure,
            t,
          })
        : [],
    [balanceMicroUsd, costEstimateMicroUsd, lastFailure, t],
  );

  useEffect(() => {
    const requestId = ++providerPreflightRequestRef.current;
    if (!primaryModel) {
      setProviderPreflight(null);
      setIsCheckingProvider(false);
      return;
    }

    const controller = new AbortController();
    void refreshProviderPreflight(controller.signal, requestId);

    return () => controller.abort();
  }, [primaryModel?.id, primaryModel?.provider, userId, workspaceId]);

  async function refreshProviderPreflight(
    signal?: AbortSignal,
    requestId = ++providerPreflightRequestRef.current,
  ) {
    if (!primaryModel) {
      return;
    }

    setIsCheckingProvider(true);
    try {
      const workspaceQuery = workspaceId
        ? `&workspace_id=${encodeURIComponent(workspaceId)}`
        : "";
      const response = await fetch(
        `/api/providers/preflight?model=${encodeURIComponent(
          primaryModel.id,
        )}&provider=${encodeURIComponent(primaryModel.provider)}${workspaceQuery}`,
        { signal },
      );

      if (!response.ok) {
        throw new Error(
          `${t("chat.providerPreflightFailed")} (${response.status})`,
        );
      }

      const json = (await response.json()) as ChatProviderPreflight;
      if (signal?.aborted || requestId !== providerPreflightRequestRef.current)
        return;
      setProviderPreflight(json);
    } catch (error) {
      if (
        signal?.aborted ||
        requestId !== providerPreflightRequestRef.current ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        return;
      }

      setProviderPreflight({
        generated_at: new Date().toISOString(),
        model: primaryModel.id,
        next_best_action: {
          href: "/status",
          label: t("chat.providerPreflightOpenStatus"),
          reason: "preflight_request_failed",
        },
        object: "provider_runtime_preflight",
        provider: primaryModel.provider,
        providers: [
          {
            base_url_origin: null,
            blocker_code: "preflight_request_failed",
            configured: false,
            latency_ms: null,
            message:
              error instanceof Error
                ? error.message
                : t("chat.providerPreflightFailed"),
            model: primaryModel.id,
            provider: primaryModel.provider,
            reachable: false,
            status: "upstream_unreachable",
            status_code: null,
          },
        ],
        summary: {
          blocked_count: 1,
          provider_not_configured_count: 0,
          ready_count: 0,
          upstream_unreachable_count: 1,
        },
      });
    } finally {
      if (requestId === providerPreflightRequestRef.current) {
        setIsCheckingProvider(false);
      }
    }
  }

  async function copyFirstSuccessEvidence() {
    if (!lastEvidence) {
      return;
    }

    await navigator.clipboard.writeText(
      JSON.stringify(
        {
          chat_first_success_evidence: lastEvidence,
          copied_at: new Date().toISOString(),
          page_url: window.location.href,
        },
        null,
        2,
      ),
    );
    setStatus(t("chat.firstSuccessCopied"));
  }

  async function copyUsageLedgerResult() {
    if (!usageLedgerResult) {
      return;
    }

    await navigator.clipboard.writeText(
      JSON.stringify(
        {
          chat_usage_ledger_result: usageLedgerResult,
        },
        null,
        2,
      ),
    );
    setStatus(t("chat.usageLedgerCopied"));
  }

  async function copyFailureRecovery() {
    if (!lastFailure) {
      return;
    }

    await navigator.clipboard.writeText(
      JSON.stringify(
        {
          chat_failure_recovery: lastFailure,
        },
        null,
        2,
      ),
    );
    setStatus(t("chat.failureRecoveryCopied"));
  }

  function useDashboardHandoffPrompt() {
    if (!dashboardHandoff) {
      return;
    }

    setPrompt(dashboardHandoff.prompt);
    addModelToRoom(dashboardHandoff.model);
    setStatus(t("chat.dashboardHandoffPromptReady"));
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsModelPickerOpen(false);
        setIsParamsPanelOpen(false);
      }
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "j") {
        event.preventDefault();
        setPickerCategory(null);
        setFreeModelsOnly(false);
        setIsModelPickerOpen((current) => !current);
      }
      if (event.key === "/" && !isSending) {
        event.preventDefault();
        createRoom();
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [
    createRoom,
    isSending,
    requestFocusAfterSidebarChange,
  ]);

  function clearDashboardHandoff() {
    if (handoffStorageKey) window.localStorage.removeItem(handoffStorageKey);
    setDashboardHandoff(null);
    setStatus(t("chat.dashboardHandoffCleared"));
  }

  function editTranscriptMessage(messageId: string, content: string) {
    if (isSending || !activeRoom) return;
    setRooms((current) => current.map((room) => room.id === activeRoom.id ? {
      ...room, updatedAt: new Date().toISOString(),
      messages: room.messages.map((message) => message.id === messageId ? { ...message, content } : message),
    } : room));
  }

  function deleteTranscriptMessage(messageId: string) {
    if (isSending || !activeRoom) return;
    setRooms((current) => current.map((room) => room.id === activeRoom.id ? {
      ...room, updatedAt: new Date().toISOString(),
      messages: room.messages.filter((message) => message.id !== messageId),
    } : room));
  }

  function exportActiveRoom() {
    if (!activeRoom) return;
    downloadRoomFile(
      serializeChatRoom(activeRoom),
      "application/json;charset=utf-8",
      createChatRoomExportFilename(activeRoom.title),
    );
    setStatus(`${t("chat.roomExported")} ${t("chat.roomExportSensitiveNotice")}`);
  }

  function getActiveRoomMarkdown() {
    if (!activeRoom) return;
    downloadRoomFile(
      serializeChatRoomMarkdown(activeRoom),
      "text/markdown;charset=utf-8",
      createChatRoomMarkdownFilename(activeRoom.title),
    );
    setStatus(
      `${t("chat.roomMarkdownExported")} ${t("chat.roomExportSensitiveNotice")}`,
    );
  }

  function downloadRoomFile(content: string, type: string, filename: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  async function prepareRoomImport(file: File) {
    if (file.size > 1024 * 1024) {
      setStatus(t("chat.roomImportError.invalid_size"));
      return;
    }
    try {
      const result = parseChatRoom(await file.text());
      if (!result.ok) {
        setStatus(roomImportErrorMessage(result.reason, t));
        return;
      }
      setStatus(null);
      setPendingRoomImport(result.room);
    } catch {
      setStatus(t("chat.roomImportReadFailed"));
    }
  }

  function confirmRoomImport() {
    if (!pendingRoomImport) return;
    setRooms((current) => [pendingRoomImport, ...current].slice(0, 20));
    setActiveRoomId(pendingRoomImport.id);
    setPendingRoomImport(null);
    setStatus(t("chat.roomImported"));
  }

  return (
    <div className="chat-reference-page">
      <SiteHeader />
      <main
        className={`chat-workbench ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
        data-chat-workbench="ready"
      >
        <ChatSidebar
          key={`${userId ?? "guest"}:${workspaceId ?? "default"}`}
          closeButtonRef={sidebarCloseButtonRef}
          expanded={!sidebarCollapsed}
          modal={mobileSidebar && !sidebarCollapsed}
          onToggleSidebar={() => {
            requestFocusAfterSidebarChange("opener");
            setSidebarCollapsed(true);
          }}
          footer={
            <ChatWorkspaceSelector
              workspaceId={workspaceId}
              userId={userId}
              disabled={isSending}
              onResolvedWorkspaceIdChange={setResolvedWorkspaceId}
            />
          }
          activeRoomId={activeRoomId}
          editingRoomId={editingRoomId}
          editingRoomTitle={editingRoomTitle}
          onDelete={(roomId) => void deleteRoom(roomId)}
          onEditingRoomTitleChange={setEditingRoomTitle}
          onNew={createRoom}
          onQuery={setRoomSearch}
          onRename={startRoomRename}
          onRenameCancel={cancelRoomRename}
          onRenameKeyDown={handleRoomTitleKeyDown}
          onRenameSave={commitRoomRename}
          onSelect={(roomId) => {
            setActiveRoomId(roomId);
            if (mobileSidebar) {
              requestFocusAfterSidebarChange("composer");
              setSidebarCollapsed(true);
            }
          }}
          query={roomSearch}
          roomActionStatus={roomActionStatus}
          rooms={rooms}
          roomSyncStatus={roomSyncStatus}
          sidebarRef={sidebarRef}
          visibleRooms={visibleRooms}
        />
        {!sidebarCollapsed ? (
          <button
            aria-label={t("chat.toggleSidebar")}
            className="chat-sidebar-scrim"
            data-chat-sidebar-scrim="true"
            onClick={() => {
              requestFocusAfterSidebarChange("opener");
              setSidebarCollapsed(true);
            }}
            type="button"
          />
        ) : null}

        <section className="chat-main">
          <header className="chat-topbar">
            {sidebarCollapsed && (
              <button
                type="button"
                className="chat-icon-button"
                aria-controls="chat-room-sidebar"
                aria-expanded={false}
                aria-label={t("chat.toggleSidebar")}
                onClick={() => {
                  requestFocusAfterSidebarChange("sidebar");
                  setSidebarCollapsed(false);
                }}
                ref={sidebarOpenButtonRef}
              >
                <PanelLeft size={18} />
              </button>
            )}
            <ModelTabs
              modelPickerOpen={isModelPickerOpen}
              models={selectedInstances.map(({ id, modelId }) => ({
                id,
                iconUrl: getChatModelIconUrl(catalog.models.find((model) => model.id === modelId) ?? { id: modelId }),
                color: modelColors[id],
                hidden: hiddenModels[id],
                reasoningEnabled: reasoningEnabledByModel[id],
                reasoningSupported: catalog.models.find((model) => model.id === modelId)?.supportedParameters.includes("reasoning"),
                name: catalog.models.find((model) => model.id === modelId)?.name ?? modelId,
                unavailable: catalog.status === "ready" && unavailableIds.includes(modelId),
              }))}
              onAdd={() => {
                setPickerCategory(null);
                setFreeModelsOnly(false);
                setModelPickerSearch("");
                setIsModelPickerOpen((current) => !current);
              }}
              disabled={isSending}
              allowRemoveLast
              onOpenParameters={() => setIsParamsPanelOpen(true)}
              onColorChange={(id, color) => setModelColors((current) => ({ ...current, [id]: color }))}
              onToggleVisibility={(id) => setHiddenModels((current) => ({ ...current, [id]: !current[id] }))}
              onToggleReasoning={(id) => setReasoningEnabledByModel((current) => ({ ...current, [id]: !current[id] }))}
              onRemove={removeModelFromRoom}
              onDuplicate={duplicateModelInRoom}
            />
            <section
              className="chat-session-readiness"
              data-chat-session-readiness={
                gatewayKeyReady && providerReady ? "ready" : "needs-action"
              }
            >
              <div>
                <span>{t("chat.sessionRoom")}</span>
                <strong>{activeRoom?.title ?? t("chat.newRoomTitle")}</strong>
              </div>
              <div>
                <span>{t("chat.sessionFirstRequest")}</span>
                <strong>
                  {firstRequestReadyCount}/3 {t("chat.sessionReadyChecks")}
                </strong>
              </div>
            </section>
            <ModelPickerModal
              storageKey={userId ? `ai-gateway:chat-model-pins:v1:${encodeURIComponent(userId)}:${workspaceId ? encodeURIComponent(workspaceId) : "default"}` : undefined}
              onClose={() => setIsModelPickerOpen(false)}
              onPick={(modelId) => {
                addModelToRoom(modelId, freeModelsOnly);
                setIsModelPickerOpen(false);
              }}
              emptyLabel={
                catalog.status === "signed_out"
                  ? t("modelSelection.signed_out")
                  : freeModelsOnly ? t("chatCredits.noFreeModels") : undefined
              }
              countLabel={
                catalog.status === "signed_out" && catalog.models.length === 0
                  ? t("common.signIn")
                  : undefined
              }
              onQuery={setModelPickerSearch}
              open={isModelPickerOpen}
              query={modelPickerSearch}
              results={modelPickerResults}
              allModels={modelPickerCatalog}
              freeOnly={freeModelsOnly}
              onFreeOnlyChange={setFreeModelsOnly}
              metadata={Object.fromEntries(modelPickerCatalog.map((model) => [model.id, {
                createdAt: model.catalogCreatedAt,
                available: "discoveryOnly" in model && model.discoveryOnly
                  ? undefined
                  : model.billingMode === "external_byok" ? true : undefined,
                discoveryOnly: "discoveryOnly" in model && model.discoveryOnly === true,
              }]))}
              selectedModelIds={selectedModelIds}
            />
            <div className="chat-toolbar-end">
              <select
                aria-label={t("chatReference.viewMode")}
                value={viewMode}
                onChange={(event) => setViewMode(event.target.value)}
              >
                <option value="list">{t("chatReference.list")}</option>
                <option value="columns">{t("chatReference.columns")}</option>
              </select>
              <RoomSettingsMenu
                disabled={isSending ? true : {
                  duplicateRoom: !activeRoom,
                  exportRoom: !activeRoom,
                  getMarkdown: !activeRoom,
                  clearModels: !activeRoom?.modelIds.length,
                  clearChat: !activeRoom?.messages.length,
                }}
                labels={{
                  menu: t("chat.roomSettings"),
                  parameters: t("chat.roomSettingsParameters"),
                  displayPreferences: t("chat.displayPreferences"),
                  duplicateRoom: t("chat.roomSettingsDuplicate"),
                  exportRoom: t("chat.roomSettingsExport"),
                  getMarkdown: t("chat.roomSettingsGetMarkdown"),
                  importRoom: t("chat.roomSettingsImport"),
                  clearModels: t("chat.roomSettingsClearModels"),
                  clearChat: t("chat.roomSettingsClearChat"),
                  confirmClearModels: t("chat.roomSettingsConfirmClearModels"),
                  confirmClearChat: t("chat.roomSettingsConfirmClearChat"),
                  cancel: t("chat.roomSettingsCancel"),
                  confirm: t("chat.roomSettingsConfirm"),
                }}
                onOpenParameters={() => {
                  setIsParamsPanelOpen(true);
                  window.requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLInputElement>(
                        ".chat-advanced-params-number",
                      )
                      ?.focus(),
                  );
                }}
                onOpenDisplayPreferences={() =>
                  setIsDisplayPreferencesOpen(true)
                }
                onDuplicateRoom={duplicateActiveRoom}
                onExportRoom={exportActiveRoom}
                onGetMarkdown={getActiveRoomMarkdown}
                onImportRoom={(file) => void prepareRoomImport(file)}
                onClearModels={clearActiveRoomModels}
                onClearChat={clearActiveRoomMessages}
              />
            </div>
            <SessionZdrControl
              disabled={isSending}
              enabled={sessionZdrEnabled}
              labels={{
                title: t("chat.sessionZdrTitle"),
                description: t("chat.sessionZdrDescription"),
                enabled: t("chat.sessionZdrEnabled"),
                disabled: t("chat.sessionZdrDisabled"),
              }}
              onChange={setSessionZdrEnabled}
            />
            <SessionHistoryControl
              disabled={isSending}
              enabled={historySavingEnabled}
              signedIn={Boolean(userId)}
              labels={{
                title: t("chat.sessionHistoryTitle"),
                description: t("chat.sessionHistoryDescription"),
                enabled: t("chat.sessionHistoryEnabled"),
                disabled: t("chat.sessionHistoryDisabled"),
                existingHistoryUnchanged: t(
                  "chat.sessionHistoryExistingUnchanged",
                ),
                deleteSavedHistory: t("chat.sessionHistoryDelete"),
                confirmDeleteSavedHistory: t(
                  "chat.sessionHistoryConfirmDelete",
                ),
                cancel: t("chat.roomSettingsCancel"),
                confirm: t("chat.sessionHistoryDeleteConfirm"),
                exportAccountHistory: t("chat.sessionHistoryExport"),
                exportAccountHistorySignInRequired: t(
                  "chat.sessionHistoryExportSignInRequired",
                ),
                exportingAccountHistory: t("chat.sessionHistoryExporting"),
                accountHistoryExported: t("chat.sessionHistoryExported"),
                accountHistoryExportFailed: t(
                  "chat.sessionHistoryExportFailed",
                ),
              }}
              onEnabledChange={(enabled) =>
                setHistorySavingPreference({ enabled, scopeKey: historyScopeKey })
              }
              onDeleteSavedHistory={() => void deleteAllSavedRooms()}
            />
            {(catalog.status !== "ready" ||
              unavailableIds.length > 0) && (
              <div className="chat-catalog-status">
                <ModelSelectionStatus
                  catalog={catalog}
                  unavailableIds={unavailableIds}
                />
              </div>
            )}
            <section
              className={`chat-provider-preflight ${
                primaryProviderPreflight?.status === "ready"
                  ? "ready"
                  : "blocked"
              }`}
              data-chat-provider-preflight="true"
              data-chat-provider-preflight-status={
                primaryProviderPreflight?.status ?? "checking"
              }
            >
              <div>
                {primaryProviderPreflight?.status === "ready" ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <AlertTriangle size={16} />
                )}
                <span>{t("chat.providerPreflightTitle")}</span>
                <strong>
                  {isCheckingProvider
                    ? t("chat.providerPreflightChecking")
                    : providerPreflightTitle(
                        primaryProviderPreflight?.status,
                        t,
                      )}
                </strong>
              </div>
              <p>
                {providerPreflightMessage(primaryProviderPreflight, t)}
                {primaryProviderPreflight?.latency_ms !== null &&
                primaryProviderPreflight?.latency_ms !== undefined
                  ? ` · ${primaryProviderPreflight.latency_ms}ms`
                  : ""}
              </p>
              <button
                data-chat-provider-preflight-refresh="true"
                disabled={isCheckingProvider}
                onClick={() => void refreshProviderPreflight()}
                type="button"
              >
                {t("chat.providerPreflightRetry")}
              </button>
            </section>
          </header>

          <div className="chat-stage">
            {activeRoom?.messages.length ? (
              <div
                aria-busy={isSending}
                aria-live="polite"
                aria-relevant="additions text"
                className="chat-transcript"
                data-chat-transcript="true"
                data-chat-display-density={displayPreferences.density}
                data-chat-display-line-width={displayPreferences.lineWidth}
                role="log"
              >
                {viewMode === "columns" ? (
                  <CompareColumns
                    columns={buildCompareColumns(
                      activeRoom.messages.filter((message) => !modelInstanceKey(message) || !hiddenModels[modelInstanceKey(message)!]),
                      selectedInstances
                        .filter((instance) => !hiddenModels[instance.id])
                        .map((instance) => ({ id: instance.modelId, instanceId: instance.id })),
                    )}
                    onRegenerate={regenerateMessage}
                    modelColors={modelColors}
                    modelNames={Object.fromEntries(catalog.models.map((model) => [model.id, model.name]))}
                    onEdit={editTranscriptMessage}
                    onBranch={branchRoom}
                    onDelete={deleteTranscriptMessage}
                    actionsDisabled={isSending}
                  />
                ) : (
                  activeRoom.messages.filter((message) => !modelInstanceKey(message) || !hiddenModels[modelInstanceKey(message)!]).map((message) => (
                    <MessageBubble
                      key={message.id}
                      messageId={message.id}
                      role={message.role}
                      content={message.content}
                      modelId={message.modelId}
                      modelName={catalog.models.find((model) => model.id === message.modelId)?.name}
                      totalTokens={message.totalTokens}
                      generationId={message.generationId}
                      actionsDisabled={isSending}
                      onEdit={(content) => editTranscriptMessage(message.id, content)}
                      onBranch={() => branchRoom(message.id)}
                      onDelete={() => deleteTranscriptMessage(message.id)}
                      modelColor={modelInstanceKey(message) ? modelColors[modelInstanceKey(message)!] : undefined}
                      timestamp={message.createdAt}
                      status={message.status}
                      toolCalls={message.toolCalls}
                      onRegenerate={
                        message.role === "assistant" &&
                        message.status !== "pending" &&
                        message ===
                          [...activeRoom.messages]
                            .reverse()
                            .find(
                              (item) =>
                                item.role === "assistant" &&
                                modelInstanceKey(item) === modelInstanceKey(message),
                            )
                          ? () => regenerateMessage(message.modelId, modelInstanceKey(message))
                          : undefined
                      }
                    />
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>
            ) : (
              <EmptyState
                providers={Object.fromEntries(
                  ["flagship", "roleplay", "coding", "reasoning"].map(
                    (category) => [
                      category,
                      [
                        ...new Set(
                          (category === "reasoning"
                            ? catalog.models.filter((model) =>
                                model.categories.includes("reasoning"),
                              )
                            : category === "coding"
                              ? catalog.models.filter((model) =>
                                  model.categories.includes("coding"),
                                )
                              : catalog.models
                          ).map((model) => model.id.split("/")[0]),
                        ),
                      ].slice(0, 4),
                    ],
                  ),
                )}
                onPickCategory={(category) => {
                  setFreeModelsOnly(false);
                  setPickerCategory(category);
                  setModelPickerSearch("");
                  setIsModelPickerOpen(true);
                }}
              />
            )}
          </div>

          <footer className="chat-composer-shell" data-chat-composer="true">
            {dashboardHandoff ? (
              <section
                className="chat-dashboard-handoff"
                data-chat-dashboard-key-handoff="true"
              >
                <div>
                  <KeyRound size={17} />
                  <span>{t("chat.dashboardHandoffEyebrow")}</span>
                  <strong>{t("chat.dashboardHandoffTitle")}</strong>
                  <p>
                    {t("chat.dashboardHandoffBody").replace(
                      "{model}",
                      dashboardHandoff.model,
                    )}
                  </p>
                  <dl
                    className="chat-dashboard-handoff-readiness"
                    data-chat-dashboard-handoff-readiness="ready"
                  >
                    <div>
                      <dt>{t("chat.dashboardHandoffKey")}</dt>
                      <dd>
                        {dashboardHandoff.key_last4
                          ? `...${dashboardHandoff.key_last4}`
                          : t("chat.dashboardHandoffKeyBrowser")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("chat.dashboardHandoffEndpoint")}</dt>
                      <dd>{dashboardHandoff.endpoint}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.dashboardHandoffKeyType")}</dt>
                      <dd>{t("chat.dashboardHandoffPlatformKey")}</dd>
                    </div>
                  </dl>
                </div>
                <div>
                  <button
                    data-chat-dashboard-handoff-use-prompt="true"
                    onClick={useDashboardHandoffPrompt}
                    type="button"
                  >
                    {t("chat.dashboardHandoffUsePrompt")}
                  </button>
                  <button
                    data-chat-dashboard-handoff-send="true"
                    disabled={isSending}
                    onClick={() => void sendPrompt(dashboardHandoff.prompt)}
                    type="button"
                  >
                    {t("chat.dashboardHandoffSend")}
                  </button>
                  <button onClick={clearDashboardHandoff} type="button">
                    {t("chat.dashboardHandoffDismiss")}
                  </button>
                </div>
              </section>
            ) : null}
            <section
              className={`chat-first-success-evidence ${lastEvidence ? "ready" : "pending"}`}
              data-chat-first-success-evidence="true"
            >
              <div>
                <CheckCircle2 size={17} />
                <span>{t("chat.firstSuccessEvidence")}</span>
                <strong>
                  {lastEvidence?.model ?? t("chat.firstSuccessPending")}
                </strong>
              </div>
              <div>
                {lastEvidence ? (
                  <>
                    <a
                      data-chat-first-success-dashboard-receipt="usage"
                      href={lastEvidence.dashboard_hrefs.usage}
                    >
                      {t("chat.openActivity")}
                    </a>
                    <a
                      data-chat-first-success-dashboard-receipt="billing"
                      href={lastEvidence.dashboard_hrefs.billing}
                    >
                      {t("chat.openBilling")}
                    </a>
                    <a
                      data-chat-first-success-dashboard-receipt="api-keys"
                      href={lastEvidence.dashboard_hrefs.api_keys}
                    >
                      {t("chat.openApiKeys")}
                    </a>
                  </>
                ) : null}
                <button
                  data-chat-first-success-copy="true"
                  disabled={!lastEvidence}
                  onClick={() => void copyFirstSuccessEvidence()}
                  type="button"
                >
                  <Copy size={15} />
                  {t("chat.copyEvidence")}
                </button>
              </div>
            </section>

            {usageLedgerResult ? (
              <section
                className={`chat-usage-ledger-result ${usageLedgerResult.ledger_status}`}
                data-chat-usage-ledger-result={usageLedgerResult.ledger_status}
              >
                <div className="chat-usage-ledger-result-header">
                  <div>
                    <CheckCircle2 size={17} />
                    <span>{t("chat.usageLedgerEyebrow")}</span>
                    <strong>{t("chat.usageLedgerTitle")}</strong>
                  </div>
                  <button
                    data-chat-usage-ledger-copy="true"
                    onClick={() => void copyUsageLedgerResult()}
                    type="button"
                  >
                    <Copy size={15} />
                    {t("chat.usageLedgerCopy")}
                  </button>
                </div>
                <dl data-chat-usage-ledger-diagnostics="true">
                  <div>
                    <dt>{t("chat.usageLedgerGeneration")}</dt>
                    <dd>{usageLedgerResult.response_id}</dd>
                  </div>
                  <div>
                    <dt>{t("chat.usageLedgerUsage")}</dt>
                    <dd>
                      {formatUsageTokenSummary(
                        usageLedgerResult.usage_summary,
                        t,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("chat.usageLedgerBillingStatus")}</dt>
                    <dd>
                      {usageLedgerResult.ledger_status === "linked"
                        ? t("chat.usageLedgerLinked")
                        : t("chat.usageLedgerPending")}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("chat.usageLedgerSupportReceipt")}</dt>
                    <dd>
                      {usageLedgerResult.support_action_log_id ??
                        t("chat.usageLedgerSupportPending")}
                    </dd>
                  </div>
                </dl>
                <div
                  className="chat-usage-ledger-result-actions"
                  data-chat-usage-ledger-actions="true"
                >
                  <a href={usageLedgerResult.activity_href}>
                    {t("chat.usageLedgerOpenActivity")}
                  </a>
                  <a href={usageLedgerResult.billing_href}>
                    {t("chat.usageLedgerOpenBilling")}
                  </a>
                  {usageLedgerResult.support_action_log_href ? (
                    <a href={usageLedgerResult.support_action_log_href}>
                      {t("chat.usageLedgerOpenReceipt")}
                    </a>
                  ) : null}
                  {usageLedgerResult.support_export_href ? (
                    <a href={usageLedgerResult.support_export_href}>
                      {t("chat.usageLedgerOpenSupportExport")}
                    </a>
                  ) : null}
                </div>
              </section>
            ) : null}

            <section
              hidden
              className={`chat-first-response-proof ${
                lastEvidence ? "success" : lastFailure ? "blocked" : "pending"
              }`}
              data-chat-first-response-proof={
                lastEvidence ? "success" : lastFailure ? "blocked" : "pending"
              }
            >
              <div className="chat-first-response-proof-header">
                <div>
                  {lastEvidence ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <AlertTriangle size={17} />
                  )}
                  <span>{t("chat.firstResponseProofTitle")}</span>
                  <strong>
                    {lastEvidence
                      ? t("chat.firstResponseProofSuccess")
                      : lastFailure
                        ? t("chat.firstResponseProofBlocked")
                        : t("chat.firstResponseProofPending")}
                  </strong>
                </div>
                <button
                  data-chat-first-response-proof-copy="true"
                  disabled={!lastEvidence && !lastFailure}
                  onClick={() =>
                    lastEvidence
                      ? void copyFirstSuccessEvidence()
                      : void copyFailureRecovery()
                  }
                  type="button"
                >
                  <Copy size={15} />
                  {t("chat.firstResponseCopyProof")}
                </button>
              </div>
              <dl data-chat-first-response-proof-diagnostics="true">
                <div>
                  <dt>{t("chat.firstResponseStatus")}</dt>
                  <dd>
                    {lastEvidence?.first_response_status ??
                      lastFailure?.first_response_status ??
                      "pending"}
                  </dd>
                </div>
                <div>
                  <dt>{t("chat.firstResponseModel")}</dt>
                  <dd>
                    {lastEvidence?.model ??
                      lastFailure?.model ??
                      displayedModelId}
                  </dd>
                </div>
                <div>
                  <dt>{t("chat.firstResponseProviderStatus")}</dt>
                  <dd>
                    {providerPreflightTitle(
                      lastEvidence?.provider_runtime_status ??
                        lastFailure?.provider_runtime_status ??
                        primaryProviderPreflight?.status ??
                        undefined,
                      t,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("chat.firstResponseProviderBlocker")}</dt>
                  <dd>
                    {lastEvidence?.provider_blocker_code ??
                      lastFailure?.provider_blocker_code ??
                      t("chat.firstResponseNoBlocker")}
                  </dd>
                </div>
                <div>
                  <dt>{t("chat.firstResponseReceipt")}</dt>
                  <dd>
                    {lastSupportReceipt?.action_log_id ??
                      supportReceiptStatus ??
                      t("chat.failureSupportPending")}
                  </dd>
                </div>
                <div>
                  <dt>{t("chat.firstResponseNextStep")}</dt>
                  <dd>
                    {lastEvidence
                      ? t("chat.firstResponseNextUse")
                      : lastFailure
                        ? failurePrimaryAction(lastFailure.recovery_kind, t)
                        : t("chat.firstResponseNextSend")}
                  </dd>
                </div>
              </dl>
              {lastFailure?.provider_recovery_actions.length ? (
                <div
                  className="chat-first-response-proof-actions"
                  data-chat-first-response-provider-actions="true"
                >
                  {lastFailure.provider_recovery_actions.map((action) => (
                    <a
                      href={action.href}
                      key={`${action.href}-${action.label}`}
                    >
                      {action.label}
                    </a>
                  ))}
                </div>
              ) : null}
            </section>

            {lastFailure ? (
              <section
                className="chat-failure-recovery"
                data-chat-failure-recovery="true"
                data-chat-failure-recovery-kind={lastFailure.recovery_kind}
              >
                {/* Consumer error bubble — clean, compact, in-thread */}
                <div className="chat-consumer-error-bubble">
                  <div className="chat-consumer-error-bubble-header">
                    {(() => {
                      const Icon = consumerFailureIcon(
                        lastFailure.recovery_kind,
                      );
                      return <Icon size={18} />;
                    })()}
                    <strong>
                      {consumerFailureTitle(lastFailure.recovery_kind, t)}
                    </strong>
                  </div>
                  <p className="chat-consumer-error-bubble-body">
                    {consumerFailureBody(lastFailure.recovery_kind, t)}
                  </p>
                  <div className="chat-consumer-error-bubble-actions">
                    {lastFailure.recovery_kind === "provider_not_configured" ? (
                      <button
                        className="chat-consumer-error-bubble-primary"
                        disabled={isSending}
                        onClick={() => setIsModelPickerOpen(true)}
                        type="button"
                      >
                        {t("chat.consumerFailureAction.changeModel")}
                      </button>
                    ) : consumerFailureIsAuthKind(lastFailure.recovery_kind) ? (
                      <>
                        <a
                          className="chat-consumer-error-bubble-primary"
                          href="/settings/providers"
                        >
                          <KeyRound size={14} />
                          {t("chat.consumerFailureAction.fixKey")}
                        </a>
                        <button
                          className="chat-consumer-error-bubble-secondary"
                          disabled={isSending || !lastFailure.retry_available}
                          onClick={retryLastFailedRequest}
                          type="button"
                        >
                          {t("chat.consumerFailureAction.retry")}
                        </button>
                      </>
                    ) : lastFailure.recovery_kind === "model_scope" ? (
                      <>
                        <button
                          className="chat-consumer-error-bubble-primary"
                          disabled={isSending}
                          onClick={() => setIsModelPickerOpen(true)}
                          type="button"
                        >
                          <BotOff size={14} />
                          {t("chat.consumerFailureAction.changeModel")}
                        </button>
                        <a
                          className="chat-consumer-error-bubble-secondary"
                          href="/settings/keys"
                        >
                          {t("chat.consumerFailureAction.fixKey")}
                        </a>
                      </>
                    ) : lastFailure.recovery_kind === "unknown" ? (
                      <>
                        <button
                          className="chat-consumer-error-bubble-primary"
                          disabled={isSending || !lastFailure.retry_available}
                          onClick={retryLastFailedRequest}
                          type="button"
                        >
                          <Send size={14} />
                          {t("chat.consumerFailureAction.retry")}
                        </button>
                        <a
                          className="chat-consumer-error-bubble-secondary"
                          href="/support"
                        >
                          {t("chat.consumerFailureAction.contactSupport")}
                        </a>
                      </>
                    ) : (
                      <button
                        className="chat-consumer-error-bubble-primary"
                        disabled={isSending || !lastFailure.retry_available}
                        onClick={retryLastFailedRequest}
                        type="button"
                      >
                        <Send size={14} />
                        {t("chat.consumerFailureAction.retry")}
                      </button>
                    )}
                  </div>
                </div>

                {isChatBillingFailure(lastFailure) ? (
                  <div
                    className="chat-billing-recovery-grid"
                    data-chat-billing-recovery="true"
                  >
                    <div className="chat-billing-recovery-heading">
                      <strong>{t("chat.billingRecoveryTitle")}</strong>
                      <p>{t("chat.billingRecoveryBody")}</p>
                    </div>
                    <div className="chat-billing-recovery-items">
                      {chatBillingRecoveryItems.map((item) => (
                        <a
                          className={`chat-billing-recovery-item ${
                            item.ready ? "is-ready" : "needs-action"
                          }`}
                          data-chat-billing-recovery-item={item.key}
                          href={item.href}
                          key={item.key}
                        >
                          <span>{item.status}</span>
                          <strong>{item.title}</strong>
                          <code>{item.code}</code>
                          <p>{item.body}</p>
                        </a>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Operator / support detail — collapsed by default */}
                <details data-chat-failure-diagnostics-details="true">
                  <summary className="chat-failure-diagnostics-summary">
                    {t("chat.consumerFailureDetails")}
                  </summary>

                  {/* Original operator header section — kept for contracts */}
                  <div className="chat-failure-recovery-header">
                    <div>
                      <AlertTriangle size={17} />
                      <span>{t("chat.failureRecoveryTitle")}</span>
                      <strong>
                        {failureTitle(lastFailure.recovery_kind, t)}
                      </strong>
                    </div>
                    <span data-chat-failure-primary-action="true">
                      {failurePrimaryAction(lastFailure.recovery_kind, t)}
                    </span>
                  </div>
                  <p>{failureBody(lastFailure.recovery_kind, t)}</p>
                  <p
                    className="chat-failure-next-fix"
                    data-chat-failure-next-fix="true"
                  >
                    <span>{t("chat.failureNextFixLabel")}</span>
                    {lastFailure.next_fix}
                  </p>

                  <div
                    className="chat-provider-runtime-repair"
                    data-chat-provider-runtime-repair="true"
                    data-chat-provider-runtime-repair-status={
                      lastFailure.provider_runtime_repair.status ?? "unknown"
                    }
                  >
                    <div>
                      <span>{t("chat.providerRuntimeRepairEyebrow")}</span>
                      <strong>{t("chat.providerRuntimeRepairTitle")}</strong>
                      <p>{lastFailure.provider_runtime_repair.message}</p>
                    </div>
                    <dl data-chat-provider-runtime-repair-diagnostics="true">
                      <div>
                        <dt>{t("chat.providerRuntimeRepairProvider")}</dt>
                        <dd>
                          {lastFailure.provider_runtime_repair.provider ??
                            t("chat.providerRuntimeRepairUnknownValue")}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("chat.providerRuntimeRepairStatus")}</dt>
                        <dd>
                          {providerPreflightTitle(
                            lastFailure.provider_runtime_repair.status ??
                              undefined,
                            t,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("chat.providerRuntimeRepairBlocker")}</dt>
                        <dd>
                          {lastFailure.provider_runtime_repair.blocker_code ??
                            t("chat.firstResponseNoBlocker")}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("chat.providerRuntimeRepairConfigured")}</dt>
                        <dd>
                          {lastFailure.provider_runtime_repair.configured ===
                          null
                            ? t("chat.providerRuntimeRepairUnknownValue")
                            : lastFailure.provider_runtime_repair.configured
                              ? t("chat.providerRuntimeRepairYes")
                              : t("chat.providerRuntimeRepairNo")}
                        </dd>
                      </div>
                    </dl>
                    <a
                      data-chat-provider-runtime-repair-primary="true"
                      href={lastFailure.provider_runtime_repair.href}
                    >
                      {lastFailure.provider_runtime_repair.label}
                    </a>
                  </div>
                  <dl data-chat-failure-diagnostics="true">
                    <div>
                      <dt>{t("chat.failureStatus")}</dt>
                      <dd>
                        {lastFailure.http_status || t("chat.failureNetwork")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureCode")}</dt>
                      <dd>{lastFailure.error_code}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureProviderKind")}</dt>
                      <dd>{lastFailure.provider_failure_kind ?? "n/a"}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureProviderRequestId")}</dt>
                      <dd>{lastFailure.provider_request_id ?? "n/a"}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureRetryAfter")}</dt>
                      <dd>{lastFailure.retry_after ?? "n/a"}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureRetryable")}</dt>
                      <dd>{lastFailure.retryable ? "true" : "false"}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureModel")}</dt>
                      <dd>{lastFailure.model}</dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureProvider")}</dt>
                      <dd>
                        {providerPreflightTitle(
                          primaryProviderPreflight?.status,
                          t,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureSupport")}</dt>
                      <dd>
                        {lastSupportReceipt?.action_log_id ??
                          supportReceiptStatus ??
                          t("chat.failureSupportPending")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("chat.failureEndpoint")}</dt>
                      <dd>{lastFailure.endpoint}</dd>
                    </div>
                  </dl>
                  {lastFailure.stream_diagnostics ? (
                    <StreamDiagnostics
                      diagnostics={lastFailure.stream_diagnostics}
                      generationId={lastFailure.response_id}
                      t={t}
                    />
                  ) : null}
                  <div
                    className="chat-failure-recovery-next"
                    data-chat-failure-next-actions="true"
                  >
                    <button
                      data-chat-failure-retry-first-request="true"
                      disabled={isSending || !lastFailure.retry_available}
                      onClick={retryLastFailedRequest}
                      type="button"
                    >
                      <Send size={15} />
                      {t("chat.failureAction.retryFirstRequest")}
                    </button>
                    {lastFailure.next_actions.map((action) => (
                      <a
                        href={action.href}
                        key={`${action.href}-${action.label}`}
                      >
                        {action.label}
                      </a>
                    ))}
                    <button
                      data-chat-failure-refresh-provider="true"
                      disabled={isCheckingProvider}
                      onClick={() => void refreshProviderPreflight()}
                      type="button"
                    >
                      <Sparkles size={15} />
                      {t("chat.failureAction.refreshProvider")}
                    </button>
                    <button
                      data-chat-failure-recovery-copy="true"
                      onClick={() => void copyFailureRecovery()}
                      type="button"
                    >
                      <Copy size={15} />
                      {t("chat.copyFailureRecovery")}
                    </button>
                  </div>
                </details>
              </section>
            ) : null}

            {lastSupportReceipt || supportReceiptStatus ? (
              <section
                className={`chat-support-evidence ${lastSupportReceipt ? "ready" : "pending"}`}
                data-chat-support-evidence="true"
              >
                <div>
                  <CheckCircle2 size={17} />
                  <span>{t("chat.supportEvidenceTitle")}</span>
                  <strong>
                    {lastSupportReceipt?.action_log_id ?? supportReceiptStatus}
                  </strong>
                </div>
                <div>
                  {lastSupportReceipt ? (
                    <>
                      <a href={lastSupportReceipt.action_log_href}>
                        {t("chat.supportEvidenceOpenReceipt")}
                      </a>
                      <a href={lastSupportReceipt.support_export_href}>
                        {t("chat.supportEvidenceOpenExport")}
                      </a>
                    </>
                  ) : null}
                </div>
              </section>
            ) : null}

            {requestLifecycle ? (
              <section
                className={`chat-request-lifecycle ${requestLifecycle.status}`}
                data-chat-request-lifecycle={requestLifecycle.status}
              >
                <div className="chat-request-lifecycle-header">
                  <div>
                    <Sparkles size={17} />
                    <span>{t("chat.requestLifecycleTitle")}</span>
                    <strong>
                      {requestLifecycleTitle(requestLifecycle, t)}
                    </strong>
                  </div>
                  {requestLifecycle.cancellable ? (
                    <button
                      data-chat-request-stop="true"
                      onClick={stopCurrentRequest}
                      type="button"
                    >
                      <Square size={13} />
                      {t("chat.requestStop")}
                    </button>
                  ) : null}
                </div>
                <dl data-chat-request-lifecycle-diagnostics="true">
                  <div>
                    <dt>{t("chat.requestLifecyclePhase")}</dt>
                    <dd>
                      {requestLifecyclePhaseLabel(requestLifecycle.phase, t)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("chat.requestLifecycleElapsed")}</dt>
                    <dd>{formatElapsedMs(requestLifecycle.elapsed_ms)}</dd>
                  </div>
                  <div>
                    <dt>{t("chat.requestLifecycleModel")}</dt>
                    <dd>{requestLifecycle.model}</dd>
                  </div>
                  <div>
                    <dt>{t("chat.requestLifecycleEndpoint")}</dt>
                    <dd>{requestLifecycle.endpoint}</dd>
                  </div>
                </dl>
              </section>
            ) : null}

            <div
              className="chat-composer-request-strip"
              data-chat-composer-request-strip="true"
            >
              <span>
                <Bot size={14} />
                {displayedModelId}
              </span>
              <span>
                <KeyRound size={14} />
                {t("chat.composerKeyReady")}
              </span>
              <span>{t("chat.composerEndpoint")}</span>
              <span>{t("chat.composerSendHint")}</span>
            </div>

            {status ? (
              <p
                className="chat-status"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {status}
              </p>
            ) : null}
            <AdvancedParamsPanel
              onChange={setParam}
              onSeedChange={setSeed}
              onStopChange={setStop}
              onSystemPromptChange={setSystemPrompt}
              onReset={resetParams}
              open={isParamsPanelOpen}
              params={advancedParams}
            />
            {isBalanceInsufficient ? (
              <p
                className="chat-insufficient-balance"
                data-chat-insufficient-balance="true"
              >
                {t("chat.insufficientBalance")}{" "}
                <a href="/dashboard#credits">{t("chat.rechargeLink")}</a>
              </p>
            ) : null}
            {!activeRoom?.messages.length && (
              <PromptSuggestions
                onUsePrompt={(text) => {
                  setPrompt(text);
                  document
                    .querySelector<HTMLTextAreaElement>(
                      ".chat-composer-textarea",
                    )
                    ?.focus();
                }}
              />
            )}
            <Composer
              inputRef={composerInputRef}
              acceptedAttachmentKinds={acceptedAttachmentKinds}
              attachments={attachments}
              datetimeEnabled={datetimeEnabled}
              memoryEnabled={runtimeSettings.memoryEnabled}
              memoryMaxMessages={runtimeSettings.memoryMaxMessages}
              runtimeSettingsDisabled={runtimeSettings.loading || runtimeSettings.saving || !runtimeSettings.canWrite}
              workspaceId={resolvedWorkspaceId}
              balanceLabel={balanceLabel}
              canRetry={
                modelSelectionReady && Boolean(lastFailure?.retry_available)
              }
              disabled={!modelSelectionReady}
              costLabel={costLabel}
              onChange={setPrompt}
              onAttachmentsChange={setAttachments}
              onConfigureTools={() => {
                const toolsWorkspaceId = resolvedWorkspaceId ?? workspaceId;
                window.location.href = toolsWorkspaceId
                  ? `/dashboard?workspace_id=${encodeURIComponent(toolsWorkspaceId)}#plugins`
                  : "/dashboard#plugins";
              }}
              onDatetimeEnabledChange={(enabled) => {
                void runtimeSettings.setDatetimeEnabled(enabled)
              }}
              onMemoryChange={(enabled, maxMessages) => {
                void runtimeSettings.setMemory(enabled, maxMessages)
              }}
              onRetry={retryLastFailedRequest}
              onSend={() => {
                if (!modelSelectionReady) return;
                void sendPrompt();
                void fetchBalance();
              }}
              onStop={stopCurrentRequest}
              onToggleParams={() => setIsParamsPanelOpen((current) => !current)}
              paramsActive={isParamsPanelOpen}
              sending={isSending}
              value={prompt}
            />
            <p className="chat-disclaimer">{t("chatReference.disclaimer")}</p>
          </footer>
        </section>
      </main>
      {isInsufficientChatCredits(lastFailure) &&
      lastFailure &&
      lastFailure.room_id === activeRoom?.id &&
      dismissedCreditsFailure !== lastFailure.created_at ? (
        <InsufficientCreditsDialog
          onClose={() => setDismissedCreditsFailure(lastFailure.created_at)}
          onFreeModels={() => {
            setDismissedCreditsFailure(lastFailure.created_at);
            setPickerCategory(null);
            setFreeModelsOnly(true);
            setModelPickerSearch("");
            setIsModelPickerOpen(true);
          }}
        />
      ) : null}
      {pendingRoomImport ? (
        <RoomImportReviewDialog
          labels={{
            cancel: t("chat.roomSettingsCancel"),
            confirm: t("chat.roomImportConfirm"),
            messages: t("chat.roomImportMessages"),
            models: t("chat.roomImportModels"),
            notice: t("chat.roomImportSyncNotice"),
            title: t("chat.roomImportReview"),
          }}
          room={{
            messageCount: pendingRoomImport.messages.length,
            modelCount: pendingRoomImport.modelIds.length,
            title: pendingRoomImport.title,
          }}
          onCancel={() => setPendingRoomImport(null)}
          onConfirm={confirmRoomImport}
        />
      ) : null}
      <DisplayPreferencesDialog
        labels={{
          title: t("chat.displayPreferences"),
          description: t("chat.displayPreferencesDescription"),
          density: t("chat.displayDensity"),
          comfortable: t("chat.displayDensityComfortable"),
          compact: t("chat.displayDensityCompact"),
          lineWidth: t("chat.displayLineWidth"),
          standard: t("chat.displayLineWidthStandard"),
          wide: t("chat.displayLineWidthWide"),
          close: t("chat.displayPreferencesClose"),
        }}
        onChange={(nextPreferences) => {
          setDisplayPreferences(nextPreferences);
          writeChatDisplayPreferences(
            userId ?? "guest",
            workspaceId ?? "default",
            nextPreferences,
          );
        }}
        onClose={closeDisplayPreferences}
        open={isDisplayPreferencesOpen}
        value={displayPreferences}
      />
    </div>
  );
}

function roomImportErrorMessage(
  reason: ChatRoomImportErrorReason,
  t: (key: string) => string,
) {
  return t(`chat.roomImportError.${reason}`);
}

function formatElapsedMs(value: number) {
  if (value < 1_000) {
    return `${Math.max(0, Math.round(value))}ms`;
  }

  return `${(value / 1_000).toFixed(1)}s`;
}

function requestLifecycleTitle(
  lifecycle: ChatRequestLifecycle,
  t: (key: string) => string,
) {
  return t(`chat.requestLifecycleStatus.${lifecycle.status}`);
}

function requestLifecyclePhaseLabel(
  phase: ChatRequestLifecycle["phase"],
  t: (key: string) => string,
) {
  return t(`chat.requestLifecyclePhase.${phase}`);
}

export function readStoredDashboardHandoff(
  storageKey: string,
  userId: string,
  workspaceId?: string,
): ChatDashboardKeyHandoff | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as ChatDashboardKeyHandoff;
    if (
      parsed?.object !== "chat_dashboard_key_handoff" ||
      parsed.endpoint !== "/v1/chat/completions" ||
      !parsed.model ||
      !parsed.prompt ||
      parsed.user_id !== userId ||
      parsed.workspace_id !== (workspaceId ?? null)
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function formatUsageTokenSummary(
  summary: ChatUsageLedgerResult["usage_summary"],
  t: (key: string) => string,
) {
  if (summary.total_tokens !== null) {
    return t("chat.usageLedgerTotalTokens").replace(
      "{total}",
      String(summary.total_tokens),
    );
  }

  if (summary.prompt_tokens !== null || summary.completion_tokens !== null) {
    return t("chat.usageLedgerPromptCompletionTokens")
      .replace("{prompt}", String(summary.prompt_tokens ?? "-"))
      .replace("{completion}", String(summary.completion_tokens ?? "-"));
  }

  return t("chat.usageLedgerUsagePending");
}

function failureTitle(kind: ChatFailureKind, t: (key: string) => string) {
  return t(`chat.failureTitle.${kind}`);
}

function failureBody(kind: ChatFailureKind, t: (key: string) => string) {
  return t(`chat.failureBody.${kind}`);
}

function failurePrimaryAction(
  kind: ChatFailureKind,
  t: (key: string) => string,
) {
  return t(`chat.failurePrimaryAction.${kind}`);
}

function consumerFailureTitle(
  kind: ChatFailureKind,
  t: (key: string) => string,
) {
  return t(`chat.consumerFailureTitle.${kind}`);
}

function consumerFailureBody(
  kind: ChatFailureKind,
  t: (key: string) => string,
) {
  return t(`chat.consumerFailureBody.${kind}`);
}

function consumerFailureIcon(kind: ChatFailureKind) {
  if (kind === "api_key_invalid" || kind === "provider_not_configured") {
    return Lock;
  }
  if (kind === "upstream_unreachable") {
    return CloudOff;
  }
  if (kind === "rate_limited") {
    return Clock;
  }
  if (kind === "model_scope") {
    return BotOff;
  }
  return AlertTriangle;
}

function consumerFailureIsAuthKind(kind: ChatFailureKind) {
  return kind === "api_key_invalid";
}

function buildChatBillingRecoveryItems({
  balanceMicroUsd,
  costEstimateMicroUsd,
  failure,
  t,
}: {
  balanceMicroUsd: number | null;
  costEstimateMicroUsd: number | null;
  failure: NonNullable<ReturnType<typeof useChatCompletion>["lastFailure"]>;
  t: (key: string) => string;
}): Array<FirstCallRecoveryItem> {
  return buildFirstCallRecoveryItems({
    balanceMicroUsd,
    copy: {
      actionNeeded: t("chat.billingRecoveryNeedsAction"),
      autoTopUpNeedsAction: t("chat.billingRecoveryAutoTopUpBody"),
      autoTopUpReady: t("chat.billingRecoveryAutoTopUpBody"),
      autoTopUpTitle: t("chat.billingRecoveryAutoTopUpTitle"),
      budgetNeedsAction: t("chat.billingRecoveryBudgetNeedsAction"),
      budgetReady: t("chat.billingRecoveryBudgetReady"),
      budgetTitle: t("chat.billingRecoveryBudgetTitle"),
      byokNeedsAction: t("chat.billingRecoveryByokNeedsAction"),
      byokReady: t("chat.billingRecoveryByokReady"),
      byokTitle: t("chat.billingRecoveryByokTitle"),
      creditsNeedsAction: t("chat.billingRecoveryCreditsNeedsAction"),
      creditsReady: t("chat.billingRecoveryCreditsReady"),
      creditsTitle: t("chat.billingRecoveryCreditsTitle"),
      modelNeedsAction: t("chat.billingRecoveryModelNeedsAction"),
      modelReady: t("chat.billingRecoveryModelReady"),
      modelTitle: t("chat.billingRecoveryModelTitle"),
      ready: t("chat.billingRecoveryReady"),
      review: t("chat.billingRecoveryReview"),
      usageNeedsAction: t("chat.billingRecoveryUsageNeedsAction"),
      usageReady: t("chat.billingRecoveryUsageReady"),
      usageTitle: t("chat.billingRecoveryUsageTitle"),
      unknown: t("chat.billingRecoveryUnknown"),
    },
    costEstimateMicroUsd,
    recoveryKind: classifyFirstCallFailure({
      errorCode: failure.error_code,
      httpStatus: failure.http_status,
      message: failure.error_message,
    }),
  });
}

function providerPreflightTitle(
  status: string | undefined,
  t: (key: string) => string,
) {
  if (status === "controlled_test_fixture") {
    return t("chat.providerPreflightFixture");
  }
  if (status === "model_not_listed") {
    return t("chat.providerPreflightModelNotListed");
  }
  if (status === "ready") {
    return t("chat.providerPreflightReady");
  }

  if (status === "provider_not_configured") {
    return t("chat.providerPreflightNotConfigured");
  }

  if (status === "upstream_auth_failed") {
    return t("chat.providerPreflightAuthFailed");
  }

  if (status === "upstream_rate_limited") {
    return t("chat.providerPreflightRateLimited");
  }

  if (status === "upstream_unreachable") {
    return t("chat.providerPreflightUnreachable");
  }

  if (status === "upstream_unhealthy") {
    return t("chat.providerPreflightUnhealthy");
  }

  return t("chat.providerPreflightChecking");
}

function providerPreflightMessage(
  item: ChatProviderPreflight["providers"][number] | null,
  t: (key: string) => string,
) {
  if (!item) {
    return t("chat.providerPreflightCheckingBody");
  }

  if (item.status === "controlled_test_fixture") {
    return t("chat.providerPreflightFixtureBody");
  }
  if (item.status === "model_not_listed") {
    return t("chat.providerPreflightModelNotListedBody");
  }
  if (item.status === "ready") {
    return t("chat.providerPreflightReadyBody");
  }

  if (item.status === "provider_not_configured") {
    return t("chat.providerPreflightNotConfiguredBody");
  }

  if (item.status === "upstream_auth_failed") {
    return t("chat.providerPreflightAuthFailedBody");
  }

  if (item.status === "upstream_rate_limited") {
    return t("chat.providerPreflightRateLimitedBody");
  }

  if (item.status === "upstream_unreachable") {
    return t("chat.providerPreflightUnreachableBody");
  }

  if (item.status === "upstream_unhealthy") {
    return t("chat.providerPreflightUnhealthyBody");
  }

  return item.message || t("chat.providerPreflightFailed");
}

function modelSearchText(model: ChatGatewayModel) {
  return [
    model.id,
    model.name,
    model.ownedBy,
    model.provider,
    model.upstreamModel,
    ...model.categories,
    ...model.capabilities.input,
    ...model.capabilities.output,
    ...model.supportedParameters,
  ]
    .join(" ")
    .toLowerCase();
}
