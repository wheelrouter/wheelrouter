import { listOpenRouterProviders } from "#/lib/ai/providers";
import type { ProviderCapabilityFilter } from "#/lib/public-route-search";
import snapshot from "./openrouter-providers.snapshot.json";

export type ProviderEntry = {
  id: string;
  name: string;
  iconUrl: string | null;
  headquarters: string | null;
  modelCount: number | null;
  freeModelCount: number | null;
  modalities: string[];
  trains: boolean | null;
  retainsPrompts: boolean | null;
  retentionDays: number | null;
  byok: boolean | null;
  moderation: boolean | null;
  termsUrl: string | null;
  privacyUrl: string | null;
  streaming: boolean | null;
  structuredOutputs: boolean | null;
  dailyTokens: number | null;
  monthlyTokens: number | null;
};
export type ProviderFilters = {
  training: string[];
  retention: string[];
  policies: string[];
  access: string[];
  headquarters: string[];
};
export type ProviderSortKey =
  | "name"
  | "dailyTokens"
  | "monthlyTokens"
  | "modelCount";
export type ProviderLocalStatus = {
  provider: string;
  totalTokens: number;
  requests: number;
  status: string;
};
const localCapabilityEvidence = new Map<
  string,
  ReturnType<typeof listOpenRouterProviders>["data"][number]["features"]
>(
  listOpenRouterProviders().data.map((provider) => [
    provider.slug,
    provider.features,
  ]),
);

export const publicProviderSnapshot = {
  ...snapshot,
  providers: snapshot.providers.map((provider) => {
    const evidence = localCapabilityEvidence.get(provider.id);
    return {
      ...provider,
      streaming: evidence?.streaming ?? null,
      structuredOutputs: evidence?.structuredOutputs ?? null,
    };
  }),
};
export const emptyProviderFilters = (): ProviderFilters => ({
  training: [],
  retention: [],
  policies: [],
  access: [],
  headquarters: [],
});

export function providerRetention(
  provider: ProviderEntry,
): "zero" | "limited" | "retains" | "unknown" {
  if (provider.retainsPrompts === false) return "zero";
  if (provider.retainsPrompts === true && provider.retentionDays !== null)
    return "limited";
  return provider.retainsPrompts === true ? "retains" : "unknown";
}
export function matchesProviderFilters(
  provider: ProviderEntry,
  query: string,
  filters: ProviderFilters,
): boolean {
  if (
    query.trim() &&
    !`${provider.name} ${provider.id} ${provider.headquarters ?? ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  )
    return false;
  if (
    filters.training.length &&
    !filters.training.includes(
      provider.trains === true
        ? "trains"
        : provider.trains === false
          ? "no-training"
          : "unknown",
    )
  )
    return false;
  if (
    filters.retention.length &&
    !filters.retention.includes(providerRetention(provider))
  )
    return false;
  if (
    filters.headquarters.length &&
    !filters.headquarters.includes(provider.headquarters ?? "unknown")
  )
    return false;
  if (
    filters.policies.some((value) =>
      value === "terms" ? !provider.termsUrl : !provider.privacyUrl,
    )
  )
    return false;
  if (
    filters.access.some((value) =>
      value === "byok" ? !provider.byok : !provider.moderation,
    )
  )
    return false;
  return true;
}
export function matchesProviderCapability(
  provider: ProviderEntry,
  capability: ProviderCapabilityFilter | undefined,
): boolean {
  if (!capability || capability === "all") return true;
  if (capability === "byok") return provider.byok === true;
  if (capability === "streaming") return provider.streaming === true;
  if (capability === "structured") return provider.structuredOutputs === true;
  if (capability === "zdr") return providerRetention(provider) === "zero";
  return provider.trains === false;
}
export function sortProviderEntries(
  entries: ProviderEntry[],
  key: ProviderSortKey,
  direction: "asc" | "desc",
): ProviderEntry[] {
  return [...entries].sort((left, right) => {
    const a = left[key];
    const b = right[key];
    if (a === null) return b === null ? left.name.localeCompare(right.name) : 1;
    if (b === null) return -1;
    const diff =
      typeof a === "string" && typeof b === "string"
        ? a.localeCompare(b)
        : Number(a) - Number(b);
    return (
      (direction === "desc" ? -diff : diff) ||
      left.name.localeCompare(right.name)
    );
  });
}
export function localProviderEntries(
  status: ProviderLocalStatus[],
): ProviderEntry[] {
  const usage = new Map(status.map((row) => [row.provider, row]));
  return listOpenRouterProviders().data.map((provider) => ({
    id: provider.slug,
    name: provider.name,
    iconUrl: null,
    headquarters: provider.headquarters,
    modelCount: provider.model_count,
    freeModelCount: null,
    modalities: [],
    trains: provider.may_train_on_data,
    retainsPrompts: provider.features.zeroDataRetention ? false : null,
    retentionDays: null,
    byok: provider.features.byok,
    moderation: null,
    streaming: provider.features.streaming,
    structuredOutputs: provider.features.structuredOutputs,
    termsUrl: provider.terms_of_service_url,
    privacyUrl: provider.privacy_policy_url,
    dailyTokens: usage.get(provider.slug)?.totalTokens ?? 0,
    monthlyTokens: null,
  }));
}
export function compactProviderTokens(value: number | null): string {
  if (value === null) return "—";
  for (const [scale, suffix] of [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ] as const) {
    if (value >= scale) return `${Number((value / scale).toFixed(1))}${suffix}`;
  }
  return value.toLocaleString("en-US");
}
