import type { ProviderId } from "#/lib/ai/models";

// Public discovery pages share these empty search objects so links into
// filterable routes stay type-safe without accidentally serializing prompts,
// API keys, attribution headers, or other sensitive state into URLs.
export const emptyModelSearch = {
  capability: undefined,
  max_input_price: undefined,
  max_output_price: undefined,
  min_context: undefined,
  provider: undefined,
  q: undefined,
  sort: undefined,
};

export const modelCapabilityFilters = [
  "all",
  "vision",
  "streaming",
  "structured",
  "byok",
  "zdr",
] as const;
export const modelDirectorySorts = [
  "input",
  "output",
  "context",
  "latency",
  "errors",
] as const;
const modelDirectoryProviders: readonly ProviderId[] = [
  "anthropic",
  "deepseek",
  "gateway",
  "gemini",
  "groq",
  "mistral",
  "moonshotai",
  "openai",
  "openrouter",
  "together",
  "xai",
];

export type ModelCapabilityFilter = (typeof modelCapabilityFilters)[number];
export type ModelDirectorySort = (typeof modelDirectorySorts)[number];
export type ModelDirectorySearch = {
  capability?: ModelCapabilityFilter;
  max_input_price?: number | string;
  max_output_price?: number | string;
  min_context?: number | string;
  provider?: ProviderId | "all";
  q?: string;
  sort?: ModelDirectorySort;
};

function normalizeModelNumber(value: number | string | undefined) {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function normalizeModelContext(value: number | string | undefined) {
  const parsed = normalizeModelNumber(value);
  return parsed !== undefined && Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : undefined;
}

export function replaceModelDirectorySearch(search: ModelDirectorySearch) {
  if (typeof window === "undefined") return;

  const capability = parseAllowlistedValue(
    search.capability,
    modelCapabilityFilters,
  );
  const provider = parseAllowlistedValue(
    search.provider,
    modelDirectoryProviders,
  );
  const sort = parseAllowlistedValue(search.sort, modelDirectorySorts);
  const q =
    typeof search.q === "string"
      ? search.q.trim().slice(0, 120) || undefined
      : undefined;
  const values = {
    capability: capability === "all" ? undefined : capability,
    max_input_price: normalizeModelNumber(search.max_input_price)?.toString(),
    max_output_price: normalizeModelNumber(search.max_output_price)?.toString(),
    min_context: normalizeModelContext(search.min_context)?.toString(),
    provider,
    q,
    sort,
  };
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }

  const url = new URL(window.location.href);
  url.search = params.toString();
  window.history.replaceState(window.history.state, "", url);
}

export const emptyProviderSearch = {
  capability: undefined,
  direction: undefined,
  q: undefined,
  source: undefined,
  sort: undefined,
  view: undefined,
};

export const providerCapabilityFilters = [
  "all",
  "byok",
  "streaming",
  "structured",
  "zdr",
  "noTraining",
] as const;
export const providerDirectorySources = ["openrouter", "gateway"] as const;
export const providerDirectoryViews = ["list", "table"] as const;
export const providerDirectorySorts = [
  "name",
  "tokens",
  "monthly",
  "models",
] as const;
export const providerDirectoryDirections = ["asc", "desc"] as const;

export type ProviderCapabilityFilter =
  (typeof providerCapabilityFilters)[number];
export type ProviderDirectorySource = (typeof providerDirectorySources)[number];
export type ProviderDirectoryView = (typeof providerDirectoryViews)[number];
export type ProviderDirectorySort = (typeof providerDirectorySorts)[number];
export type ProviderDirectoryDirection =
  (typeof providerDirectoryDirections)[number];
export type ProviderDirectorySearch = {
  capability?: ProviderCapabilityFilter;
  direction?: ProviderDirectoryDirection;
  q?: string;
  source?: ProviderDirectorySource;
  sort?: ProviderDirectorySort;
  view?: ProviderDirectoryView;
};

function parseAllowlistedValue<const Value extends string>(
  value: unknown,
  allowed: readonly Value[],
): Value | undefined {
  return typeof value === "string" && allowed.includes(value as Value)
    ? (value as Value)
    : undefined;
}

export function parseProviderDirectorySearch(
  search: Record<string, unknown>,
): ProviderDirectorySearch {
  return {
    capability: parseAllowlistedValue(
      search.capability,
      providerCapabilityFilters,
    ),
    direction: parseAllowlistedValue(
      search.direction,
      providerDirectoryDirections,
    ),
    q:
      typeof search.q === "string" && search.q.trim().length > 0
        ? search.q.slice(0, 120)
        : undefined,
    source: parseAllowlistedValue(search.source, providerDirectorySources),
    sort: parseAllowlistedValue(search.sort, providerDirectorySorts),
    view: parseAllowlistedValue(search.view, providerDirectoryViews),
  };
}

export function replaceProviderDirectorySearch(
  search: ProviderDirectorySearch,
) {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);
  const params = new URLSearchParams();
  const normalized = parseProviderDirectorySearch(search);
  const values = {
    capability:
      normalized.capability === "all" ? undefined : normalized.capability,
    direction:
      normalized.direction === "desc" ? undefined : normalized.direction,
    q: normalized.q?.trim() || undefined,
    source: normalized.source === "openrouter" ? undefined : normalized.source,
    sort: normalized.sort === "tokens" ? undefined : normalized.sort,
    view: normalized.view === "table" ? undefined : normalized.view,
  };

  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }
  url.search = params.toString();
  window.history.replaceState(window.history.state, "", url);
}

export const emptyRankingSearch = {
  modality: undefined,
  source: undefined,
  facet: undefined,
  provider: undefined,
  sort: undefined,
};

export const emptyAppsSearch = {
  category: undefined,
  q: undefined,
};

export const emptyExamplesSearch = {
  category: undefined,
};

export const emptyPlaygroundSearch = {
  allow_fallbacks: undefined,
  data_collection: undefined,
  max_input_price: undefined,
  max_output_price: undefined,
  max_tokens: undefined,
  fusion_recovery: undefined,
  model: undefined,
  provider_only: undefined,
  provider_sort: undefined,
  scope_repair_status: undefined,
  stream: undefined,
  temperature: undefined,
  workspace_id: undefined,
  zdr: undefined,
};

export type PlaygroundProviderSort = "latency" | "price" | "throughput";
export type PlaygroundDataCollection = "allow" | "deny";
export type PlaygroundProviderSortObject = {
  by: PlaygroundProviderSort;
  partition?: "model" | "none";
};
export type PlaygroundProviderHealthCutoffs = {
  p50?: number;
  p75?: number;
  p90?: number;
  p99?: number;
};

export type PublicPlaygroundSearchOptions = {
  allowFallbacks?: boolean;
  dataCollection?: PlaygroundDataCollection;
  maxInputPrice?: number;
  maxOutputPrice?: number;
  maxTokens?: number;
  fusionRecovery?: boolean;
  model?: string;
  preferredMaxLatency?: number | PlaygroundProviderHealthCutoffs;
  preferredMinThroughput?: number | PlaygroundProviderHealthCutoffs;
  providerOnly?: ProviderId | string;
  providerSort?: PlaygroundProviderSort | PlaygroundProviderSortObject;
  stream?: boolean;
  temperature?: number;
  zeroDataRetention?: boolean;
};

export function createPlaygroundSearch(
  options: PublicPlaygroundSearchOptions = {},
) {
  // Keep all public handoff links on one allowlist. This makes it harder for a
  // future page to accidentally serialize API keys, prompts, or attribution
  // headers into shareable URLs while still preserving routing intent.
  return {
    ...emptyPlaygroundSearch,
    allow_fallbacks: options.allowFallbacks,
    data_collection: options.dataCollection,
    max_input_price: options.maxInputPrice,
    max_output_price: options.maxOutputPrice,
    max_tokens: options.maxTokens,
    fusion_recovery: options.fusionRecovery ? "1" : undefined,
    model: options.model,
    provider_only: options.providerOnly,
    provider_sort:
      typeof options.providerSort === "string"
        ? options.providerSort
        : undefined,
    stream: options.stream,
    temperature: options.temperature,
    zdr: options.zeroDataRetention,
  };
}
