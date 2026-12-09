import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";
import {
  createDiscoveredModelEvidence,
  MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION,
} from "#/lib/ai/model-catalog-evidence";

export function handleOpenRouterDiscoveryCatalogRequest() {
  const catalogEvidence = createDiscoveredModelEvidence({
    observedAt: openRouterDiscoverySnapshot.fetchedAt,
  });
  return Response.json(
    {
      ...openRouterDiscoverySnapshot,
      catalog_contract: {
        count: {
          basis: "public_discovery_snapshot",
          filters_applied: [
            "output_modality_snapshot_union",
            "exact_model_id_deduplication",
          ],
          input_rows_basis: "unavailable_historical_source_aggregate",
          // The checked-in v1 snapshot retains the post-union count but not
          // raw per-modality row totals. Unknown must remain null, never zero.
          input_rows: null,
          rows_deduplicated: null,
          returned: openRouterDiscoverySnapshot.models.length,
        },
        schema_version: MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION,
        tier: "discovered",
      },
      models: openRouterDiscoverySnapshot.models.map((model) => ({
        ...model,
        catalog_evidence: catalogEvidence,
      })),
    },
    {
      headers: {
        "cache-control": "public, max-age=300, stale-while-revalidate=3600",
        "x-model-availability": "discovery_only",
        "x-model-catalog-tier": "discovered",
        "x-model-live-verification": "unknown",
      },
    },
  );
}
