import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/api/models/$provider/$model/insights",
)({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { getPublicModelInsights } =
          await import("#/lib/public-model-insights.server");
        const modelId = `${params.provider}/${params.model}`;
        const data = await getPublicModelInsights(modelId);

        return Response.json(
          { data },
          {
            headers: {
              "cache-control":
                data.status === "available"
                  ? "public, max-age=60, stale-while-revalidate=300"
                  : "no-store",
            },
          },
        );
      },
    },
  },
});
