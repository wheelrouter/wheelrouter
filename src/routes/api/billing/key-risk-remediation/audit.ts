import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/billing/key-risk-remediation/audit")(
  {
    server: {
      handlers: {
        GET: async ({ request }) => {
          const { getBillingKeyRiskRemediationAuditForRequest } =
            await import("#/lib/credits.server");
          const result =
            await getBillingKeyRiskRemediationAuditForRequest(request);

          if (result instanceof Response) {
            return result;
          }

          return Response.json(result);
        },
      },
    },
  },
);
