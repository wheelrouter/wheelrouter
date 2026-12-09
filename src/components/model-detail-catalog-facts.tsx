import type {
  JsonValue,
  OpenRouterDiscoveryModel,
} from "#/lib/openrouter-discovery-catalog";
import {
  formatOpenRouterModelPricing,
  getOpenRouterModelPricingFieldLabel,
} from "#/lib/openrouter-model-pricing";
import { getModelProviderOfficialLink } from "#/lib/model-provider-official-links";
import { useId, useState } from "react";

const DEFAULT_VISIBLE_BENCHMARKS = 6;

type ModelDetailCatalogFactsLocale = "en" | "zh-CN";

type ModelDetailCatalogFactsProps = {
  locale: ModelDetailCatalogFactsLocale;
  model: OpenRouterDiscoveryModel;
};

export type ModelBenchmarksSectionProps = {
  locale: ModelDetailCatalogFactsLocale;
  model: Pick<OpenRouterDiscoveryModel, "benchmarks">;
  updatedAt?: string | null;
};

type Copy = {
  benchmarkDescription: string;
  benchmarkUpdatedAt: (updatedAt: string) => string;
  collapseBenchmarks: string;
  collapseValues: string;
  benchmarks: string;
  defaultParameters: string;
  description: string;
  expandBenchmarks: (count: number) => string;
  expandValues: (count: number) => string;
  huggingFaceId: string;
  knowledgeCutoff: string;
  missing: string;
  pricing: string;
  pricingCatalogSource: string;
  pricingMissing: string;
  pricingProviderReferenceOnly: string;
  reasoning: string;
  supportedVoices: string;
  title: string;
  voiceCount: (count: number) => string;
};

const copy = {
  en: {
    benchmarkDescription:
      "Benchmark facts published by the model catalog. Values are shown without reinterpretation.",
    benchmarkUpdatedAt: (updatedAt) =>
      `Catalog snapshot updated at ${updatedAt}.`,
    collapseBenchmarks: "Show fewer benchmarks",
    collapseValues: "Hide values",
    benchmarks: "Benchmarks",
    defaultParameters: "Default parameters",
    description:
      "Structured facts published by the model catalog. Missing values remain unpublished rather than being shown as zero.",
    expandBenchmarks: (count) => `Show all ${count} benchmarks`,
    expandValues: (count) => `View all ${count} values`,
    huggingFaceId: "Hugging Face ID",
    knowledgeCutoff: "Knowledge cutoff",
    missing: "Not published by the model catalog.",
    pricing: "Catalog pricing",
    pricingCatalogSource:
      "Rates are catalog snapshot facts. Missing rates or units remain unpublished.",
    pricingMissing: "Rate not published.",
    pricingProviderReferenceOnly:
      "Provider documentation is a reference, not evidence for these prices.",
    reasoning: "Reasoning",
    supportedVoices: "Catalog supported voices",
    title: "Catalog facts",
    voiceCount: (count) =>
      `${count} published ${count === 1 ? "voice" : "voices"}`,
  },
  "zh-CN": {
    benchmarkDescription: "模型目录发布的基准事实，所有数值均按原值展示。",
    benchmarkUpdatedAt: (updatedAt) => `目录快照更新时间：${updatedAt}。`,
    collapseBenchmarks: "收起基准测试",
    collapseValues: "收起全部值",
    benchmarks: "基准测试",
    defaultParameters: "默认参数",
    description: "模型目录发布的结构化事实。缺失值保持为未发布，不显示为零。",
    expandBenchmarks: (count) => `查看全部 ${count} 项基准测试`,
    expandValues: (count) => `查看全部 ${count} 个值`,
    huggingFaceId: "Hugging Face ID",
    knowledgeCutoff: "知识截止时间",
    missing: "模型目录未发布。",
    pricing: "目录价格",
    pricingCatalogSource: "费率来自目录快照；缺失的费率或单位保持为未公布。",
    pricingMissing: "费率未公布。",
    pricingProviderReferenceOnly:
      "服务商官方资料仅供参考，不作为这些价格的证据。",
    reasoning: "推理",
    supportedVoices: "目录支持的声音",
    title: "目录事实",
    voiceCount: (count) => `目录发布了 ${count} 个声音`,
  },
} satisfies Record<ModelDetailCatalogFactsLocale, Copy>;

function sortJsonValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(sortJsonValue);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, sortJsonValue(child)]),
    );
  }
  return value;
}

export function stableCatalogJson(value: JsonValue) {
  return JSON.stringify(sortJsonValue(value));
}

export function flattenCatalogRecord(
  value: Record<string, JsonValue>,
): Array<[string, JsonValue]> {
  const flattened: Array<[string, JsonValue]> = [];

  const visit = (path: string, child: JsonValue) => {
    if (Array.isArray(child)) {
      if (!child.length) {
        flattened.push([path, child]);
        return;
      }
      child.forEach((item, index) => visit(`${path}[${index}]`, item));
      return;
    }

    if (child !== null && typeof child === "object") {
      const entries = Object.entries(child).sort(([left], [right]) =>
        left.localeCompare(right),
      );
      if (!entries.length) {
        flattened.push([path, child]);
        return;
      }
      entries.forEach(([key, item]) => visit(`${path}.${key}`, item));
      return;
    }

    flattened.push([path, child]);
  };

  Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([key, child]) => visit(key, child));

  return flattened;
}

export function buildHuggingFaceModelUrl(
  huggingFaceId: string | null | undefined,
) {
  if (!huggingFaceId || huggingFaceId.length > 193) {
    return null;
  }

  const segments = huggingFaceId.split("/");
  if (segments.length < 1 || segments.length > 2) {
    return null;
  }

  const validSegment = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,94}[A-Za-z0-9])?$/;
  if (
    segments.some(
      (segment) =>
        !validSegment.test(segment) ||
        segment.includes("..") ||
        segment.includes("--"),
    )
  ) {
    return null;
  }

  const url = new URL(
    segments.map((segment) => encodeURIComponent(segment)).join("/"),
    "https://huggingface.co/",
  );
  return url.protocol === "https:" && url.hostname === "huggingface.co"
    ? url.href
    : null;
}

function MissingFact({ message }: { message: string }) {
  return (
    <p
      className="model-detail-catalog-facts-missing"
      data-catalog-fact-state="missing"
    >
      <span aria-hidden="true">—</span> {message}
    </p>
  );
}

function JsonValueFact({ value }: { value: JsonValue }) {
  if (Array.isArray(value)) {
    if (!value.length) {
      return <code>{"[]"}</code>;
    }

    return (
      <ol className="model-detail-catalog-facts-array">
        {value.map((child, index) => (
          <li key={index}>
            <JsonValueFact value={child} />
          </li>
        ))}
      </ol>
    );
  }

  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) =>
      left.localeCompare(right),
    );
    if (!entries.length) {
      return <code>{"{}"}</code>;
    }

    return (
      <dl className="model-detail-catalog-facts-record">
        {entries.map(([key, child]) => (
          <div key={key}>
            <dt>
              <code>{key}</code>
            </dt>
            <dd>
              <JsonValueFact value={child} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  return <code>{stableCatalogJson(value)}</code>;
}

function JsonRecordFact({
  missing,
  value,
}: {
  missing: string;
  value: Record<string, JsonValue> | null | undefined;
}) {
  if (value == null) {
    return <MissingFact message={missing} />;
  }

  const entries = Object.entries(value).sort(([left], [right]) =>
    left.localeCompare(right),
  );
  if (!entries.length) {
    return <code data-catalog-fact-state="published">{"{}"}</code>;
  }

  return <JsonRecordEntries entries={entries} />;
}

function JsonRecordEntries({
  entries,
  id,
}: {
  entries: Array<[string, JsonValue]>;
  id?: string;
}) {
  return (
    <dl
      className="model-detail-catalog-facts-record"
      data-catalog-fact-state="published"
      id={id}
    >
      {entries.map(([key, child]) => (
        <div key={key}>
          <dt>
            <code>{key}</code>
          </dt>
          <dd>
            <JsonValueFact value={child} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function BenchmarksFact({
  collapseBenchmarks,
  expandBenchmarks,
  missing,
  value,
}: {
  collapseBenchmarks: string;
  expandBenchmarks: (count: number) => string;
  missing: string;
  value: Record<string, JsonValue> | null | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  if (value == null) {
    return <MissingFact message={missing} />;
  }

  const entries = flattenCatalogRecord(value);
  if (!entries.length) {
    return <code data-catalog-fact-state="published">{"{}"}</code>;
  }

  const canExpand = entries.length > DEFAULT_VISIBLE_BENCHMARKS;
  const visibleEntries = expanded
    ? entries
    : entries.slice(0, DEFAULT_VISIBLE_BENCHMARKS);

  return (
    <div className="model-detail-catalog-facts-benchmarks">
      <JsonRecordEntries entries={visibleEntries} id={listId} />
      {canExpand ? (
        <button
          aria-controls={listId}
          aria-expanded={expanded}
          className="model-detail-catalog-facts-benchmarks-toggle"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          {expanded ? collapseBenchmarks : expandBenchmarks(entries.length)}
        </button>
      ) : null}
    </div>
  );
}

export function ModelBenchmarksSection({
  locale,
  model,
  updatedAt,
}: ModelBenchmarksSectionProps) {
  const titleId = useId();
  const benchmarks = model.benchmarks;
  if (benchmarks == null || flattenCatalogRecord(benchmarks).length === 0) {
    return null;
  }

  const c = copy[locale];
  const normalizedUpdatedAt = updatedAt?.trim();

  return (
    <section
      aria-labelledby={titleId}
      className="model-detail-catalog-facts model-detail-sdk"
      id="benchmarks"
    >
      <header className="model-detail-sdk-header">
        <div>
          <h2 id={titleId}>{c.benchmarks}</h2>
          <p>{c.benchmarkDescription}</p>
          {normalizedUpdatedAt ? (
            <p>
              <time dateTime={normalizedUpdatedAt}>
                {c.benchmarkUpdatedAt(normalizedUpdatedAt)}
              </time>
            </p>
          ) : null}
        </div>
      </header>

      <div className="model-detail-grid">
        <article>
          <BenchmarksFact
            collapseBenchmarks={c.collapseBenchmarks}
            expandBenchmarks={c.expandBenchmarks}
            missing={c.missing}
            value={benchmarks}
          />
        </article>
      </div>
    </section>
  );
}

function StringFact({
  missing,
  value,
}: {
  missing: string;
  value: string | null | undefined;
}) {
  return value ? (
    <code data-catalog-fact-state="published">{value}</code>
  ) : (
    <MissingFact message={missing} />
  );
}

function PricingFact({
  locale,
  missing,
  model,
}: {
  locale: ModelDetailCatalogFactsLocale;
  missing: string;
  model: Pick<OpenRouterDiscoveryModel, "architecture" | "id" | "pricing">;
}) {
  const rows = formatOpenRouterModelPricing({
    locale,
    modelId: model.id,
    outputModalities: model.architecture.outputModalities,
    pricing: model.pricing,
  }).filter((row) => row.status !== "invalid");

  if (!rows.length) {
    return <MissingFact message={missing} />;
  }

  return (
    <dl
      className="model-detail-catalog-facts-record"
      data-catalog-fact-state="published"
      data-catalog-pricing-units="typed"
    >
      {rows.map((row) => (
        <div key={`${row.key}:${row.rawRate ?? "missing"}`}>
          <dt>{getOpenRouterModelPricingFieldLabel(row.key, locale)}</dt>
          <dd>{row.display}</dd>
        </div>
      ))}
    </dl>
  );
}

function VoicesFact({
  collapseValues,
  expandValues,
  missing,
  voiceCount,
  voices,
}: {
  collapseValues: string;
  expandValues: (count: number) => string;
  missing: string;
  voiceCount: (count: number) => string;
  voices: Array<string> | null | undefined;
}) {
  const [expanded, setExpanded] = useState(false);

  if (voices == null) {
    return <MissingFact message={missing} />;
  }
  if (!voices.length) {
    return <code data-catalog-fact-state="published">{"[]"}</code>;
  }

  const sortedVoices = [...voices].sort((left, right) =>
    left.localeCompare(right),
  );
  const listId = "model-detail-catalog-facts-voices-list";

  return (
    <div
      className="model-detail-catalog-facts-voices"
      data-catalog-fact-state="published"
    >
      <div className="model-detail-catalog-facts-voices-summary">
        <a data-catalog-fact-count={voices.length} href="#voices">
          {voiceCount(voices.length)}
        </a>
        <button
          aria-controls={listId}
          aria-expanded={expanded}
          className="model-detail-catalog-facts-voices-toggle"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          {expanded ? collapseValues : expandValues(voices.length)}
        </button>
      </div>
      {expanded ? (
        <ol className="model-detail-catalog-facts-voice-list" id={listId}>
          {sortedVoices.map((voice, index) => (
            <li key={`${voice}-${index}`}>
              <code>{voice}</code>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function ModelDetailCatalogFacts({
  locale,
  model,
}: ModelDetailCatalogFactsProps) {
  const c = copy[locale];
  const huggingFaceUrl = buildHuggingFaceModelUrl(model.huggingFaceId);
  const providerOfficialLink = getModelProviderOfficialLink(model.id, {
    inputModalities: model.architecture.inputModalities,
    outputModalities: model.architecture.outputModalities,
  });

  return (
    <section
      aria-labelledby="model-detail-catalog-facts-title"
      className="model-detail-catalog-facts model-detail-sdk"
      id="catalog-facts"
    >
      <header className="model-detail-sdk-header">
        <div>
          <h2 id="model-detail-catalog-facts-title">{c.title}</h2>
          <p>{c.description}</p>
        </div>
      </header>

      <div className="model-detail-grid">
        <article>
          <h3>{c.pricing}</h3>
          <p
            data-catalog-pricing-source="catalog_snapshot"
            data-provider-link-price-evidence="false"
          >
            {c.pricingCatalogSource}
            {providerOfficialLink ? ` ${c.pricingProviderReferenceOnly}` : ""}
          </p>
          <PricingFact
            locale={locale}
            missing={c.pricingMissing}
            model={model}
          />
        </article>

        <article>
          <h3>{c.reasoning}</h3>
          <JsonRecordFact missing={c.missing} value={model.reasoning} />
        </article>

        <article>
          <h3>{c.knowledgeCutoff}</h3>
          <StringFact missing={c.missing} value={model.knowledgeCutoff} />
        </article>

        <article>
          <h3>{c.defaultParameters}</h3>
          <JsonRecordFact missing={c.missing} value={model.defaultParameters} />
        </article>

        <article>
          <h3>{c.huggingFaceId}</h3>
          {model.huggingFaceId ? (
            <dl data-catalog-fact-state="published">
              <div>
                <dt>
                  <code>id</code>
                </dt>
                <dd>
                  {huggingFaceUrl ? (
                    <a href={huggingFaceUrl} rel="noreferrer" target="_blank">
                      <code>{model.huggingFaceId}</code>
                    </a>
                  ) : (
                    <code>{model.huggingFaceId}</code>
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <MissingFact message={c.missing} />
          )}
        </article>

        <article id="voices">
          <h3>{c.supportedVoices}</h3>
          <VoicesFact
            collapseValues={c.collapseValues}
            expandValues={c.expandValues}
            missing={c.missing}
            voiceCount={c.voiceCount}
            voices={model.supportedVoices}
          />
        </article>
      </div>
    </section>
  );
}
