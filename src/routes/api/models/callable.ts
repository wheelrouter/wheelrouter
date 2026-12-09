import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/models/callable")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const [
          { auth },
          {
            createEligibleModelEvidence,
            MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION,
          },
          { listCallableGatewayModelCatalog },
          { deriveFirstPartyChatKeyHashForUser, ensureFirstPartyChatKeyForCurrentUser },
          {
            ensureDefaultWorkspaceForUser,
            resolveWorkspaceCapabilityRoleForUser,
          },
          {
            evaluateWorkspaceCapability,
            parseWorkspaceDeveloperBillingRolesEnabled,
          },
        ] = await Promise.all([
          import("#/lib/auth"),
          import("#/lib/ai/model-catalog-evidence"),
          import("#/lib/ai/runtime-model-catalog.server"),
          import("#/lib/chat-key.server"),
          import("#/lib/workspaces.server"),
          import("#/lib/workspace-capabilities"),
        ]);
        const privateHeaders = {
          "cache-control": "private, no-store",
          vary: "Cookie",
        };
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) {
          return Response.json(
            { error: "Authentication required." },
            {
              headers: privateHeaders,
              status: 401,
            },
          );
        }

        const searchParams = new URL(request.url).searchParams;
        const hasRequestedWorkspace = searchParams.has("workspace_id");
        const requestedWorkspaceId = searchParams.get("workspace_id")?.trim();
        let role: string | undefined;
        let workspaceId: string | undefined;
        if (hasRequestedWorkspace) {
          if (requestedWorkspaceId) {
            const resolved = await resolveWorkspaceCapabilityRoleForUser(
              session.user.id,
              requestedWorkspaceId,
            );
            const inferenceAccess = evaluateWorkspaceCapability(
              resolved?.role,
              "inference_execute",
              {
                developerBillingRolesEnabled:
                  parseWorkspaceDeveloperBillingRolesEnabled(
                    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
                  ),
              },
            );
            if (resolved && inferenceAccess.decision === "allow") {
              workspaceId = resolved.workspaceId;
              role = resolved.role;
            }
          }
        } else {
          workspaceId = (await ensureDefaultWorkspaceForUser(session.user.id)).id;
        }
        if (!workspaceId) {
          return Response.json(
            { error: "Workspace not found." },
            { headers: privateHeaders, status: 404 },
          );
        }

        const firstPartyKey = await ensureFirstPartyChatKeyForCurrentUser(workspaceId);
        let catalog: Awaited<ReturnType<typeof listCallableGatewayModelCatalog>>;
        try {
          catalog = await listCallableGatewayModelCatalog(
            {
              apiKeyId: firstPartyKey.id,
              apiKeyHash: deriveFirstPartyChatKeyHashForUser(
                session.user.id,
                workspaceId,
              ),
              userId: session.user.id,
              workspaceId,
            },
            {
              sourcePolicy:
                role === "developer"
                  ? "exclude_workspace_byok"
                  : "legacy_full",
            },
          );
        } catch (error) {
          if (error instanceof Error && error.message === 'managed_core_insufficient_balance') {
            return Response.json(
              { error: 'Insufficient credits.', code: 'insufficient_credits' },
              { headers: privateHeaders, status: 402 },
            );
          }
          throw error;
        }

        const data = catalog.models.map((model) => {
          const { catalogObservedAt, ...publicModel } = model;
          return {
            ...publicModel,
            catalog_evidence: createEligibleModelEvidence({
              observedAt: catalogObservedAt,
              source:
                catalog.source === "managed_account"
                  ? "sub2api_user_catalog"
                  : catalog.source === "sub2api_account"
                    ? "sub2api_user_catalog"
                  : catalog.source === "session_byok" &&
                      model.billingMode === "external_byok"
                    ? "openrouter_user_catalog"
                    : process.env.LOCAL_NATIVE_OPENAI_CATALOG_ENABLED === 'true' &&
                        model.provider === 'openai'
                      ? "openai_user_catalog"
                    : "gateway_static_registry",
              workspaceId,
            }),
          };
        });
        const observedAt = data.reduce(
          (oldest, model) =>
            model.catalog_evidence.eligible!.observed_at < oldest
              ? model.catalog_evidence.eligible!.observed_at
              : oldest,
          data[0]?.catalog_evidence.eligible?.observed_at ??
            new Date(0).toISOString(),
        );

        return Response.json(
          {
            catalog_contract: {
              count: {
                basis: "workspace_eligible_catalog",
                filters_applied: catalog.count.filtersApplied,
                input_rows_basis: catalog.count.inputRowsBasis,
                input_rows: catalog.count.preDedupe,
                rows_deduplicated: catalog.count.deduplicated,
                returned: data.length,
              },
              observed_at: observedAt,
              schema_version: MODEL_CATALOG_EVIDENCE_SCHEMA_VERSION,
              tier: "eligible",
            },
            data,
            source: catalog.source,
            workspace_id: workspaceId,
          },
          {
            headers: {
              ...privateHeaders,
              "x-model-catalog-tier": "eligible",
              "x-model-live-verification": "unknown",
            },
          },
        );
      },
    },
  },
});
