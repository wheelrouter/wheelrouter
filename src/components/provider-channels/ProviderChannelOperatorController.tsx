import { useCallback, useEffect, useRef, useState } from "react";

import {
  ProviderChannelOperator,
  type ProviderChannelOperatorLabels,
  type ProviderChannelOperatorRecord,
  type ProviderChannelRoutingUpdate,
} from "./ProviderChannelOperator";

export type ProviderChannelOperatorControllerLabels = {
  loadFailed: string;
  loading: string;
  operator: ProviderChannelOperatorLabels;
  retry: string;
  updateFailed: string;
  updateSucceeded: string;
};

export type ProviderChannelOperatorControllerProps = {
  endpoint?: string;
  fetcher?: typeof fetch;
  labels: ProviderChannelOperatorControllerLabels;
  now?: Date | string | number;
};

type LoadState = "idle" | "loading" | "ready" | "error";

const defaultEndpoint = "/api/provider-channels";

export function ProviderChannelOperatorController({
  endpoint = defaultEndpoint,
  fetcher = fetch,
  labels,
  now,
}: ProviderChannelOperatorControllerProps) {
  const [channels, setChannels] = useState<ProviderChannelOperatorRecord[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [mutationStatus, setMutationStatus] = useState<"idle" | "success" | "error">("idle");
  const pendingIdsRef = useRef(new Set<string>());

  const loadChannels = useCallback(async () => {
    setLoadState("loading");
    try {
      const response = await fetcher(endpoint, {
        credentials: "same-origin",
        method: "GET",
      });
      if (!response.ok) throw new Error("provider_channel_list_failed");
      const parsed = parseProviderChannelList(await response.json());
      if (!parsed) throw new Error("provider_channel_list_invalid");
      setChannels(parsed);
      setLoadState("ready");
      return true;
    } catch {
      setLoadState("error");
      return false;
    }
  }, [endpoint, fetcher]);

  useEffect(() => {
    setChannels([]);
    setMutationStatus("idle");
    setLoadState("loading");
    void loadChannels();
  }, [loadChannels]);

  const updateChannel = useCallback(async (
    id: string,
    body: ProviderChannelRoutingUpdate | { status: ProviderChannelOperatorRecord["status"] },
  ) => {
    if (pendingIdsRef.current.has(id)) return;
    pendingIdsRef.current.add(id);
    setPendingIds((current) => [...current, id]);
    setMutationStatus("idle");
    try {
      const response = await fetcher(`${endpoint}/${encodeURIComponent(id)}`, {
        body: JSON.stringify(body),
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
        },
        method: "PATCH",
      });
      if (!response.ok) throw new Error("provider_channel_update_failed");
      if (!(await loadChannels())) throw new Error("provider_channel_refresh_failed");
      setMutationStatus("success");
    } catch {
      setMutationStatus("error");
    } finally {
      pendingIdsRef.current.delete(id);
      setPendingIds((current) => current.filter((pendingId) => pendingId !== id));
    }
  }, [endpoint, fetcher, loadChannels]);

  return (
    <div>
      {loadState === "loading" && channels.length === 0 ? (
        <p aria-live="polite" role="status">{labels.loading}</p>
      ) : null}
      {loadState === "error" ? (
        <div aria-live="assertive" role="alert">
          <p>{labels.loadFailed}</p>
          <button onClick={() => void loadChannels()} type="button">{labels.retry}</button>
        </div>
      ) : null}
      {mutationStatus === "success" ? (
        <p aria-live="polite" role="status">{labels.updateSucceeded}</p>
      ) : null}
      {mutationStatus === "error" ? (
        <p aria-live="assertive" role="alert">{labels.updateFailed}</p>
      ) : null}
      {loadState === "ready" ? (
        <ProviderChannelOperator
          channels={channels}
          labels={labels.operator}
          now={now}
          onEnabledChange={(id, enabled) => updateChannel(id, {
            status: enabled ? "enabled" : "disabled",
          })}
          onRoutingChange={updateChannel}
          pendingIds={pendingIds}
        />
      ) : null}
    </div>
  );
}

function parseProviderChannelList(value: unknown): ProviderChannelOperatorRecord[] | null {
  if (!isRecord(value) || value.object !== "list" || !Array.isArray(value.data)) return null;
  const channels: ProviderChannelOperatorRecord[] = [];
  for (const item of value.data) {
    const parsed = parseProviderChannel(item);
    if (!parsed) return null;
    channels.push(parsed);
  }
  return channels;
}

function parseProviderChannel(value: unknown): ProviderChannelOperatorRecord | null {
  if (!isRecord(value) || !isRecord(value.features)) return null;
  const dataPolicy = value.data_policy;
  const status = value.status;
  const nextRecoveryProbeAt = value.next_recovery_probe_at;
  if (
    !isEnum(dataPolicy, ["standard", "configurable", "zero-data-retention"]) ||
    !isEnum(status, ["enabled", "degraded", "disabled"]) ||
    !isNonNegativeInteger(value.failure_count) ||
    !isNonNegativeInteger(value.priority) ||
    !isNonNegativeInteger(value.weight) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.name) ||
    !isNonEmptyString(value.provider) ||
    typeof value.key_configured !== "boolean" ||
    (nextRecoveryProbeAt !== null && typeof nextRecoveryProbeAt !== "string") ||
    typeof value.features.streaming !== "boolean" ||
    typeof value.features.structured_outputs !== "boolean" ||
    typeof value.features.tools !== "boolean"
  ) return null;

  // Construct the UI record field-by-field so future API additions, URLs and
  // credential-adjacent fields never become component state by accident.
  return {
    dataPolicy,
    failureCount: value.failure_count,
    features: {
      streaming: value.features.streaming,
      structuredOutputs: value.features.structured_outputs,
      tools: value.features.tools,
    },
    id: value.id,
    keyConfigured: value.key_configured,
    name: value.name,
    nextRecoveryProbeAt,
    priority: value.priority,
    provider: value.provider,
    status,
    weight: value.weight,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

function isEnum<const T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.includes(value as T);
}
