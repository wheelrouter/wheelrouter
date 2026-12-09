import { createFileRoute } from "@tanstack/react-router";
import { RankingsReference } from "#/components/rankings/RankingsReference";
import {
  modalities,
  type RankingModality,
} from "#/components/rankings/rankings-data";
import rankingsStyles from "#/components/rankings/rankings-reference.css?url";
import { createLocaleAlternateLinks } from "#/lib/locale-discovery";
import {
  listRankings,
  listRankingModelWeeklySeries,
  listModelTrend,
} from "#/lib/usage";

type RankingsSearch = {
  modality?: RankingModality;
  source?: "gateway";
  q?: string;
  openness?: "open" | "closed";
  metric?: "requests";
  period?: "day" | "month";
};

export function parseRankingsSearch(
  search: Record<string, unknown>,
): RankingsSearch {
  const query =
    typeof search.q === "string" ? search.q.trim().slice(0, 100) : "";
  const modality = modalities.includes(search.modality as RankingModality)
    ? (search.modality as RankingModality)
    : undefined;
  const source = search.source === "gateway" ? "gateway" : undefined;

  return {
    modality,
    source,
    q: query || undefined,
    openness:
      source !== "gateway" &&
      (search.openness === "open" || search.openness === "closed")
        ? search.openness
        : undefined,
    metric:
      modality !== undefined && modality !== "text"
        ? undefined
        : search.metric === "requests"
          ? "requests"
          : undefined,
    period:
      source !== "gateway" &&
      (search.period === "day" || search.period === "month")
        ? search.period
        : undefined,
  };
}

export const Route = createFileRoute("/rankings")({
  head: () => ({
    links: [
      { rel: "stylesheet", href: rankingsStyles },
      {
        href: "/rankings",
        rel: "canonical",
      },
      ...createLocaleAlternateLinks("/rankings"),
      {
        href: "/datasets/rankings-daily",
        rel: "alternate",
        title: "WheelRouter Rankings Dataset",
        type: "application/json",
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
        title: "WheelRouter Rankings",
      },
      {
        name: "description",
        content:
          "Browse OpenRouter-style model rankings by requests, tokens, cost, latency, errors, provider market share, tools, images, and audio readiness.",
      },
      {
        property: "og:title",
        content: "WheelRouter Rankings",
      },
      {
        property: "og:description",
        content:
          "Public model rankings derived from completed gateway usage windows, with exportable daily datasets.",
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
          "@type": "CollectionPage",
          description:
            "OpenRouter-style public model rankings and provider market share derived from WheelRouter usage.",
          isPartOf: {
            "@type": "WebSite",
            name: "WheelRouter",
          },
          mainEntity: {
            "@type": "ItemList",
            name: "WheelRouter model rankings",
          },
          name: "WheelRouter Rankings",
          url: "/rankings",
        }),
      },
    ],
  }),
  loader: async () => {
    const [rankings, modelWeekly, modelTrend] = await Promise.all([
      listRankings(),
      listRankingModelWeeklySeries(),
      listModelTrend(),
    ]);

    return { rankings, modelWeekly, modelTrend };
  },
  validateSearch: parseRankingsSearch,
  component: RankingsPage,
});

function RankingsPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RankingsReference
      {...data}
      initialModality={search.modality}
      initialSource={search.source}
      initialFilter={search.q}
      initialOpenness={search.openness}
      initialMetric={search.metric}
      initialPeriod={search.period}
      onSelectionChange={(modality, source) => {
        void navigate({
          search: (previous) => ({
            ...previous,
            modality,
            source: source === "gateway" ? source : undefined,
            openness: source === "gateway" ? undefined : previous.openness,
            period: source === "gateway" ? undefined : previous.period,
          }),
          hash: "",
          replace: true,
          resetScroll: false,
        });
      }}
      onFiltersChange={(filters) => {
        void navigate({
          search: (previous) => ({
            ...previous,
            q:
              filters.filter === undefined
                ? previous.q
                : filters.filter.trim() || undefined,
            openness:
              filters.openness === undefined
                ? previous.openness
                : filters.openness === "all"
                  ? undefined
                  : filters.openness,
            metric:
              filters.metric === undefined
                ? previous.metric
                : filters.metric === "tokens"
                  ? undefined
                  : filters.metric,
            period:
              filters.period === undefined
                ? previous.period
                : filters.period === "week"
                  ? undefined
                  : filters.period,
          }),
          hash: "",
          replace: true,
          resetScroll: false,
        });
      }}
    />
  );
}
