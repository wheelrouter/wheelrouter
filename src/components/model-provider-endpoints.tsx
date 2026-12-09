import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  Server,
} from "lucide-react";

import {
  getModelProviderOfficialLink,
  type ModelProviderOfficialLink,
} from "#/lib/model-provider-official-links";
import {
  formatOpenRouterModelPricing,
  type OpenRouterPricingLocale,
} from "#/lib/openrouter-model-pricing";

export type ModelProviderGenericEndpoint = Readonly<{
  latency_last_30m?: unknown;
  name?: unknown;
  pricing?: Readonly<Record<string, unknown>> | null;
  provider_name?: unknown;
  provider_slug?: unknown;
  sample_count?: unknown;
  status?: unknown;
  telemetry_status?: unknown;
  throughput_last_30m?: unknown;
  uptime_last_1d?: unknown;
  uptime_last_30m?: unknown;
}>;

export type ModelProviderImageEndpoint = Readonly<{
  pricing?: ReadonlyArray<
    Readonly<{
      billable?: unknown;
      cost_usd?: unknown;
      unit?: unknown;
    }>
  > | null;
  provider_name?: unknown;
  provider_slug?: unknown;
}>;

export type ModelProviderEndpointSortKey =
  | "latency"
  | "price"
  | "provider"
  | "status"
  | "throughput"
  | "uptime";

export type ModelProviderEndpointRequestStatus =
  | "failed"
  | "loading"
  | "success";

export type ModelProviderEndpointRenderState =
  | "empty"
  | "loading"
  | "ready"
  | "unavailable";

export type ModelProviderEndpointRow = Readonly<{
  id: string;
  latency: number | null;
  priceSortValue: number | null;
  prices: ReadonlyArray<
    Readonly<{
      display: string;
      key: string;
    }>
  >;
  providerLink: ModelProviderOfficialLink | null;
  providerName: string;
  sampleCount: number | null;
  source: "generic" | "image";
  status: number | string | null;
  telemetryStatus:
    | "externally_published"
    | "observed"
    | "sample_insufficient"
    | null;
  throughput: number | null;
  uptime: number | null;
  uptimePeriod: "1d" | "30m" | null;
}>;

export type ModelProviderEndpointsProps = Readonly<{
  genericEndpoints: ReadonlyArray<ModelProviderGenericEndpoint>;
  imageEndpoints: ReadonlyArray<ModelProviderImageEndpoint>;
  locale: OpenRouterPricingLocale;
  modelId?: string;
  outputModalities: ReadonlyArray<string>;
  requestStatus?: ModelProviderEndpointRequestStatus;
  sectionId?: string;
}>;

type SortState = Readonly<{
  direction: "asc" | "desc";
  key: ModelProviderEndpointSortKey;
}>;

export function ModelProviderEndpoints({
  genericEndpoints,
  imageEndpoints,
  locale,
  modelId,
  outputModalities,
  requestStatus,
  sectionId = "providers",
}: ModelProviderEndpointsProps) {
  const [sort, setSort] = useState<SortState>({
    direction: "asc",
    key: "provider",
  });
  const chinese = locale === "zh-CN";
  const showThroughput = outputModalities.includes("text");
  const rows = useMemo(
    () =>
      sortModelProviderEndpointRows(
        buildModelProviderEndpointRows({
          genericEndpoints,
          imageEndpoints,
          locale,
          modelId,
          outputModalities,
        }),
        sort,
      ),
    [genericEndpoints, imageEndpoints, locale, modelId, outputModalities, sort],
  );
  const renderState = deriveModelProviderEndpointRenderState({
    requestStatus,
    rowCount: rows.length,
  });

  function changeSort(key: ModelProviderEndpointSortKey) {
    setSort((current) => ({
      direction:
        current.key === key && current.direction === "asc" ? "desc" : "asc",
      key,
    }));
  }

  return (
    <section
      data-model-provider-endpoints=""
      id={sectionId}
      className="model-provider-endpoints"
    >
      <div className="discovery-detail-section-heading">
        <Server aria-hidden="true" size={20} />
        <div>
          <h2>{chinese ? "服务商端点" : "Provider endpoints"}</h2>
          <p>
            {chinese
              ? "价格和性能指标来自公开端点事实；未发布的数据保持为空。"
              : "Pricing and performance metrics are public endpoint facts; unpublished data remains empty."}
          </p>
        </div>
      </div>

      <div
        aria-label={
          chinese
            ? "服务商端点表格，可横向滚动查看所有列"
            : "Provider endpoint table; scroll horizontally for all columns"
        }
        className="discovery-provider-table-wrap"
        role="region"
        tabIndex={0}
      >
        <table className="discovery-provider-table">
          <thead>
            <tr>
              <SortableHeading
                activeSort={sort}
                label={chinese ? "服务商" : "Provider"}
                onSort={changeSort}
                sortKey="provider"
              />
              <SortableHeading
                activeSort={sort}
                label={chinese ? "官方标价" : "Listed pricing"}
                onSort={changeSort}
                sortKey="price"
              />
              <SortableHeading
                activeSort={sort}
                label={chinese ? "原始状态" : "Raw status"}
                onSort={changeSort}
                sortKey="status"
              />
              <SortableHeading
                activeSort={sort}
                label={chinese ? "延迟" : "Latency"}
                onSort={changeSort}
                sortKey="latency"
              />
              {showThroughput ? (
                <SortableHeading
                  activeSort={sort}
                  label={chinese ? "吞吐" : "Throughput"}
                  onSort={changeSort}
                  sortKey="throughput"
                />
              ) : null}
              <SortableHeading
                activeSort={sort}
                label="Uptime"
                onSort={changeSort}
                sortKey="uptime"
              />
            </tr>
          </thead>
          <tbody data-provider-endpoints-state={renderState ?? "deferred"}>
            {renderState === "ready" ? (
              rows.map((row) => (
                <tr
                  data-endpoint-source={row.source}
                  data-endpoint-telemetry-status={
                    row.telemetryStatus ?? undefined
                  }
                  key={row.id}
                >
                  <td>
                    <strong>{row.providerName}</strong>
                    {row.providerLink ? (
                      <a
                        data-provider-source-kind={row.providerLink.kind}
                        href={row.providerLink.href}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {formatProviderLinkLabel(row.providerLink, locale)}
                        <ExternalLink aria-hidden="true" size={13} />
                      </a>
                    ) : null}
                  </td>
                  <td>
                    {row.prices.length ? (
                      <dl className="model-provider-endpoint-prices">
                        {row.prices.map((price, index) => (
                          <div key={`${price.key}-${index}`}>
                            <dt>{price.key}</dt>
                            <dd>{price.display}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    {formatRawStatus(
                      row.status,
                      row.telemetryStatus,
                      row.sampleCount,
                      locale,
                    )}
                  </td>
                  <td>{formatMetric(row.latency, "seconds", locale)}</td>
                  {showThroughput ? (
                    <td>
                      {formatMetric(row.throughput, "throughput", locale)}
                    </td>
                  ) : null}
                  <td>
                    {formatMetric(row.uptime, "percent", locale)}
                    {row.uptimePeriod ? (
                      <small> ({row.uptimePeriod})</small>
                    ) : null}
                  </td>
                </tr>
              ))
            ) : renderState ? (
              <tr>
                <td colSpan={showThroughput ? 6 : 5}>
                  <ProviderEndpointStateMessage
                    locale={locale}
                    state={renderState}
                  />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function deriveModelProviderEndpointRenderState({
  requestStatus,
  rowCount,
}: {
  requestStatus?: ModelProviderEndpointRequestStatus;
  rowCount: number;
}): ModelProviderEndpointRenderState | null {
  if (requestStatus === "loading") return "loading";
  if (requestStatus === "failed") return "unavailable";
  if (requestStatus === "success") return rowCount > 0 ? "ready" : "empty";

  // Existing callers own their request status outside this component. Do not
  // mislabel their initial empty arrays as a successful empty response.
  return rowCount > 0 ? "ready" : null;
}

export function buildModelProviderEndpointRows({
  genericEndpoints,
  imageEndpoints,
  locale,
  modelId,
  outputModalities,
}: Omit<
  ModelProviderEndpointsProps,
  "requestStatus" | "sectionId"
>): Array<ModelProviderEndpointRow> {
  const genericRows = genericEndpoints.map((endpoint, index) => {
    const providerName =
      readString(endpoint.provider_name) ??
      readString(endpoint.name) ??
      (locale === "zh-CN" ? "未发布服务商" : "Provider not published");
    const officialPricing = readOfficialPricing(endpoint.pricing);
    const prices = formatOpenRouterModelPricing({
      locale,
      modelId,
      outputModalities,
      pricing: officialPricing,
    })
      .filter((price) => price.status !== "invalid")
      .map((price) => ({
        display: price.display,
        key: price.key,
      }));
    const uptime30m = readNonNegativeNumber(endpoint.uptime_last_30m);
    const uptime1d = readNonNegativeNumber(endpoint.uptime_last_1d);
    const latency = readNonNegativeNumber(endpoint.latency_last_30m);
    const throughput = readNonNegativeNumber(endpoint.throughput_last_30m);
    const telemetryStatus = readTelemetryStatus(endpoint.telemetry_status, {
      latency,
      throughput,
      uptime: uptime30m ?? uptime1d,
    });

    return {
      id: `generic-${providerName}-${index}`,
      latency,
      prices,
      priceSortValue: minimumOfficialRate(officialPricing),
      providerLink: resolveProviderLink({
        modelId,
        outputModalities,
        providerName,
        providerSlug: readString(endpoint.provider_slug),
      }),
      providerName,
      sampleCount: readNonNegativeInteger(endpoint.sample_count),
      source: "generic" as const,
      status: readRawStatus(endpoint.status),
      telemetryStatus,
      throughput,
      uptime: uptime30m ?? uptime1d,
      uptimePeriod:
        uptime30m !== null
          ? ("30m" as const)
          : uptime1d !== null
            ? ("1d" as const)
            : null,
    };
  });

  const imageRows = imageEndpoints.map((endpoint, index) => {
    const providerName =
      readString(endpoint.provider_name) ??
      readString(endpoint.provider_slug) ??
      (locale === "zh-CN" ? "未发布服务商" : "Provider not published");
    const prices = Array.isArray(endpoint.pricing)
      ? endpoint.pricing.map((price) => ({
          display: formatImagePrice(price),
          key: readString(price.billable) ?? "billable",
        }))
      : [];

    return {
      id: `image-${providerName}-${index}`,
      latency: null,
      prices,
      priceSortValue: minimumImageRate(endpoint.pricing),
      providerLink: resolveProviderLink({
        modelId,
        outputModalities,
        providerName,
        providerSlug: readString(endpoint.provider_slug),
      }),
      providerName,
      sampleCount: null,
      source: "image" as const,
      status: null,
      telemetryStatus: null,
      throughput: null,
      uptime: null,
      uptimePeriod: null,
    };
  });

  const matchedImageRowIds = new Set<string>();
  const mergedGenericRows = genericRows.map((genericRow) => {
    const imageRow = imageRows.find(
      (candidate) =>
        normalizeProviderIdentity(candidate.providerName) ===
        normalizeProviderIdentity(genericRow.providerName),
    );
    if (!imageRow) return genericRow;

    matchedImageRowIds.add(imageRow.id);
    return {
      ...genericRow,
      priceSortValue: imageRow.priceSortValue,
      prices: imageRow.prices,
      source: "image" as const,
    };
  });

  return [
    ...mergedGenericRows,
    ...imageRows.filter((row) => !matchedImageRowIds.has(row.id)),
  ];
}

export function sortModelProviderEndpointRows(
  rows: ReadonlyArray<ModelProviderEndpointRow>,
  sort: SortState,
) {
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const missingComparison = compareMissingSortValues(left, right, sort.key);
    if (missingComparison !== 0) return missingComparison;
    const comparison = compareRows(left, right, sort.key);
    if (comparison !== 0) return comparison * direction;
    return left.providerName.localeCompare(right.providerName);
  });
}

function ProviderEndpointStateMessage({
  locale,
  state,
}: {
  locale: OpenRouterPricingLocale;
  state: Exclude<ModelProviderEndpointRenderState, "ready">;
}) {
  const chinese = locale === "zh-CN";
  if (state === "loading") {
    return chinese ? "正在加载服务商端点" : "Loading provider endpoints";
  }
  if (state === "unavailable") {
    return chinese
      ? "— 服务商端点数据暂时不可用"
      : "— Provider endpoint data unavailable";
  }
  return chinese ? "— 暂无公开端点数据" : "— No public endpoint data";
}

function SortableHeading({
  activeSort,
  label,
  onSort,
  sortKey,
}: {
  activeSort: SortState;
  label: string;
  onSort: (key: ModelProviderEndpointSortKey) => void;
  sortKey: ModelProviderEndpointSortKey;
}) {
  const active = activeSort.key === sortKey;
  const Icon = !active
    ? ArrowUpDown
    : activeSort.direction === "asc"
      ? ArrowUp
      : ArrowDown;

  return (
    <th
      aria-sort={
        active
          ? activeSort.direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button onClick={() => onSort(sortKey)} type="button">
        {label}
        <Icon aria-hidden="true" size={14} />
      </button>
    </th>
  );
}

function resolveProviderLink({
  modelId,
  outputModalities,
  providerName,
  providerSlug,
}: {
  modelId?: string;
  outputModalities: ReadonlyArray<string>;
  providerName: string;
  providerSlug: string | null;
}) {
  const candidates = [
    modelId ?? null,
    providerSlug ? `${providerSlug}/model` : null,
    `${providerName.toLowerCase()}/model`,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const link = getModelProviderOfficialLink(candidate, { outputModalities });
    if (link && link.author !== "openrouter") return link;
  }
  return null;
}

export function formatProviderLinkLabel(
  link: ModelProviderOfficialLink,
  locale: OpenRouterPricingLocale,
) {
  const chinese = locale === "zh-CN";
  if (link.kind === "model_docs") {
    return chinese ? "模型官方文档" : "Official model documentation";
  }
  if (link.kind === "modality_docs") {
    return chinese ? "模态官方文档" : "Official modality documentation";
  }
  if (link.kind === "general_docs") {
    return chinese ? "厂商开发文档" : "Provider developer documentation";
  }
  if (link.kind === "pricing_docs") {
    return chinese ? "厂商价格文档" : "Official pricing documentation";
  }
  return chinese ? "厂商官网" : "Provider website";
}

function formatImagePrice(
  price: Readonly<{
    billable?: unknown;
    cost_usd?: unknown;
    unit?: unknown;
  }>,
) {
  const cost = readRate(price.cost_usd);
  const unit = readString(price.unit);
  const billable = readString(price.billable);
  const rate = cost === null ? "—" : `$${cost.raw}`;
  return `${rate} / ${unit ?? "—"} · ${billable ?? "—"}`;
}

function normalizeProviderIdentity(value: string) {
  return value
    .trim()
    .toLocaleLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "");
}

function formatMetric(
  value: number | null,
  unit: "percent" | "seconds" | "throughput",
  locale: OpenRouterPricingLocale,
) {
  if (value === null) return "—";
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  }).format(value);
  if (unit === "percent") return `${formatted}%`;
  if (unit === "seconds") return `${formatted}s`;
  return `${formatted} tok/s`;
}

function formatRawStatus(
  status: number | string | null,
  telemetryStatus: ModelProviderEndpointRow["telemetryStatus"],
  sampleCount: number | null,
  locale: OpenRouterPricingLocale,
) {
  if (status === null) return "—";
  const raw = locale === "zh-CN" ? `${status}（原始值）` : `${status} (raw)`;
  if (status !== 0 || telemetryStatus !== "sample_insufficient") return raw;
  if (sampleCount === null) {
    return locale === "zh-CN"
      ? `${raw} · 已配置，遥测样本数未发布`
      : `${raw} · Configured, telemetry sample count unpublished`;
  }
  return locale === "zh-CN"
    ? `${raw} · 已配置，遥测样本不足（${sampleCount}/10）`
    : `${raw} · Configured, telemetry sample insufficient (${sampleCount}/10)`;
}

function readTelemetryStatus(
  value: unknown,
  metrics: Readonly<{
    latency: number | null;
    throughput: number | null;
    uptime: number | null;
  }>,
): ModelProviderEndpointRow["telemetryStatus"] {
  if (value === "observed" || value === "sample_insufficient") return value;
  return Object.values(metrics).some((metric) => metric !== null)
    ? "externally_published"
    : null;
}

function readNonNegativeInteger(value: unknown) {
  const parsed = readNonNegativeNumber(value);
  return parsed !== null && Number.isSafeInteger(parsed) ? parsed : null;
}

function compareRows(
  left: ModelProviderEndpointRow,
  right: ModelProviderEndpointRow,
  key: ModelProviderEndpointSortKey,
) {
  if (key === "provider") {
    return left.providerName.localeCompare(right.providerName);
  }
  if (key === "price") {
    return compareNullableNumbers(left.priceSortValue, right.priceSortValue);
  }
  if (key === "status") {
    return compareNullableValues(left.status, right.status);
  }
  return compareNullableNumbers(left[key], right[key]);
}

function compareNullableNumbers(left: number | null, right: number | null) {
  if (left === null || right === null) return 0;
  return left - right;
}

function compareNullableValues(
  left: number | string | null,
  right: number | string | null,
) {
  if (left === null || right === null) return 0;
  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }
  return String(left).localeCompare(String(right));
}

function compareMissingSortValues(
  left: ModelProviderEndpointRow,
  right: ModelProviderEndpointRow,
  key: ModelProviderEndpointSortKey,
) {
  if (key === "provider") return 0;
  const leftMissing = sortValue(left, key) === null;
  const rightMissing = sortValue(right, key) === null;
  if (leftMissing === rightMissing) return 0;
  return leftMissing ? 1 : -1;
}

function sortValue(
  row: ModelProviderEndpointRow,
  key: Exclude<ModelProviderEndpointSortKey, "provider">,
) {
  if (key === "price") return row.priceSortValue;
  return row[key];
}

function minimumOfficialRate(
  pricing: Readonly<Record<string, unknown>> | null | undefined,
) {
  const values = Object.values(readRecord(pricing))
    .map(readRate)
    .filter((rate): rate is NonNullable<typeof rate> => rate !== null)
    .map((rate) => rate.amount);
  return values.length ? Math.min(...values) : null;
}

function minimumImageRate(
  pricing: ReadonlyArray<Readonly<{ cost_usd?: unknown }>> | null | undefined,
) {
  if (!Array.isArray(pricing)) return null;
  const values = pricing
    .map((price) => readRate(price.cost_usd))
    .filter((rate): rate is NonNullable<typeof rate> => rate !== null)
    .map((rate) => rate.amount);
  return values.length ? Math.min(...values) : null;
}

function readRawStatus(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return readString(value);
}

function readNonNegativeNumber(value: unknown) {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function readRate(value: unknown) {
  const raw =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number"
        ? String(value)
        : "";
  if (!raw) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 ? { amount, raw } : null;
}

function readRecord(value: unknown): Readonly<Record<string, unknown>> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : {};
}

function readOfficialPricing(
  value: Readonly<Record<string, unknown>> | null | undefined,
) {
  return Object.fromEntries(
    Object.entries(readRecord(value)).filter(([key]) => key !== "discount"),
  );
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
