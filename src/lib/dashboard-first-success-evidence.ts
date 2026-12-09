export type WorkspaceFirstSuccessEvidence = {
  authority: "client_handoff_unverified" | "server_verified";
  evidenceId: string;
  evidenceKind: "generation" | "response";
  model: string;
  receiptSource: "chat" | "playground" | null;
  source: string;
};

export type DashboardFirstSuccessSection = "api-keys" | "billing" | "usage";

export type ServerFirstSuccessEventCandidate = {
  apiType: string;
  errorMessage: string | null;
  generationId: string;
  model: string;
  provider: string;
  providerRequestId: string | null;
  responseCacheSourceId: string | null;
  statusCode: number | string;
  totalTokens: number | null;
  workspaceId: string | null;
};

export function isServerVerifiedFirstSuccessEvent(
  event: ServerFirstSuccessEventCandidate,
  workspaceId: string,
) {
  const statusCode = Number(event.statusCode);
  const hasExecutionEvidence =
    (event.totalTokens ?? 0) > 0 ||
    Boolean(event.providerRequestId) ||
    Boolean(event.responseCacheSourceId);

  return (
    Number.isFinite(statusCode) &&
    statusCode >= 200 &&
    statusCode < 300 &&
    event.apiType === "completions" &&
    event.errorMessage === null &&
    event.workspaceId === workspaceId &&
    Boolean(event.generationId.trim()) &&
    Boolean(event.model.trim()) &&
    Boolean(event.provider.trim()) &&
    hasExecutionEvidence
  );
}

export function countServerVerifiedFirstSuccessModels(
  events: ReadonlyArray<ServerFirstSuccessEventCandidate>,
  workspaceId: string,
) {
  return new Set(
    events
      .filter((event) =>
        isServerVerifiedFirstSuccessEvent(event, workspaceId),
      )
      .map((event) => event.model),
  ).size;
}

export function readChatFirstSuccessGenerationId(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function buildChatFirstSuccessDashboardHref(
  generationId: string,
  section: DashboardFirstSuccessSection,
) {
  return `/dashboard?generation=${encodeURIComponent(
    generationId,
  )}&receipt_source=chat#${section}`;
}

export function buildDashboardGenerationEvidenceHref(generationId: string) {
  return `/dashboard?generation=${encodeURIComponent(generationId)}#usage`;
}

export function findLedgerEntryForGeneration<
  T extends { usageEventId: string | null },
>(entries: ReadonlyArray<T>, generationId: string | null | undefined): T | null {
  if (!generationId) {
    return null;
  }

  return entries.find((entry) => entry.usageEventId === generationId) ?? null;
}

export function resolveGenerationUsageMatchKind(input: {
  hasGenerationFocus: boolean;
  hasLocalUsageEvent: boolean;
  hasMetadata: boolean;
}): "matched" | "metadata_recovery" | "not_found" {
  if (input.hasLocalUsageEvent) {
    return "matched";
  }

  return input.hasGenerationFocus && input.hasMetadata
    ? "metadata_recovery"
    : "not_found";
}

type WorkspaceFirstSuccessEvidenceInput = {
  chat: {
    model: string;
    responseId: string;
  } | null;
  playground: {
    generationId: string | null;
    model: string | null;
  } | null;
  server: {
    generationId: string;
    model: string;
  } | null;
  sourceLabels: {
    chat: string;
    playground: string;
    server: string;
  };
};

export function selectWorkspaceFirstSuccessEvidence(
  input: WorkspaceFirstSuccessEvidenceInput,
): WorkspaceFirstSuccessEvidence | null {
  if (input.server) {
    return {
      authority: "server_verified",
      evidenceId: input.server.generationId,
      evidenceKind: "generation",
      model: input.server.model,
      receiptSource: null,
      source: input.sourceLabels.server,
    };
  }

  if (input.playground) {
    return {
      authority: "client_handoff_unverified",
      evidenceId: input.playground.generationId ?? "generation_pending",
      evidenceKind: "generation",
      model: input.playground.model ?? "unknown",
      receiptSource: "playground",
      source: input.sourceLabels.playground,
    };
  }

  if (input.chat) {
    return {
      authority: "client_handoff_unverified",
      evidenceId: input.chat.responseId,
      evidenceKind: "generation",
      model: input.chat.model,
      receiptSource: "chat",
      source: input.sourceLabels.chat,
    };
  }

  return null;
}
