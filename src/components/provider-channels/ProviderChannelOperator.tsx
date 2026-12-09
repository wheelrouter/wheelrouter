import { useEffect, useState } from "react";

import "./provider-channel-operator.css";

export type ProviderChannelOperatorRecord = {
  dataPolicy: "standard" | "configurable" | "zero-data-retention";
  failureCount: number;
  features: {
    streaming: boolean;
    structuredOutputs: boolean;
    tools: boolean;
  };
  id: string;
  keyConfigured: boolean;
  name: string;
  nextRecoveryProbeAt: Date | string | null;
  priority: number;
  provider: string;
  status: "enabled" | "degraded" | "disabled";
  weight: number;
};

export type ProviderChannelRoutingUpdate = {
  priority: number;
  weight: number;
};

export type ProviderChannelOperatorLabels = {
  actions: string;
  channel: string;
  credentialConfigured: string;
  credentialMissing: string;
  credentials: string;
  dataPolicy: string;
  disable: string;
  disabled: string;
  degraded: string;
  empty: string;
  enable: string;
  enabled: string;
  failureCount: (count: number) => string;
  features: string;
  health: string;
  priority: string;
  recoveryDue: string;
  recoveryNotRequired: string;
  recoveryScheduled: (timestamp: string) => string;
  saveRouting: string;
  streaming: string;
  structuredOutputs: string;
  tableLabel: string;
  tools: string;
  weight: string;
};

type ProviderChannelOperatorProps = {
  channels: readonly ProviderChannelOperatorRecord[];
  disabled?: boolean;
  labels: ProviderChannelOperatorLabels;
  now?: Date | string | number;
  onEnabledChange: (id: string, enabled: boolean) => void | Promise<void>;
  onRoutingChange: (
    id: string,
    update: ProviderChannelRoutingUpdate,
  ) => void | Promise<void>;
  pendingIds?: readonly string[];
};

type RoutingDraft = ProviderChannelRoutingUpdate;

export function ProviderChannelOperator({
  channels,
  disabled = false,
  labels,
  now = Date.now(),
  onEnabledChange,
  onRoutingChange,
  pendingIds = [],
}: ProviderChannelOperatorProps) {
  if (channels.length === 0) {
    return <p className="provider-channel-empty">{labels.empty}</p>;
  }

  return (
    <div className="provider-channel-table-wrap">
      <table className="provider-channel-table" aria-label={labels.tableLabel}>
        <thead>
          <tr>
            <th scope="col">{labels.channel}</th>
            <th scope="col">{labels.health}</th>
            <th scope="col">{labels.credentials}</th>
            <th scope="col">{labels.features}</th>
            <th scope="col">{labels.dataPolicy}</th>
            <th scope="col">{labels.priority}</th>
            <th scope="col">{labels.weight}</th>
            <th scope="col">{labels.actions}</th>
          </tr>
        </thead>
        <tbody>
          {channels.map((channel) => (
            <ProviderChannelRow
              channel={channel}
              disabled={disabled || pendingIds.includes(channel.id)}
              key={channel.id}
              labels={labels}
              now={now}
              onEnabledChange={onEnabledChange}
              onRoutingChange={onRoutingChange}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProviderChannelRow({
  channel,
  disabled,
  labels,
  now,
  onEnabledChange,
  onRoutingChange,
}: {
  channel: ProviderChannelOperatorRecord;
  disabled: boolean;
  labels: ProviderChannelOperatorLabels;
  now: Date | string | number;
  onEnabledChange: ProviderChannelOperatorProps["onEnabledChange"];
  onRoutingChange: ProviderChannelOperatorProps["onRoutingChange"];
}) {
  const [draft, setDraft] = useState<RoutingDraft>(() => readDraft(channel));

  useEffect(() => {
    setDraft(readDraft(channel));
  }, [channel.id, channel.priority, channel.weight]);

  const routingChanged =
    draft.priority !== channel.priority || draft.weight !== channel.weight;
  const routingValid =
    Number.isSafeInteger(draft.priority) &&
    draft.priority >= 0 &&
    Number.isSafeInteger(draft.weight) &&
    draft.weight >= 0;
  const rowLabel = `${channel.name} (${channel.provider})`;

  return (
    <tr aria-label={rowLabel} data-provider-channel={channel.id}>
      <td data-label={labels.channel}>
        <strong className="provider-channel-name">{channel.name}</strong>
        <span className="provider-channel-provider">{channel.provider}</span>
      </td>
      <td data-label={labels.health}>
        <span className={`provider-channel-status is-${channel.status}`}>
          {readStatusLabel(channel.status, labels)}
        </span>
        <span className="provider-channel-detail">
          {labels.failureCount(channel.failureCount)}
        </span>
        <span className="provider-channel-detail">
          {readRecoveryLabel(channel, labels, now)}
        </span>
      </td>
      <td data-label={labels.credentials}>
        <span
          className={`provider-channel-credential${channel.keyConfigured ? " is-configured" : ""}`}
        >
          {channel.keyConfigured
            ? labels.credentialConfigured
            : labels.credentialMissing}
        </span>
      </td>
      <td data-label={labels.features}>
        <div className="provider-channel-tags">
          {channel.features.streaming ? <span>{labels.streaming}</span> : null}
          {channel.features.structuredOutputs ? (
            <span>{labels.structuredOutputs}</span>
          ) : null}
          {channel.features.tools ? <span>{labels.tools}</span> : null}
        </div>
      </td>
      <td data-label={labels.dataPolicy}>
        <code className="provider-channel-policy">{channel.dataPolicy}</code>
      </td>
      <td data-label={labels.priority}>
        <label className="provider-channel-number-field">
          <span className="sr-only">{`${channel.name}: ${labels.priority}`}</span>
          <input
            aria-label={`${channel.name}: ${labels.priority}`}
            disabled={disabled}
            min={0}
            onChange={(event) => {
              const priority = event.currentTarget.valueAsNumber;
              setDraft((current) => ({ ...current, priority }));
            }}
            step={1}
            type="number"
            value={Number.isNaN(draft.priority) ? "" : draft.priority}
          />
        </label>
      </td>
      <td data-label={labels.weight}>
        <label className="provider-channel-number-field">
          <span className="sr-only">{`${channel.name}: ${labels.weight}`}</span>
          <input
            aria-label={`${channel.name}: ${labels.weight}`}
            disabled={disabled}
            min={0}
            onChange={(event) => {
              const weight = event.currentTarget.valueAsNumber;
              setDraft((current) => ({ ...current, weight }));
            }}
            step={1}
            type="number"
            value={Number.isNaN(draft.weight) ? "" : draft.weight}
          />
        </label>
      </td>
      <td data-label={labels.actions}>
        <div className="provider-channel-actions">
          <button
            disabled={disabled || !routingChanged || !routingValid}
            onClick={() => void onRoutingChange(channel.id, draft)}
            type="button"
          >
            {labels.saveRouting}
          </button>
          <button
            disabled={disabled}
            onClick={() =>
              void onEnabledChange(channel.id, channel.status === "disabled")
            }
            type="button"
          >
            {channel.status === "disabled" ? labels.enable : labels.disable}
          </button>
        </div>
      </td>
    </tr>
  );
}

function readDraft(channel: ProviderChannelOperatorRecord): RoutingDraft {
  return { priority: channel.priority, weight: channel.weight };
}

function readStatusLabel(
  status: ProviderChannelOperatorRecord["status"],
  labels: ProviderChannelOperatorLabels,
) {
  if (status === "enabled") return labels.enabled;
  if (status === "degraded") return labels.degraded;
  return labels.disabled;
}

function readRecoveryLabel(
  channel: ProviderChannelOperatorRecord,
  labels: ProviderChannelOperatorLabels,
  now: Date | string | number,
) {
  if (channel.status !== "degraded" || !channel.nextRecoveryProbeAt) {
    return labels.recoveryNotRequired;
  }

  const recoveryAt = new Date(channel.nextRecoveryProbeAt);
  const nowValue = new Date(now);
  if (
    Number.isNaN(recoveryAt.getTime()) ||
    Number.isNaN(nowValue.getTime()) ||
    recoveryAt.getTime() <= nowValue.getTime()
  ) {
    return labels.recoveryDue;
  }

  return labels.recoveryScheduled(recoveryAt.toISOString());
}
