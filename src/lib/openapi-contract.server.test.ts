import { describe, expect, it } from "vitest";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";

function createTestOpenApiDocument(baseUrl: string): any {
  return createOpenApiDocument(baseUrl);
}

describe("createOpenApiDocument", () => {
  it("documents private session-scoped Chat room retention and deletion", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const rooms = document.paths["/api/chat/rooms"];
    const exportHistory = document.paths["/api/chat/rooms/export"].get;

    for (const operation of [rooms.get, rooms.post, rooms.delete]) {
      expect(operation.security).toEqual([{ betterAuthSession: [] }]);
      expect(operation.description).toContain("session-cookie API");
      expect(operation.description).toContain(
        "not a public OpenAI-compatible endpoint",
      );
      for (const response of Object.values(operation.responses) as any[]) {
        expect(response.headers["cache-control"].schema.enum).toEqual([
          "private, no-store",
        ]);
        expect(response.headers.vary.schema.enum).toEqual(["Cookie"]);
      }
    }

    const syncPolicy =
      rooms.post.responses["200"].content["application/json"].schema.properties
        .sync_policy;
    expect(syncPolicy.properties.stores_messages.enum).toEqual([true]);
    expect(syncPolicy.properties.stores_api_keys.enum).toEqual([false]);
    expect(syncPolicy.properties.stores_authorization_headers.enum).toEqual([
      false,
    ]);
    expect(rooms.delete.description).toContain(
      "scrubs the stored title, model selection, and message payloads",
    );
    expect(rooms.delete.description).toContain(
      "user- and Workspace-scoped tombstones",
    );
    const deleteRequest =
      rooms.delete.requestBody.content["application/json"].schema;
    expect(deleteRequest.oneOf).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ required: ["id"] }),
        expect.objectContaining({
          required: ["all"],
          properties: expect.objectContaining({
            all: expect.objectContaining({ enum: [true] }),
          }),
        }),
      ]),
    );
    const deleteResponse =
      rooms.delete.responses["200"].content["application/json"].schema;
    expect(deleteResponse.oneOf).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          properties: expect.objectContaining({
            object: expect.objectContaining({
              enum: ["chat_room_delete_receipt"],
            }),
          }),
        }),
        expect.objectContaining({
          properties: expect.objectContaining({
            deleted_count: expect.objectContaining({ minimum: 0 }),
            object: expect.objectContaining({
              enum: ["chat_room_delete_all_receipt"],
            }),
          }),
        }),
      ]),
    );
    expect(exportHistory.operationId).toBe("exportChatHistory");
    expect(exportHistory.security).toEqual([{ betterAuthSession: [] }]);
    expect(exportHistory.description).toContain("every accessible Workspace");
    expect(exportHistory.description).toContain(
      "Deleted rooms, API keys, and Authorization headers are excluded",
    );
    const exportResponse =
      exportHistory.responses["200"].content["application/json"].schema;
    expect(exportResponse.properties.object.enum).toEqual([
      "chat_history_export",
    ]);
    expect(exportResponse.properties.storage_policy.properties).toMatchObject({
      includes_api_keys: { enum: [false] },
      includes_authorization_headers: { enum: [false] },
      includes_deleted_rooms: { enum: [false] },
    });
    for (const response of Object.values(exportHistory.responses) as any[]) {
      expect(response.headers["cache-control"].schema.enum).toEqual([
        "private, no-store",
      ]);
      expect(response.headers.vary.schema.enum).toEqual(["Cookie"]);
    }
  });

  it("documents private session-scoped Fusion run persistence", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const collection = document.paths["/api/fusion/runs"];
    const item = document.paths["/api/fusion/runs/{id}"];

    expect(collection.get.operationId).toBe("listFusionRuns");
    expect(collection.post.operationId).toBe("createFusionRun");
    expect(item.get.operationId).toBe("getFusionRun");
    expect(item.delete.operationId).toBe("deleteFusionRun");
    for (const operation of [
      collection.get,
      collection.post,
      item.get,
      item.delete,
    ]) {
      expect(operation.security).toEqual([{ betterAuthSession: [] }]);
      expect(operation.description).toMatch(/session|Session/);
      const workspace = operation.parameters.find(
        (parameter: any) => parameter.name === "workspace_id",
      );
      expect(workspace).toMatchObject({ in: "query", required: false });
      expect(workspace.schema.pattern).toContain("A-Za-z0-9");
    }
    expect(collection.get.description).toContain(
      "not a public OpenAI-compatible endpoint",
    );
    expect(collection.patch).toBeUndefined();
    expect(item.patch).toBeUndefined();
    expect(item.post).toBeUndefined();

    const create =
      collection.post.requestBody.content["application/json"].schema;
    expect(create.additionalProperties).toBe(false);
    expect(create.required).toEqual([
      "candidates",
      "degradationReason",
      "fused",
      "fuserModel",
      "preset",
      "prompt",
      "selectedModels",
      "status",
    ]);
    expect(create.description).toContain("not accepted");
    for (const forbidden of [
      "apiKey",
      "authorization",
      "credential",
      "keyReference",
      "userId",
      "workspaceId",
    ]) {
      expect(create.properties).not.toHaveProperty(forbidden);
    }
    expect(create.properties.selectedModels).toMatchObject({
      minItems: 2,
      maxItems: 8,
      uniqueItems: true,
    });

    const result = create.properties.candidates.items;
    expect(result.additionalProperties).toBe(false);
    expect(result.required).toEqual([
      "content",
      "error",
      "evidence",
      "model",
      "pending",
      "recovery",
    ]);
    expect(result.properties.pending).toEqual({
      type: "boolean",
      const: false,
    });
    const evidence = result.properties.evidence.oneOf[0];
    expect(evidence.additionalProperties).toBe(false);
    expect(evidence.required).toEqual(
      expect.arrayContaining(["providerRequestId", "statusCode", "usage"]),
    );
    const usage = evidence.properties.usage.oneOf[0];
    expect(usage.required).toEqual([
      "completionTokens",
      "costMicroUsd",
      "isByok",
      "promptTokens",
      "totalTokens",
    ]);
    expect(usage.additionalProperties).toBe(false);
    const recovery = result.properties.recovery.oneOf[0];
    expect(recovery.properties.kind.enum).toEqual([
      "auth",
      "credits",
      "model",
      "provider",
      "rate_limit",
      "unknown",
    ]);
    expect(recovery.additionalProperties).toBe(false);

    const run =
      collection.post.responses["201"].content["application/json"].schema
        .properties.data;
    expect(run.additionalProperties).toBe(false);
    expect(run.required).toEqual(
      expect.arrayContaining([
        "createdAt",
        "id",
        "updatedAt",
        "userId",
        "workspaceId",
      ]),
    );
    const list =
      collection.get.responses["200"].content["application/json"].schema;
    expect(list).toMatchObject({ additionalProperties: false });
    expect(list.properties.data).toMatchObject({ type: "array", maxItems: 30 });
    expect(list.properties.object.const).toBe("fusion_run_list");
    expect(
      item.delete.responses["200"].content["application/json"].schema,
    ).toMatchObject({
      additionalProperties: false,
      properties: {
        deleted: { const: true, type: "boolean" },
        object: { const: "fusion_run_delete_receipt", type: "string" },
      },
    });

    for (const operation of [
      collection.get,
      collection.post,
      item.get,
      item.delete,
    ]) {
      for (const response of Object.values(operation.responses) as any[]) {
        expect(response.headers["cache-control"].schema.enum).toEqual([
          "private, no-store",
        ]);
        expect(response.headers.vary.schema.enum).toEqual(["Cookie"]);
      }
    }
    expect(Object.keys(collection.post.responses)).toEqual(
      expect.arrayContaining(["201", "400", "401", "403", "404", "503"]),
    );
    expect(Object.keys(item.get.responses)).toEqual(
      expect.arrayContaining(["200", "400", "401", "404", "503"]),
    );
    expect(Object.keys(item.delete.responses)).toEqual(
      expect.arrayContaining(["200", "400", "401", "403", "404", "503"]),
    );
  });

  it("documents management-only provider channel control-plane operations", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const collection = document.paths["/api/v1/provider-channels"];
    const item = document.paths["/api/v1/provider-channels/{id}"];

    expect(collection.get.operationId).toBe("listProviderChannels");
    expect(collection.post.operationId).toBe("createProviderChannel");
    expect(item.patch.operationId).toBe("updateProviderChannel");
    expect(collection.get.security).toEqual([{ bearerAuth: [] }]);
    expect(collection.post.security).toEqual([{ bearerAuth: [] }]);
    expect(item.patch.security).toEqual([{ bearerAuth: [] }]);
    expect(collection.delete).toBeUndefined();
    expect(item.delete).toBeUndefined();

    const createRequest =
      collection.post.requestBody.content["application/json"].schema;
    expect(createRequest.required).toEqual(["name", "provider"]);
    expect(createRequest.additionalProperties).toBe(false);
    expect(Object.keys(createRequest.properties)).toEqual(
      expect.arrayContaining([
        "base_url",
        "data_policy",
        "key_reference",
        "routing_group",
        "supported_models",
        "supports_streaming",
        "supports_structured_outputs",
        "supports_tools",
      ]),
    );
    expect(createRequest.properties.key_reference.writeOnly).toBe(true);
    expect(createRequest.properties.provider.enum).toEqual([
      "anthropic",
      "baidu",
      "bytedance-seed",
      "deepseek",
      "gemini",
      "groq",
      "mistral",
      "moonshotai",
      "openai",
      "qwen",
      "tencent",
      "together",
      "xai",
      "z-ai",
    ]);
    expect(createRequest.properties.provider.enum).not.toContain("openrouter");

    const createResponse =
      collection.post.responses["201"].content["application/json"].schema;
    const listItem =
      collection.get.responses["200"].content["application/json"].schema
        .properties.data.items;
    for (const schema of [createResponse, listItem]) {
      expect(schema.properties.key_configured).toEqual({ type: "boolean" });
      expect(schema.properties.key_reference).toBeUndefined();
      expect(schema.properties.next_recovery_probe_at).toEqual({
        format: "date-time",
        type: ["string", "null"],
      });
      expect(schema.properties.recovery_probe_due).toEqual({ type: "boolean" });
      expect(schema.required).toEqual(
        expect.arrayContaining([
          "next_recovery_probe_at",
          "recovery_probe_due",
        ]),
      );
      expect(schema.properties.features.properties).toHaveProperty(
        "structured_outputs",
      );
      expect(schema.properties.features.properties).not.toHaveProperty(
        "structuredOutputs",
      );
      expect(schema.additionalProperties).toBe(false);
    }

    expect(Object.keys(collection.post.responses)).toEqual(
      expect.arrayContaining(["201", "400", "401", "403", "500"]),
    );
    expect(Object.keys(item.patch.responses)).toEqual(
      expect.arrayContaining(["200", "400", "401", "403", "404", "500"]),
    );
    expect(item.patch.responses["403"].description).toContain("management key");
    expect(item.patch.responses["404"].description).toContain("not found");
  });

  it("preserves unknown BYOK embedding cost across public cost contracts", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const schema = (path: string, method = "get") =>
      document.paths[path][method].responses["200"].content["application/json"]
        .schema;
    const embeddingUsage = schema("/v1/embeddings", "post").properties.usage;
    expect(embeddingUsage.properties.cost_micro_usd.type).toBe("integer");
    expect(
      embeddingUsage.properties.cost_details.properties
        .estimated_upstream_cost_micro_usd.type,
    ).toEqual(["integer", "null"]);
    const generation = schema("/generation").properties.data;
    expect(generation.properties.total_cost.type).toEqual(["number", "null"]);
    expect(generation.properties.total_cost_micro_usd.type).toEqual([
      "integer",
      "null",
    ]);
    expect(generation.properties.usage.type).toEqual(["number", "null"]);
    const key = schema("/key").properties.data;
    for (const field of [
      "usage",
      "usage_daily",
      "usage_weekly",
      "usage_monthly",
      "byok_usage",
    ]) {
      expect(key.properties[field].type).toEqual(["number", "null"]);
    }
    const activity = schema("/activity").properties.data.items.properties;
    expect(activity.usage.type).toEqual(["number", "null"]);
    expect(activity.unknown_cost_requests.type).toBe("integer");
    const guardrails = schema("/api/billing/guardrails").properties;
    expect(guardrails.usage_30d.properties.cost_micro_usd.type).toEqual([
      "integer",
      "null",
    ]);
    expect(guardrails.usage_30d.properties.unknown_cost_requests.type).toBe(
      "integer",
    );
    expect(
      guardrails.wallet.properties.suggested_top_up_micro_usd.type,
    ).toEqual(["integer", "null"]);
  });

  it("documents the session-bound single-use workspace invitation decision", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const operation = document.paths["/api/workspace-invitations/{token}"].post;
    expect(operation.operationId).toBe("respondToWorkspaceInvitation");
    expect(operation.security).toEqual([{ betterAuthSession: [] }]);
    expect(
      operation.requestBody.content["application/json"].schema.properties
        .decision.enum,
    ).toEqual(["accept", "reject"]);
    expect(operation.description).toContain("single-use");
    const createResponse =
      document.paths["/api/workspace-invitations"].post.responses["201"]
        .content["application/json"].schema;
    expect(createResponse.additionalProperties).toBe(false);
    expect(createResponse.properties.token).toBeUndefined();
    expect(createResponse.properties.acceptPath).toBeUndefined();
  });

  it("documents strict catalog evidence scopes and receipt-bound live verification", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const operation = document.paths["/api/models/callable"].get as any;
    const schema =
      operation.responses["200"].content["application/json"].schema;
    const evidence = schema.properties.data.items.properties.catalog_evidence;
    const publicEvidence =
      document.paths["/api/discovery/models"].get.responses["200"].content[
        "application/json"
      ].schema.properties.models.items.properties.catalog_evidence;

    expect(publicEvidence.properties).toMatchObject({
      eligible: { type: "null" },
      live_verified: { type: "null" },
      tier: { enum: ["discovered"] },
    });
    expect(evidence.properties.tier.enum).toEqual(["eligible"]);
    expect(evidence.properties.eligible.type).toBe("object");
    expect(evidence.properties.live_verified.anyOf[1].required).toEqual(
      expect.arrayContaining([
        "generation_id",
        "model_id",
        "provider",
        "provider_request_id",
        "usage_event_id",
      ]),
    );
    expect(
      schema.properties.catalog_contract.properties.count.required,
    ).toEqual(
      expect.arrayContaining([
        "filters_applied",
        "input_rows_basis",
        "input_rows",
        "rows_deduplicated",
        "returned",
      ]),
    );
  });

  it("documents honest route-attempt diagnostics for inference responses", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const routeAttempt = document.components.schemas.RouteAttemptDiagnostic as {
      additionalProperties: boolean;
      properties: Record<string, Record<string, any>>;
      required: Array<string>;
    };

    expect(routeAttempt.required).toEqual([
      "model",
      "provider",
      "reason",
      "status",
    ]);
    expect(routeAttempt.additionalProperties).toBe(false);
    expect(routeAttempt.properties.byok).toBeUndefined();
    expect(routeAttempt.properties.serviceTier).toBeUndefined();
    expect(routeAttempt.properties.source.enum).toEqual([
      "fallback",
      "prioritized",
      "shared",
    ]);
    expect(routeAttempt.properties.providerCode.description).toContain(
      "omitted for HTTP 500",
    );

    for (const path of [
      "/api/v1/chat/completions",
      "/v1/chat/completions",
      "/api/v1/responses",
      "/v1/responses",
      "/api/v1/embeddings",
      "/v1/embeddings",
    ]) {
      for (const status of ["200", "4XX", "5XX"]) {
        const response = document.paths[path]!.post.responses[status];
        expect(response.headers["x-gateway-route-attempts"]).toMatchObject({
          description: expect.stringContaining(
            "does not claim OpenRouter router-metadata parity",
          ),
          schema: {
            type: "string",
            contentMediaType: "application/json",
            contentSchema: {
              type: "array",
              maxItems: 20,
              items: {
                $ref: "#/components/schemas/RouteAttemptDiagnostic",
              },
            },
          },
        });
      }
    }
  });

  it("publishes the OpenRouter-compatible chat and model contract paths", () => {
    const document = createTestOpenApiDocument("https://gateway.example");

    expect(document.openapi).toBe("3.1.0");
    expect(document.servers[0]?.url).toBe("https://gateway.example");
    expect(
      document.info["x-ai-gateway-routing-presets"]?.map(
        (preset: { id: string }) => preset.id,
      ),
    ).toEqual(["balanced", "cheapest", "fastest", "privacy"]);
    expect(
      document.components.schemas.ProviderPreferences[
        "x-ai-gateway-routing-presets"
      ]?.map((preset: { id: string }) => preset.id),
    ).toEqual(["balanced", "cheapest", "fastest", "privacy"]);
    expect(document.paths["/api/v1/chat/completions"]?.post.operationId).toBe(
      "createChatCompletion",
    );
    expect(document.paths["/v1/chat/completions"]?.post.operationId).toBe(
      "createChatCompletionOpenAiAlias",
    );
    expect(document.paths["/api/v1/models"]?.get.operationId).toBe(
      "listModels",
    );
    expect(document.paths["/v1/models"]?.get.operationId).toBe(
      "listModelsOpenAiAlias",
    );
    expect(document.paths["/api/v1/providers"]?.get.operationId).toBe(
      "listGatewayProviders",
    );
    expect(document.paths["/v1/providers"]?.get.operationId).toBe(
      "listProvidersOpenAiAlias",
    );
    expect(document.paths["/api/v1/credits"]?.get.operationId).toBe(
      "getGatewayCredits",
    );
    expect(
      document.paths["/api/v1/credits"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.data.properties,
    ).toMatchObject({
      auto_top_up_enabled: { type: "boolean" },
      balance_micro_usd: { type: "integer" },
      is_low_balance: { type: "boolean" },
      low_balance_alert_micro_usd: { type: "integer" },
    });
    expect(document.paths["/models"]?.get.operationId).toBe("getModels");
    expect(document.paths["/providers"]?.get.operationId).toBe("listProviders");
    expect(document.paths["/activity"]?.get.operationId).toBe(
      "getUserActivity",
    );
    expect(
      document.paths["/models"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.required,
    ).toEqual(["data"]);
    expect(
      document.paths["/v1/models"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.required,
    ).toEqual(["object", "data"]);
  });

  it("publishes non-conflicting OpenRouter root API aliases", () => {
    const document = createTestOpenApiDocument("https://gateway.example");

    expect(document.paths["/chat/completions"]?.post.operationId).toBe(
      "sendChatCompletionRequest",
    );
    expect(document.paths["/models/count"]?.get.operationId).toBe(
      "listModelsCount",
    );
    expect(
      document.paths["/models/{author}/{slug}/endpoints"]?.get.operationId,
    ).toBe("listEndpoints");
    expect(document.paths["/endpoints/zdr"]?.get.operationId).toBe(
      "listEndpointsZdr",
    );
    expect(
      document.paths["/endpoints/zdr"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.data.items.properties,
    ).toMatchObject({
      model_id: { type: "string" },
      pricing: expect.objectContaining({ type: "object" }),
      status: { type: "integer", enum: [0, -1, -2, -3, -5, -10] },
      supported_parameters: expect.objectContaining({ type: "array" }),
    });
    expect(document.paths["/key"]?.get.operationId).toBe("getCurrentKey");
    expect(document.paths["/keys"]?.post.operationId).toBe("createKeys");
    expect(document.paths["/keys"]?.get.operationId).toBe("list");
    expect(document.paths["/keys/{id}"]?.patch.operationId).toBe(
      "updateManagedKeyByPathOpenRouterRootAlias",
    );
    expect(document.paths["/keys/{hash}"]?.get.operationId).toBe("getKey");
    expect(document.paths["/keys/{hash}"]?.patch.operationId).toBe(
      "updateKeys",
    );
    expect(document.paths["/keys/{hash}"]?.delete.operationId).toBe(
      "deleteKeys",
    );
    expect(document.paths["/generation"]?.get.operationId).toBe(
      "getGeneration",
    );
    expect(document.paths["/credits"]?.get.operationId).toBe("getCredits");
    expect(document.paths["/auth/keys/code"]?.post.operationId).toBe(
      "createAuthKeysCode",
    );
    const rootAuthCodeSchema = (
      document.paths["/auth/keys/code"]?.post.requestBody as {
        content: {
          "application/json": {
            schema: {
              properties: Record<string, unknown>;
              required: Array<string>;
            };
          };
        };
      }
    ).content["application/json"].schema;
    expect(rootAuthCodeSchema.required).toEqual(["callback_url"]);
    expect(Object.keys(rootAuthCodeSchema.properties)).toEqual([
      "callback_url",
      "code_challenge",
      "code_challenge_method",
      "expires_at",
      "key_label",
      "limit",
      "spawn_agent",
      "spawn_cloud",
      "usage_limit_type",
      "workspace_id",
    ]);
    expect(document.paths["/auth/keys"]?.post.operationId).toBe(
      "exchangeAuthCodeForAPIKey",
    );
  });

  it("documents recognized OpenRouter surfaces that are not yet adapter-certified", () => {
    const document = createTestOpenApiDocument("https://gateway.example");

    expect(document.paths["/responses"]?.post.operationId).toBe(
      "createResponses",
    );
    expect(document.paths["/responses"]?.post.responses["501"]).toBeUndefined();
    expect(document.paths["/api/v1/responses"]?.post.operationId).toBe(
      "createGatewayResponses",
    );
    expect(document.paths["/v1/responses"]?.post.operationId).toBe(
      "createResponsesOpenAiAlias",
    );
    expect(document.paths["/embeddings"]?.post.operationId).toBe(
      "createEmbeddings",
    );
    expect(
      document.paths["/embeddings"]?.post.responses["501"],
    ).toBeUndefined();
    expect(document.paths["/api/v1/embeddings"]?.post.operationId).toBe(
      "createGatewayEmbeddings",
    );
    expect(document.paths["/v1/embeddings"]?.post.operationId).toBe(
      "createEmbeddingsOpenAiAlias",
    );
    expect(document.paths["/embeddings/models"]?.get.operationId).toBe(
      "listEmbeddingsModels",
    );
    expect(document.paths["/rerank"]?.post.operationId).toBe("createRerank");
    expect(
      Object.keys(document.paths["/rerank"]?.post.responses ?? {}),
    ).toEqual([
      "200",
      "400",
      "401",
      "402",
      "404",
      "429",
      "500",
      "502",
      "503",
      "524",
      "529",
    ]);
    expect(
      document.paths["/rerank"]?.post.requestBody?.content?.["application/json"]
        ?.schema.required,
    ).toEqual(["model", "query", "documents"]);
    expect(document.paths["/audio/speech"]?.post.operationId).toBe(
      "createAudioSpeech",
    );
    expect(
      document.paths["/audio/speech"]?.post.responses["200"].content?.[
        "audio/*"
      ]?.schema.format,
    ).toBe("binary");
    expect(
      document.paths["/audio/speech"]?.post.requestBody?.content?.[
        "application/json"
      ]?.schema.required,
    ).toEqual(["model", "input", "voice"]);
    expect(document.paths["/audio/transcriptions"]?.post.operationId).toBe(
      "createAudioTranscriptions",
    );
    expect(
      document.paths["/audio/transcriptions"]?.post.requestBody?.content?.[
        "application/json"
      ]?.schema.required,
    ).toEqual(["model", "input_audio"]);
    expect(
      Object.keys(
        document.paths["/audio/transcriptions"]?.post.requestBody?.content ??
          {},
      ),
    ).toEqual(["application/json", "multipart/form-data"]);
    expect(
      document.paths["/audio/transcriptions"]?.post.requestBody?.content?.[
        "application/json"
      ]?.schema.properties,
    ).toMatchObject({
      response_format: {
        enum: ["json", "verbose_json"],
      },
      timestamp_granularities: {
        items: {
          enum: ["word", "segment"],
        },
      },
    });
    expect(
      document.paths["/audio/transcriptions"]?.post.requestBody?.content?.[
        "multipart/form-data"
      ]?.schema.required,
    ).toEqual(["file", "model"]);
    expect(document.paths["/videos"]?.post.operationId).toBe("createVideos");
    expect(
      document.paths["/videos"]?.post.requestBody?.content?.["application/json"]
        ?.schema.required,
    ).toEqual(["prompt", "model"]);
    expect(document.paths["/videos/models"]?.get.operationId).toBe(
      "listVideosModels",
    );
    expect(
      document.paths["/videos/models"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.data.items.required,
    ).toContain("canonical_slug");
    expect(
      document.paths["/videos/models"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.data.items.properties,
    ).toMatchObject({
      allowed_passthrough_parameters: expect.objectContaining({
        type: "array",
      }),
      pricing_skus: expect.objectContaining({
        type: ["object", "null"],
      }),
      supported_resolutions: expect.objectContaining({
        type: ["array", "null"],
      }),
    });
    expect(document.paths["/videos/{jobId}"]?.get.operationId).toBe(
      "getVideos",
    );
    expect(document.paths["/videos/{jobId}/content"]?.get.operationId).toBe(
      "listVideosContent",
    );
    expect(
      document.paths["/videos/{jobId}/content"]?.get.parameters?.map(
        (parameter: { in?: string; name?: string }) => String(parameter.name),
      ),
    ).toEqual(["jobId", "index"]);
    expect(
      document.paths["/videos/{jobId}/content"]?.get.parameters?.[1]?.schema
        ?.type,
    ).toBe("integer");
    expect(
      document.paths["/videos/{jobId}/content"]?.get.parameters?.[1]?.schema
        ?.nullable,
    ).toBe(true);
    expect(
      document.paths["/videos/{jobId}/content"]?.get.responses["200"].content?.[
        "video/mp4"
      ]?.schema.format,
    ).toBe("binary");
    expect(document.paths["/guardrails"]?.get.operationId).toBe(
      "listGuardrails",
    );
    expect(
      document.paths["/guardrails"]?.post.requestBody.content[
        "application/json"
      ].schema.properties.enforce_zdr_xai,
    ).toEqual({ type: ["boolean", "null"] });
    expect(document.paths["/guardrails/{id}"]?.patch.operationId).toBe(
      "updateGuardrail",
    );
    expect(
      document.paths["/guardrails/{id}"]?.patch.requestBody.content[
        "application/json"
      ].schema.properties.enforce_zdr_xai,
    ).toEqual({ type: ["boolean", "null"] });
    expect(
      document.paths["/guardrails/assignments/keys"]?.get.operationId,
    ).toBe("listKeyAssignments");
    expect(
      document.paths["/guardrails/{id}/assignments/members/remove"]?.post
        .operationId,
    ).toBe("bulkUnassignMembersFromGuardrail");
    for (const assignment of [
      {
        path: "/guardrails/{id}/assignments/keys",
        property: "key_hashes",
      },
      {
        path: "/guardrails/{id}/assignments/members",
        property: "member_user_ids",
      },
    ]) {
      for (const suffix of ["", "/remove"]) {
        const operation = document.paths[`${assignment.path}${suffix}`]?.post;
        const items =
          operation.requestBody.content["application/json"].schema.properties[
            assignment.property
          ];
        expect(items).toEqual({
          type: "array",
          minItems: 1,
          maxItems: 100,
          uniqueItems: true,
          items: { type: "string", minLength: 1, maxLength: 160 },
        });

        const countProperty = suffix ? "unassigned_count" : "assigned_count";
        expect(
          operation.responses["200"].content["application/json"].schema
            .properties[countProperty],
        ).toEqual({ type: "integer", minimum: 0, maximum: 100 });
      }
    }
    expect(
      document.paths["/analytics/query"]?.post.requestBody.content[
        "application/json"
      ].schema.properties.classifier_dimensions,
    ).toEqual({ type: "array", items: { type: "string" } });
    expect(
      document.paths["/analytics/query"]?.post.requestBody.content[
        "application/json"
      ].schema.properties.classifier_filters,
    ).toEqual({
      type: "array",
      items: { type: "object", additionalProperties: true },
    });
    expect(document.paths["/workspaces"]?.get.operationId).toBe(
      "listWorkspaces",
    );
    expect(document.paths["/workspaces/{id}"]?.delete.operationId).toBe(
      "deleteWorkspace",
    );
    expect(
      document.paths["/workspaces/{id}/members/add"]?.post.operationId,
    ).toBe("bulkAddWorkspaceMembers");
    expect(document.paths["/byok"]?.get.operationId).toBe("listBYOKKeys");
    const byokProviderParam = document.paths["/byok"]?.get.parameters.find(
      (parameter: any) => parameter.name === "provider",
    );
    expect(byokProviderParam?.schema.enum).toContain("deepgram");
    expect(byokProviderParam?.schema.enum).toContain("meta");
    expect(byokProviderParam?.schema["x-speakeasy-unknown-values"]).toBe(
      "allow",
    );
    expect(document.paths["/byok"]?.post.operationId).toBe("createBYOKKey");
    expect(document.paths["/byok/{id}"]?.get.operationId).toBe("getBYOKKey");
    expect(document.paths["/byok/{id}"]?.delete.operationId).toBe(
      "deleteBYOKKey",
    );
    expect(document.paths["/byok/{id}"]?.patch.operationId).toBe(
      "updateBYOKKey",
    );
    expect(
      document.paths["/byok/{id}"]?.patch.responses["501"],
    ).toBeUndefined();
    expect(document.paths["/byok/{id}"]?.delete.requestBody).toBeUndefined();
    expect(document.paths["/credits/coinbase"]?.post.operationId).toBe(
      "createCoinbaseCharge",
    );
    expect(document.paths["/credits/coinbase"]?.post.deprecated).toBe(true);
    expect(document.paths["/credits/coinbase"]?.post.security).toEqual([]);
    expect(
      document.paths["/credits/coinbase"]?.post.responses["410"],
    ).toBeDefined();
    expect(
      document.paths["/credits/coinbase"]?.post.responses["501"],
    ).toBeUndefined();
    expect(document.paths["/generation/content"]?.get.operationId).toBe(
      "listGenerationContent",
    );
    expect(
      document.paths["/generation/content"]?.get.responses["501"],
    ).toBeUndefined();
    expect(
      document.paths["/generation/content"]?.get.requestBody,
    ).toBeUndefined();
    expect(document.paths["/datasets/rankings-daily"]?.get.operationId).toBe(
      "getRankingsDaily",
    );
    expect(document.paths["/datasets/apps-daily"]?.get.operationId).toBe(
      "getAppsDaily",
    );
    expect(document.paths["/datasets/providers-daily"]?.get.operationId).toBe(
      "getProvidersDaily",
    );
    expect(
      document.paths["/datasets/apps-daily"]?.get.parameters?.map(
        (parameter: { in?: string; name?: string }) => parameter.name,
      ),
    ).toEqual(["start_date", "end_date", "format", "limit"]);
    expect(
      document.paths["/datasets/providers-daily"]?.get.parameters?.map(
        (parameter: { in?: string; name?: string }) => parameter.name,
      ),
    ).toEqual(["start_date", "end_date", "format", "limit"]);
    expect(
      document.paths["/datasets/rankings-daily"]?.get.parameters?.find(
        (parameter: { in?: string; name?: string }) =>
          parameter.name === "format",
      )?.schema.enum,
    ).toEqual(["json", "jsonl", "csv"]);
    expect(
      document.paths["/datasets/rankings-daily"]?.get.responses["400"]
        .description,
    ).toContain("format");
    expect(
      document.paths["/datasets/rankings-daily"]?.get.responses["400"]
        .description,
    ).toContain("start_date");
    expect(
      document.paths["/datasets/rankings-daily"]?.get.responses["400"]
        .content?.["application/json"]?.schema,
    ).toBe(document.components.schemas.OpenAIError);
    expect(
      document.paths["/datasets/rankings-daily"]?.get.responses["400"]
        .content?.["application/json"]?.examples.invalidFormat.value.error
        .param,
    ).toBe("format");
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["429"]
        .description,
    ).toContain("Dataset quota exceeded");
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["429"]
        .headers?.["x-dataset-ratelimit-remaining"],
    ).toBeDefined();
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["429"]
        .content?.["application/json"]?.examples.datasetRateLimitExceeded.value
        .error.code,
    ).toBe("dataset_rate_limit_exceeded");
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["429"]
        .content?.["application/json"]?.examples.datasetDailyQuotaExceeded.value
        .error.code,
    ).toBe("dataset_daily_quota_exceeded");
    expect(
      document.paths["/datasets/apps-daily"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.data.items.required,
    ).toEqual([
      "app_categories",
      "app_title",
      "app_url",
      "date",
      "requests",
      "total_tokens",
    ]);
    expect(
      document.paths["/datasets/rankings-daily"]?.get.responses["200"]
        .content?.["application/json"]?.schema.properties.data.items.properties
        .model_permaslug.description,
    ).toContain("`other` is always present");
    expect(
      document.paths["/datasets/apps-daily"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.meta.required,
    ).toEqual([
      "as_of",
      "citation",
      "end_date",
      "source",
      "start_date",
      "version",
    ]);
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["200"]
        .content?.["application/json"]?.schema.properties.data.items.required,
    ).toEqual([
      "avg_latency_ms",
      "date",
      "errors",
      "provider",
      "requests",
      "total_tokens",
    ]);
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["200"]
        .content?.["application/json"]?.schema.properties.data.items.properties
        .avg_latency_ms.description,
    ).toContain("15000ms");
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["200"]
        .content?.["application/json"]?.schema.properties.data.items.properties
        .errors.description,
    ).toContain("20%");
    expect(
      document.paths["/datasets/apps-daily"]?.get.responses["200"].headers?.[
        "x-dataset-ratelimit-limit"
      ],
    ).toBeDefined();
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["200"]
        .headers?.["x-dataset-ratelimit-limit"],
    ).toBeDefined();
    expect(
      document.paths["/datasets/providers-daily"]?.get.responses["200"]
        .headers?.["cache-control"],
    ).toMatchObject({
      schema: { type: "string", enum: ["no-store"] },
    });
    expect(
      document.paths["/datasets/rankings-daily"]?.get.responses["200"]
        .headers?.["x-dataset-daily-remaining"],
    ).toBeDefined();
    expect(document.paths["/messages"]?.post.operationId).toBe(
      "createMessages",
    );
    expect(document.paths["/models/user"]?.get.operationId).toBe(
      "listModelsUser",
    );
    expect(document.paths["/observability/destinations"]?.get.operationId).toBe(
      "listObservabilityDestinations",
    );
    expect(
      document.paths["/observability/destinations"]?.get.responses["200"]
        .content?.["application/json"].schema?.properties?.data?.items
        ?.properties,
    ).toMatchObject({
      last_delivery_at: { format: "date-time", type: ["string", "null"] },
      last_delivery_error_code: {
        enum: ["timeout", "rejected", "network", "unknown", null],
      },
      last_delivery_status: { enum: ["delivered", "failed", null] },
    });
    expect(document.paths["/organization/members"]?.get.operationId).toBe(
      "listOrganizationMembers",
    );
    expect(
      document.paths["/presets/{slug}/chat/completions"]?.post.operationId,
    ).toBe("createPresetsChatCompletions");
    expect(document.paths["/presets/{slug}/messages"]?.post.operationId).toBe(
      "createPresetsMessages",
    );
    expect(document.paths["/presets/{slug}/responses"]?.post.operationId).toBe(
      "createPresetsResponses",
    );
  });

  it("keeps OpenAI-compatible /v1 aliases in the public contract", () => {
    const document = createTestOpenApiDocument("https://gateway.example");

    expect(document.paths["/v1/completions"]?.post.operationId).toBe(
      "createTextCompletionOpenAiAlias",
    );
    expect(document.paths["/v1/models/count"]?.get.operationId).toBe(
      "countModelsOpenAiAlias",
    );
    expect(
      document.paths["/v1/models/{author}/{slug}/endpoints"]?.get.operationId,
    ).toBe("listModelEndpointsOpenAiAlias");
    expect(document.paths["/v1/key"]?.get.operationId).toBe(
      "getCurrentKeyOpenAiAlias",
    );
    expect(document.paths["/v1/keys"]?.post.operationId).toBe(
      "createManagedKeyOpenAiAlias",
    );
    expect(document.paths["/v1/keys/{id}"]?.delete.operationId).toBe(
      "revokeManagedKeyOpenAiAlias",
    );
    expect(document.paths["/api/v1/keys/{id}"]?.patch.operationId).toBe(
      "updateManagedKeyByPath",
    );
    expect(document.paths["/v1/keys/{id}"]?.patch.operationId).toBe(
      "updateManagedKeyByPathOpenAiAlias",
    );
    expect(
      String(
        document.paths["/api/v1/keys/{id}"]?.get.parameters?.[0]?.description,
      ),
    ).toContain("key hash");
    expect(document.paths["/v1/activity"]?.get.operationId).toBe(
      "listKeyActivityOpenAiAlias",
    );
    expect(document.paths["/v1/generation"]?.get.operationId).toBe(
      "getGenerationOpenAiAlias",
    );
    expect(document.paths["/v1/credits"]?.get.operationId).toBe(
      "getCreditsOpenAiAlias",
    );
  });

  it("documents safe concrete managed-key responses for /v1 mutations and reads", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const item = document.paths["/v1/keys/{id}"];

    for (const operation of [item.get, item.patch]) {
      const response =
        operation.responses["200"].content["application/json"].schema;

      expect(response).toMatchObject({
        type: "object",
        required: ["data"],
      });
      const data = response.properties.data;
      expect(data.required).toEqual(
        expect.arrayContaining([
          "hash",
          "name",
          "label",
          "disabled",
          "limit",
          "limit_remaining",
          "limit_reset",
          "status",
          "created_at",
          "updated_at",
          "creator_user_id",
          "workspace_id",
        ]),
      );
      expect(data.properties).toMatchObject({
        hash: { type: "string" },
        name: { type: "string" },
        status: { type: "string", enum: ["active", "disabled", "expired"] },
        workspace_id: { type: ["string", "null"] },
      });
      for (const secretField of ["key", "secret", "plaintext_key", "api_key"]) {
        expect(data.properties).not.toHaveProperty(secretField);
      }
    }

    for (const operation of [item.delete, document.paths["/v1/keys"].delete]) {
      expect(
        operation.responses["200"].content["application/json"].schema,
      ).toMatchObject({
        type: "object",
        required: ["deleted"],
        properties: {
          deleted: { type: "boolean", const: true },
        },
      });
    }
  });

  it("documents only runtime-supported observability destination create configs", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const collection = document.paths["/observability/destinations"];
    const createSchema =
      collection.post.requestBody.content["application/json"].schema;

    expect(createSchema.discriminator).toEqual({ propertyName: "type" });
    expect(createSchema.properties).toBeUndefined();
    expect(createSchema.oneOf).toHaveLength(7);

    const runtimeVariants = createSchema.oneOf.filter(
      (variant: any) => variant.properties.type.enum.length === 1,
    );
    const variants = Object.fromEntries(
      runtimeVariants.map((variant: any) => [
        variant.properties.type.enum[0],
        variant,
      ]),
    );
    expect(Object.keys(variants).sort()).toEqual([
      "datadog",
      "grafana",
      "newrelic",
      "otel-collector",
      "posthog",
      "webhook",
    ]);

    for (const variant of runtimeVariants as any[]) {
      expect(variant.required).toEqual(["type", "name", "config"]);
      expect(variant.additionalProperties).toBe(false);
      expect(variant.properties.config.additionalProperties).toBe(false);
      expect(variant.properties.config.type).toBe("object");
    }
    expect(
      variants.newrelic.properties.config.properties.endpoint.description,
    ).toContain("/log/v1");
    expect(
      variants.newrelic.properties.config.properties.headers.writeOnly,
    ).toBe(true);
    expect(
      variants.newrelic.properties.config.properties.headers.description,
    ).toContain("Api-Key");

    const controlPlaneOnly = createSchema.oneOf.find(
      (variant: any) => variant.properties.type.enum.length > 1,
    );
    expect(controlPlaneOnly.description).toContain(
      "control-plane storage only",
    );
    expect(controlPlaneOnly.description).toContain(
      "does not provide a runtime delivery adapter",
    );
    expect(controlPlaneOnly.properties.type.enum).toEqual([
      "arize",
      "braintrust",
      "clickhouse",
      "langfuse",
      "langsmith",
      "opik",
      "ramp",
      "s3",
      "sentry",
      "snowflake",
      "weave",
    ]);
    expect(controlPlaneOnly.properties.type.enum).not.toContain("datadog");
    expect(controlPlaneOnly.properties.type.enum).not.toContain("grafana");
    expect(controlPlaneOnly.properties.type.enum).not.toContain("newrelic");
    expect(controlPlaneOnly.properties.type.enum).not.toContain("posthog");
    expect(controlPlaneOnly.properties.type.enum).not.toContain("webhook");
    expect(controlPlaneOnly.properties.type.enum).not.toContain(
      "otel-collector",
    );

    const webhookConfig = variants.webhook.properties.config;
    expect(webhookConfig.required).toEqual(["url"]);
    expect(webhookConfig.properties.url.description).toContain(
      "HTTPS webhook URL on port 443",
    );
    expect(webhookConfig.properties.signing_secret).toMatchObject({
      type: "string",
      minLength: 32,
      maxLength: 512,
      writeOnly: true,
    });

    const otlpConfig = variants["otel-collector"].properties.config;
    expect(otlpConfig.required).toEqual(["endpoint", "headers"]);
    expect(otlpConfig.properties.endpoint.description).toContain("HTTPS");
    expect(otlpConfig.properties.endpoint.description).toContain("port 443");
    expect(otlpConfig.properties.endpoint.description).toContain("/v1/logs");

    const datadogConfig = variants.datadog.properties.config;
    expect(datadogConfig.required).toEqual(["endpoint", "headers"]);
    expect(datadogConfig.properties.endpoint.description).toContain("HTTPS");
    expect(datadogConfig.properties.endpoint.description).toContain("port 443");
    expect(datadogConfig.properties.endpoint.description).toContain(
      "/api/v2/logs",
    );
    expect(datadogConfig.properties.headers.description).toContain(
      "DD-API-KEY",
    );

    const newRelicConfig = variants.newrelic.properties.config;
    expect(newRelicConfig.required).toEqual(["endpoint", "headers"]);
    expect(newRelicConfig.properties.endpoint.description).toContain(
      "/log/v1",
    );
    expect(newRelicConfig.properties.headers.description).toContain("Api-Key");

    const grafanaConfig = variants.grafana.properties.config;
    expect(grafanaConfig.required).toEqual(["endpoint", "headers"]);
    expect(grafanaConfig.properties.endpoint.description).toContain(
      "otlp-gateway-prod-*.grafana.net",
    );
    expect(grafanaConfig.properties.endpoint.description).toContain(
      "/otlp/v1/logs",
    );
    expect(grafanaConfig.properties.headers.description).toContain(
      "Basic Authorization",
    );

    const posthogConfig = variants.posthog.properties.config;
    expect(posthogConfig.required).toEqual(["endpoint", "projectKey"]);
    expect(posthogConfig.properties.endpoint.description).toContain(
      "us.i.posthog.com",
    );
    expect(posthogConfig.properties.endpoint.description).toContain("/batch/");
    expect(posthogConfig.properties.projectKey).toMatchObject({
      minLength: 20,
      maxLength: 256,
      pattern: "^phc_[A-Za-z0-9_-]+$",
      writeOnly: true,
    });

    for (const config of [
      webhookConfig,
      otlpConfig,
      datadogConfig,
      newRelicConfig,
      grafanaConfig,
    ]) {
      expect(config.properties.headers).toMatchObject({
        type: "object",
        writeOnly: true,
        additionalProperties: { type: "string" },
      });
      expect(config.properties.headers.description).toContain("Secret-bearing");
    }

    const updateSchema =
      document.paths["/observability/destinations/{id}"].patch.requestBody
        .content["application/json"].schema;
    expect(updateSchema.properties).not.toHaveProperty("type");
    expect(updateSchema.properties).not.toHaveProperty("workspace_id");
    expect(updateSchema.properties.config.anyOf).toEqual([
      webhookConfig,
      otlpConfig,
      datadogConfig,
      newRelicConfig,
      grafanaConfig,
      posthogConfig,
      { type: "object", additionalProperties: true },
    ]);
    expect(updateSchema.properties.config).not.toHaveProperty(
      "additionalProperties",
      true,
    );
  });

  it("documents masked observability config responses without secret examples", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const createResponse =
      document.paths["/observability/destinations"].post.responses["201"]
        .content["application/json"].schema;
    const responseConfig = createResponse.properties.data.properties.config;

    expect(createResponse.required).toEqual(["data"]);
    expect(responseConfig.description).toContain("secret-like values masked");
    expect(responseConfig.properties.headers).toMatchObject({
      readOnly: true,
      additionalProperties: { type: "string", enum: ["****"] },
    });
    expect(responseConfig.properties.signing_secret).toMatchObject({
      readOnly: true,
      enum: ["****"],
    });
    expect(JSON.stringify(responseConfig)).not.toContain('"example"');
    expect(JSON.stringify(responseConfig)).not.toContain("Bearer ");
  });

  it("documents safe paginated observability delivery history", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const operation =
      document.paths["/observability/destinations/{id}/deliveries"].get;

    expect(operation.operationId).toBe(
      "listObservabilityDestinationDeliveries",
    );
    expect(operation.security).toEqual([{ bearerAuth: [] }]);
    expect(operation.tags).toEqual(["Observability"]);
    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          in: "path",
          name: "id",
          required: true,
          schema: { type: "string", format: "uuid" },
        }),
        expect.objectContaining({
          in: "query",
          name: "limit",
          required: false,
          schema: { type: "integer", minimum: 1, maximum: 100 },
        }),
        expect.objectContaining({
          in: "query",
          name: "offset",
          required: false,
          schema: { type: "integer", minimum: 0 },
        }),
        expect.objectContaining({
          in: "query",
          name: "workspace_id",
          required: false,
          schema: { type: "string", format: "uuid" },
        }),
      ]),
    );

    const response =
      operation.responses["200"].content["application/json"].schema;
    expect(response.additionalProperties).toBe(false);
    expect(response.required).toEqual([
      "data",
      "has_more",
      "limit",
      "object",
      "offset",
      "total_count",
    ]);
    expect(response.properties.object.const).toBe(
      "observability_delivery_history",
    );
    const item = response.properties.data.items;
    expect(item.additionalProperties).toBe(false);
    expect(item.required).toEqual([
      "attempt_count",
      "error_code",
      "occurred_at",
      "status",
    ]);
    expect(item.properties).toEqual({
      attempt_count: { type: "integer", minimum: 1, maximum: 3 },
      error_code: {
        type: ["string", "null"],
        enum: ["timeout", "rejected", "network", "unknown", null],
      },
      occurred_at: { type: "string", format: "date-time" },
      status: { type: "string", enum: ["delivered", "failed"] },
    });
    for (const forbidden of [
      "payload",
      "url",
      "headers",
      "secret",
      "model",
      "generation",
      "error",
    ]) {
      expect(item.properties).not.toHaveProperty(forbidden);
    }
    expect(Object.keys(operation.responses)).toEqual([
      "200",
      "401",
      "403",
      "404",
      "500",
    ]);
    for (const status of ["401", "403", "404", "500"]) {
      expect(
        operation.responses[status].content["application/json"].schema,
      ).toMatchObject({
        required: ["error"],
      });
    }
  });

  it("documents safe paginated observability destination audit events", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const operation =
      document.paths["/observability/destination-audit-events"].get;

    expect(operation.operationId).toBe(
      "listObservabilityDestinationAuditEvents",
    );
    expect(operation.summary).toBe(
      "List observability destination audit events",
    );
    expect(operation.tags).toEqual(["Observability"]);
    expect(operation.security).toEqual([{ bearerAuth: [] }]);
    expect(operation.description).toContain(
      "Optional destination_id and action filters may each be supplied at most once",
    );
    expect(operation.description).toContain(
      "duplicate values, empty values, unsupported actions, or otherwise invalid query parameters return 400",
    );
    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          in: "query",
          name: "workspace_id",
          required: true,
          schema: { type: "string", format: "uuid" },
        }),
        expect.objectContaining({
          description: expect.stringContaining(
            "duplicate or empty values return 400",
          ),
          in: "query",
          name: "destination_id",
          required: false,
          schema: { type: "string", minLength: 1 },
        }),
        expect.objectContaining({
          description: expect.stringContaining(
            "duplicate or unsupported values return 400",
          ),
          in: "query",
          name: "action",
          required: false,
          schema: {
            type: "string",
            enum: ["created", "enabled", "disabled", "deleted"],
          },
        }),
        expect.objectContaining({
          in: "query",
          name: "limit",
          required: false,
          schema: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            default: 25,
          },
        }),
        expect.objectContaining({
          in: "query",
          name: "offset",
          required: false,
          schema: { type: "integer", minimum: 0, default: 0 },
        }),
      ]),
    );

    const response =
      operation.responses["200"].content["application/json"].schema;
    expect(response.additionalProperties).toBe(false);
    expect(response.required).toEqual([
      "data",
      "has_more",
      "limit",
      "object",
      "offset",
      "total_count",
    ]);
    expect(response.properties.object.const).toBe(
      "observability_destination_audit_events",
    );

    const item = response.properties.data.items;
    expect(item.additionalProperties).toBe(false);
    expect(item.required).toEqual([
      "action",
      "actor_user_id",
      "destination_id",
      "occurred_at",
    ]);
    expect(item.properties).toEqual({
      action: {
        type: "string",
        enum: ["created", "enabled", "disabled", "deleted"],
      },
      actor_user_id: { type: ["string", "null"] },
      destination_id: { type: "string" },
      occurred_at: { type: "string", format: "date-time" },
    });
    for (const forbidden of [
      "url",
      "config",
      "header",
      "headers",
      "secret",
      "payload",
      "model",
      "generation",
      "raw_error",
    ]) {
      expect(item.properties).not.toHaveProperty(forbidden);
    }

    expect(Object.keys(operation.responses)).toEqual([
      "200",
      "400",
      "401",
      "403",
      "404",
      "500",
    ]);
    for (const status of ["400", "401", "403", "404", "500"]) {
      expect(
        operation.responses[status].content["application/json"].schema,
      ).toMatchObject({ required: ["error"] });
    }
  });

  it("documents OpenRouter-style expiring managed keys", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const createBody = document.paths["/api/v1/keys"]?.post.requestBody as {
      content: {
        "application/json": { schema: { properties: Record<string, unknown> } };
      };
    };
    const patchBody = document.paths["/api/v1/keys/{id}"]?.patch
      .requestBody as {
      content: {
        "application/json": { schema: { properties: Record<string, unknown> } };
      };
    };

    expect(
      createBody.content["application/json"].schema.properties.expires_at,
    ).toBeDefined();
    expect(
      patchBody.content["application/json"].schema.properties.expires_at,
    ).toBeDefined();
  });

  it("documents workspace scope updates as an ai-gateway key extension", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const collectionPatchBody = document.paths["/api/v1/keys"]?.patch
      .requestBody as {
      content: {
        "application/json": { schema: { properties: Record<string, unknown> } };
      };
    };
    const itemPatchBody = document.paths["/api/v1/keys/{id}"]?.patch
      .requestBody as {
      content: {
        "application/json": { schema: { properties: Record<string, unknown> } };
      };
    };

    for (const body of [collectionPatchBody, itemPatchBody]) {
      const workspaceId = body.content["application/json"].schema.properties
        .workspace_id as { description?: string };
      expect(workspaceId).toMatchObject({
        format: "uuid",
        type: ["string", "null"],
      });
      expect(String(workspaceId.description)).toContain("ai-gateway extension");
    }
  });

  it("documents preset control-plane list and audit endpoints", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const operation = document.paths["/api/presets"]?.get;
    const patchOperation = document.paths["/api/presets"]?.patch;
    const deleteOperation = document.paths["/api/presets"]?.delete;
    const detailOperation = document.paths["/api/presets/{id}"]?.get;
    const pathPatchOperation = document.paths["/api/presets/{id}"]?.patch;
    const pathDeleteOperation = document.paths["/api/presets/{id}"]?.delete;

    expect(operation?.operationId).toBe("listPresetControlPlaneRecords");
    expect(operation?.tags).toContain("Presets");
    expect(operation?.security).toEqual([{ bearerAuth: [] }]);
    expect(
      operation?.parameters?.map(
        (parameter: { in?: string; name?: string }) => parameter.name,
      ),
    ).toEqual(["audit", "id", "action", "status", "q", "limit", "offset"]);

    const response = operation?.responses["200"] as {
      content: {
        "application/json": {
          schema: { oneOf: Array<{ properties: Record<string, unknown> }> };
        };
      };
    };
    const errorResponse = operation?.responses["4XX"] as {
      content: {
        "application/json": {
          schema: { properties: Record<string, unknown> };
        };
      };
    };
    expect(
      errorResponse.content["application/json"].schema.properties.code,
    ).toBeDefined();
    expect(
      errorResponse.content["application/json"].schema.properties.error,
    ).toBeDefined();
    expect(
      errorResponse.content["application/json"].schema.properties.error,
    ).not.toHaveProperty("properties");
    expect(response.content["application/json"].schema.oneOf).toHaveLength(2);
    const listSchema = response.content["application/json"].schema.oneOf[0];
    const auditSchema = response.content["application/json"].schema.oneOf[1];
    expect(listSchema.properties.has_more).toBeDefined();
    expect(listSchema.properties.total).toBeDefined();
    expect(auditSchema.properties.has_more).toBeDefined();
    expect(auditSchema.properties.total).toBeDefined();

    expect(patchOperation?.operationId).toBe("updatePresetControlPlaneRecord");
    const patchBody = patchOperation?.requestBody as {
      content: {
        "application/json": {
          schema: {
            oneOf: Array<{
              properties: Record<string, unknown>;
              required: Array<string>;
            }>;
          };
        };
      };
    };
    expect(
      patchBody.content["application/json"].schema.oneOf.map(
        (schema: any) => schema.required,
      ),
    ).toEqual([
      ["id", "status"],
      ["id", "designatedVersionId"],
    ]);
    expect(
      patchBody.content["application/json"].schema.oneOf[0].properties.status,
    ).toBeDefined();
    expect(
      patchBody.content["application/json"].schema.oneOf[1].properties
        .designatedVersionId,
    ).toBeDefined();
    expect(patchOperation?.description).toContain("actorApiKeyId");

    expect(deleteOperation?.operationId).toBe(
      "archivePresetControlPlaneRecords",
    );
    expect(deleteOperation?.description).toContain("bulk.archive");
    expect(deleteOperation?.description).toContain("not_found_ids");
    const deleteResponse = deleteOperation?.responses["200"] as {
      content: {
        "application/json": {
          schema: { properties: Record<string, unknown> };
        };
      };
    };
    expect(
      deleteResponse.content["application/json"].schema.properties.archived_ids,
    ).toBeDefined();

    expect(detailOperation?.operationId).toBe("getPresetControlPlaneRecord");
    expect(
      detailOperation?.parameters?.map(
        (parameter: { in?: string; name?: string }) => parameter.name,
      ),
    ).toEqual(["id"]);
    const detailResponse = detailOperation?.responses["200"] as {
      content: {
        "application/json": {
          schema: { properties: Record<string, unknown> };
        };
      };
    };
    expect(
      detailResponse.content["application/json"].schema.properties.data,
    ).toBeDefined();

    expect(pathPatchOperation?.operationId).toBe(
      "updatePresetControlPlaneRecordById",
    );
    expect(pathPatchOperation?.description).toContain(
      "preset_version_not_found",
    );
    expect(
      pathPatchOperation?.parameters?.map(
        (parameter: { in?: string; name?: string }) => parameter.name,
      ),
    ).toEqual(["id"]);
    const pathPatchBody = pathPatchOperation?.requestBody as {
      content: {
        "application/json": {
          schema: {
            oneOf: Array<{
              properties: Record<string, unknown>;
              required: Array<string>;
            }>;
          };
        };
      };
    };
    expect(
      pathPatchBody.content["application/json"].schema.oneOf.map(
        (schema: any) => schema.required,
      ),
    ).toEqual([["status"], ["designatedVersionId"]]);
    expect(
      pathPatchBody.content["application/json"].schema.oneOf[0].properties
        .status,
    ).toBeDefined();
    expect(
      pathPatchBody.content["application/json"].schema.oneOf[1].properties
        .designatedVersionId,
    ).toBeDefined();

    expect(pathDeleteOperation?.operationId).toBe(
      "archivePresetControlPlaneRecordById",
    );
    expect(pathDeleteOperation?.description).toContain("bulk.archive");
    expect(pathDeleteOperation?.description).toContain("preset_not_found");
    const pathDeleteErrorResponse = pathDeleteOperation?.responses["4XX"] as {
      content: {
        "application/json": {
          schema: { properties: Record<string, unknown> };
        };
      };
    };
    expect(
      pathDeleteErrorResponse.content["application/json"].schema.properties
        .code,
    ).toBeDefined();
  });

  it("documents shared model catalog preflight filters on list and count endpoints", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const modelItemSchema = (
      document.paths["/api/v1/models"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  items: {
                    properties: Record<string, unknown>;
                    required: Array<string>;
                  };
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data.items;
    expect(
      document.paths["/api/v1/models"]?.get.responses["200"].content?.[
        "application/json"
      ]?.schema.properties.object,
    ).toBeUndefined();
    const expectedFilters = [
      "input_modalities",
      "output_modalities",
      "category",
      "provider",
      "max_input_price",
      "max_output_price",
      "min_context",
      "q",
      "search",
      "supported_parameters",
    ];

    expect(modelItemSchema.required).toEqual(
      expect.arrayContaining([
        "id",
        "canonical_slug",
        "default_parameters",
        "supported_voices",
        "links",
      ]),
    );
    expect(modelItemSchema.properties.knowledge_cutoff).toBeDefined();
    expect(modelItemSchema.properties.expiration_date).toBeDefined();

    for (const path of ["/api/v1/models", "/api/v1/models/count"]) {
      const parameters = document.paths[path]?.get.parameters ?? [];
      const queryNames = parameters.map(
        (parameter: { in?: string; name?: string }) => String(parameter.name),
      );

      expect(document.paths[path]?.get.security).toEqual([
        {},
        { bearerAuth: [] },
      ]);
      expect(queryNames.slice(0, expectedFilters.length)).toEqual(
        expectedFilters,
      );
      expect(
        String(
          parameters.find(
            (parameter: { in?: string; name?: string }) =>
              parameter.name === "supported_parameters",
          )?.description,
        ),
      ).toContain("max_completion_tokens");
    }

    expect(
      document.paths["/api/v1/models"]?.get.parameters?.map(
        (parameter: { in?: string; name?: string }) => String(parameter.name),
      ),
    ).toEqual([...expectedFilters, "use_rss", "use_rss_chat_links"]);
    expect(
      document.paths["/api/v1/models/count"]?.get.parameters?.map(
        (parameter: { in?: string; name?: string }) => String(parameter.name),
      ),
    ).toEqual(expectedFilters);

    expect(
      document.paths["/api/v1/models/{author}/{slug}/endpoints"]?.get.security,
    ).toEqual([{}, { bearerAuth: [] }]);
    expect(
      document.paths[
        "/api/v1/models/{author}/{slug}/endpoints"
      ]?.get.parameters?.map((parameter: { in?: string; name?: string }) =>
        String(parameter.name),
      ),
    ).toEqual([
      "author",
      "slug",
      "provider",
      "status",
      "zdr",
      "byok",
      "shared_credits",
      "data_policy",
    ]);
  });

  it("documents connected-app authorization code endpoints", () => {
    const document = createTestOpenApiDocument("https://gateway.example");

    expect(document.paths["/api/v1/auth/keys/code"]?.post.operationId).toBe(
      "createApiKeyAuthCode",
    );
    expect(document.paths["/api/v1/auth/keys"]?.post.operationId).toBe(
      "exchangeApiKeyAuthCode",
    );
    expect(document.paths["/auth/keys/code"]?.post.operationId).toBe(
      "createAuthKeysCode",
    );
    expect(document.paths["/auth/keys"]?.post.operationId).toBe(
      "exchangeAuthCodeForAPIKey",
    );
  });

  it("documents OpenRouter-style generation and activity response fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const generation = (
      document.paths["/api/v1/generation"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: Record<string, unknown>;
                  required: Array<string>;
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data;
    const activity = (
      document.paths["/api/v1/activity"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  items: {
                    properties: Record<string, unknown>;
                    required: Array<string>;
                  };
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data.items;

    expect(generation.required).toEqual(
      expect.arrayContaining([
        "usage",
        "generation_time",
        "latency",
        "native_tokens_completion_images",
        "provider_responses",
      ]),
    );
    expect(generation.properties.api_type).toBeDefined();
    expect(generation.properties.api_key_id).toMatchObject({
      description: expect.stringContaining("public API-key hash"),
      type: ["string", "null"],
    });
    expect(generation.properties.provider_request_id).toMatchObject({
      description: expect.stringContaining("persisted upstream"),
      type: ["string", "null"],
    });
    expect(activity.properties.endpoint_id).toBeDefined();
    expect(activity.properties.byok_usage_inference).toBeDefined();
    expect(activity.properties.usage).toBeDefined();
    expect(activity.required).toEqual(
      expect.arrayContaining([
        "date",
        "model",
        "model_permaslug",
        "endpoint_id",
        "provider_name",
        "usage",
        "byok_usage_inference",
        "requests",
        "prompt_tokens",
        "completion_tokens",
        "reasoning_tokens",
      ]),
    );
  });

  it("documents OpenRouter-style key limit and managed-key fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const currentKey = (
      document.paths["/api/v1/key"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: Record<string, unknown>;
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data;
    const managedKey = (
      document.paths["/api/v1/keys"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  items: {
                    properties: Record<string, unknown>;
                  };
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data.items;

    expect(currentKey.properties.creator_user_id).toBeDefined();
    expect(currentKey.properties.expires_at).toBeDefined();
    expect(currentKey.properties.is_management_key).toBeDefined();
    expect(currentKey.properties.limit_exhausted).toBeDefined();
    expect(currentKey.properties.limit_micro_usd).toBeDefined();
    expect(currentKey.properties.limit_remaining_micro_usd).toBeDefined();
    expect(currentKey.properties.limit_reset).toMatchObject({
      enum: ["daily", "weekly", "monthly", null],
    });
    expect(currentKey.properties.rate_limit).toBeDefined();
    expect(managedKey.properties.hash).toBeDefined();
    expect(managedKey.properties.io_logging_id).toMatchObject({
      description: expect.stringContaining("Gateway extension"),
      type: ["integer", "null"],
    });
    expect(managedKey.properties.workspace_id).toBeDefined();
    expect(managedKey.properties.limit_reset).toMatchObject({
      enum: ["daily", "weekly", "monthly", null],
    });
  });

  it("documents OpenRouter-style credits response fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const credits = (
      document.paths["/credits"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: Record<string, unknown>;
                  required: Array<string>;
                };
              };
              required: Array<string>;
            };
          };
        };
      }
    ).content["application/json"].schema;

    expect(credits.required).toEqual(["data"]);
    expect(credits.properties.data.required).toEqual([
      "total_credits",
      "total_usage",
    ]);
    expect(credits.properties.data.properties.total_credits).toBeDefined();
    expect(credits.properties.data.properties.total_usage).toBeDefined();
  });

  it("publishes every supported reset window on managed-key writes", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const expected = ["daily", "weekly", "monthly"];

    for (const path of ["/api/v1/keys", "/v1/keys"]) {
      for (const method of ["post", "patch"]) {
        const properties =
          document.paths[path][method].requestBody.content["application/json"]
            .schema.properties;
        expect(properties.limit_reset.enum).toEqual(expected);
      }
    }

    for (const path of ["/api/v1/keys/{id}", "/v1/keys/{id}"]) {
      const properties =
        document.paths[path].patch.requestBody.content["application/json"]
          .schema.properties;
      expect(properties.limit_reset.enum).toEqual(expected);
    }
  });

  it("documents OpenRouter-style model endpoint status fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const response = (
      document.paths["/models/{author}/{slug}/endpoints"]?.get.responses[
        "200"
      ] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: {
                    endpoints: {
                      items: {
                        properties: {
                          latency_last_30m: {
                            properties: Record<string, unknown>;
                            required: Array<string>;
                            type: Array<string>;
                          };
                          status: { enum: Array<number>; type: string };
                          telemetry_status: {
                            enum: Array<string>;
                            type: string;
                          };
                          throughput_last_30m: {
                            properties: Record<string, unknown>;
                            required: Array<string>;
                            type: Array<string>;
                          };
                          uptime_last_1d: { type: Array<string> };
                          uptime_last_30m: { type: Array<string> };
                          uptime_last_5m: { type: Array<string> };
                        };
                        required: Array<string>;
                      };
                    };
                  };
                  required: Array<string>;
                };
              };
              required: Array<string>;
            };
          };
        };
      }
    ).content["application/json"].schema;
    const endpoint = response.properties.data.properties.endpoints.items;

    expect(response.required).toEqual(["data"]);
    expect(response.properties.data.required).toEqual([
      "id",
      "name",
      "created",
      "description",
      "architecture",
      "endpoints",
    ]);
    expect(endpoint.required).toContain("model_id");
    expect(endpoint.required).toContain("throughput_last_30m");
    expect(endpoint.required).not.toContain("telemetry_status");
    expect(endpoint.properties.latency_last_30m.required).toEqual([
      "p50",
      "p75",
      "p90",
      "p99",
    ]);
    expect(endpoint.properties.throughput_last_30m.required).toEqual([
      "p50",
      "p75",
      "p90",
      "p99",
    ]);
    for (const field of ["latency_last_30m", "throughput_last_30m"] as const) {
      expect(endpoint.properties[field].type).toEqual(["object", "null"]);
      for (const percentile of ["p50", "p75", "p90", "p99"]) {
        expect(endpoint.properties[field].properties[percentile]).toMatchObject(
          {
            type: ["number", "null"],
            format: "double",
          },
        );
      }
    }
    for (const field of [
      "uptime_last_1d",
      "uptime_last_30m",
      "uptime_last_5m",
    ] as const) {
      expect(endpoint.properties[field]).toEqual({
        type: ["number", "null"],
      });
    }
    expect(endpoint.properties.status).toMatchObject({
      type: "integer",
      enum: [0, -1, -2, -3, -5, -10],
    });
    expect(endpoint.properties.telemetry_status).toMatchObject({
      type: "string",
      enum: ["observed", "sample_insufficient"],
    });
  });

  it("documents WheelRouter model endpoint preflight extensions without changing OpenRouter required fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const response = (
      document.paths["/models/{author}/{slug}/endpoints"]?.get.responses[
        "200"
      ] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: {
                    endpoints: {
                      items: {
                        properties: Record<string, unknown>;
                        required: Array<string>;
                      };
                    };
                    summary: {
                      properties: Record<string, unknown>;
                      required?: Array<string>;
                    };
                  };
                  required: Array<string>;
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data;
    const endpoint = response.properties.endpoints.items;

    // Keep these fields optional so official OpenRouter SDK generators still
    // see the same required shape, while WheelRouter clients can rely on typed
    // metadata for routing preflights and enterprise privacy controls.
    expect(response.required).not.toContain("summary");
    expect(endpoint.required).not.toContain("data_policy");
    expect(endpoint.required).not.toContain("zero_data_retention");
    expect(response.properties.summary.properties).toMatchObject({
      available_endpoints: { type: "integer" },
      best_latency_p50: { type: ["number", "null"] },
      lowest_input_price_per_million_usd: { type: ["number", "null"] },
      observed_available_endpoints: { type: "integer" },
      observed_unavailable_endpoints: { type: "integer" },
      sample_insufficient_endpoints: { type: "integer" },
      shared_credit_endpoints: { type: "integer" },
    });
    expect(endpoint.properties).toMatchObject({
      byok: { type: "boolean" },
      data_policy: {
        type: "string",
        enum: ["standard", "configurable", "zero-data-retention"],
      },
      regions: { type: "array", items: { type: "string" } },
      shared_credits: { type: "boolean" },
      upstream_model: { type: "string" },
      zero_data_retention: { type: "boolean" },
    });
  });

  it("keeps OpenRouter model architecture required fields permissive", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const modelsItem = (
      document.paths["/models"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  items: {
                    properties: {
                      architecture: { required: Array<string> };
                    };
                  };
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data.items;
    const endpointData = (
      document.paths["/models/{author}/{slug}/endpoints"]?.get.responses[
        "200"
      ] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: {
                    architecture: { required: Array<string> };
                  };
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data;

    expect(modelsItem.properties.architecture.required).toEqual([
      "input_modalities",
      "output_modalities",
      "modality",
    ]);
    expect(endpointData.properties.architecture.required).toEqual([
      "tokenizer",
      "instruct_type",
      "modality",
      "input_modalities",
      "output_modalities",
    ]);
  });

  it("documents OpenRouter model metadata field schemas", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const model = (
      document.paths["/models"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  items: {
                    properties: {
                      default_parameters: {
                        additionalProperties: boolean;
                        properties: Record<string, unknown>;
                        type: Array<string>;
                      };
                      per_request_limits: {
                        properties: Record<string, unknown>;
                        required: Array<string>;
                        type: Array<string>;
                      };
                      top_provider: {
                        properties: Record<string, unknown>;
                        required: Array<string>;
                        type: string;
                      };
                    };
                  };
                };
              };
            };
          };
        };
      }
    ).content["application/json"].schema.properties.data.items.properties;

    expect(model.top_provider.required).toEqual(["is_moderated"]);
    expect(model.top_provider.properties.context_length).toBeDefined();
    expect(model.top_provider.properties.max_completion_tokens).toBeDefined();
    expect(model.per_request_limits.required).toEqual([
      "prompt_tokens",
      "completion_tokens",
    ]);
    expect(model.default_parameters.additionalProperties).toBe(false);
    expect(model.default_parameters.properties.temperature).toBeDefined();
    expect(model.default_parameters.properties.top_p).toBeDefined();
  });

  it("documents OpenRouter-style model count response fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const response = (
      document.paths["/models/count"]?.get.responses["200"] as {
        content: {
          "application/json": {
            schema: {
              properties: {
                data: {
                  properties: Record<string, unknown>;
                  required: Array<string>;
                };
              };
              required: Array<string>;
            };
          };
        };
      }
    ).content["application/json"].schema;

    expect(response.required).toEqual(["data"]);
    expect(response.properties.data.required).toEqual(["count"]);
    expect(response.properties.data.properties.count).toBeDefined();
  });

  it("documents gateway routing controls without leaking provider-only fields into schemas", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const requestSchema = document.components.schemas.ChatCompletionRequest;

    expect(requestSchema.required).toEqual(["messages"]);
    expect(requestSchema.properties.debug).toEqual({
      $ref: "#/components/schemas/ChatDebugOptions",
    });
    expect(
      document.components.schemas.ChatDebugOptions.properties
        .echo_upstream_body,
    ).toMatchObject({ type: "boolean" });
    expect(requestSchema.properties.cache_control).toEqual({
      $ref: "#/components/schemas/AnthropicCacheControlDirective",
    });
    const responsesSchema = document.paths["/responses"]?.post.requestBody
      ?.content["application/json"].schema as {
      properties: {
        prompt_cache_key: { maxLength: number; type: string };
        prompt_cache_options: { $ref: string };
      };
    };
    expect(responsesSchema.properties.prompt_cache_key).toMatchObject({
      maxLength: 256,
      type: "string",
    });
    expect(responsesSchema.properties.prompt_cache_options).toEqual({
      $ref: "#/components/schemas/PromptCacheOptions",
    });
    expect(document.components.schemas.PromptCacheOptions).toMatchObject({
      required: ["mode"],
      type: ["object", "null"],
      properties: {
        mode: { type: "string", enum: ["explicit"] },
        ttl: { type: ["string", "null"] },
      },
    });
    expect(
      document.components.schemas.AnthropicCacheControlDirective.required,
    ).toEqual(["type"]);
    expect(
      document.components.schemas.AnthropicCacheControlDirective.properties.type
        .enum,
    ).toEqual(["ephemeral"]);
    expect(document.components.schemas.AnthropicCacheControlTtl).toMatchObject({
      enum: ["5m", "1h"],
      "x-speakeasy-unknown-values": "allow",
    });
    expect(
      document.components.schemas.AnthropicCacheControlDirective.description,
    ).toContain("automatic prompt caching");
    expect(requestSchema.properties.metadata.additionalProperties).toEqual({
      type: "string",
    });
    expect(requestSchema.properties.metadata.maxProperties).toBeUndefined();
    expect(requestSchema.properties.logit_bias).toMatchObject({
      nullable: true,
      type: "object",
    });
    expect(requestSchema.properties.logit_bias.additionalProperties).toEqual({
      format: "double",
      type: "number",
    });
    expect(
      [
        "include_reasoning",
        "max_tool_calls",
        "prediction",
        "structured_outputs",
        "usage",
        "verbosity",
        "web_search_options",
      ].filter((field) => requestSchema.properties[field]),
    ).toEqual([]);
    expect(requestSchema.properties.max_tokens).toMatchObject({
      nullable: true,
      type: "integer",
    });
    expect(requestSchema.properties.max_completion_tokens).toMatchObject({
      nullable: true,
      type: "integer",
    });
    for (const [field, type] of [
      ["frequency_penalty", "number"],
      ["logit_bias", "object"],
      ["max_completion_tokens", "integer"],
      ["max_tokens", "integer"],
      ["presence_penalty", "number"],
      ["seed", "integer"],
      ["temperature", "number"],
      ["top_logprobs", "integer"],
      ["top_p", "number"],
    ] as const) {
      expect(requestSchema.properties[field]).toMatchObject({
        nullable: true,
        type,
      });
    }
    expect(requestSchema.properties.model).toEqual({
      $ref: "#/components/schemas/ModelName",
    });
    expect(requestSchema.properties.models).toEqual({
      $ref: "#/components/schemas/ChatModelNames",
    });
    expect(document.components.schemas.ChatModelNames.items.allOf[0]).toEqual({
      $ref: "#/components/schemas/ModelName",
    });
    expect(requestSchema.properties.plugins.type).toBe("array");
    expect(requestSchema.properties.plugins.items.discriminator).toMatchObject({
      propertyName: "id",
      mapping: {
        "auto-router": "#/components/schemas/AutoRouterPlugin",
        "context-compression": "#/components/schemas/ContextCompressionPlugin",
        "file-parser": "#/components/schemas/FileParserPlugin",
        fusion: "#/components/schemas/FusionPlugin",
        moderation: "#/components/schemas/ModerationPlugin",
        "pareto-router": "#/components/schemas/ParetoRouterPlugin",
        "response-healing": "#/components/schemas/ResponseHealingPlugin",
        web: "#/components/schemas/WebSearchPlugin",
        "web-fetch": "#/components/schemas/WebFetchPlugin",
      },
    });
    expect(
      requestSchema.properties.plugins.items.oneOf.map(
        (schema: { $ref: string }) => schema.$ref,
      ),
    ).toEqual([
      "#/components/schemas/AutoRouterPlugin",
      "#/components/schemas/ModerationPlugin",
      "#/components/schemas/WebSearchPlugin",
      "#/components/schemas/WebFetchPlugin",
      "#/components/schemas/FileParserPlugin",
      "#/components/schemas/ResponseHealingPlugin",
      "#/components/schemas/ContextCompressionPlugin",
      "#/components/schemas/ParetoRouterPlugin",
      "#/components/schemas/FusionPlugin",
    ]);
    expect(document.components.schemas.WebSearchEngine.enum).toEqual([
      "native",
      "exa",
      "firecrawl",
      "parallel",
      "perplexity",
    ]);
    expect(
      document.components.schemas.WebSearchEngine["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(document.components.schemas.FusionPlugin.properties).toMatchObject({
      analysis_models: { maxItems: 8, minItems: 1, type: "array" },
      max_tool_calls: { maximum: 16, minimum: 1, type: "integer" },
      preset: {
        enum: ["general-budget", "general-fast", "general-high"],
        type: "string",
        "x-speakeasy-unknown-values": "allow",
      },
    });
    expect(requestSchema.properties.plugins.description).toContain("fail fast");
    expect(requestSchema.properties.modalities.items.enum).toEqual([
      "text",
      "image",
      "audio",
    ]);
    expect(
      requestSchema.properties.modalities.items["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(requestSchema.properties.modalities.description).toContain(
      "currently rejects image/audio",
    );
    expect(requestSchema.properties.top_p).toMatchObject({
      format: "double",
      nullable: true,
      type: "number",
    });
    expect(requestSchema.properties.image_config).toEqual({
      $ref: "#/components/schemas/ImageConfig",
    });
    expect(document.components.schemas.ImageConfig.type).toBe("object");
    expect(
      document.components.schemas.ImageConfig.additionalProperties.anyOf.map(
        (schema: any) => schema.type,
      ),
    ).toEqual(["string", "number", "array"]);
    expect(
      document.components.schemas.ImageConfig.additionalProperties.anyOf[1],
    ).toEqual({ format: "double", type: "number" });
    expect(
      document.components.schemas.ImageConfig.additionalProperties.anyOf[2],
    ).toEqual({ items: { nullable: true }, type: "array" });
    expect(document.components.schemas.ImageConfig.description).toContain(
      "Provider-specific",
    );
    expect(requestSchema.properties.parallel_tool_calls.type).toContain("null");
    expect(requestSchema.properties.service_tier).toMatchObject({
      enum: ["auto", "default", "flex", "priority", "scale", null],
      "x-speakeasy-unknown-values": "allow",
    });
    expect(requestSchema.properties.service_tier.description).toContain(
      "unknown string values",
    );
    expect(requestSchema.properties.reasoning.properties.effort.enum).toEqual([
      "xhigh",
      "high",
      "max",
      "medium",
      "low",
      "minimal",
      "none",
      null,
    ]);
    expect(requestSchema.properties.reasoning.properties.effort).toMatchObject({
      nullable: true,
      type: ["string", "null"],
      "x-speakeasy-unknown-values": "allow",
    });
    expect(
      Object.keys(requestSchema.properties.reasoning.properties).sort(),
    ).toEqual(["effort", "summary"]);
    expect(requestSchema.properties.reasoning.properties.summary).toMatchObject(
      {
        enum: ["auto", "concise", "detailed", null],
        nullable: true,
        type: ["string", "null"],
        "x-speakeasy-unknown-values": "allow",
      },
    );
    expect(requestSchema.properties.reasoning.description).toContain(
      "route is certified",
    );
    expect(
      requestSchema.properties.response_format.discriminator,
    ).toMatchObject({
      propertyName: "type",
      mapping: {
        grammar: "#/components/schemas/ChatFormatGrammarConfig",
        json_object: "#/components/schemas/FormatJsonObjectConfig",
        json_schema: "#/components/schemas/ChatFormatJsonSchemaConfig",
        python: "#/components/schemas/ChatFormatPythonConfig",
        text: "#/components/schemas/ChatFormatTextConfig",
      },
    });
    expect(
      requestSchema.properties.response_format.oneOf.map(
        (schema: { $ref: string }) => schema.$ref,
      ),
    ).toEqual([
      "#/components/schemas/ChatFormatTextConfig",
      "#/components/schemas/FormatJsonObjectConfig",
      "#/components/schemas/ChatFormatJsonSchemaConfig",
      "#/components/schemas/ChatFormatGrammarConfig",
      "#/components/schemas/ChatFormatPythonConfig",
    ]);
    expect(
      document.components.schemas.ChatFormatJsonSchemaConfig.required,
    ).toEqual(["type", "json_schema"]);
    expect(document.components.schemas.ChatJsonSchemaConfig.required).toEqual([
      "name",
    ]);
    expect(
      document.components.schemas.ChatJsonSchemaConfig.properties.name,
    ).toMatchObject({ maxLength: 64, type: "string" });
    expect(
      document.components.schemas.ChatJsonSchemaConfig.properties.schema
        .additionalProperties,
    ).toEqual({});
    expect(
      document.components.schemas.ChatJsonSchemaConfig.properties.strict,
    ).toMatchObject({ nullable: true, type: "boolean" });
    expect(
      document.components.schemas.ChatFormatGrammarConfig.required,
    ).toEqual(["type", "grammar"]);
    expect(requestSchema.properties.stream.type).toBe("boolean");
    expect(requestSchema.properties.stream.description).toContain(
      "legacy clients",
    );
    expect(requestSchema.properties.stream_options).toEqual({
      $ref: "#/components/schemas/ChatStreamOptions",
    });
    expect(document.components.schemas.ChatStreamOptions).toMatchObject({
      nullable: true,
      type: "object",
    });
    expect(
      document.components.schemas.ChatStreamOptions.properties.include_usage,
    ).toMatchObject({
      deprecated: true,
      type: "boolean",
    });
    expect(requestSchema.properties.tools.description).toContain(
      "openrouter:web_search",
    );
    expect(
      requestSchema.properties.tools.items.anyOf[0]?.properties.type.enum,
    ).toEqual(["function"]);
    expect(
      requestSchema.properties.tools.items.anyOf[0]?.properties.function
        ?.properties.parameters?.additionalProperties,
    ).toEqual({ nullable: true });
    expect(
      requestSchema.properties.tools.items.anyOf[0]?.properties.function
        ?.properties.strict,
    ).toMatchObject({ nullable: true, type: "boolean" });
    expect(
      requestSchema.properties.tools.items.anyOf[1]?.properties.type.enum,
    ).toEqual([
      "openrouter:datetime",
      "openrouter:experimental__search_models",
      "openrouter:image_generation",
      "openrouter:web_fetch",
      "openrouter:web_search",
      "web_search",
      "web_search_2025_08_26",
      "web_search_preview",
      "web_search_preview_2025_03_11",
    ]);
    expect(
      requestSchema.properties.tools.items.anyOf[1]?.properties.type[
        "x-speakeasy-unknown-values"
      ],
    ).toBe("allow");
    expect(requestSchema.properties.tool_choice).toEqual({
      $ref: "#/components/schemas/ChatToolChoice",
    });
    expect(document.components.schemas.ChatToolChoice.description).toContain(
      "Tool choice",
    );
    expect(
      document.components.schemas.ChatToolChoice.anyOf.map(
        (schema: { $ref?: string; type?: string }) =>
          schema.$ref ?? schema.type,
      ),
    ).toEqual([
      "string",
      "string",
      "string",
      "#/components/schemas/ChatNamedToolChoice",
      "#/components/schemas/ChatServerToolChoice",
    ]);
    expect(document.components.schemas.ChatNamedToolChoice.required).toEqual([
      "type",
      "function",
    ]);
    expect(
      document.components.schemas.ChatServerToolChoice.properties.type.type,
    ).toBe("string");
    expect(requestSchema.properties.trace).toEqual({
      $ref: "#/components/schemas/TraceConfig",
    });
    expect(
      Object.keys(document.components.schemas.TraceConfig.properties).sort(),
    ).toEqual([
      "generation_name",
      "parent_span_id",
      "span_name",
      "trace_id",
      "trace_name",
    ]);
    expect(
      document.components.schemas.TraceConfig.additionalProperties,
    ).toEqual({
      nullable: true,
    });
    expect(requestSchema.properties.user).toMatchObject({
      type: "string",
      example: "user-123",
    });
    expect(requestSchema.properties.user.description).toContain(
      "Unique user identifier",
    );
    expect(
      requestSchema.properties.stop.anyOf.map(
        (schema: any) => schema.type ?? (schema.nullable ? "null" : undefined),
      ),
    ).toContain("null");
    expect(requestSchema.properties.stop.anyOf[1]).toMatchObject({
      maxItems: 4,
      items: { type: "string" },
      type: "array",
    });
    expect(requestSchema.properties.route).toEqual({
      $ref: "#/components/schemas/DeprecatedRoute",
    });
    expect(document.components.schemas.DeprecatedRoute).toMatchObject({
      deprecated: true,
      enum: ["fallback", "sort", null],
      nullable: true,
      type: "string",
      "x-speakeasy-deprecation-message":
        "Use providers.sort.partition instead.",
      "x-speakeasy-unknown-values": "allow",
    });
    expect(document.components.schemas.DeprecatedRoute.description).toContain(
      "**DEPRECATED**",
    );
    expect(requestSchema.properties.stop_server_tools_when).toEqual({
      $ref: "#/components/schemas/StopServerToolsWhen",
    });
    expect(
      document.components.schemas.StopServerToolsWhenCondition.oneOf
        .map((schema: { $ref: string }) => schema.$ref.split("/").pop())
        .sort(),
    ).toEqual([
      "StopServerToolsWhenFinishReasonIs",
      "StopServerToolsWhenHasToolCall",
      "StopServerToolsWhenMaxCost",
      "StopServerToolsWhenMaxTokensUsed",
      "StopServerToolsWhenStepCountIs",
    ]);
    expect(
      document.components.schemas.StopServerToolsWhenCondition.discriminator
        .propertyName,
    ).toContain("type");
    expect(requestSchema.properties.top_logprobs).toMatchObject({
      nullable: true,
      type: "integer",
    });
    expect(document.components.schemas.ModelName.description).toContain(
      "completion",
    );
    expect(requestSchema.properties.messages.items).toEqual({
      $ref: "#/components/schemas/ChatMessages",
    });
    expect(
      document.components.schemas.ChatMessages.discriminator,
    ).toMatchObject({
      propertyName: "role",
      mapping: {
        assistant: "#/components/schemas/ChatAssistantMessage",
        developer: "#/components/schemas/ChatDeveloperMessage",
        system: "#/components/schemas/ChatSystemMessage",
        tool: "#/components/schemas/ChatToolMessage",
        user: "#/components/schemas/ChatUserMessage",
      },
    });
    expect(
      document.components.schemas.ChatContentItems.oneOf.map(
        (schema: { $ref: string }) => schema.$ref,
      ),
    ).toEqual([
      "#/components/schemas/ChatContentText",
      "#/components/schemas/ChatContentImage",
      "#/components/schemas/ChatContentAudio",
      "#/components/schemas/Legacy_ChatContentVideo",
      "#/components/schemas/ChatContentVideo",
      "#/components/schemas/ChatContentFile",
    ]);
    expect(
      document.components.schemas.ChatContentImage.properties.image_url
        .properties.detail["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(document.components.schemas.ChatToolMessage.required).toEqual([
      "role",
      "content",
      "tool_call_id",
    ]);
    expect(requestSchema.properties.provider).toEqual({
      $ref: "#/components/schemas/ProviderPreferences",
    });
    expect(document.components.schemas.ProviderPreferences).toMatchObject({
      nullable: true,
      type: "object",
    });
    expect(
      document.components.schemas.ProviderPreferences.properties.sort,
    ).toBeDefined();
    expect(
      document.components.schemas.ProviderPreferences.properties.sort.anyOf[0]
        .$ref,
    ).toBe("#/components/schemas/ProviderSort");
    expect(
      document.components.schemas.ProviderSort["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(
      document.components.schemas.ProviderSortConfig.properties.by[
        "x-speakeasy-unknown-values"
      ],
    ).toBe("allow");
    expect(
      document.components.schemas.ProviderSortConfig.properties.partition[
        "x-speakeasy-unknown-values"
      ],
    ).toBe("allow");
    expect(
      document.components.schemas.ProviderSortConfig.properties.by.enum,
    ).toEqual(["price", "throughput", "latency", "exacto", null]);
    expect(
      document.components.schemas.ProviderSortConfig.properties.partition.enum,
    ).toEqual(["model", "none", null]);
    expect(document.components.schemas.PreferredMaxLatency.anyOf[1].$ref).toBe(
      "#/components/schemas/PercentileLatencyCutoffs",
    );
    expect(
      document.components.schemas.PreferredMinThroughput.anyOf[1].$ref,
    ).toBe("#/components/schemas/PercentileThroughputCutoffs");
    expect(
      Object.keys(
        document.components.schemas.PercentileLatencyCutoffs.properties,
      ),
    ).toEqual(["p50", "p75", "p90", "p99"]);
    expect(
      Object.keys(
        document.components.schemas.PercentileThroughputCutoffs.properties,
      ),
    ).toEqual(["p50", "p75", "p90", "p99"]);
    expect(
      document.components.schemas.ProviderPreferences.properties
        .allow_fallbacks,
    ).toMatchObject({ nullable: true, type: "boolean" });
    expect(
      document.components.schemas.ProviderPreferences.properties.data_collection
        .enum,
    ).toEqual(["deny", "allow", null]);
    expect(
      document.components.schemas.ProviderPreferences.properties
        .data_collection["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(
      document.components.schemas.ProviderPreferences.properties.quantizations
        .items,
    ).toEqual({ $ref: "#/components/schemas/Quantization" });
    expect(document.components.schemas.ProviderName.enum).toContain("OpenAI");
    expect(document.components.schemas.ProviderName.enum).toContain(
      "Anthropic",
    );
    expect(document.components.schemas.ProviderName.enum).toContain("Google");
    expect(document.components.schemas.ProviderName.enum).toContain("Deepgram");
    expect(document.components.schemas.ProviderName.enum).toContain("Decart");
    expect(document.components.schemas.ProviderName.enum).toContain("Meta");
    expect(document.components.schemas.ProviderName.enum).toContain("HeyGen");
    expect(document.components.schemas.ProviderName.enum).toContain(
      "Inferact vLLM",
    );
    expect(document.components.schemas.ProviderName.enum).toContain("Quiver");
    expect(document.components.schemas.ProviderName.enum).toContain(
      "Sakana AI",
    );
    expect(document.components.schemas.ProviderName.enum).toContain(
      "Tenstorrent",
    );
    expect(document.components.schemas.ProviderName.enum).toContain("Wafer");
    expect(
      document.components.schemas.ProviderName["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(
      document.components.schemas.Quantization["x-speakeasy-unknown-values"],
    ).toBe("allow");
    expect(
      document.components.schemas.ProviderPreferences.properties
        .require_parameters,
    ).toMatchObject({ nullable: true, type: "boolean" });
    expect(
      document.components.schemas.ProviderPreferences.properties.zdr,
    ).toMatchObject({
      nullable: true,
      type: "boolean",
    });
    expect(
      document.components.schemas.ProviderPreferences.properties.max_price,
    ).toBeDefined();
    expect(
      document.components.schemas.ProviderPreferences.additionalProperties,
    ).toBe(false);
    expect(
      document.components.schemas.ProviderPreferences.properties
        .preferred_max_latency_ms,
    ).toBeUndefined();
  });

  it("documents OpenRouter-compatible chat usage accounting fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const responseSchema = document.components.schemas
      .ChatCompletionResponse as {
      properties: {
        usage: {
          properties: {
            completion_tokens_details: {
              properties: Record<string, unknown>;
            };
            cost_details: {
              nullable: boolean;
              properties: Record<string, unknown>;
              required: Array<string>;
            };
            is_byok: { type: string };
            prompt_tokens_details: {
              properties: Record<string, unknown>;
            };
          };
        };
      };
    };
    const usage = responseSchema.properties.usage.properties;

    expect(usage.is_byok.type).toBe("boolean");
    expect(usage.cost_details.nullable).toBe(true);
    expect(usage.cost_details.required).toEqual([
      "upstream_inference_prompt_cost",
      "upstream_inference_completions_cost",
    ]);
    expect(usage.cost_details.properties.upstream_inference_cost).toBeDefined();
    expect(
      usage.cost_details.properties.upstream_inference_prompt_cost,
    ).toBeDefined();
    expect(
      usage.cost_details.properties.upstream_inference_completions_cost,
    ).toBeDefined();
    expect(usage.prompt_tokens_details.properties.audio_tokens).toBeDefined();
    expect(usage.prompt_tokens_details.properties.video_tokens).toBeDefined();
    expect(
      usage.completion_tokens_details.properties.accepted_prediction_tokens,
    ).toBeDefined();
    expect(
      usage.completion_tokens_details.properties.rejected_prediction_tokens,
    ).toBeDefined();
  });

  it("documents concrete non-stream chat completion choices without narrowing additive fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const responseSchema = document.components.schemas
      .ChatCompletionResponse as {
      properties: {
        choices: {
          items: {
            additionalProperties: boolean;
            properties: {
              finish_reason: { type: Array<string> };
              index: { type: string };
              message: {
                additionalProperties: boolean;
                properties: {
                  content: { type: Array<string> };
                  role: { enum: Array<string>; type: string };
                };
                required: Array<string>;
                type: string;
              };
            };
            required: Array<string>;
            type: string;
          };
        };
      };
    };
    const choice = responseSchema.properties.choices.items;

    expect(choice).toMatchObject({
      additionalProperties: true,
      required: ["finish_reason", "index", "message"],
      type: "object",
    });
    expect(choice.properties.index).toEqual({ type: "integer" });
    expect(choice.properties.finish_reason).toEqual({
      type: ["string", "null"],
    });
    expect(choice.properties.message).toMatchObject({
      additionalProperties: true,
      required: ["content", "role"],
      type: "object",
    });
    expect(choice.properties.message.properties.role).toEqual({
      enum: ["assistant"],
      type: "string",
    });
    expect(choice.properties.message.properties.content).toEqual({
      type: ["string", "null"],
    });

    expect(
      document.paths["/api/v1/chat/completions"].post.responses["200"]
        .content["text/event-stream"].schema,
    ).toEqual({ type: "string" });
  });

  it("documents the concrete non-stream Responses API envelope without narrowing output variants", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const responseSchema = document.paths["/v1/responses"].post.responses["200"]
      .content["application/json"].schema as {
      additionalProperties: boolean;
      properties: {
        model: { type: Array<string> };
        output: {
          items: {
            oneOf: Array<{
              additionalProperties: boolean;
              properties: { type: { enum: Array<string> } };
            }>;
          };
        };
      };
      required: Array<string>;
    };

    expect(responseSchema.required).toEqual([
      "id",
      "object",
      "created_at",
      "model",
      "output",
      "output_text",
      "status",
    ]);
    expect(responseSchema.properties.model).toEqual({
      type: ["string", "null"],
    });
    expect(responseSchema.additionalProperties).toBe(true);
    expect(
      responseSchema.properties.output.items.oneOf.map((variant) => ({
        additionalProperties: variant.additionalProperties,
        type: variant.properties.type.enum,
      })),
    ).toEqual([
      { additionalProperties: true, type: ["message"] },
      { additionalProperties: true, type: ["function_call"] },
    ]);
  });

  it("documents experimental router metadata and routing policy fields", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const responseSchema = document.components.schemas
      .ChatCompletionResponse as {
      properties: {
        openrouter_metadata: {
          nullable: boolean;
          properties: {
            attempts: { items: { required: Array<string> } };
            endpoints: {
              properties: {
                available: { items: { required: Array<string> } };
              };
            };
            routing_policy: {
              required: Array<string>;
              properties: Record<string, unknown>;
            };
          };
          required: Array<string>;
        };
      };
    };
    const metadata = responseSchema.properties.openrouter_metadata;

    expect(metadata.nullable).toBe(true);
    expect(metadata.required).toContain("filtered_routes");
    expect(metadata.required).toContain("routing_policy");
    expect(metadata.properties.routing_policy.required).toEqual([
      "allow_fallbacks",
      "data_collection",
      "ignore",
      "max_price",
      "only",
      "order",
      "quantizations",
      "require_parameters",
      "sort",
      "zdr",
    ]);
    expect(
      metadata.properties.routing_policy.properties.max_price,
    ).toBeDefined();
    expect(metadata.properties.routing_policy.properties.zdr).toBeDefined();
    expect(metadata.properties.attempts.items.required).toEqual([
      "model",
      "provider",
      "reason",
      "status",
    ]);
    expect(
      metadata.properties.endpoints.properties.available.items.required,
    ).toEqual(["model", "provider", "route_index", "selected"]);
  });
});

describe("public status OpenAPI fidelity", () => {
  it("documents the actual camelCase public incident and provider payloads", () => {
    const document = createTestOpenApiDocument("https://gateway.example");
    const statusSchema =
      document.paths["/api/status"].get.responses["200"].content[
        "application/json"
      ].schema;
    const incident = statusSchema.properties.incidents.items;
    expect(incident.required).toEqual([
      "body",
      "provider",
      "resolvedAt",
      "severity",
      "source",
      "startedAt",
      "title",
    ]);
    expect(incident.properties).not.toHaveProperty("id");
    expect(incident.properties).not.toHaveProperty("created_at");
    expect(statusSchema.properties.providers.items.required).toContain(
      "totalTokens",
    );
    expect(
      statusSchema.properties.providers.items.properties.totalTokens,
    ).toEqual({ type: "number" });

    const severity = document.paths[
      "/api/v1/status/incidents"
    ].get.parameters.find(
      (parameter: { name?: string }) => parameter.name === "severity",
    );
    expect(severity.schema.enum).toEqual([
      "healthy",
      "ready",
      "slow",
      "degraded",
    ]);
  });
});
