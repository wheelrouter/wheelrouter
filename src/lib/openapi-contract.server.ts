import {
  routeDiagnosticHeaders,
  routeFilterReasonCatalog,
} from "#/lib/routing-policy/route-filter-reasons";
import { managedProviderChannelProviders } from "#/lib/ai/provider-channel-provider-policy";
import { routingPresets } from "#/lib/routing-presets";
import { createRoutingPresetProviderPayload } from "#/lib/routing-preset-request";

type JsonSchema = Record<string, unknown>;
type OpenApiSecurityRequirement = Record<string, Array<string> | undefined>;

type OpenApiOperation = {
  operationId: string;
  summary: string;
  description?: string;
  deprecated?: boolean;
  tags: Array<string>;
  security?: Array<OpenApiSecurityRequirement>;
  parameters?: Array<JsonSchema>;
  requestBody?: JsonSchema;
  responses: Record<string, JsonSchema>;
};

type OpenApiDocument = {
  openapi: string;
  info: Record<string, unknown>;
  servers: Array<JsonSchema>;
  tags: Array<JsonSchema>;
  paths: Record<string, Record<string, OpenApiOperation>>;
  components: {
    securitySchemes: Record<string, JsonSchema>;
    schemas: Record<string, JsonSchema>;
  };
};

const bearerSecurity = [{ bearerAuth: [] }];
const optionalBearerSecurity = [{}, { bearerAuth: [] }];

const chatSupportEvidenceRequestSchema = {
  type: "object",
  required: ["endpoint", "model", "room_id", "support_kind"],
  properties: {
    endpoint: { type: "string", enum: ["/v1/chat/completions"] },
    error_code: { type: ["string", "null"] },
    error_message: { type: ["string", "null"] },
    has_usage: { type: "boolean" },
    http_status: { type: ["integer", "null"] },
    model: { type: "string" },
    next_actions: {
      type: "array",
      items: {
        type: "object",
        required: ["href", "label"],
        properties: {
          href: { type: "string" },
          label: { type: "string" },
        },
        additionalProperties: false,
      },
    },
    object: { type: "string" },
    response_id: {
      type: ["string", "null"],
      description:
        "Required when support_kind is first_success. The server verifies that the generation is a successful completion owned by the current user.",
    },
    room_id: { type: "string" },
    support_kind: { type: "string", enum: ["failure", "first_success"] },
  },
  additionalProperties: true,
};

const chatSupportEvidenceReceiptSchema = {
  type: "object",
  required: [
    "action_log_href",
    "action_log_id",
    "created_at",
    "evidence_kind",
    "model",
    "next_operator_step",
    "object",
    "redaction_summary",
    "support_export_href",
  ],
  properties: {
    action_log_href: { type: "string" },
    action_log_id: { type: "string" },
    created_at: { type: "string", format: "date-time" },
    evidence_kind: { type: "string", enum: ["failure", "first_success"] },
    model: { type: "string" },
    next_operator_step: { type: "string" },
    object: { type: "string", enum: ["chat_support_evidence_receipt"] },
    redaction_summary: {
      type: "object",
      required: [
        "plaintext_key_removed",
        "redacted_fields",
        "stores_prompt_or_response_content",
      ],
      properties: {
        plaintext_key_removed: { type: "boolean", enum: [true] },
        redacted_fields: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "api_key",
              "authorization",
              "prompt",
              "messages",
              "response_content",
            ],
          },
        },
        stores_prompt_or_response_content: { type: "boolean", enum: [false] },
      },
      additionalProperties: false,
    },
    support_export_href: { type: "string" },
  },
  additionalProperties: false,
};

const chatRoomMessageSchema = {
  type: "object",
  required: ["content", "createdAt", "id", "role"],
  properties: {
    content: { type: "string", maxLength: 8000 },
    createdAt: { type: "string", format: "date-time" },
    id: { type: "string" },
    modelId: { type: ["string", "null"] },
    role: { type: "string", enum: ["assistant", "system", "user"] },
    status: { type: "string", enum: ["error", "pending", "sent"] },
  },
  additionalProperties: false,
};

const chatRoomSchema = {
  type: "object",
  required: ["id", "messages", "modelIds", "title", "updatedAt"],
  properties: {
    id: { type: "string" },
    messages: {
      type: "array",
      maxItems: 80,
      items: chatRoomMessageSchema,
    },
    modelIds: {
      type: "array",
      maxItems: 4,
      items: { type: "string" },
    },
    title: { type: "string", maxLength: 120 },
    updatedAt: { type: "string", format: "date-time" },
  },
  additionalProperties: false,
};

const chatRoomSyncPolicySchema = {
  type: "object",
  required: [
    "max_messages_per_room",
    "max_models_per_room",
    "stores_api_keys",
    "stores_authorization_headers",
    "stores_messages",
  ],
  properties: {
    max_messages_per_room: { type: "integer", enum: [80] },
    max_models_per_room: { type: "integer", enum: [4] },
    stores_api_keys: { type: "boolean", enum: [false] },
    stores_authorization_headers: { type: "boolean", enum: [false] },
    stores_messages: { type: "boolean", enum: [true] },
  },
  additionalProperties: false,
};

const chatRoomListResponseSchema = {
  type: "object",
  required: ["object", "rooms", "sync_policy"],
  properties: {
    object: { type: "string", enum: ["chat_room_list"] },
    rooms: {
      type: "array",
      items: chatRoomSchema,
    },
    sync_policy: chatRoomSyncPolicySchema,
  },
  additionalProperties: false,
};

const chatRoomSyncRequestSchema = {
  type: "object",
  properties: {
    room: chatRoomSchema,
    rooms: {
      type: "array",
      maxItems: 20,
      items: chatRoomSchema,
    },
  },
  additionalProperties: false,
};

const chatRoomSyncResponseSchema = {
  type: "object",
  required: ["object", "rooms", "summary", "sync_policy"],
  properties: {
    object: { type: "string", enum: ["chat_room_sync_receipt"] },
    rooms: {
      type: "array",
      items: chatRoomSchema,
    },
    summary: {
      type: "object",
      required: ["requested_rooms", "synced_rooms"],
      properties: {
        requested_rooms: { type: "integer" },
        synced_rooms: { type: "integer" },
      },
      additionalProperties: false,
    },
    sync_policy: chatRoomSyncPolicySchema,
  },
  additionalProperties: false,
};

const chatRoomDeleteRequestSchema = {
  oneOf: [
    {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["all"],
      properties: { all: { type: "boolean", enum: [true] } },
      additionalProperties: false,
    },
  ],
};

const chatRoomDeleteResponseSchema = {
  oneOf: [
    {
      type: "object",
      required: ["deleted", "id", "object"],
      properties: {
        deleted: { type: "boolean", enum: [true] },
        id: { type: "string" },
        object: { type: "string", enum: ["chat_room_delete_receipt"] },
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["deleted_count", "object"],
      properties: {
        deleted_count: { type: "integer", minimum: 0 },
        object: { type: "string", enum: ["chat_room_delete_all_receipt"] },
      },
      additionalProperties: false,
    },
  ],
};

const chatHistoryExportSchema = {
  type: "object",
  required: [
    "account",
    "exported_at",
    "object",
    "scopes",
    "storage_policy",
    "summary",
    "version",
  ],
  properties: {
    account: {
      type: "object",
      required: ["user_id"],
      properties: { user_id: { type: "string" } },
      additionalProperties: false,
    },
    exported_at: { type: "string", format: "date-time" },
    object: { type: "string", enum: ["chat_history_export"] },
    scopes: {
      type: "array",
      items: {
        type: "object",
        required: ["rooms", "scope"],
        properties: {
          rooms: {
            type: "array",
            items: {
              type: "object",
              required: [
                "created_at",
                "id",
                "messages",
                "model_ids",
                "title",
                "updated_at",
              ],
              properties: {
                created_at: { type: "string", format: "date-time" },
                id: { type: "string" },
                messages: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["content", "createdAt", "id", "role"],
                    properties: {
                      content: { type: "string" },
                      createdAt: {
                        type: ["string", "null"],
                        format: "date-time",
                      },
                      generationId: { type: "string" },
                      id: { type: "string" },
                      modelId: { type: "string" },
                      modelInstanceId: { type: "string" },
                      role: {
                        type: "string",
                        enum: ["assistant", "system", "user"],
                      },
                      status: {
                        type: "string",
                        enum: ["error", "pending", "sent"],
                      },
                      toolCalls: { type: "array", items: { type: "object" } },
                      totalTokens: { type: "integer", minimum: 0 },
                    },
                    additionalProperties: false,
                  },
                },
                model_ids: { type: "array", items: { type: "string" } },
                model_instances: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["id", "modelId"],
                    properties: {
                      id: { type: "string" },
                      modelId: { type: "string" },
                    },
                    additionalProperties: false,
                  },
                },
                title: { type: "string" },
                updated_at: { type: "string", format: "date-time" },
              },
              additionalProperties: false,
            },
          },
          scope: {
            type: "object",
            required: ["id", "type"],
            properties: {
              id: { type: "string" },
              type: { type: "string", enum: ["personal", "workspace"] },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
    },
    storage_policy: {
      type: "object",
      required: [
        "includes_active_saved_rooms",
        "includes_api_keys",
        "includes_authorization_headers",
        "includes_deleted_rooms",
      ],
      properties: {
        includes_active_saved_rooms: { type: "boolean", enum: [true] },
        includes_api_keys: { type: "boolean", enum: [false] },
        includes_authorization_headers: { type: "boolean", enum: [false] },
        includes_deleted_rooms: { type: "boolean", enum: [false] },
      },
      additionalProperties: false,
    },
    summary: {
      type: "object",
      required: ["room_count", "scope_count"],
      properties: {
        room_count: { type: "integer", minimum: 0 },
        scope_count: { type: "integer", minimum: 1 },
      },
      additionalProperties: false,
    },
    version: { type: "integer", enum: [1] },
  },
  additionalProperties: false,
};

const chatRoomPrivateResponseHeaders = {
  "cache-control": {
    description:
      "Private Chat room data is never stored by browser or shared caches.",
    schema: { type: "string", enum: ["private, no-store"] },
  },
  vary: {
    description: "Responses vary on the Better Auth session cookie.",
    schema: { type: "string", enum: ["Cookie"] },
  },
};

function chatRoomResponses(schema: JsonSchema) {
  return Object.fromEntries(
    Object.entries(jsonResponses(schema)).map(([status, response]) => [
      status,
      { ...response, headers: chatRoomPrivateResponseHeaders },
    ]),
  );
}

const providerRuntimePreflightResponseSchema = {
  type: "object",
  required: [
    "generated_at",
    "model",
    "next_best_action",
    "object",
    "provider",
    "providers",
    "summary",
  ],
  properties: {
    generated_at: { type: "string", format: "date-time" },
    model: { type: "string" },
    next_best_action: {
      type: "object",
      required: ["href", "label", "reason"],
      properties: {
        href: { type: "string" },
        label: { type: "string" },
        reason: { type: "string" },
      },
      additionalProperties: false,
    },
    object: { type: "string", enum: ["provider_runtime_preflight"] },
    provider: { type: "string" },
    providers: {
      type: "array",
      items: {
        type: "object",
        required: [
          "base_url_origin",
          "blocker_code",
          "configured",
          "latency_ms",
          "message",
          "model",
          "provider",
          "reachable",
          "recovery_actions",
          "status",
          "status_code",
        ],
        properties: {
          base_url_origin: { type: ["string", "null"] },
          blocker_code: { type: ["string", "null"] },
          configured: { type: "boolean" },
          latency_ms: { type: ["integer", "null"], minimum: 0 },
          message: { type: "string" },
          model: { type: ["string", "null"] },
          provider: { type: "string" },
          reachable: { type: "boolean" },
          recovery_actions: {
            type: "array",
            items: {
              type: "object",
              required: ["href", "label"],
              properties: {
                href: { type: "string" },
                label: { type: "string" },
              },
              additionalProperties: false,
            },
          },
          status: {
            type: "string",
            enum: [
              "checking_skipped",
              "provider_not_configured",
              "ready",
              "upstream_auth_failed",
              "upstream_rate_limited",
              "upstream_unhealthy",
              "upstream_unreachable",
            ],
          },
          status_code: { type: ["integer", "null"] },
        },
        additionalProperties: false,
      },
    },
    summary: {
      type: "object",
      required: [
        "blocked_count",
        "provider_not_configured_count",
        "ready_count",
        "upstream_unreachable_count",
      ],
      properties: {
        blocked_count: { type: "integer", minimum: 0 },
        provider_not_configured_count: { type: "integer", minimum: 0 },
        ready_count: { type: "integer", minimum: 0 },
        upstream_unreachable_count: { type: "integer", minimum: 0 },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

const billingKeyRiskPatchRequestSchema = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string" },
    monthlyBudgetUsd: { type: "number", minimum: 0 },
    requestsPerMinute: { type: "integer", minimum: 1 },
    tokensPerMinute: { type: "integer", minimum: 1 },
  },
};

const billingKeyRiskOperatorApprovalSchema = {
  type: "object",
  required: [
    "approved",
    "approved_at",
    "approval_note",
    "approved_patch_ids",
    "reviewer",
  ],
  description:
    "Operator approval package required when POST /api/billing/key-risk-remediation is called with dry_run:false. approved_patch_ids must cover every requested patch id.",
  properties: {
    approved: {
      type: "boolean",
      description: "Must be true for real apply requests.",
    },
    approved_at: {
      type: ["string", "null"],
      format: "date-time",
      description:
        "ISO timestamp captured when the operator approved the remediation apply.",
    },
    approval_note: {
      type: ["string", "null"],
      description:
        "Human review note explaining why the selected API-key control changes are safe to apply.",
    },
    approved_patch_ids: {
      type: "array",
      items: { type: "string" },
      description:
        "Patch ids reviewed by the operator. Real apply requests are rejected unless this covers every patch_requests id.",
    },
    reviewer: {
      type: ["string", "null"],
      description: "Operator, support agent, or automation reviewer identity.",
    },
  },
};

const billingKeyRiskApprovalReceiptSchema = {
  type: "object",
  required: [
    "object",
    "action",
    "account_user_id",
    "activity_href",
    "applied_patch_approved",
    "applied_patch_id",
    "applied_controls",
    "approval_note",
    "approved_at",
    "approved_patch_ids",
    "audit_event_id",
    "audit_href",
    "dashboard_key_href",
    "key_risk",
    "requested_patch",
    "reviewer",
    "status",
    "support_action",
    "target_api_key_id",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.key_risk_remediation_approval_receipt"],
    },
    action: {
      type: "string",
      enum: ["billing.key_risk_remediation.apply"],
    },
    account_user_id: { type: "string" },
    activity_href: { type: "string" },
    applied_patch_approved: {
      type: "boolean",
      description:
        "True when approved_patch_ids covered the patch that was applied.",
    },
    applied_patch_id: { type: ["string", "null"] },
    applied_controls: {
      type: "object",
      required: ["monthly_budget_micro_usd", "requests_per_minute"],
      properties: {
        monthly_budget_micro_usd: { type: ["integer", "null"] },
        requests_per_minute: { type: ["integer", "null"] },
      },
    },
    approval_note: { type: ["string", "null"] },
    approved_at: { type: ["string", "null"], format: "date-time" },
    approved_patch_ids: { type: "array", items: { type: "string" } },
    audit_event_id: { type: ["string", "null"] },
    audit_href: { type: "string" },
    dashboard_key_href: { type: "string" },
    key_risk: { type: "string" },
    requested_patch: {
      anyOf: [billingKeyRiskPatchRequestSchema, { type: "null" }],
    },
    reviewer: { type: ["string", "null"] },
    status: { type: "string", enum: ["applied", "dry_run", "not_found"] },
    support_action: { type: "string" },
    target_api_key_id: { type: ["string", "null"] },
  },
};

const billingKeyRiskReceiptSummarySchema = {
  type: "object",
  required: ["object", "action", "approved_receipts"],
  properties: {
    object: {
      type: "string",
      enum: ["billing.key_risk_remediation_receipt_summary"],
    },
    action: {
      type: "string",
      enum: ["billing.key_risk_remediation.apply"],
    },
    approved_apply: { type: "boolean" },
    approved_receipts: { type: "integer", minimum: 0 },
    dry_run: { type: "boolean" },
    missing_approval_receipts: { type: "integer", minimum: 0 },
    requested_patch_count: { type: "integer", minimum: 0 },
    returned_receipts: { type: "integer", minimum: 0 },
    skipped_results: { type: "integer", minimum: 0 },
    unique_reviewers: { type: "array", items: { type: "string" } },
  },
};

const billingKeyRiskRemediationPlanSchema = {
  type: "object",
  required: [
    "object",
    "key_risk",
    "support_action",
    "dry_run",
    "management_patch_href",
    "dashboard_patch_href",
    "review_summary",
    "review_items",
    "patch_requests",
    "resolution_notes",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.key_risk_remediation_plan"],
    },
    key_risk: {
      type: "string",
      enum: [
        "all",
        "budget_exhausted",
        "missing_monthly_budget",
        "rate_limit_exhausted",
      ],
    },
    support_action: {
      type: "string",
      enum: ["all", "review_budget", "review_limit"],
    },
    dry_run: { type: "boolean" },
    management_patch_href: { type: "string" },
    dashboard_patch_href: { type: "string" },
    review_summary: {
      type: "object",
      required: [
        "object",
        "patch_count",
        "budget_patch_count",
        "rate_limit_patch_count",
        "requires_review",
        "audit_evidence_href",
        "support_ticket_manifest_href",
        "safety_checks",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.key_risk_remediation_review_summary"],
        },
        patch_count: { type: "integer" },
        budget_patch_count: { type: "integer" },
        rate_limit_patch_count: { type: "integer" },
        requires_review: { type: "boolean" },
        audit_evidence_href: { type: "string" },
        support_ticket_manifest_href: { type: "string" },
        safety_checks: { type: "array", items: { type: "string" } },
      },
    },
    review_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "key_id",
          "key_name",
          "key_risk",
          "support_action",
          "reason",
          "approval_status",
          "risk_level",
          "patch_request",
          "current_controls",
          "recommended_change",
          "evidence_hrefs",
          "safety_checks",
          "operator_note",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.key_risk_remediation_review_item"],
          },
          rank: { type: "integer" },
          key_id: { type: "string" },
          key_name: { type: "string" },
          key_risk: {
            type: "string",
            enum: [
              "all",
              "budget_exhausted",
              "missing_monthly_budget",
              "rate_limit_exhausted",
            ],
          },
          support_action: {
            type: "string",
            enum: ["all", "review_budget", "review_limit"],
          },
          reason: {
            type: "string",
            enum: [
              "budget_exhausted",
              "missing_monthly_budget",
              "rate_limit_exhausted",
            ],
          },
          approval_status: { type: "string", enum: ["requires_review"] },
          risk_level: { type: "string", enum: ["info", "warning"] },
          patch_request: billingKeyRiskPatchRequestSchema,
          current_controls: {
            type: "object",
            required: [
              "monthly_budget_micro_usd",
              "monthly_budget_remaining_micro_usd",
              "monthly_cost_used_micro_usd",
              "requests_per_minute",
              "requests_remaining_this_minute",
            ],
            properties: {
              monthly_budget_micro_usd: { type: ["integer", "null"] },
              monthly_budget_remaining_micro_usd: {
                type: ["integer", "null"],
              },
              monthly_cost_used_micro_usd: { type: ["integer", "null"] },
              known_monthly_cost_used_micro_usd: { type: "integer" },
              unknown_cost_requests: { type: "integer", minimum: 0 },
              requests_per_minute: { type: "integer" },
              requests_remaining_this_minute: { type: "integer" },
            },
          },
          recommended_change: {
            type: "object",
            properties: {
              monthlyBudgetUsd: { type: "number", minimum: 0 },
              requestsPerMinute: { type: "integer", minimum: 1 },
              tokensPerMinute: { type: "integer", minimum: 1 },
            },
          },
          evidence_hrefs: {
            type: "object",
            required: [
              "audit_evidence_href",
              "dashboard_key_href",
              "guardrails_href",
              "support_ticket_manifest_href",
            ],
            properties: {
              audit_evidence_href: { type: "string" },
              dashboard_key_href: { type: "string" },
              guardrails_href: { type: "string" },
              support_ticket_manifest_href: { type: "string" },
            },
          },
          safety_checks: { type: "array", items: { type: "string" } },
          operator_note: { type: "string" },
        },
      },
    },
    patch_requests: {
      type: "array",
      items: billingKeyRiskPatchRequestSchema,
    },
    resolution_notes: {
      type: "array",
      items: { type: "string" },
    },
  },
};

const billingKeyRiskRemediationSourceHandoffSchema = {
  type: "object",
  required: [
    "object",
    "source",
    "support_action",
    "key_risk",
    "requested_patch_count",
    "readiness_review_pack_href",
    "readiness_review_markdown_href",
    "remediation_preview_href",
    "remediation_audit_href",
    "operator_step",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.key_risk_remediation_source_handoff"],
    },
    source: {
      type: "string",
      enum: [
        "direct_key_risk_queue",
        "support_action_log_limit_readiness_review",
      ],
    },
    support_action: {
      type: "string",
      enum: [
        "all",
        "review_budget",
        "review_limit",
        "api_key_limit_readiness_review",
      ],
    },
    key_risk: {
      type: "string",
      enum: [
        "all",
        "budget_exhausted",
        "missing_monthly_budget",
        "rate_limit_exhausted",
      ],
    },
    requested_patch_count: { type: "integer", minimum: 0 },
    readiness_review_pack_href: { type: ["string", "null"] },
    readiness_review_markdown_href: { type: ["string", "null"] },
    remediation_preview_href: { type: "string" },
    remediation_audit_href: { type: "string" },
    operator_step: { type: "string" },
  },
};

const billingKeyRiskRemediationAutomationNextInputSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "account_user_id",
    "minimum_meaningful_items",
    "work_mode",
    "priority",
    "selected_queue",
    "next_entrypoint_href",
    "operator_review_href",
    "dry_run_request",
    "reviewed_apply_request",
    "review_package",
    "required_work_items",
    "verification",
    "links",
    "source_handoff",
    "risks",
    "next_candidate_slices",
    "structured_handoff",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.key_risk_remediation_automation_next_input"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    account_user_id: { type: "string" },
    minimum_meaningful_items: { type: "integer", minimum: 50 },
    work_mode: {
      type: "string",
      enum: ["full_15_minute_product_slice"],
    },
    priority: { type: "string" },
    selected_queue: { type: "boolean" },
    next_entrypoint_href: { type: "string" },
    operator_review_href: { type: "string" },
    dry_run_request: { type: "object", additionalProperties: true },
    reviewed_apply_request: {
      type: "object",
      additionalProperties: true,
    },
    review_package: {
      type: "object",
      required: [
        "object",
        "patch_count",
        "queue",
        "audit_evidence_href",
        "guardrails_href",
        "support_ticket_manifest_href",
        "source_handoff",
        "required_operator_decision",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.key_risk_remediation_review_package"],
        },
        patch_count: { type: "integer" },
        queue: { type: "string" },
        audit_evidence_href: { type: "string" },
        guardrails_href: { type: "string" },
        support_ticket_manifest_href: { type: "string" },
        source_handoff: {
          oneOf: [
            billingKeyRiskRemediationSourceHandoffSchema,
            { type: "null" },
          ],
        },
        required_operator_decision: { type: "string" },
      },
    },
    required_work_items: {
      type: "array",
      minItems: 50,
      items: { type: "string" },
    },
    verification: {
      type: "object",
      required: ["commands", "expected_signal"],
      properties: {
        commands: { type: "array", items: { type: "string" } },
        expected_signal: { type: "string" },
      },
    },
    links: { type: "object", additionalProperties: true },
    source_handoff: {
      oneOf: [billingKeyRiskRemediationSourceHandoffSchema, { type: "null" }],
    },
    risks: { type: "array", items: { type: "string" } },
    next_candidate_slices: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    structured_handoff: { type: "string" },
  },
};

const openApiRoutingPresets = routingPresets.map((preset) => ({
  descriptionKey: preset.bodyKey,
  id: preset.id,
  labelKey: preset.labelKey,
  // OpenAPI JSON/YAML output must not expose TypeScript-only undefined fields.
  // Keeping the extension compact also makes generated SDK metadata stable.
  provider: createRoutingPresetProviderPayload(preset.search),
}));

const routeAttemptDiagnosticSchema = {
  type: "object",
  required: ["model", "provider", "reason", "status"],
  properties: {
    errorType: {
      type: "string",
      maxLength: 100,
      description:
        "Observed normalized provider error category, when available.",
    },
    isByok: {
      type: "boolean",
      description:
        "Present on canonical traces when the attempt used a workspace BYOK credential.",
    },
    latencyMs: {
      type: "integer",
      minimum: 0,
      description: "Measured attempt latency in milliseconds, when observed.",
    },
    model: {
      type: "string",
      maxLength: 200,
      description: "Gateway model id, when the trace has been canonicalized.",
    },
    provider: {
      type: "string",
      maxLength: 100,
      description:
        "Gateway provider id, when the trace has been canonicalized.",
    },
    providerAttempts: {
      type: "integer",
      minimum: 1,
      maximum: 100,
      description:
        "Provider-internal attempt count reported by the upstream adapter, when available.",
    },
    providerCode: {
      type: "string",
      maxLength: 100,
      description:
        "Safe provider error code when observed. It is omitted for HTTP 500 responses.",
    },
    reason: {
      type: "string",
      maxLength: 200,
      description:
        "Gateway route outcome reason, when the trace has been canonicalized.",
    },
    retryAfterSeconds: {
      type: "integer",
      minimum: 0,
      maximum: 86400,
      description: "Observed numeric Retry-After delay, when available.",
    },
    routedServiceTier: {
      type: "string",
      maxLength: 100,
      description:
        "Observed upstream service tier on a canonical trace, when available.",
    },
    source: {
      type: "string",
      enum: ["fallback", "prioritized", "shared"],
      description: "Credential route source, when available.",
    },
    status: {
      type: "integer",
      minimum: 100,
      maximum: 599,
      description: "Observed HTTP status for this upstream attempt.",
    },
    upstreamId: {
      type: "string",
      maxLength: 200,
      description: "Safe upstream request id, when available.",
    },
  },
  additionalProperties: false,
};

const routeAttemptsResponseHeader = {
  description:
    "WheelRouter diagnostic header containing a JSON array of observed upstream route attempts in execution order. Optional measurements and provider facts are omitted when unavailable. This gateway-specific support contract does not claim OpenRouter router-metadata parity.",
  schema: {
    type: "string",
    contentMediaType: "application/json",
    contentSchema: {
      type: "array",
      maxItems: 20,
      items: { $ref: "#/components/schemas/RouteAttemptDiagnostic" },
    },
  },
};

const jsonResponseHeaders = {
  "x-generation-id": {
    description: "Immutable usage event id for generation metadata lookup.",
    schema: { type: "string" },
  },
  "x-gateway-accounting-state": {
    description:
      "Present as `pending` when a successful upstream response lacks reliable terminal token usage and requires reconciliation.",
    schema: { type: "string", enum: ["pending"] },
  },
  "x-gateway-provider": {
    description:
      "Selected upstream provider for support and routing diagnostics.",
    schema: { type: "string" },
  },
  "x-gateway-route-summary": {
    description:
      "Safe routing summary for support tickets, for example `available=2, selected=openai, attempt=1, filtered=1, fallback=false`.",
    schema: { type: "string" },
  },
  "x-gateway-route-trace": {
    description:
      "Comma-separated provider:model route order considered by the gateway. It contains routing ids only, not prompt content or credentials.",
    schema: { type: "string" },
  },
  "x-gateway-route-attempts": routeAttemptsResponseHeader,
  "x-gateway-upstream-model": {
    description: "Selected upstream provider model id after gateway routing.",
    schema: { type: "string" },
  },
  "x-ratelimit-limit": {
    description: "Per-key request limit for the active window.",
    schema: { type: "string" },
  },
  "x-ratelimit-remaining": {
    description: "Remaining requests for the active window.",
    schema: { type: "string" },
  },
  "x-credits-balance-micro-usd": {
    description: "Remaining wallet balance after a billable request.",
    schema: { type: "string" },
  },
};

const datasetResponseHeaders = {
  "cache-control": {
    description:
      "Dataset responses are authenticated and quota-bearing, so they should not be stored by shared caches.",
    schema: { type: "string", enum: ["no-store"] },
  },
  "x-dataset-ratelimit-limit": {
    description: "Per-key dataset request limit for the 60 second window.",
    schema: { type: "string" },
  },
  "x-dataset-ratelimit-remaining": {
    description: "Remaining dataset requests for the current key window.",
    schema: { type: "string" },
  },
  "x-dataset-ratelimit-reset": {
    description: "Seconds until the dataset per-key window resets.",
    schema: { type: "string" },
  },
  "x-dataset-daily-limit": {
    description: "Per-account dataset request limit for the UTC day.",
    schema: { type: "string" },
  },
  "x-dataset-daily-remaining": {
    description: "Remaining dataset requests for the account UTC day.",
    schema: { type: "string" },
  },
  "x-dataset-as-of": {
    description: "Export generation timestamp for CSV and JSONL responses.",
    schema: { type: "string" },
  },
  "x-dataset-citation": {
    description: "Human-readable citation for CSV and JSONL responses.",
    schema: { type: "string" },
  },
  "x-dataset-source": {
    description: "Dataset source for CSV and JSONL responses.",
    schema: { type: "string" },
  },
  "x-dataset-version": {
    description: "Dataset schema version for CSV and JSONL responses.",
    schema: { type: "string" },
  },
};

const openAIErrorSchema = {
  type: "object",
  required: ["error"],
  properties: {
    error: {
      type: "object",
      required: ["message", "type", "param", "code"],
      properties: {
        message: { type: "string" },
        type: {
          type: "string",
          enum: [
            "api_error",
            "authentication_error",
            "billing_error",
            "invalid_request_error",
            "permission_error",
            "rate_limit_error",
          ],
        },
        param: { type: ["string", "null"] },
        code: { type: ["string", "null"] },
      },
    },
  },
};

const openRouterErrorResponseSchema = {
  type: "object",
  required: ["error"],
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      properties: {
        code: { type: "integer" },
        message: { type: "string" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const submitGenerationFeedbackRequestSchema = {
  type: "object",
  required: ["category", "generation_id"],
  properties: {
    category: {
      type: "string",
      enum: [
        "api_error",
        "billing",
        "formatting",
        "incoherence",
        "incorrect_response",
        "latency",
        "other",
      ],
      description:
        "Structured feedback category, for example incorrect_response.",
    },
    comment: {
      type: "string",
      maxLength: 1000,
      description: "Optional human-readable context for the feedback.",
    },
    generation_id: {
      type: "string",
      minLength: 1,
      description: "Generation id from x-generation-id or /generation.",
    },
  },
  additionalProperties: true,
};

const submitGenerationFeedbackResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["success"],
      properties: {
        success: { type: "boolean", enum: [true] },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

const controlPlaneErrorSchema = {
  type: "object",
  required: ["code", "error"],
  properties: {
    code: { type: "string" },
    error: { type: "string" },
  },
  additionalProperties: false,
};

const anthropicCacheControlTtlSchema = {
  type: "string",
  enum: ["5m", "1h"],
  "x-speakeasy-unknown-values": "allow",
};

const anthropicCacheControlDirectiveSchema = {
  type: "object",
  required: ["type"],
  description:
    "Enable automatic prompt caching. Currently supported for Anthropic Claude models.",
  properties: {
    ttl: { $ref: "#/components/schemas/AnthropicCacheControlTtl" },
    type: { type: "string", enum: ["ephemeral"] },
  },
};

const chatContentCacheControlSchema = {
  allOf: [
    { $ref: "#/components/schemas/AnthropicCacheControlDirective" },
    { type: "object", properties: {} },
  ],
  description: "Cache control for the content part",
};

const chatContentTextSchema = {
  type: "object",
  required: ["type", "text"],
  description: "Text content part",
  properties: {
    cache_control: { $ref: "#/components/schemas/ChatContentCacheControl" },
    text: { type: "string" },
    type: { type: "string", enum: ["text"] },
  },
};

const chatContentImageSchema = {
  type: "object",
  required: ["type", "image_url"],
  description: "Image content part for vision models",
  properties: {
    image_url: {
      type: "object",
      required: ["url"],
      properties: {
        detail: {
          type: "string",
          enum: ["auto", "low", "high"],
          "x-speakeasy-unknown-values": "allow",
          description: "Image detail level for vision models",
        },
        url: {
          type: "string",
          description: "URL of the image (data: URLs supported)",
        },
      },
    },
    type: { type: "string", enum: ["image_url"] },
  },
};

const chatContentAudioSchema = {
  type: "object",
  required: ["type", "input_audio"],
  description:
    "Audio input content part. Supported audio formats vary by provider.",
  properties: {
    input_audio: {
      type: "object",
      required: ["data", "format"],
      properties: {
        data: {
          type: "string",
          description: "Base64 encoded audio data",
        },
        format: {
          type: "string",
          description:
            "Audio format (e.g., wav, mp3, flac, m4a, ogg, aiff, aac, pcm16, pcm24). Supported formats vary by provider.",
        },
      },
    },
    type: { type: "string", enum: ["input_audio"] },
  },
};

const chatContentVideoInputSchema = {
  type: "object",
  required: ["url"],
  description: "Video input object",
  properties: {
    url: {
      type: "string",
      description: "URL of the video (data: URLs supported)",
    },
  },
};

const legacyChatContentVideoSchema = {
  type: "object",
  required: ["type", "video_url"],
  deprecated: true,
  description: "Video input content part (legacy format - deprecated)",
  properties: {
    type: { type: "string", enum: ["input_video"] },
    video_url: { $ref: "#/components/schemas/ChatContentVideoInput" },
  },
};

const chatContentVideoSchema = {
  type: "object",
  required: ["type", "video_url"],
  description: "Video input content part",
  properties: {
    type: { type: "string", enum: ["video_url"] },
    video_url: { $ref: "#/components/schemas/ChatContentVideoInput" },
  },
};

const chatContentFileSchema = {
  type: "object",
  required: ["type", "file"],
  description: "File content part for document processing",
  properties: {
    file: {
      type: "object",
      properties: {
        file_data: {
          type: "string",
          description: "File content as base64 data URL or URL",
        },
        file_id: {
          type: "string",
          description: "File ID for previously uploaded files",
        },
        filename: {
          type: "string",
          description: "Original filename",
        },
      },
    },
    type: { type: "string", enum: ["file"] },
  },
};

const chatContentItemsSchema = {
  description: "Content part for chat completion messages",
  discriminator: {
    mapping: {
      file: "#/components/schemas/ChatContentFile",
      image_url: "#/components/schemas/ChatContentImage",
      input_audio: "#/components/schemas/ChatContentAudio",
      input_video: "#/components/schemas/Legacy_ChatContentVideo",
      text: "#/components/schemas/ChatContentText",
      video_url: "#/components/schemas/ChatContentVideo",
    },
    propertyName: "type",
  },
  oneOf: [
    { $ref: "#/components/schemas/ChatContentText" },
    { $ref: "#/components/schemas/ChatContentImage" },
    { $ref: "#/components/schemas/ChatContentAudio" },
    { $ref: "#/components/schemas/Legacy_ChatContentVideo" },
    { $ref: "#/components/schemas/ChatContentVideo" },
    { $ref: "#/components/schemas/ChatContentFile" },
  ],
};

const chatContentItemsArray = {
  type: "array",
  items: { $ref: "#/components/schemas/ChatContentItems" },
};

const chatContentTextArray = {
  type: "array",
  items: { $ref: "#/components/schemas/ChatContentText" },
};

const chatUserMessageSchema = {
  type: "object",
  required: ["role", "content"],
  description: "User message",
  properties: {
    content: {
      anyOf: [{ type: "string" }, chatContentItemsArray],
      description: "User message content",
    },
    name: { type: "string", description: "Optional name for the user" },
    role: { type: "string", enum: ["user"] },
  },
};

const chatSystemMessageSchema = {
  type: "object",
  required: ["role", "content"],
  description: "System message for setting behavior",
  properties: {
    content: {
      anyOf: [{ type: "string" }, chatContentTextArray],
      description: "System message content",
    },
    name: {
      type: "string",
      description: "Optional name for the system message",
    },
    role: { type: "string", enum: ["system"] },
  },
};

const chatDeveloperMessageSchema = {
  type: "object",
  required: ["role", "content"],
  description: "Developer message",
  properties: {
    content: {
      anyOf: [{ type: "string" }, chatContentTextArray],
      description: "Developer message content",
    },
    name: {
      type: "string",
      description: "Optional name for the developer message",
    },
    role: { type: "string", enum: ["developer"] },
  },
};

const chatAudioOutputSchema = {
  type: "object",
  description: "Audio output data or reference",
  properties: {
    data: { type: "string", description: "Base64 encoded audio data" },
    expires_at: { type: "integer", description: "Audio expiration timestamp" },
    id: { type: "string", description: "Audio output identifier" },
    transcript: { type: "string", description: "Audio transcript" },
  },
};

const chatAssistantImagesSchema = {
  type: "array",
  description: "Generated images from image generation models",
  items: {
    type: "object",
    required: ["image_url"],
    properties: {
      image_url: {
        type: "object",
        required: ["url"],
        properties: {
          url: {
            type: "string",
            description: "URL or base64-encoded data of the generated image",
          },
        },
      },
    },
  },
};

const reasoningDetailUnionSchema = {
  description: "Reasoning detail union schema",
  discriminator: {
    mapping: {
      "reasoning.encrypted": "#/components/schemas/ReasoningDetailEncrypted",
      "reasoning.summary": "#/components/schemas/ReasoningDetailSummary",
      "reasoning.text": "#/components/schemas/ReasoningDetailText",
    },
    propertyName: "type",
  },
  oneOf: [
    { $ref: "#/components/schemas/ReasoningDetailSummary" },
    { $ref: "#/components/schemas/ReasoningDetailEncrypted" },
    { $ref: "#/components/schemas/ReasoningDetailText" },
  ],
};

const reasoningDetailSummarySchema = {
  type: "object",
  required: ["type", "summary"],
  properties: {
    format: { $ref: "#/components/schemas/ReasoningFormat" },
    id: { type: "string", nullable: true },
    index: { type: "integer" },
    summary: { type: "string" },
    type: { type: "string", enum: ["reasoning.summary"] },
  },
};

const reasoningDetailEncryptedSchema = {
  type: "object",
  required: ["type", "data"],
  properties: {
    data: { type: "string" },
    format: { $ref: "#/components/schemas/ReasoningFormat" },
    id: { type: "string", nullable: true },
    index: { type: "integer" },
    type: { type: "string", enum: ["reasoning.encrypted"] },
  },
};

const reasoningDetailTextSchema = {
  type: "object",
  required: ["type"],
  properties: {
    format: { $ref: "#/components/schemas/ReasoningFormat" },
    id: { type: "string", nullable: true },
    index: { type: "integer" },
    signature: { type: "string", nullable: true },
    text: { type: "string", nullable: true },
    type: { type: "string", enum: ["reasoning.text"] },
  },
};

const reasoningFormatSchema = {
  type: "string",
  enum: [
    "unknown",
    "openai-responses-v1",
    "azure-openai-responses-v1",
    "anthropic-claude-v1",
    "google-gemini-v1",
    "xai-responses-v1",
    null,
  ],
  "x-speakeasy-unknown-values": "allow",
};

const chatReasoningDetailsSchema = {
  type: "array",
  description: "Reasoning details for extended thinking models",
  items: { $ref: "#/components/schemas/ReasoningDetailUnion" },
};

const chatToolCallSchema = {
  type: "object",
  required: ["id", "type", "function"],
  description: "Tool call made by the assistant",
  properties: {
    function: {
      type: "object",
      required: ["name", "arguments"],
      properties: {
        arguments: {
          type: "string",
          description: "Function arguments as JSON string",
        },
        name: { type: "string", description: "Function name to call" },
      },
    },
    id: { type: "string", description: "Tool call identifier" },
    type: { type: "string", enum: ["function"] },
  },
};

const chatAssistantMessageSchema = {
  type: "object",
  required: ["role"],
  description: "Assistant message for requests and responses",
  properties: {
    audio: { $ref: "#/components/schemas/ChatAudioOutput" },
    content: {
      anyOf: [{ type: "string" }, chatContentItemsArray, { nullable: true }],
      description: "Assistant message content",
    },
    images: { $ref: "#/components/schemas/ChatAssistantImages" },
    name: { type: "string", description: "Optional name for the assistant" },
    reasoning: {
      type: "string",
      nullable: true,
      description: "Reasoning output",
    },
    reasoning_details: { $ref: "#/components/schemas/ChatReasoningDetails" },
    refusal: {
      type: "string",
      nullable: true,
      description: "Refusal message if content was refused",
    },
    role: { type: "string", enum: ["assistant"] },
    tool_calls: {
      type: "array",
      description: "Tool calls made by the assistant",
      items: { $ref: "#/components/schemas/ChatToolCall" },
    },
  },
};

const chatToolMessageSchema = {
  type: "object",
  required: ["role", "content", "tool_call_id"],
  description: "Tool response message",
  properties: {
    content: {
      anyOf: [{ type: "string" }, chatContentItemsArray],
      description: "Tool response content",
    },
    role: { type: "string", enum: ["tool"] },
    tool_call_id: {
      type: "string",
      description:
        "ID of the assistant message tool call this message responds to",
    },
  },
};

// Keep the public request schema structurally aligned with OpenRouter's
// discriminator-based message union. Runtime validation below is intentionally
// adapter-aware and may be stricter for routes that are not certified yet.
const chatMessageSchema = {
  description: "Chat completion message with role-based discrimination",
  discriminator: {
    mapping: {
      assistant: "#/components/schemas/ChatAssistantMessage",
      developer: "#/components/schemas/ChatDeveloperMessage",
      system: "#/components/schemas/ChatSystemMessage",
      tool: "#/components/schemas/ChatToolMessage",
      user: "#/components/schemas/ChatUserMessage",
    },
    propertyName: "role",
  },
  oneOf: [
    { $ref: "#/components/schemas/ChatSystemMessage" },
    { $ref: "#/components/schemas/ChatUserMessage" },
    { $ref: "#/components/schemas/ChatDeveloperMessage" },
    { $ref: "#/components/schemas/ChatAssistantMessage" },
    { $ref: "#/components/schemas/ChatToolMessage" },
  ],
};

const responseFormatSchema = {
  discriminator: {
    mapping: {
      grammar: "#/components/schemas/ChatFormatGrammarConfig",
      json_object: "#/components/schemas/FormatJsonObjectConfig",
      json_schema: "#/components/schemas/ChatFormatJsonSchemaConfig",
      python: "#/components/schemas/ChatFormatPythonConfig",
      text: "#/components/schemas/ChatFormatTextConfig",
    },
    propertyName: "type",
  },
  oneOf: [
    { $ref: "#/components/schemas/ChatFormatTextConfig" },
    { $ref: "#/components/schemas/FormatJsonObjectConfig" },
    { $ref: "#/components/schemas/ChatFormatJsonSchemaConfig" },
    { $ref: "#/components/schemas/ChatFormatGrammarConfig" },
    { $ref: "#/components/schemas/ChatFormatPythonConfig" },
  ],
  description: "Response format configuration",
};

const chatFormatTextConfigSchema = {
  type: "object",
  required: ["type"],
  description: "Text response format",
  properties: {
    type: { type: "string", enum: ["text"] },
  },
};

const chatFormatJsonObjectConfigSchema = {
  type: "object",
  required: ["type"],
  description: "JSON object response format",
  properties: {
    type: { type: "string", enum: ["json_object"] },
  },
};

const chatJsonSchemaConfigSchema = {
  type: "object",
  required: ["name"],
  description: "JSON Schema configuration object",
  properties: {
    description: {
      type: "string",
      description: "Schema description for the model",
    },
    name: {
      type: "string",
      maxLength: 64,
      description:
        "Schema name (a-z, A-Z, 0-9, underscores, dashes, max 64 chars)",
    },
    schema: {
      type: "object",
      description: "JSON Schema object",
      additionalProperties: {},
    },
    strict: {
      type: "boolean",
      nullable: true,
      description: "Enable strict schema adherence",
    },
  },
};

const chatFormatJsonSchemaConfigSchema = {
  type: "object",
  required: ["type", "json_schema"],
  description: "JSON Schema response format for structured outputs",
  properties: {
    json_schema: { $ref: "#/components/schemas/ChatJsonSchemaConfig" },
    type: { type: "string", enum: ["json_schema"] },
  },
};

const chatFormatGrammarConfigSchema = {
  type: "object",
  required: ["type", "grammar"],
  description: "Custom grammar response format",
  properties: {
    grammar: {
      type: "string",
      description: "Custom grammar for text generation",
    },
    type: { type: "string", enum: ["grammar"] },
  },
};

const chatFormatPythonConfigSchema = {
  type: "object",
  required: ["type"],
  description: "Python code response format",
  properties: {
    type: { type: "string", enum: ["python"] },
  },
};

const stopServerToolsWhenStepCountIsSchema = {
  type: "object",
  required: ["type", "step_count"],
  description: "Stop after the agent loop has executed this many steps.",
  properties: {
    step_count: { type: "integer" },
    type: { type: "string", enum: ["step_count_is"] },
  },
};

const stopServerToolsWhenHasToolCallSchema = {
  type: "object",
  required: ["type", "tool_name"],
  description: "Stop after a tool with this name has been called.",
  properties: {
    tool_name: { type: "string", minLength: 1 },
    type: { type: "string", enum: ["has_tool_call"] },
  },
};

const stopServerToolsWhenMaxTokensUsedSchema = {
  type: "object",
  required: ["type", "max_tokens"],
  description:
    "Stop once cumulative token usage across the loop exceeds this threshold.",
  properties: {
    max_tokens: { type: "integer" },
    type: { type: "string", enum: ["max_tokens_used"] },
  },
};

const stopServerToolsWhenMaxCostSchema = {
  type: "object",
  required: ["type", "max_cost_in_dollars"],
  description:
    "Stop once cumulative cost across the loop exceeds this dollar threshold.",
  properties: {
    max_cost_in_dollars: { type: "number", format: "double" },
    type: { type: "string", enum: ["max_cost"] },
  },
};

const stopServerToolsWhenFinishReasonIsSchema = {
  type: "object",
  required: ["type", "reason"],
  description: "Stop when the upstream model emits this finish reason.",
  properties: {
    reason: { type: "string", minLength: 1 },
    type: { type: "string", enum: ["finish_reason_is"] },
  },
};

const stopServerToolsWhenConditionSchema = {
  description:
    "A single condition that, when met, halts the server-tool agent loop.",
  discriminator: {
    mapping: {
      finish_reason_is:
        "#/components/schemas/StopServerToolsWhenFinishReasonIs",
      has_tool_call: "#/components/schemas/StopServerToolsWhenHasToolCall",
      max_cost: "#/components/schemas/StopServerToolsWhenMaxCost",
      max_tokens_used: "#/components/schemas/StopServerToolsWhenMaxTokensUsed",
      step_count_is: "#/components/schemas/StopServerToolsWhenStepCountIs",
    },
    propertyName: "type",
  },
  oneOf: [
    { $ref: "#/components/schemas/StopServerToolsWhenStepCountIs" },
    { $ref: "#/components/schemas/StopServerToolsWhenHasToolCall" },
    { $ref: "#/components/schemas/StopServerToolsWhenMaxTokensUsed" },
    { $ref: "#/components/schemas/StopServerToolsWhenMaxCost" },
    { $ref: "#/components/schemas/StopServerToolsWhenFinishReasonIs" },
  ],
};

const stopServerToolsWhenSchema = {
  type: "array",
  minItems: 1,
  description:
    "Stop conditions for the server-tool agent loop. Any condition firing halts the loop (OR logic). When set, this overrides `max_tool_calls`.",
  items: { $ref: "#/components/schemas/StopServerToolsWhenCondition" },
};

const openRouterServerToolTypes = [
  "openrouter:datetime",
  "openrouter:experimental__search_models",
  "openrouter:image_generation",
  "openrouter:web_fetch",
  "openrouter:web_search",
  "web_search",
  "web_search_2025_08_26",
  "web_search_preview",
  "web_search_preview_2025_03_11",
];

const openRouterPluginDiscriminatorMapping = {
  "auto-router": "#/components/schemas/AutoRouterPlugin",
  "context-compression": "#/components/schemas/ContextCompressionPlugin",
  "file-parser": "#/components/schemas/FileParserPlugin",
  fusion: "#/components/schemas/FusionPlugin",
  moderation: "#/components/schemas/ModerationPlugin",
  "pareto-router": "#/components/schemas/ParetoRouterPlugin",
  "response-healing": "#/components/schemas/ResponseHealingPlugin",
  web: "#/components/schemas/WebSearchPlugin",
  "web-fetch": "#/components/schemas/WebFetchPlugin",
};

const openRouterPluginSchemaRefs = [
  { $ref: "#/components/schemas/AutoRouterPlugin" },
  { $ref: "#/components/schemas/ModerationPlugin" },
  { $ref: "#/components/schemas/WebSearchPlugin" },
  { $ref: "#/components/schemas/WebFetchPlugin" },
  { $ref: "#/components/schemas/FileParserPlugin" },
  { $ref: "#/components/schemas/ResponseHealingPlugin" },
  { $ref: "#/components/schemas/ContextCompressionPlugin" },
  { $ref: "#/components/schemas/ParetoRouterPlugin" },
  { $ref: "#/components/schemas/FusionPlugin" },
];

const openRouterPluginItemSchema = {
  discriminator: {
    mapping: openRouterPluginDiscriminatorMapping,
    propertyName: "id",
  },
  oneOf: openRouterPluginSchemaRefs,
};

const webSearchEngineSchema = {
  type: "string",
  enum: ["native", "exa", "firecrawl", "parallel", "perplexity"],
  "x-speakeasy-unknown-values": "allow",
  description: "The search engine to use for web search.",
  example: "exa",
};

const webSearchUserLocationSchema = {
  type: "object",
  nullable: true,
  description: "User location information for web search",
  example: {
    city: "San Francisco",
    country: "USA",
    region: "California",
    timezone: "America/Los_Angeles",
    type: "approximate",
  },
  properties: {
    city: { type: "string", nullable: true },
    country: { type: "string", nullable: true },
    region: { type: "string", nullable: true },
    timezone: { type: "string", nullable: true },
    type: { type: "string", enum: ["approximate"] },
  },
};

const pdfParserEngineSchema = {
  anyOf: [
    {
      type: "string",
      enum: ["mistral-ocr", "native", "cloudflare-ai"],
      "x-speakeasy-unknown-values": "allow",
    },
    { type: "string", enum: ["pdf-text"] },
  ],
  description:
    'The engine to use for parsing PDF files. "pdf-text" is deprecated and automatically redirected to "cloudflare-ai".',
  example: "cloudflare-ai",
};

const pdfParserOptionsSchema = {
  type: "object",
  description: "Options for PDF parsing.",
  example: { engine: "cloudflare-ai" },
  properties: {
    engine: { $ref: "#/components/schemas/PDFParserEngine" },
  },
};

const contextCompressionEngineSchema = {
  type: "string",
  enum: ["middle-out"],
  description: 'The compression engine to use. Defaults to "middle-out".',
  example: "middle-out",
};

const autoRouterPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    allowed_models: {
      type: "array",
      description:
        "List of model patterns to filter which models the auto-router can route between. Supports wildcards.",
      items: { type: "string" },
    },
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the auto-router plugin for this request. Defaults to true.",
    },
    id: { type: "string", enum: ["auto-router"] },
  },
};

const moderationPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string", enum: ["moderation"] },
  },
};

const webSearchPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the web-search plugin for this request. Defaults to true.",
    },
    engine: { $ref: "#/components/schemas/WebSearchEngine" },
    exclude_domains: { type: "array", items: { type: "string" } },
    id: { type: "string", enum: ["web"] },
    include_domains: { type: "array", items: { type: "string" } },
    max_results: { type: "integer" },
    max_uses: { type: "integer" },
    search_prompt: { type: "string" },
    user_location: {
      allOf: [
        { $ref: "#/components/schemas/WebSearchUserLocation" },
        {
          description:
            "Approximate user location for location-biased search results.",
          required: ["type"],
        },
      ],
    },
  },
};

const webFetchPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    allowed_domains: { type: "array", items: { type: "string" } },
    blocked_domains: { type: "array", items: { type: "string" } },
    id: { type: "string", enum: ["web-fetch"] },
    max_content_tokens: { type: "integer" },
    max_uses: { type: "integer" },
  },
};

const fileParserPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the file-parser plugin for this request. Defaults to true.",
    },
    id: { type: "string", enum: ["file-parser"] },
    pdf: { $ref: "#/components/schemas/PDFParserOptions" },
  },
};

const responseHealingPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the response-healing plugin for this request. Defaults to true.",
    },
    id: { type: "string", enum: ["response-healing"] },
  },
};

const contextCompressionPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the context-compression plugin for this request. Defaults to true.",
    },
    engine: { $ref: "#/components/schemas/ContextCompressionEngine" },
    id: { type: "string", enum: ["context-compression"] },
  },
};

const paretoRouterPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the pareto-router plugin for this request. Defaults to true.",
    },
    id: { type: "string", enum: ["pareto-router"] },
    min_coding_score: {
      type: "number",
      format: "double",
      minimum: 0,
      maximum: 1,
    },
    price_source: {
      type: "string",
      enum: ["prompt", "weighted_avg"],
      "x-speakeasy-unknown-values": "allow",
      description:
        'Price source for the Pareto frontier cost axis. "prompt" uses catalog list price, while "weighted_avg" uses traffic-weighted effective input price when available.',
    },
  },
};

const fusionPluginSchema = {
  type: "object",
  required: ["id"],
  properties: {
    analysis_models: {
      type: "array",
      minItems: 1,
      maxItems: 8,
      items: { type: "string" },
    },
    enabled: {
      type: "boolean",
      description:
        "Set to false to disable the fusion plugin for this request. Defaults to true.",
    },
    id: { type: "string", enum: ["fusion"] },
    max_tool_calls: {
      type: "integer",
      minimum: 1,
      maximum: 16,
    },
    model: { type: "string" },
    preset: {
      type: "string",
      enum: ["general-budget", "general-fast", "general-high"],
      "x-speakeasy-unknown-values": "allow",
      description:
        "OpenRouter Fusion preset. Runtime currently maps explicit model selections; preset execution remains gated until certified.",
    },
  },
};

const chatToolSchema = {
  anyOf: [
    {
      type: "object",
      required: ["type", "function"],
      properties: {
        type: { type: "string", enum: ["function"] },
        function: {
          type: "object",
          required: ["name"],
          properties: {
            description: { type: "string" },
            name: { type: "string", maxLength: 64 },
            parameters: {
              type: "object",
              additionalProperties: { nullable: true },
            },
            strict: { type: "boolean", nullable: true },
          },
        },
        cache_control: { type: "object", additionalProperties: true },
      },
    },
    {
      type: "object",
      required: ["type"],
      properties: {
        type: {
          type: "string",
          enum: openRouterServerToolTypes,
          "x-speakeasy-unknown-values": "allow",
        },
        parameters: { type: "object", additionalProperties: true },
      },
    },
  ],
};

const chatToolChoiceSchema = {
  anyOf: [
    { type: "string", enum: ["none"] },
    { type: "string", enum: ["auto"] },
    { type: "string", enum: ["required"] },
    { $ref: "#/components/schemas/ChatNamedToolChoice" },
    { $ref: "#/components/schemas/ChatServerToolChoice" },
  ],
  description: "Tool choice configuration",
};

const chatNamedToolChoiceSchema = {
  type: "object",
  required: ["type", "function"],
  description: "Named tool choice for specific function",
  properties: {
    function: {
      type: "object",
      required: ["name"],
      properties: {
        name: {
          type: "string",
          description: "Function name to call",
        },
      },
    },
    type: { type: "string", enum: ["function"] },
  },
};

const chatServerToolChoiceSchema = {
  type: "object",
  required: ["type"],
  description:
    'OpenRouter extension: force a specific server tool by naming it directly in `tool_choice.type` instead of wrapping it in `{ type: "function", function: { name } }`.',
  properties: {
    type: {
      type: "string",
      description:
        "OpenRouter server-tool type to force (e.g. `openrouter:web_search`, `web_search`, `web_search_preview`).",
    },
  },
};

const chatStreamOptionsSchema = {
  type: "object",
  nullable: true,
  description: "Streaming configuration options",
  properties: {
    include_usage: {
      type: "boolean",
      deprecated: true,
      description:
        "Deprecated: This field has no effect. Full usage details are always included.",
      example: true,
    },
  },
};

const deprecatedRouteSchema = {
  type: "string",
  nullable: true,
  enum: ["fallback", "sort", null],
  deprecated: true,
  "x-fern-ignore": true,
  "x-speakeasy-deprecation-message": "Use providers.sort.partition instead.",
  "x-speakeasy-ignore": true,
  "x-speakeasy-unknown-values": "allow",
  description:
    '**DEPRECATED** Use providers.sort.partition instead. Backwards-compatible alias for providers.sort.partition. Accepts legacy values: "fallback" (maps to "model"), "sort" (maps to "none").',
};

const modelNameSchema = {
  type: "string",
  description:
    "Model to use for completion. Accepts concrete ids such as openai/gpt-4.1-mini plus OpenRouter-style latest aliases such as ~openai/gpt-latest, ~anthropic/claude-latest, and vendor/family-latest.",
  example: "~openai/gpt-latest",
};

const chatModelNamesSchema = {
  type: "array",
  description:
    "Models to use for completion. Each item accepts concrete ids or OpenRouter-style latest aliases.",
  example: ["~openai/gpt-latest", "anthropic/claude-latest"],
  items: {
    allOf: [
      { $ref: "#/components/schemas/ModelName" },
      { description: "Available OpenRouter chat completion models" },
    ],
  },
};

const traceConfigSchema = {
  type: "object",
  description:
    "Metadata for observability and tracing. Known keys (trace_id, trace_name, span_name, generation_name, parent_span_id) have special handling. Additional keys are passed through as custom metadata to configured broadcast destinations.",
  properties: {
    generation_name: { type: "string" },
    parent_span_id: { type: "string" },
    span_name: { type: "string" },
    trace_id: { type: "string" },
    trace_name: { type: "string" },
  },
  additionalProperties: { nullable: true },
};

const chatDebugOptionsSchema = {
  type: "object",
  description:
    "Debug options for inspecting request transformations (streaming only)",
  properties: {
    echo_upstream_body: {
      type: "boolean",
      description:
        "If true, includes the transformed upstream request body in a debug chunk at the start of the stream. Only works with streaming mode.",
      example: true,
    },
  },
};

const imageConfigSchema = {
  type: "object",
  description:
    "Provider-specific image configuration options. Keys and values vary by model/provider. See https://openrouter.ai/docs/guides/overview/multimodal/image-generation for more details.",
  additionalProperties: {
    anyOf: [
      { type: "string" },
      { format: "double", type: "number" },
      { items: { nullable: true }, type: "array" },
    ],
  },
};

const providerNameSchema = {
  type: "string",
  // The upstream enum changes as OpenRouter adds providers. We keep the
  // extension that allows unknown values and validate concrete slugs at the
  // routing layer, where account preferences and local provider aliases exist.
  enum: [
    "AkashML",
    "AI21",
    "AionLabs",
    "Alibaba",
    "Ambient",
    "Baidu",
    "Amazon Bedrock",
    "Amazon Nova",
    "Anthropic",
    "Arcee AI",
    "AtlasCloud",
    "Avian",
    "Azure",
    "BaseTen",
    "BytePlus",
    "Black Forest Labs",
    "Cerebras",
    "Chutes",
    "Cirrascale",
    "Clarifai",
    "Cloudflare",
    "Cohere",
    "Crucible",
    "Crusoe",
    "Darkbloom",
    "Decart",
    "DeepInfra",
    "DeepSeek",
    "Deepgram",
    "DekaLLM",
    "DigitalOcean",
    "Featherless",
    "Fireworks",
    "Friendli",
    "GMICloud",
    "Google",
    "Google AI Studio",
    "Groq",
    "HeyGen",
    "Inception",
    "Inceptron",
    "Inferact vLLM",
    "InferenceNet",
    "Ionstream",
    "Infermatic",
    "Io Net",
    "Inflection",
    "Liquid",
    "Mara",
    "Mancer 2",
    "Meta",
    "Minimax",
    "ModelRun",
    "Mistral",
    "Modular",
    "Moonshot AI",
    "Morph",
    "NCompass",
    "Nebius",
    "Nex AGI",
    "NextBit",
    "Novita",
    "Nvidia",
    "OpenAI",
    "OpenInference",
    "Parasail",
    "Poolside",
    "Perceptron",
    "Perplexity",
    "Phala",
    "Quiver",
    "Recraft",
    "Reka",
    "Relace",
    "Sakana AI",
    "SambaNova",
    "Seed",
    "SiliconFlow",
    "Sourceful",
    "StepFun",
    "Stealth",
    "StreamLake",
    "Switchpoint",
    "Tenstorrent",
    "Together",
    "Upstage",
    "Venice",
    "Wafer",
    "WandB",
    "Xiaomi",
    "xAI",
    "Z.AI",
    "FakeProvider",
  ],
  "x-speakeasy-unknown-values": "allow",
  example: "OpenAI",
};

const byokProviderSlugSchema = {
  type: "string",
  // BYOK filtering uses OpenRouter's provider slugs rather than display names.
  // Keep this separate from ProviderName, whose enum is used by routing policy
  // objects and intentionally mirrors the public SDK-facing names.
  enum: [
    "ai21",
    "aion-labs",
    "akashml",
    "alibaba",
    "amazon-bedrock",
    "amazon-nova",
    "ambient",
    "anthropic",
    "arcee-ai",
    "atlas-cloud",
    "avian",
    "azure",
    "baidu",
    "baseten",
    "black-forest-labs",
    "byteplus",
    "cerebras",
    "chutes",
    "cirrascale",
    "clarifai",
    "cloudflare",
    "cohere",
    "crusoe",
    "darkbloom",
    "decart",
    "deepgram",
    "deepinfra",
    "deepseek",
    "dekallm",
    "digitalocean",
    "featherless",
    "fireworks",
    "friendli",
    "gmicloud",
    "google-ai-studio",
    "google-vertex",
    "groq",
    "heygen",
    "inception",
    "inceptron",
    "inferact-vllm",
    "inference-net",
    "infermatic",
    "inflection",
    "io-net",
    "ionstream",
    "liquid",
    "mancer",
    "mara",
    "meta",
    "minimax",
    "mistral",
    "modelrun",
    "modular",
    "moonshotai",
    "morph",
    "ncompass",
    "nebius",
    "nex-agi",
    "nextbit",
    "novita",
    "nvidia",
    "open-inference",
    "openai",
    "parasail",
    "perceptron",
    "perplexity",
    "phala",
    "poolside",
    "quiver",
    "recraft",
    "reka",
    "relace",
    "sakana",
    "sambanova",
    "seed",
    "siliconflow",
    "sourceful",
    "stepfun",
    "streamlake",
    "switchpoint",
    "tenstorrent",
    "together",
    "upstage",
    "venice",
    "wafer",
    "wandb",
    "xai",
    "xiaomi",
    "z-ai",
  ],
  "x-speakeasy-unknown-values": "allow",
};

const bigNumberUnionSchema = {
  type: "string",
  description: "Price per million prompt tokens",
  example: 1000,
};

const percentileLatencyCutoffsSchema = {
  type: "object",
  description:
    "Percentile-based latency cutoffs. All specified cutoffs must be met for an endpoint to be preferred.",
  properties: {
    p50: { type: "number", format: "double", nullable: true },
    p75: { type: "number", format: "double", nullable: true },
    p90: { type: "number", format: "double", nullable: true },
    p99: { type: "number", format: "double", nullable: true },
  },
};

const percentileThroughputCutoffsSchema = {
  type: "object",
  description:
    "Percentile-based throughput cutoffs. All specified cutoffs must be met for an endpoint to be preferred.",
  properties: {
    p50: { type: "number", format: "double", nullable: true },
    p75: { type: "number", format: "double", nullable: true },
    p90: { type: "number", format: "double", nullable: true },
    p99: { type: "number", format: "double", nullable: true },
  },
};

const preferredMaxLatencySchema = {
  anyOf: [
    { type: "number", format: "double" },
    { $ref: "#/components/schemas/PercentileLatencyCutoffs" },
    { nullable: true },
  ],
  description: "Preferred maximum latency (in seconds).",
};

const preferredMinThroughputSchema = {
  anyOf: [
    { type: "number", format: "double" },
    { $ref: "#/components/schemas/PercentileThroughputCutoffs" },
    { nullable: true },
  ],
  description: "Preferred minimum throughput (in tokens per second).",
};

const quantizationSchema = {
  type: "string",
  enum: [
    "int4",
    "int8",
    "fp4",
    "fp6",
    "fp8",
    "fp16",
    "bf16",
    "fp32",
    "unknown",
  ],
  "x-speakeasy-unknown-values": "allow",
};

const providerSortSchema = {
  type: "string",
  enum: ["price", "throughput", "latency", "exacto"],
  "x-speakeasy-unknown-values": "allow",
  description: "The provider sorting strategy (price, throughput, latency)",
};

const providerSortConfigSchema = {
  type: "object",
  description: "The provider sorting strategy (price, throughput, latency)",
  properties: {
    by: {
      type: "string",
      enum: ["price", "throughput", "latency", "exacto", null],
      nullable: true,
      "x-speakeasy-unknown-values": "allow",
    },
    partition: {
      type: "string",
      enum: ["model", "none", null],
      nullable: true,
      "x-speakeasy-unknown-values": "allow",
    },
  },
};

const providerNameOrString = {
  anyOf: [{ $ref: "#/components/schemas/ProviderName" }, { type: "string" }],
};

const providerPreferencesSchema = {
  type: "object",
  nullable: true,
  additionalProperties: false,
  description:
    "When multiple model providers are available, optionally indicate your routing preference.",
  "x-ai-gateway-routing-presets": openApiRoutingPresets,
  properties: {
    allow_fallbacks: {
      type: "boolean",
      nullable: true,
      description:
        "Allow fallback routing. Chat returns 503 platform_attempt_pending_reconciliation if a prior platform-funded attempt has unresolved cost and another platform-funded dispatch would be required. BYOK fallback can continue.",
    },
    data_collection: {
      type: "string",
      enum: ["deny", "allow", null],
      nullable: true,
      "x-speakeasy-unknown-values": "allow",
    },
    enforce_distillable_text: { type: "boolean", nullable: true },
    ignore: { type: "array", nullable: true, items: providerNameOrString },
    max_price: {
      type: "object",
      properties: {
        audio: { allOf: [{ $ref: "#/components/schemas/BigNumberUnion" }] },
        completion: {
          allOf: [{ $ref: "#/components/schemas/BigNumberUnion" }],
        },
        image: { allOf: [{ $ref: "#/components/schemas/BigNumberUnion" }] },
        prompt: { $ref: "#/components/schemas/BigNumberUnion" },
        request: { allOf: [{ $ref: "#/components/schemas/BigNumberUnion" }] },
      },
    },
    only: { type: "array", nullable: true, items: providerNameOrString },
    order: { type: "array", nullable: true, items: providerNameOrString },
    preferred_max_latency: { $ref: "#/components/schemas/PreferredMaxLatency" },
    preferred_min_throughput: {
      $ref: "#/components/schemas/PreferredMinThroughput",
    },
    quantizations: {
      type: "array",
      nullable: true,
      items: { $ref: "#/components/schemas/Quantization" },
    },
    require_parameters: { type: "boolean", nullable: true },
    sort: {
      anyOf: [
        { $ref: "#/components/schemas/ProviderSort" },
        { $ref: "#/components/schemas/ProviderSortConfig" },
        { nullable: true },
      ],
    },
    zdr: { type: "boolean", nullable: true },
  },
};

const chatCompletionRequestSchema = {
  type: "object",
  required: ["messages"],
  properties: {
    model: { $ref: "#/components/schemas/ModelName" },
    models: { $ref: "#/components/schemas/ChatModelNames" },
    messages: {
      type: "array",
      minItems: 1,
      description:
        "OpenAI/OpenRouter-compatible chat messages. The gateway validates role/content/tool-call shape before routing while leaving provider-specific multimodal normalization to certified adapters.",
      items: { $ref: "#/components/schemas/ChatMessages" },
    },
    modalities: {
      type: "array",
      description:
        "OpenRouter-compatible output modality request. The public contract tracks OpenRouter's text/image/audio enum; the gateway currently rejects image/audio at runtime until multimodal output adapters, pricing, and usage ledgers are certified.",
      items: {
        type: "string",
        enum: ["text", "image", "audio"],
        "x-speakeasy-unknown-values": "allow",
      },
    },
    stream: {
      type: "boolean",
      default: false,
      description:
        "OpenRouter-compatible streaming flag. Public contract follows the current boolean shape; runtime still treats null as omitted for legacy clients.",
    },
    stream_options: { $ref: "#/components/schemas/ChatStreamOptions" },
    metadata: {
      type: "object",
      description:
        "Key-value pairs for additional object information (max 16 pairs, 64 char keys, 512 char values)",
      additionalProperties: {
        type: "string",
      },
    },
    trace: { $ref: "#/components/schemas/TraceConfig" },
    session_id: {
      type: "string",
      maxLength: 256,
      description:
        "OpenRouter-compatible session id. Accepted by the gateway and reserved for future conversation analytics; not forwarded upstream.",
    },
    user: {
      type: "string",
      description: "Unique user identifier",
      example: "user-123",
    },
    cache_control: {
      $ref: "#/components/schemas/AnthropicCacheControlDirective",
    },
    debug: { $ref: "#/components/schemas/ChatDebugOptions" },
    image_config: { $ref: "#/components/schemas/ImageConfig" },
    stop_server_tools_when: {
      $ref: "#/components/schemas/StopServerToolsWhen",
    },
    max_tokens: {
      type: "integer",
      nullable: true,
      description:
        "Maximum output tokens (deprecated, use max_completion_tokens). If both limits are omitted or null, the gateway sends a limit of 1024 upstream. If both are provided, they must agree. Some providers enforce a minimum of 16.",
    },
    max_completion_tokens: {
      type: "integer",
      nullable: true,
      description:
        "Maximum output tokens. If both this field and max_tokens are omitted or null, the gateway sends a limit of 1024 upstream. Conflicting limits are rejected before dispatch.",
    },
    n: {
      type: "integer",
      enum: [1],
      description: "Only one completion per request is currently supported.",
    },
    best_of: {
      type: "integer",
      enum: [1],
      description: "Multiple generated candidates are not currently supported.",
    },
    temperature: {
      type: "number",
      nullable: true,
      format: "double",
      description: "Sampling temperature (0-2).",
    },
    min_p: {
      type: "number",
      nullable: true,
      format: "double",
      description:
        "OpenRouter-compatible minimum probability sampling control (0-1). Accepted for validation and require_parameters preflight; stripped from uncertified provider routes.",
    },
    top_p: {
      type: "number",
      nullable: true,
      format: "double",
      description: "Nucleus sampling parameter (0-1).",
    },
    top_a: {
      type: "number",
      nullable: true,
      format: "double",
      description:
        "OpenRouter-compatible alternate sampling control (0-1). Accepted for validation and require_parameters preflight; stripped from uncertified provider routes.",
    },
    top_k: {
      type: "integer",
      nullable: true,
      description:
        "OpenRouter-compatible top-k sampling control. Accepted for validation and require_parameters preflight; stripped from uncertified provider routes.",
    },
    stop: {
      anyOf: [
        { type: "string" },
        { type: "array", maxItems: 4, items: { type: "string" } },
        { nullable: true },
      ],
      description:
        "OpenRouter-compatible stop control. Accepts a string, up to four string stop sequences, or null.",
    },
    frequency_penalty: {
      type: "number",
      nullable: true,
      format: "double",
      description: "Frequency penalty (-2.0 to 2.0).",
    },
    presence_penalty: {
      type: "number",
      nullable: true,
      format: "double",
      description: "Presence penalty (-2.0 to 2.0).",
    },
    repetition_penalty: {
      type: "number",
      nullable: true,
      format: "double",
      description:
        "OpenRouter-compatible repetition penalty (0-2). Accepted for validation and require_parameters preflight; stripped from uncertified provider routes.",
    },
    seed: { type: "integer", nullable: true },
    service_tier: {
      type: ["string", "null"],
      enum: ["auto", "default", "flex", "priority", "scale", null],
      "x-speakeasy-unknown-values": "allow",
      description:
        "OpenRouter/OpenAI-compatible service tier hint. Common values are documented, but unknown string values are accepted to track OpenRouter's forward-compatible contract.",
    },
    logit_bias: {
      type: "object",
      nullable: true,
      additionalProperties: { type: "number", format: "double" },
      description: "Token logit bias adjustments.",
    },
    logprobs: { type: ["boolean", "null"] },
    top_logprobs: {
      type: "integer",
      nullable: true,
      description: "Number of top log probabilities to return (0-20).",
    },
    parallel_tool_calls: { type: ["boolean", "null"] },
    reasoning: {
      type: "object",
      description:
        "OpenRouter-compatible reasoning controls. Recognized for validation and require_parameters preflight; stripped until a model/provider route is certified to pass it through.",
      properties: {
        effort: {
          type: ["string", "null"],
          enum: [
            "xhigh",
            "high",
            "max",
            "medium",
            "low",
            "minimal",
            "none",
            null,
          ],
          nullable: true,
          "x-speakeasy-unknown-values": "allow",
        },
        summary: {
          type: ["string", "null"],
          enum: ["auto", "concise", "detailed", null],
          nullable: true,
          "x-speakeasy-unknown-values": "allow",
        },
      },
      additionalProperties: true,
    },
    reasoning_effort: {
      type: ["string", "null"],
      enum: ["xhigh", "high", "max", "medium", "low", "minimal", "none", null],
      nullable: true,
      "x-speakeasy-unknown-values": "allow",
      description:
        "OpenRouter-compatible top-level reasoning effort alias. Runtime validates it as a string hint and treats it like reasoning.effort for compatibility.",
    },
    plugins: {
      type: "array",
      description:
        "OpenRouter-compatible plugin list. Empty arrays are accepted as no-op; non-empty plugins fail fast until gateway-side plugin execution is implemented.",
      items: openRouterPluginItemSchema,
    },
    tools: {
      type: "array",
      items: chatToolSchema,
      description:
        "OpenAI-compatible function tools plus OpenRouter server-tool request shapes. openrouter:datetime executes once as trusted UTC context before provider dispatch and supports streaming. Other server-tool types such as openrouter:web_search and web_search_preview fail fast until their execution services are implemented.",
    },
    tool_choice: { $ref: "#/components/schemas/ChatToolChoice" },
    response_format: responseFormatSchema,
    route: { $ref: "#/components/schemas/DeprecatedRoute" },
    provider: { $ref: "#/components/schemas/ProviderPreferences" },
  },
  additionalProperties: true,
};

const routerPolicyMetadataSchema = {
  type: "object",
  description:
    "Safe routing-policy snapshot returned inside experimental OpenRouter metadata. It contains provider policy controls only; prompts, API keys, attribution headers, and arbitrary provider extensions are never copied here.",
  required: [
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
  ],
  properties: {
    allow_fallbacks: { type: ["boolean", "null"] },
    data_collection: { type: ["string", "null"] },
    ignore: { type: "array", items: { type: "string" } },
    max_price: {
      type: ["object", "null"],
      additionalProperties: { type: ["string", "number"] },
    },
    only: { type: "array", items: { type: "string" } },
    order: { type: "array", items: { type: "string" } },
    quantizations: { type: "array", items: { type: "string" } },
    require_parameters: { type: "boolean" },
    sort: { type: ["string", "null"] },
    zdr: { type: "boolean" },
  },
  additionalProperties: true,
};

const routerMetadataEndpointSchema = {
  type: "object",
  required: ["model", "provider", "route_index", "selected"],
  properties: {
    latency_ms: { type: ["integer", "null"] },
    model: { type: "string" },
    provider: { type: "string" },
    route_index: { type: "integer" },
    selected: { type: "boolean" },
    throughput_tokens_per_second: { type: ["number", "null"] },
    uptime_last_30m: { type: ["number", "null"] },
  },
  additionalProperties: true,
};

const routerMetadataAttemptSchema = {
  type: "object",
  required: ["model", "provider", "reason", "status"],
  properties: {
    model: { type: "string" },
    provider: { type: "string" },
    reason: {
      type: "string",
      enum: ["selected", "rate_limited", "upstream_error", "terminal_error"],
    },
    status: { type: "integer" },
  },
  additionalProperties: true,
};

const routerMetadataFilteredRouteSchema = {
  type: "object",
  required: ["model", "provider", "reasons"],
  properties: {
    model: { type: "string" },
    provider: { type: "string" },
    reasons: {
      type: "array",
      items: { type: "string" },
    },
  },
  additionalProperties: true,
};

const openRouterMetadataSchema = {
  type: "object",
  description:
    "Router metadata returned only when X-OpenRouter-Metadata is set to enabled. Includes route policy, candidate route trace, fallback attempt statuses, selected provider, route count, and recent latency/throughput/uptime hints when available.",
  required: [
    "attempt",
    "attempts",
    "endpoints",
    "filtered_routes",
    "generation_id",
    "is_byok",
    "requested",
    "routing_policy",
    "strategy",
    "summary",
  ],
  properties: {
    attempt: { type: "integer" },
    attempts: { type: "array", items: routerMetadataAttemptSchema },
    byok_credential_id: { type: ["string", "null"] },
    endpoints: {
      type: "object",
      required: ["available", "total"],
      properties: {
        available: { type: "array", items: routerMetadataEndpointSchema },
        total: { type: "integer" },
      },
      additionalProperties: true,
    },
    filtered_routes: {
      type: "array",
      items: routerMetadataFilteredRouteSchema,
    },
    generation_id: { type: "string" },
    is_byok: { type: "boolean" },
    region: { type: "null" },
    requested: { type: "string" },
    routing_policy: routerPolicyMetadataSchema,
    strategy: { type: "string", enum: ["auto", "direct", "fallback"] },
    summary: { type: "string" },
    transforms: { type: "array", items: { type: "string" } },
  },
  additionalProperties: true,
};

const routingSimulationRequestSchema = {
  type: "object",
  required: ["model"],
  properties: {
    model: {
      type: "string",
      description:
        "Gateway model id to simulate, for example openai/gpt-4.1-mini.",
    },
    provider: { $ref: "#/components/schemas/ProviderPreferences" },
    response_format: responseFormatSchema,
    stream: {
      type: "boolean",
      description:
        "Optional route constraint matching chat completions stream support.",
    },
    tools: {
      type: "array",
      description:
        "Optional tool definitions used only to evaluate route capability support.",
      items: { type: "object", additionalProperties: true },
    },
  },
  additionalProperties: true,
};

const routingSimulationPricingExceededSchema = {
  type: "object",
  required: ["actual", "dimension", "max"],
  properties: {
    actual: { type: ["number", "null"] },
    dimension: {
      type: "string",
      enum: ["audio", "completion", "image", "pricing", "prompt", "request"],
    },
    max: { type: ["number", "null"] },
  },
  additionalProperties: false,
};

const routingSimulationPricingSchema = {
  type: "object",
  required: [
    "audio_usd",
    "exceeded",
    "image_usd",
    "input_per_million_usd",
    "max_price_exceeded",
    "output_per_million_usd",
    "pricing_available",
    "request_usd",
  ],
  properties: {
    audio_usd: { type: "null" },
    exceeded: {
      type: "array",
      items: routingSimulationPricingExceededSchema,
    },
    image_usd: { type: "null" },
    input_per_million_usd: { type: ["number", "null"] },
    max_price_exceeded: { type: "boolean" },
    output_per_million_usd: { type: ["number", "null"] },
    pricing_available: { type: "boolean" },
    request_usd: { type: "null" },
  },
  additionalProperties: false,
};

const routingSimulationSignalSchema = {
  type: "object",
  required: [
    "latency_ms",
    "source",
    "throughput_tokens_per_second",
    "uptime_last_30m",
  ],
  properties: {
    latency_ms: { type: ["integer", "null"] },
    source: { type: "string", enum: ["live", "none"] },
    throughput_tokens_per_second: { type: ["number", "null"] },
    uptime_last_30m: { type: ["number", "null"] },
  },
  additionalProperties: false,
};

const routingSimulationRouteSchema = {
  type: "object",
  required: [
    "index",
    "latency_ms",
    "pricing",
    "provider",
    "routing_signals",
    "selected",
    "throughput_tokens_per_second",
    "upstream_model",
    "uptime_last_30m",
  ],
  properties: {
    index: { type: "integer" },
    latency_ms: { type: ["integer", "null"] },
    pricing: routingSimulationPricingSchema,
    provider: { $ref: "#/components/schemas/ProviderName" },
    routing_signals: routingSimulationSignalSchema,
    selected: { type: "boolean" },
    throughput_tokens_per_second: { type: ["number", "null"] },
    upstream_model: { type: "string" },
    uptime_last_30m: { type: ["number", "null"] },
  },
  additionalProperties: false,
};

const routingSimulationFilteredRouteSchema = {
  type: "object",
  required: [
    "pricing",
    "provider",
    "reasons",
    "routing_signals",
    "suggested_actions",
    "upstream_model",
  ],
  properties: {
    pricing: routingSimulationPricingSchema,
    provider: { $ref: "#/components/schemas/ProviderName" },
    reasons: {
      type: "array",
      items: { type: "string" },
    },
    routing_signals: routingSimulationSignalSchema,
    suggested_actions: {
      type: "array",
      description:
        "Reason-specific recovery actions derived from the rejected route's policy conflicts.",
      items: { type: "string" },
    },
    upstream_model: { type: "string" },
  },
  additionalProperties: false,
};

const routingSimulationSupportPricingSummarySchema = {
  type: "object",
  required: [
    "exceeded_summary",
    "input",
    "max_price_exceeded",
    "output",
    "pricing_available",
  ],
  properties: {
    exceeded_summary: { type: ["string", "null"] },
    input: { type: "string" },
    max_price_exceeded: { type: "boolean" },
    output: { type: "string" },
    pricing_available: { type: "boolean" },
  },
  additionalProperties: false,
};

const routingSimulationSupportSignalSummarySchema = {
  type: "object",
  required: ["latency", "source", "summary", "throughput", "uptime"],
  properties: {
    latency: { type: ["string", "null"] },
    source: { type: "string", enum: ["live", "none"] },
    summary: { type: "string" },
    throughput: { type: ["string", "null"] },
    uptime: { type: ["string", "null"] },
  },
  additionalProperties: false,
};

const routingSimulationSupportCandidateSchema = {
  type: "object",
  required: [
    "health",
    "index",
    "pricing",
    "provider",
    "routing_signals",
    "selected",
    "upstream_model",
  ],
  properties: {
    health: { type: "string" },
    index: { type: "integer" },
    pricing: routingSimulationSupportPricingSummarySchema,
    provider: { $ref: "#/components/schemas/ProviderName" },
    routing_signals: routingSimulationSupportSignalSummarySchema,
    selected: { type: "boolean" },
    upstream_model: { type: "string" },
  },
  additionalProperties: false,
};

const routingSimulationSupportFilteredRouteSchema = {
  type: "object",
  required: [
    "pricing",
    "provider",
    "reason_labels",
    "reasons",
    "routing_signals",
    "suggested_actions",
    "upstream_model",
  ],
  properties: {
    pricing: routingSimulationSupportPricingSummarySchema,
    provider: { $ref: "#/components/schemas/ProviderName" },
    reason_labels: { type: "array", items: { type: "string" } },
    reasons: { type: "array", items: { type: "string" } },
    routing_signals: routingSimulationSupportSignalSummarySchema,
    suggested_actions: { type: "array", items: { type: "string" } },
    upstream_model: { type: "string" },
  },
  additionalProperties: false,
};

const routingSimulationSupportSelectedRouteSchema = {
  type: "object",
  required: [
    "health",
    "pricing",
    "provider",
    "routing_signals",
    "upstream_model",
  ],
  properties: {
    health: { type: "string" },
    pricing: routingSimulationSupportPricingSummarySchema,
    provider: { $ref: "#/components/schemas/ProviderName" },
    routing_signals: routingSimulationSupportSignalSummarySchema,
    upstream_model: { type: "string" },
  },
  additionalProperties: false,
};

const routingSimulationSupportCapFailureSchema = {
  type: "object",
  required: ["provider", "summary", "upstream_model"],
  properties: {
    provider: { $ref: "#/components/schemas/ProviderName" },
    summary: { type: ["string", "null"] },
    upstream_model: { type: "string" },
  },
  additionalProperties: false,
};

const routingSimulationSupportDiagnosticSchema = {
  type: "object",
  required: [
    "candidate_routes",
    "cap_failures",
    "filtered_routes",
    "markdown",
    "next_actions",
    "selected_route",
  ],
  properties: {
    candidate_routes: {
      type: "array",
      items: routingSimulationSupportCandidateSchema,
    },
    cap_failures: {
      type: "array",
      items: routingSimulationSupportCapFailureSchema,
    },
    filtered_routes: {
      type: "array",
      items: routingSimulationSupportFilteredRouteSchema,
    },
    markdown: {
      type: "string",
      description:
        "Copyable support handoff that summarizes selected route, pricing, telemetry, filtered candidates, next actions, and raw routing policy.",
    },
    next_actions: { type: "array", items: { type: "string" } },
    selected_route: {
      oneOf: [routingSimulationSupportSelectedRouteSchema, { type: "null" }],
    },
  },
  additionalProperties: false,
};

const routeFilterReasonSchema = {
  type: "object",
  required: ["action", "code", "example", "label"],
  properties: {
    action: { type: "string" },
    code: {
      type: "string",
      enum: routeFilterReasonCatalog.map((reason) => reason.code),
    },
    example: {
      type: "string",
      description:
        "Safe example of a request-policy conflict that can produce this reason.",
    },
    label: { type: "string" },
  },
  additionalProperties: false,
};

const routeFilterReasonListResponseSchema = {
  type: "object",
  required: ["data", "object", "response_headers"],
  properties: {
    data: {
      type: "array",
      items: routeFilterReasonSchema,
    },
    object: { type: "string", enum: ["list"] },
    response_headers: {
      type: "array",
      items: {
        type: "object",
        required: ["description", "name"],
        properties: {
          description: { type: "string" },
          name: {
            type: "string",
            enum: routeDiagnosticHeaders.map((header) => header.name),
          },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

const routingSimulationResponseSchema = {
  type: "object",
  required: [
    "filtered_routes",
    "model",
    "object",
    "route_count",
    "routes",
    "routing_policy",
    "selected",
    "strategy",
    "summary",
    "support_diagnostic",
  ],
  properties: {
    filtered_routes: {
      type: "array",
      items: routingSimulationFilteredRouteSchema,
    },
    model: { type: "string" },
    object: { type: "string", enum: ["router.simulation"] },
    route_count: { type: "integer" },
    routes: {
      type: "array",
      items: routingSimulationRouteSchema,
    },
    routing_policy: routerPolicyMetadataSchema,
    selected: {
      oneOf: [
        {
          type: "object",
          required: ["provider", "upstreamModel"],
          properties: {
            provider: { $ref: "#/components/schemas/ProviderName" },
            upstreamModel: { type: "string" },
          },
          additionalProperties: false,
        },
        { type: "null" },
      ],
    },
    strategy: { type: "string", enum: ["direct", "fallback"] },
    summary: { type: "string" },
    support_diagnostic: routingSimulationSupportDiagnosticSchema,
  },
  additionalProperties: true,
};

const chatCompletionResponseSchema = {
  type: "object",
  required: [
    "id",
    "object",
    "created",
    "model",
    "choices",
    "system_fingerprint",
  ],
  properties: {
    id: {
      type: "string",
      description:
        "Gateway generation id. Use this id with /api/v1/generation or /v1/generation for post-call metadata.",
    },
    openrouter_metadata: {
      ...openRouterMetadataSchema,
      nullable: true,
    },
    object: { type: "string" },
    created: { type: "integer" },
    model: { type: "string" },
    service_tier: { type: ["string", "null"] },
    system_fingerprint: { type: ["string", "null"] },
    choices: {
      type: "array",
      items: {
        type: "object",
        required: ["finish_reason", "index", "message"],
        properties: {
          finish_reason: { type: ["string", "null"] },
          index: { type: "integer" },
          message: {
            type: "object",
            required: ["content", "role"],
            properties: {
              content: { type: ["string", "null"] },
              role: { type: "string", enum: ["assistant"] },
            },
            additionalProperties: true,
          },
        },
        additionalProperties: true,
      },
    },
    usage: {
      type: "object",
      required: ["completion_tokens", "prompt_tokens", "total_tokens"],
      properties: {
        prompt_tokens: { type: "integer" },
        completion_tokens: { type: "integer" },
        total_tokens: { type: "integer" },
        cost: {
          type: "number",
          description:
            "Gateway request cost in USD credits for successful non-streaming responses.",
        },
        cost_micro_usd: {
          type: ["integer", "null"],
          description:
            "Integer micro-USD representation of gateway request cost.",
        },
        cost_details: {
          type: "object",
          nullable: true,
          required: [
            "upstream_inference_prompt_cost",
            "upstream_inference_completions_cost",
          ],
          properties: {
            upstream_inference_cost: {
              type: ["number", "null"],
              format: "double",
            },
            upstream_inference_prompt_cost: {
              type: "number",
              format: "double",
            },
            upstream_inference_completions_cost: {
              type: "number",
              format: "double",
            },
            gateway_cost: {
              type: "number",
              format: "double",
              description:
                "Gateway-calculated credit cost for this request in USD.",
            },
            gateway_cost_micro_usd: {
              type: "integer",
              description: "Integer micro-USD representation of gateway_cost.",
            },
          },
          additionalProperties: true,
        },
        is_byok: {
          type: "boolean",
          description:
            "Whether this request used a bring-your-own-key provider credential.",
        },
        prompt_tokens_details: {
          type: "object",
          nullable: true,
          properties: {
            audio_tokens: { type: "integer" },
            cached_tokens: { type: "integer" },
            cache_write_tokens: { type: "integer" },
            video_tokens: { type: "integer" },
          },
          additionalProperties: true,
        },
        completion_tokens_details: {
          type: "object",
          nullable: true,
          properties: {
            accepted_prediction_tokens: { type: "integer" },
            audio_tokens: { type: "integer" },
            reasoning_tokens: { type: "integer" },
            rejected_prediction_tokens: { type: "integer" },
          },
          additionalProperties: true,
        },
        server_tool_use_details: {
          type: "object",
          nullable: true,
          description:
            "OpenRouter server-tool usage details such as web search calls. Present when an upstream-compatible route reports server tool usage.",
          additionalProperties: true,
        },
      },
    },
  },
  additionalProperties: true,
};

const textCompletionResponseSchema = {
  type: "object",
  required: ["id", "object", "created", "model", "choices"],
  properties: {
    id: { type: "string" },
    object: { type: "string", enum: ["text_completion"] },
    created: { type: "integer" },
    model: { type: "string" },
    choices: {
      type: "array",
      items: {
        type: "object",
        required: ["finish_reason", "index", "logprobs", "text"],
        properties: {
          finish_reason: { type: ["string", "null"] },
          index: { type: "integer" },
          logprobs: { type: ["object", "null"], additionalProperties: true },
          text: { type: "string" },
        },
        additionalProperties: true,
      },
    },
    usage: chatCompletionResponseSchema.properties.usage,
  },
  additionalProperties: true,
};

const listResponseSchema = {
  type: "object",
  required: ["object", "data"],
  properties: {
    object: { type: "string", enum: ["list"] },
    data: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
  },
  additionalProperties: true,
};

const messagesRequestSchema = {
  type: "object",
  required: ["model", "messages", "max_tokens"],
  properties: {
    cache_control: { type: "object", additionalProperties: true },
    context_management: { type: "object", additionalProperties: true },
    max_tokens: { type: "integer", minimum: 1 },
    messages: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["role", "content"],
        properties: {
          content: {
            oneOf: [
              { type: "string" },
              {
                type: "array",
                items: { type: "object", additionalProperties: true },
              },
              { type: "null" },
            ],
          },
          role: { type: "string", enum: ["user", "assistant"] },
        },
        additionalProperties: true,
      },
    },
    metadata: { type: "object", additionalProperties: true },
    model: { type: "string" },
    models: { type: "array", items: { type: "string" } },
    fallbacks: {
      type: "array",
      items: { type: "object", additionalProperties: true },
      description:
        "OpenRouter Messages fallback route hints. Accepted in the OpenAPI surface for parity; chat conversion currently routes through model/models.",
    },
    output_config: { type: "object", additionalProperties: true },
    plugins: {
      type: "array",
      items: openRouterPluginItemSchema,
    },
    provider: { type: "object", additionalProperties: true },
    route: { type: "string" },
    service_tier: { type: "string" },
    session_id: { type: "string", maxLength: 256 },
    speed: { type: "string" },
    stop_sequences: { type: "array", items: { type: "string" } },
    stop_server_tools_when: stopServerToolsWhenSchema,
    stream: { type: "boolean" },
    system: {
      oneOf: [
        { type: "string" },
        {
          type: "array",
          items: { type: "object", additionalProperties: true },
        },
      ],
    },
    temperature: { type: "number" },
    thinking: { type: "object", additionalProperties: true },
    tool_choice: chatToolChoiceSchema,
    tools: { type: "array", items: chatToolSchema },
    top_k: { type: "integer" },
    top_p: { type: "number" },
    trace: { type: "object", additionalProperties: true },
    user: { type: "string", maxLength: 256 },
  },
  additionalProperties: true,
};

const messagesResultSchema = {
  type: "object",
  properties: {
    content: {
      type: "array",
      items: {
        type: "object",
        required: ["type"],
        properties: {
          text: { type: "string" },
          type: { type: "string" },
        },
        additionalProperties: true,
      },
    },
    id: { type: "string" },
    model: { type: ["string", "null"] },
    openrouter_metadata: { type: "object", additionalProperties: true },
    provider: { type: "string" },
    role: { type: "string", enum: ["assistant"] },
    stop_reason: { type: ["string", "null"] },
    stop_sequence: { type: ["string", "null"] },
    type: { type: "string", enum: ["message"] },
    usage: {
      type: "object",
      properties: {
        cost: { type: ["number", "null"] },
        input_tokens: { type: "integer" },
        is_byok: { type: "boolean" },
        output_tokens: { type: "integer" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const embeddingsRequestSchema = {
  type: "object",
  required: ["model", "input"],
  properties: {
    model: { type: "string" },
    input: {
      oneOf: [
        { type: "string" },
        { type: "array", minItems: 1, items: { type: "string" } },
      ],
    },
    dimensions: { type: "integer", minimum: 1 },
    encoding_format: { type: "string", enum: ["float", "base64"] },
    input_type: {
      description:
        "The type of input, for example search_query or search_document.",
      type: "string",
    },
    provider: {
      allOf: [
        { $ref: "#/components/schemas/ProviderPreferences" },
        { description: "Provider routing preferences for the request." },
      ],
    },
    user: { type: "string" },
  },
  additionalProperties: true,
};

const embeddingsResponseSchema = {
  type: "object",
  required: ["object", "data", "model"],
  properties: {
    id: { type: "string" },
    object: { type: "string" },
    data: {
      type: "array",
      items: {
        type: "object",
        required: ["object", "embedding"],
        properties: {
          object: { type: "string" },
          embedding: {
            oneOf: [
              { type: "array", items: { type: "number" } },
              { type: "string" },
            ],
          },
          index: { type: "integer" },
        },
        additionalProperties: true,
      },
    },
    model: { type: "string" },
    usage: {
      type: "object",
      properties: {
        prompt_tokens: { type: "integer" },
        total_tokens: { type: "integer" },
        cost: { type: "number" },
        cost_micro_usd: { type: "integer" },
        cost_details: {
          type: "object",
          properties: {
            gateway_cost_micro_usd: { type: "integer" },
            estimated_upstream_cost_micro_usd: {
              type: ["integer", "null"],
              description:
                "Null when BYOK upstream usage is missing or incomplete; gateway cost remains zero.",
            },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const responsesRequestSchema = {
  type: "object",
  properties: {
    background: {
      type: ["boolean", "null"],
      enum: [false, null],
      description:
        "Only synchronous execution is supported; background jobs cannot be authorized by this request's token budget.",
    },
    conversation: {
      type: "null",
      description:
        "Remote conversations are unsupported. Supply the complete input in each stateless request.",
    },
    cache_control: { type: "object", additionalProperties: true },
    debug: { $ref: "#/components/schemas/ChatDebugOptions" },
    frequency_penalty: { type: "number" },
    image_config: imageConfigSchema,
    include: { type: "array", items: { type: "string" } },
    input: {
      oneOf: [
        { type: "string" },
        {
          type: "array",
          items: {
            oneOf: [
              {
                type: "object",
                required: ["role", "content"],
                properties: {
                  type: { type: "string", enum: ["message"] },
                  role: {
                    type: "string",
                    enum: ["user", "assistant", "system", "developer"],
                  },
                  content: {
                    oneOf: [
                      { type: "string" },
                      {
                        type: "array",
                        minItems: 1,
                        items: {
                          oneOf: [
                            {
                              type: "object",
                              required: ["type", "text"],
                              properties: {
                                type: {
                                  type: "string",
                                  enum: ["input_text", "output_text"],
                                },
                                text: { type: "string" },
                              },
                              additionalProperties: false,
                            },
                            {
                              type: "object",
                              required: ["type", "image_url"],
                              properties: {
                                type: {
                                  type: "string",
                                  enum: ["input_image"],
                                },
                                image_url: {
                                  type: "string",
                                  description:
                                    "HTTPS URL (maximum 8192 characters) or base64 data URL for PNG, JPEG, WEBP, or GIF content (maximum decoded size 20 MiB).",
                                },
                                detail: {
                                  type: "string",
                                  enum: ["auto", "low", "high"],
                                },
                              },
                              additionalProperties: false,
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                additionalProperties: false,
              },
              {
                type: "object",
                required: ["type", "call_id", "name", "arguments"],
                properties: {
                  type: { type: "string", enum: ["function_call"] },
                  call_id: { type: "string" },
                  name: { type: "string" },
                  arguments: { type: "string" },
                  status: {
                    type: "string",
                    enum: ["in_progress", "completed", "incomplete"],
                  },
                },
                additionalProperties: false,
              },
              {
                type: "object",
                required: ["type", "call_id", "output"],
                properties: {
                  type: { type: "string", enum: ["function_call_output"] },
                  call_id: { type: "string" },
                  output: {
                    oneOf: [
                      { type: "string" },
                      {
                        type: "array",
                        items: {
                          type: "object",
                          required: ["type", "text"],
                          properties: {
                            type: { type: "string", enum: ["input_text"] },
                            text: { type: "string" },
                          },
                          additionalProperties: false,
                        },
                      },
                    ],
                  },
                  status: {
                    type: "string",
                    enum: ["in_progress", "completed", "incomplete"],
                  },
                },
                additionalProperties: false,
              },
            ],
          },
        },
        { type: "object", additionalProperties: true },
      ],
    },
    instructions: { type: ["string", "null"] },
    max_tool_calls: { type: "integer", minimum: 1 },
    max_output_tokens: { type: "integer", minimum: 1 },
    metadata: { type: "object", additionalProperties: true },
    modalities: {
      type: "array",
      items: { type: "string", enum: ["text", "image", "audio"] },
    },
    model: { type: "string" },
    models: { type: "array", items: { type: "string" } },
    parallel_tool_calls: { type: "boolean" },
    plugins: {
      type: "array",
      items: openRouterPluginItemSchema,
    },
    presence_penalty: { type: "number" },
    previous_response_id: {
      type: "null",
      description:
        "Remote response history is unsupported. Supply the complete input in each stateless request.",
    },
    prompt: {
      type: "null",
      description:
        "Remote prompt templates are unsupported. Expand the template into input and instructions before sending the request.",
    },
    prompt_cache_key: {
      type: "string",
      maxLength: 256,
      description:
        "OpenRouter-compatible prompt cache partition key. The gateway validates the shape and only forwards cache controls on certified provider routes.",
    },
    prompt_cache_options: {
      $ref: "#/components/schemas/PromptCacheOptions",
    },
    provider: { $ref: "#/components/schemas/ProviderPreferences" },
    reasoning: { type: "object", additionalProperties: true },
    route: deprecatedRouteSchema,
    safety_identifier: { type: "string" },
    service_tier: { type: "string" },
    session_id: { type: "string", maxLength: 256 },
    stop_server_tools_when: stopServerToolsWhenSchema,
    store: {
      type: "boolean",
      enum: [false],
      default: false,
      description:
        "Upstream response storage is disabled. This endpoint supports stateless requests only.",
    },
    stream: {
      type: "boolean",
      description:
        "Streams native Responses API server-sent events when true. Reliable terminal usage is settled; cancelled, interrupted, or usage-less streams remain pending for reconciliation.",
    },
    temperature: { type: "number" },
    text: { type: "object", additionalProperties: true },
    tool_choice: {
      oneOf: [
        { type: "string", enum: ["none", "auto", "required"] },
        {
          type: "object",
          required: ["type", "name"],
          properties: {
            type: { type: "string", enum: ["function"] },
            name: { type: "string" },
          },
          additionalProperties: false,
        },
      ],
      description:
        "Responses function-tool choice. Named choices use `{ type: 'function', name }`.",
    },
    tools: {
      type: "array",
      items: {
        type: "object",
        required: ["type", "name"],
        properties: {
          type: { type: "string", enum: ["function"] },
          name: { type: "string", maxLength: 64 },
          description: { type: "string" },
          parameters: { type: "object", additionalProperties: true },
          strict: { type: "boolean" },
        },
        additionalProperties: false,
      },
      description:
        "Client-executed function tools. The non-streaming compatibility path does not execute tools on the server.",
    },
    top_k: { type: "integer" },
    top_logprobs: { type: "integer" },
    top_p: { type: "number" },
    trace: traceConfigSchema,
    truncation: { type: ["string", "null"] },
    user: { type: "string" },
  },
  additionalProperties: true,
};

const promptCacheOptionsSchema = {
  type: ["object", "null"],
  required: ["mode"],
  description:
    'Request-level prompt-cache controls. `mode: "explicit"` disables managed breakpoints so only blocks marked with `prompt_cache_breakpoint` are cached.',
  properties: {
    mode: { type: "string", enum: ["explicit"] },
    ttl: { type: ["string", "null"] },
  },
};

const responsesResponseSchema = {
  type: "object",
  required: [
    "id",
    "object",
    "created_at",
    "model",
    "output",
    "output_text",
    "status",
  ],
  properties: {
    id: { type: "string" },
    object: { type: "string" },
    created_at: { type: "number" },
    model: { type: ["string", "null"] },
    upstream_model: { type: "string" },
    gateway_generation_id: { type: "string" },
    gateway_accounting_status: {
      type: "string",
      enum: ["pending_reconciliation"],
    },
    output: {
      type: "array",
      items: {
        oneOf: [
          {
            type: "object",
            required: ["type", "role", "status", "content"],
            properties: {
              id: { type: "string" },
              type: { type: "string", enum: ["message"] },
              role: { type: "string", enum: ["assistant"] },
              status: { type: "string", enum: ["completed", "incomplete"] },
              content: {
                type: "array",
                items: { type: "object", additionalProperties: true },
              },
            },
            additionalProperties: true,
          },
          {
            type: "object",
            required: ["type", "call_id", "name", "arguments", "status"],
            properties: {
              id: { type: "string" },
              type: { type: "string", enum: ["function_call"] },
              call_id: { type: "string" },
              name: { type: "string" },
              arguments: { type: "string" },
              status: { type: "string", enum: ["completed", "incomplete"] },
            },
            additionalProperties: true,
          },
        ],
      },
    },
    output_text: { type: "string" },
    status: { type: "string" },
    usage: {
      type: "object",
      properties: {
        input_tokens: { type: "integer" },
        output_tokens: { type: "integer" },
        total_tokens: { type: "integer" },
        cost: { type: "number" },
        cost_micro_usd: { type: "integer" },
        cost_details: { type: "object", additionalProperties: true },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const openRouterModelListResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        required: [
          "id",
          "canonical_slug",
          "name",
          "created",
          "pricing",
          "context_length",
          "architecture",
          "top_provider",
          "per_request_limits",
          "supported_parameters",
          "default_parameters",
          "supported_voices",
          "links",
        ],
        properties: {
          id: { type: "string" },
          canonical_slug: { type: "string" },
          name: { type: "string" },
          created: { type: "integer" },
          description: { type: "string" },
          context_length: { type: ["integer", "null"] },
          knowledge_cutoff: { type: ["string", "null"] },
          expiration_date: { type: ["string", "null"] },
          hugging_face_id: { type: ["string", "null"] },
          default_parameters: openRouterDefaultParametersSchema(),
          supported_voices: {
            type: ["array", "null"],
            items: { type: "string" },
          },
          supported_parameters: { type: "array", items: { type: "string" } },
          architecture: {
            type: "object",
            required: ["input_modalities", "output_modalities", "modality"],
            additionalProperties: true,
          },
          top_provider: openRouterTopProviderSchema(),
          per_request_limits: openRouterPerRequestLimitsSchema(),
          pricing: openRouterPricingSchema(),
          links: { type: "object", additionalProperties: true },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
};

const openAIModelListResponseSchema = {
  ...openRouterModelListResponseSchema,
  required: ["object", "data"],
  properties: {
    object: { type: "string", enum: ["list"] },
    data: openRouterModelListResponseSchema.properties.data,
  },
};

const openRouterModelDetailResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: openRouterModelListResponseSchema.properties.data.items,
  },
  additionalProperties: true,
};

const benchmarkListResponseSchema = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: {
      type: "array",
      items: {
        oneOf: [
          {
            type: "object",
            required: [
              "source",
              "model_permaslug",
              "display_name",
              "intelligence_index",
              "coding_index",
              "agentic_index",
              "pricing",
            ],
            properties: {
              agentic_index: { type: "number" },
              coding_index: { type: "number" },
              display_name: { type: "string" },
              intelligence_index: { type: "number" },
              model_permaslug: { type: "string" },
              pricing: benchmarkPricingSchema(),
              source: { type: "string", enum: ["artificial-analysis"] },
            },
            additionalProperties: true,
          },
          {
            type: "object",
            required: [
              "source",
              "model_permaslug",
              "display_name",
              "arena",
              "category",
              "elo",
              "win_rate",
              "avg_generation_time_ms",
              "tournament_stats",
              "pricing",
            ],
            properties: {
              arena: { type: "string", enum: ["models", "builders", "agents"] },
              avg_generation_time_ms: { type: "number" },
              category: { type: "string" },
              display_name: { type: "string" },
              elo: { type: "number" },
              model_permaslug: { type: "string" },
              pricing: benchmarkPricingSchema(),
              source: { type: "string", enum: ["design-arena"] },
              tournament_stats: {
                type: "object",
                additionalProperties: true,
              },
              win_rate: { type: "number" },
            },
            additionalProperties: true,
          },
        ],
      },
    },
    meta: {
      type: "object",
      required: [
        "as_of",
        "version",
        "source",
        "source_url",
        "citation",
        "model_count",
        "task_type",
      ],
      properties: {
        as_of: { type: "string" },
        citation: { type: "string" },
        model_count: { type: "integer" },
        source: {
          type: "string",
          enum: ["artificial-analysis", "design-arena"],
        },
        source_url: { type: "string" },
        task_type: {
          type: "string",
          enum: ["coding", "intelligence", "agentic"],
        },
        version: { type: "string" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const taskClassificationResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["as_of", "classifications", "macro_categories", "window_days"],
      properties: {
        as_of: { type: "string" },
        classifications: {
          type: "array",
          items: {
            type: "object",
            required: [
              "tag",
              "display_name",
              "macro_category",
              "usage_share",
              "token_share",
              "category_usage_share",
              "category_token_share",
              "models",
            ],
            properties: {
              tag: { type: "string" },
              display_name: { type: "string" },
              macro_category: { type: "string" },
              usage_share: { type: "number" },
              token_share: { type: "number" },
              category_usage_share: { type: "number" },
              category_token_share: { type: "number" },
              models: {
                type: "array",
                items: {
                  type: "object",
                  required: ["id", "tag_usage_share", "tag_token_share"],
                  properties: {
                    id: { type: "string" },
                    tag_usage_share: { type: "number" },
                    tag_token_share: { type: "number" },
                  },
                  additionalProperties: true,
                },
              },
            },
            additionalProperties: true,
          },
        },
        macro_categories: {
          type: "array",
          items: {
            type: "object",
            required: ["key", "label", "usage_share", "token_share"],
            properties: {
              key: { type: "string" },
              label: { type: "string" },
              usage_share: { type: "number" },
              token_share: { type: "number" },
            },
            additionalProperties: true,
          },
        },
        window_days: { type: "integer" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const openRouterModelEndpointsResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: [
        "id",
        "name",
        "created",
        "description",
        "architecture",
        "endpoints",
      ],
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        created: { type: "integer" },
        description: { type: "string" },
        architecture: {
          type: "object",
          required: [
            "tokenizer",
            "instruct_type",
            "modality",
            "input_modalities",
            "output_modalities",
          ],
          additionalProperties: true,
        },
        summary: openRouterEndpointSummarySchema(),
        endpoints: {
          type: "array",
          items: {
            type: "object",
            required: [
              "name",
              "model_id",
              "model_name",
              "context_length",
              "pricing",
              "provider_name",
              "tag",
              "quantization",
              "max_completion_tokens",
              "max_prompt_tokens",
              "supported_parameters",
              "uptime_last_30m",
              "uptime_last_5m",
              "uptime_last_1d",
              "supports_implicit_caching",
              "latency_last_30m",
              "throughput_last_30m",
            ],
            properties: {
              name: { type: "string" },
              model_id: { type: "string" },
              model_name: { type: "string" },
              context_length: { type: "integer" },
              pricing: openRouterPricingSchema(),
              provider_name: { type: "string" },
              tag: { type: "string" },
              quantization: { type: ["string", "null"] },
              max_completion_tokens: { type: ["integer", "null"] },
              max_prompt_tokens: { type: ["integer", "null"] },
              supported_parameters: {
                type: "array",
                items: { type: "string" },
              },
              uptime_last_30m: { type: ["number", "null"] },
              uptime_last_5m: { type: ["number", "null"] },
              uptime_last_1d: { type: ["number", "null"] },
              supports_implicit_caching: { type: "boolean" },
              sample_count: {
                type: "integer",
                minimum: 0,
                description:
                  "Observed provider requests in the telemetry window. Performance and uptime remain null until the publication threshold is met.",
              },
              latency_last_30m: openRouterPercentileStatsSchema(),
              throughput_last_30m: openRouterPercentileStatsSchema(),
              status: { type: "integer", enum: [0, -1, -2, -3, -5, -10] },
              telemetry_status: {
                type: "string",
                enum: ["observed", "sample_insufficient"],
              },
              id: { type: "string" },
              provider_id: { type: "string" },
              upstream_model: { type: "string" },
              modalities: {
                type: "object",
                properties: {
                  input: { type: "array", items: { type: "string" } },
                  output: { type: "array", items: { type: "string" } },
                },
                additionalProperties: true,
              },
              data_policy: {
                type: "string",
                enum: ["standard", "configurable", "zero-data-retention"],
              },
              regions: { type: "array", items: { type: "string" } },
              byok: { type: "boolean" },
              shared_credits: { type: "boolean" },
              zero_data_retention: { type: "boolean" },
            },
            additionalProperties: true,
          },
        },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const rerankRequestSchema = {
  type: "object",
  required: ["model", "query", "documents"],
  description: "Rerank request input",
  properties: {
    documents: {
      type: "array",
      minItems: 1,
      items: { type: "string", minLength: 1 },
      description: "The list of documents to rerank.",
    },
    model: {
      type: "string",
      minLength: 1,
      description: "The rerank model to use.",
      example: "cohere/rerank-v3.5",
    },
    provider: {
      type: "object",
      additionalProperties: true,
      description: "Provider routing preferences for the request.",
    },
    query: {
      type: "string",
      minLength: 1,
      description: "The search query to rerank documents against.",
    },
    top_n: {
      type: "integer",
      minimum: 1,
      description: "Number of most relevant documents to return.",
    },
  },
  additionalProperties: true,
};

const rerankResponseSchema = {
  type: "object",
  required: ["model", "results"],
  description: "Rerank response containing ranked results.",
  properties: {
    id: { type: "string" },
    model: { type: "string" },
    provider: { type: "string" },
    results: {
      type: "array",
      items: {
        type: "object",
        required: ["index", "relevance_score"],
        properties: {
          document: {
            type: "object",
            properties: { text: { type: "string" } },
            additionalProperties: true,
          },
          index: { type: "integer" },
          relevance_score: { type: "number" },
        },
        additionalProperties: true,
      },
    },
    usage: {
      type: "object",
      properties: {
        search_units: { type: "integer" },
        total_tokens: { type: "integer" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const speechRequestSchema = {
  type: "object",
  required: ["model", "input", "voice"],
  description: "Text-to-speech request input.",
  properties: {
    input: { type: "string", minLength: 1, description: "Text to synthesize." },
    model: {
      type: "string",
      minLength: 1,
      description: "TTS model identifier.",
    },
    provider: {
      type: "object",
      additionalProperties: true,
      description: "Provider-specific passthrough configuration.",
    },
    response_format: {
      type: "string",
      enum: ["mp3", "pcm"],
      default: "pcm",
      description: "Audio output format.",
    },
    speed: {
      type: "number",
      exclusiveMinimum: 0,
      description: "Playback speed multiplier.",
    },
    voice: { type: "string", minLength: 1, description: "Voice identifier." },
  },
  additionalProperties: true,
};

const transcriptionRequestSchema = {
  type: "object",
  required: ["model", "input_audio"],
  description:
    "Speech-to-text request input. Accepts base64-encoded audio input.",
  properties: {
    input_audio: {
      type: "object",
      required: ["data", "format"],
      properties: {
        data: {
          type: "string",
          minLength: 1,
          description: "Base64-encoded audio data.",
        },
        format: {
          type: "string",
          minLength: 1,
          description:
            "Audio format such as wav, mp3, flac, m4a, ogg, webm, or aac.",
        },
      },
      additionalProperties: true,
    },
    language: { type: "string", minLength: 1 },
    model: { type: "string", minLength: 1 },
    provider: { type: "object", additionalProperties: true },
    response_format: {
      type: "string",
      enum: ["json", "verbose_json"],
      "x-speakeasy-unknown-values": "allow",
      description:
        'Output format. "json" returns text and usage, while "verbose_json" can include task, language, duration, and segment timestamps.',
    },
    temperature: { type: "number", minimum: 0, maximum: 2 },
    timestamp_granularities: {
      type: "array",
      items: {
        type: "string",
        enum: ["word", "segment"],
        "x-speakeasy-unknown-values": "allow",
      },
      description:
        'Timestamp detail levels to include when response_format is "verbose_json".',
    },
  },
  additionalProperties: true,
};

const transcriptionMultipartRequestSchema = {
  type: "object",
  required: ["file", "model"],
  properties: {
    file: {
      type: "string",
      format: "binary",
      description: "The audio file to transcribe.",
    },
    language: { type: "string" },
    model: { type: "string" },
    response_format: transcriptionRequestSchema.properties.response_format,
    temperature: { type: "number" },
    "timestamp_granularities[]": {
      type: "array",
      items: {
        type: "string",
        enum: ["word", "segment"],
        "x-speakeasy-unknown-values": "allow",
      },
    },
  },
};

const transcriptionResponseSchema = {
  type: "object",
  required: ["text"],
  properties: {
    text: { type: "string" },
    usage: {
      type: "object",
      properties: {
        cost: { type: "number" },
        input_tokens: { type: "integer" },
        output_tokens: { type: "integer" },
        seconds: { type: "number" },
        total_tokens: { type: "integer" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const videoImagePartSchema = {
  type: "object",
  required: ["type", "image_url"],
  properties: {
    type: { type: "string", enum: ["image_url"] },
    image_url: {
      type: "object",
      required: ["url"],
      properties: { url: { type: "string", minLength: 1 } },
    },
  },
  additionalProperties: true,
};

const videoGenerationRequestSchema = {
  type: "object",
  required: ["prompt", "model"],
  properties: {
    aspect_ratio: {
      type: "string",
      enum: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9", "9:21"],
    },
    callback_url: { type: "string", format: "uri" },
    duration: { type: "integer", minimum: 1 },
    frame_images: {
      type: "array",
      items: {
        ...videoImagePartSchema,
        required: ["type", "image_url", "frame_type"],
        properties: {
          ...videoImagePartSchema.properties,
          frame_type: { type: "string", enum: ["first_frame", "last_frame"] },
        },
      },
    },
    generate_audio: { type: "boolean" },
    input_references: { type: "array", items: videoImagePartSchema },
    model: { type: "string", minLength: 1 },
    prompt: { type: "string", minLength: 1 },
    provider: { type: "object", additionalProperties: true },
    resolution: {
      type: "string",
      enum: ["480p", "720p", "1080p", "1K", "2K", "4K"],
    },
    seed: { type: "integer" },
    size: { type: "string", pattern: "^\\d{2,5}x\\d{2,5}$" },
  },
  additionalProperties: true,
};

const videoGenerationResponseSchema = {
  type: "object",
  required: ["id", "polling_url", "status"],
  properties: {
    error: { type: "string" },
    generation_id: { type: "string" },
    id: { type: "string" },
    polling_url: { type: "string" },
    status: {
      type: "string",
      enum: [
        "pending",
        "in_progress",
        "completed",
        "failed",
        "cancelled",
        "expired",
      ],
    },
    unsigned_urls: { type: "array", items: { type: "string" } },
    usage: {
      type: "object",
      properties: {
        cost: { type: ["number", "null"] },
        is_byok: { type: "boolean" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const imageGenerationRequestSchema = {
  type: "object",
  required: ["model", "prompt"],
  properties: {
    aspect_ratio: { type: "string" },
    background: { type: "string" },
    input_references: { type: "array", items: videoImagePartSchema },
    model: { type: "string", minLength: 1 },
    n: { type: "integer", minimum: 1 },
    output_compression: { type: "number", minimum: 0, maximum: 100 },
    output_format: { type: "string", enum: ["png", "jpeg", "webp"] },
    prompt: { type: "string", minLength: 1 },
    provider: { type: "object", additionalProperties: true },
    quality: { type: "string", enum: ["auto", "low", "medium", "high"] },
    resolution: { type: "string" },
    seed: { type: "integer" },
    size: { type: "string", pattern: "^\\d{2,5}x\\d{2,5}$" },
    stream: { type: "boolean" },
  },
  additionalProperties: true,
};

const imageGenerationResponseSchema = {
  type: "object",
  required: ["created", "data"],
  properties: {
    created: { type: "integer" },
    data: {
      type: "array",
      items: {
        type: "object",
        required: ["b64_json"],
        properties: {
          b64_json: { type: "string" },
          revised_prompt: { type: "string" },
          url: { type: "string" },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
};

const imageModelSchema = {
  type: "object",
  required: [
    "architecture",
    "created",
    "description",
    "endpoints",
    "id",
    "name",
    "supported_parameters",
    "supports_streaming",
  ],
  properties: {
    architecture: { type: "object", additionalProperties: true },
    created: { type: "integer" },
    description: { type: "string" },
    endpoints: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    id: { type: "string" },
    name: { type: "string" },
    supported_parameters: { type: "array", items: { type: "string" } },
    supports_streaming: { type: "boolean" },
  },
  additionalProperties: true,
};

const imageModelListResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: { type: "array", items: imageModelSchema },
  },
  additionalProperties: true,
};

const imageModelEndpointsResponseSchema = {
  type: "object",
  required: ["endpoints", "id"],
  properties: {
    endpoints: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    id: { type: "string" },
  },
  additionalProperties: true,
};

const openRouterFileSchema = {
  type: "object",
  required: [
    "created_at",
    "downloadable",
    "filename",
    "id",
    "mime_type",
    "size_bytes",
    "type",
  ],
  properties: {
    created_at: { type: "string" },
    downloadable: { type: "boolean" },
    filename: { type: "string" },
    id: { type: "string" },
    mime_type: { type: "string" },
    size_bytes: { type: "integer" },
    type: { type: "string", enum: ["file"] },
  },
  additionalProperties: true,
};

const openRouterFileListResponseSchema = {
  type: "object",
  required: ["cursor", "data", "first_id", "has_more", "last_id"],
  properties: {
    cursor: { type: ["string", "null"] },
    data: { type: "array", items: openRouterFileSchema },
    first_id: { type: ["string", "null"] },
    has_more: { type: "boolean" },
    last_id: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const openRouterFileDeleteResponseSchema = {
  type: "object",
  required: ["id", "type"],
  properties: {
    id: { type: "string" },
    type: { type: "string", enum: ["file_deleted"] },
  },
  additionalProperties: true,
};

const openRouterFileUploadRequestSchema = {
  type: "object",
  required: ["file"],
  properties: {
    file: { type: "string", format: "binary" },
    purpose: { type: "string" },
  },
  additionalProperties: true,
};

const videoModelsListResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        description:
          "OpenRouter-compatible video model descriptor used by the video model registry endpoint.",
        required: [
          "id",
          "canonical_slug",
          "name",
          "created",
          "supported_resolutions",
          "supported_aspect_ratios",
          "supported_sizes",
          "supported_durations",
          "supported_frame_images",
          "generate_audio",
          "seed",
          "allowed_passthrough_parameters",
        ],
        properties: {
          allowed_passthrough_parameters: {
            type: "array",
            items: { type: "string" },
          },
          canonical_slug: { type: "string" },
          created: { type: "integer" },
          description: { type: "string" },
          generate_audio: { type: ["boolean", "null"] },
          hugging_face_id: { type: ["string", "null"] },
          id: { type: "string" },
          name: { type: "string" },
          pricing_skus: {
            type: ["object", "null"],
            additionalProperties: { type: "string" },
          },
          seed: { type: ["boolean", "null"] },
          supported_aspect_ratios: {
            type: ["array", "null"],
            items: {
              type: "string",
              enum: [
                "16:9",
                "9:16",
                "1:1",
                "4:3",
                "3:4",
                "3:2",
                "2:3",
                "21:9",
                "9:21",
              ],
            },
          },
          supported_durations: {
            type: ["array", "null"],
            items: { type: "integer" },
          },
          supported_frame_images: {
            type: ["array", "null"],
            items: {
              type: "string",
              enum: ["first_frame", "last_frame"],
            },
          },
          supported_resolutions: {
            type: ["array", "null"],
            items: {
              type: "string",
              enum: ["480p", "720p", "1080p", "1K", "2K", "4K"],
            },
          },
          supported_sizes: {
            type: ["array", "null"],
            items: { type: "string", pattern: "^\\d{2,5}x\\d{2,5}$" },
          },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
};

const generationResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: [
        "id",
        "upstream_id",
        "total_cost",
        "cache_discount",
        "upstream_inference_cost",
        "created_at",
        "data_region",
        "model",
        "app_id",
        "streamed",
        "cancelled",
        "provider_name",
        "latency",
        "moderation_latency",
        "generation_time",
        "finish_reason",
        "service_tier",
        "tokens_prompt",
        "tokens_completion",
        "native_tokens_prompt",
        "native_tokens_completion",
        "native_tokens_completion_images",
        "native_tokens_reasoning",
        "native_tokens_cached",
        "num_media_prompt",
        "num_input_audio_prompt",
        "num_media_completion",
        "num_search_results",
        "num_fetches",
        "web_search_engine",
        "origin",
        "usage",
        "is_byok",
        "native_finish_reason",
        "external_user",
        "api_type",
        "preset_id",
        "router",
        "provider_responses",
        "user_agent",
        "http_referer",
      ],
      properties: {
        id: { type: "string" },
        api_key_id: {
          description:
            "Gateway extension: public API-key hash used to correlate Dashboard, activity, and ledger evidence without exposing the internal UUID.",
          type: ["string", "null"],
        },
        upstream_id: { type: ["string", "null"] },
        total_cost: {
          type: ["number", "null"],
          description:
            "Null when BYOK embedding cost or an unresolved stream charge is unknown.",
        },
        total_cost_micro_usd: { type: ["integer", "null"] },
        stream_accounting_state: {
          type: ["string", "null"],
          enum: ["pending", "finalized", "quarantined", null],
        },
        cache_discount: { type: ["number", "null"] },
        upstream_inference_cost: { type: ["number", "null"] },
        created_at: { type: "string" },
        data_region: { type: ["string", "null"] },
        model: { type: "string" },
        app_id: { type: ["integer", "null"] },
        streamed: { type: ["boolean", "null"] },
        cancelled: { type: ["boolean", "null"] },
        provider_name: { type: ["string", "null"] },
        latency: { type: ["number", "null"] },
        moderation_latency: { type: ["number", "null"] },
        generation_time: { type: ["number", "null"] },
        finish_reason: { type: ["string", "null"] },
        service_tier: { type: ["string", "null"] },
        tokens_prompt: { type: ["integer", "null"] },
        tokens_completion: { type: ["integer", "null"] },
        native_tokens_prompt: { type: ["integer", "null"] },
        native_tokens_completion: { type: ["integer", "null"] },
        native_tokens_completion_images: { type: ["integer", "null"] },
        native_tokens_reasoning: { type: ["integer", "null"] },
        native_tokens_cached: { type: ["integer", "null"] },
        num_media_prompt: { type: ["integer", "null"] },
        num_input_audio_prompt: { type: ["integer", "null"] },
        num_media_completion: { type: ["integer", "null"] },
        num_search_results: { type: ["integer", "null"] },
        num_fetches: { type: ["integer", "null"] },
        web_search_engine: { type: ["string", "null"] },
        origin: { type: ["string", "null"] },
        usage: { type: ["number", "null"] },
        is_byok: { type: "boolean" },
        native_finish_reason: { type: ["string", "null"] },
        external_user: { type: ["string", "null"] },
        api_type: {
          type: ["string", "null"],
          enum: [
            "completions",
            "embeddings",
            "rerank",
            "tts",
            "stt",
            "video",
            null,
          ],
        },
        preset_id: { type: ["string", "null"] },
        router: { type: ["string", "null"] },
        provider_responses: {
          type: ["array", "null"],
          items: { type: "object", additionalProperties: true },
        },
        request_id: { type: ["string", "null"] },
        provider_request_id: {
          description:
            "Gateway extension: persisted upstream provider request identifier.",
          type: ["string", "null"],
        },
        response_cache_source_id: { type: ["string", "null"] },
        session_id: { type: ["string", "null"] },
        user_agent: { type: ["string", "null"] },
        http_referer: { type: ["string", "null"] },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const generationContentResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["input", "output"],
      properties: {
        input: {
          type: ["object", "null"],
          additionalProperties: true,
          properties: {
            messages: {
              type: "array",
              items: { type: "object", additionalProperties: true },
            },
            model: { type: ["string", "null"] },
          },
        },
        output: {
          type: ["object", "null"],
          additionalProperties: true,
          properties: {
            completion: { type: ["string", "null"] },
            reasoning: { type: ["string", "object", "array", "null"] },
          },
        },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const activityResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        required: [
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
        ],
        properties: {
          byok_usage_inference: { type: ["number", "null"] },
          unknown_cost_requests: { type: "integer", minimum: 0 },
          unknown_byok_cost_requests: { type: "integer", minimum: 0 },
          completion_tokens: { type: "integer" },
          date: { type: "string" },
          endpoint_id: { type: "string" },
          model: { type: "string" },
          model_permaslug: { type: "string" },
          prompt_tokens: { type: "integer" },
          provider_name: { type: "string" },
          reasoning_tokens: { type: "integer" },
          requests: { type: "integer" },
          usage: { type: ["number", "null"] },
        },
        additionalProperties: true,
      },
    },
  },
  additionalProperties: true,
};

const responseCacheAnalyticsResponseSchema = {
  type: "object",
  required: [
    "object",
    "cache_hits_30d",
    "cache_hit_rate_30d",
    "cached_tokens_30d",
    "cache_write_tokens_30d",
    "savings_micro_usd_30d",
    "active_entries",
  ],
  properties: {
    object: { type: "string", enum: ["response_cache.analytics"] },
    active_entries: { type: "integer" },
    cache_hits_30d: { type: "integer" },
    cache_hit_rate_30d: { type: "number" },
    cache_write_tokens_30d: { type: "integer" },
    cached_tokens_30d: { type: "integer" },
    requests_30d: { type: "integer" },
    savings_30d: { type: "number" },
    savings_micro_usd_30d: { type: "integer" },
    stored_entries: { type: "integer" },
    total_stored_hits: { type: "integer" },
  },
  additionalProperties: true,
};

const analyticsMetaResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["dimensions", "granularities", "metrics", "operators"],
      properties: {
        dimensions: { type: "array", items: { type: "string" } },
        granularities: { type: "array", items: { type: "string" } },
        metrics: { type: "array", items: { type: "string" } },
        operators: { type: "array", items: { type: "string" } },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const analyticsQueryRequestSchema = {
  type: "object",
  required: ["metrics"],
  properties: {
    classifier_dimensions: { type: "array", items: { type: "string" } },
    classifier_filters: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    dimensions: { type: "array", items: { type: "string" } },
    filters: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    granularity: { type: "string" },
    group_limit: { type: "integer", minimum: 1 },
    limit: { type: "integer", minimum: 1 },
    metrics: { type: "array", minItems: 1, items: { type: "string" } },
    order_by: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    time_range: { type: "object", additionalProperties: true },
  },
  additionalProperties: true,
};

const analyticsQueryResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["data", "metadata"],
      properties: {
        data: {
          type: "array",
          items: { type: "object", additionalProperties: true },
        },
        metadata: { type: "object", additionalProperties: true },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const openRouterKeyDataSchema = {
  type: "object",
  required: [
    "label",
    "usage",
    "usage_daily",
    "usage_weekly",
    "usage_monthly",
    "disabled",
    "limit",
    "limit_remaining",
    "limit_reset",
    "creator_user_id",
    "rate_limit",
    "is_free_tier",
    "is_management_key",
    "is_provisioning_key",
    "include_byok_in_limit",
    "byok_usage",
    "byok_usage_daily",
    "byok_usage_weekly",
    "byok_usage_monthly",
  ],
  properties: {
    label: { type: "string" },
    creator_user_id: { type: ["string", "null"] },
    disabled: { type: "boolean" },
    expires_at: { type: ["string", "null"], format: "date-time" },
    usage: { type: ["number", "null"] },
    usage_daily: { type: ["number", "null"] },
    usage_weekly: { type: ["number", "null"] },
    usage_monthly: { type: ["number", "null"] },
    limit: { type: ["number", "null"] },
    limit_micro_usd: { type: ["integer", "null"] },
    limit_remaining: { type: ["number", "null"] },
    limit_remaining_micro_usd: { type: ["integer", "null"] },
    limit_exhausted: { type: "boolean" },
    limit_reset: {
      type: ["string", "null"],
      enum: ["daily", "weekly", "monthly", null],
    },
    is_free_tier: { type: "boolean" },
    is_management_key: { type: "boolean" },
    is_provisioning_key: { type: "boolean" },
    include_byok_in_limit: { type: "boolean" },
    byok_usage: { type: ["number", "null"] },
    byok_usage_daily: { type: ["number", "null"] },
    byok_usage_weekly: { type: ["number", "null"] },
    byok_usage_monthly: { type: ["number", "null"] },
    rate_limit: {
      type: "object",
      properties: {
        interval: { type: "string" },
        note: { type: "string" },
        requests: { type: "integer" },
      },
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const managedKeyPublicProperties = Object.fromEntries(
  Object.entries(openRouterKeyDataSchema.properties).filter(
    ([key]) =>
      ![
        "is_free_tier",
        "is_management_key",
        "is_provisioning_key",
        "rate_limit",
      ].includes(key),
  ),
);

const currentKeyResponseSchema = {
  type: "object",
  required: [
    "data",
    "disabled",
    "expires_at",
    "limit",
    "limit_remaining",
    "limit_reset",
    "include_byok_in_limit",
    "byok_usage",
    "byok_usage_daily",
    "byok_usage_weekly",
    "byok_usage_monthly",
  ],
  properties: {
    byok_usage: openRouterKeyDataSchema.properties.byok_usage,
    byok_usage_daily: openRouterKeyDataSchema.properties.byok_usage_daily,
    byok_usage_monthly: openRouterKeyDataSchema.properties.byok_usage_monthly,
    byok_usage_weekly: openRouterKeyDataSchema.properties.byok_usage_weekly,
    data: openRouterKeyDataSchema,
    disabled: openRouterKeyDataSchema.properties.disabled,
    expires_at: openRouterKeyDataSchema.properties.expires_at,
    include_byok_in_limit:
      openRouterKeyDataSchema.properties.include_byok_in_limit,
    is_free_tier: openRouterKeyDataSchema.properties.is_free_tier,
    is_management_key: openRouterKeyDataSchema.properties.is_management_key,
    is_provisioning_key: openRouterKeyDataSchema.properties.is_provisioning_key,
    limit: openRouterKeyDataSchema.properties.limit,
    limit_micro_usd: openRouterKeyDataSchema.properties.limit_micro_usd,
    limit_remaining: openRouterKeyDataSchema.properties.limit_remaining,
    limit_remaining_micro_usd:
      openRouterKeyDataSchema.properties.limit_remaining_micro_usd,
    limit_exhausted: openRouterKeyDataSchema.properties.limit_exhausted,
    limit_reset: openRouterKeyDataSchema.properties.limit_reset,
  },
  additionalProperties: true,
};

const managedKeyResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      ...openRouterKeyDataSchema,
      required: [
        "hash",
        "name",
        "label",
        "disabled",
        "limit",
        "limit_remaining",
        "limit_reset",
        "status",
        "include_byok_in_limit",
        "usage",
        "usage_daily",
        "usage_weekly",
        "usage_monthly",
        "byok_usage",
        "byok_usage_daily",
        "byok_usage_weekly",
        "byok_usage_monthly",
        "created_at",
        "updated_at",
        "creator_user_id",
        "workspace_id",
      ],
      properties: {
        ...managedKeyPublicProperties,
        created_at: { type: ["string", "null"] },
        disabled: { type: "boolean" },
        hash: { type: "string" },
        io_logging_id: {
          description:
            "Gateway extension: stable integer used by workspace io_logging_api_key_ids.",
          type: ["integer", "null"],
        },
        name: { type: "string" },
        status: { type: "string", enum: ["active", "disabled", "expired"] },
        updated_at: { type: ["string", "null"] },
        workspace_id: { type: ["string", "null"] },
      },
    },
  },
  additionalProperties: true,
};

const managedKeyCreateResponseSchema = {
  type: "object",
  required: ["data", "key"],
  properties: {
    data: managedKeyResponseSchema.properties.data,
    key: { type: "string" },
  },
  additionalProperties: true,
};

const openRouterRootManagedKeyDataSchema = {
  ...managedKeyResponseSchema.properties.data,
  required: managedKeyResponseSchema.properties.data.required.filter(
    (field) => field !== "status",
  ),
  properties: Object.fromEntries(
    Object.entries(managedKeyResponseSchema.properties.data.properties).filter(
      ([field]) => field !== "status",
    ),
  ),
};

const openRouterRootManagedKeyResponseSchema = {
  ...managedKeyResponseSchema,
  properties: {
    data: openRouterRootManagedKeyDataSchema,
  },
};

const openRouterRootManagedKeyCreateResponseSchema = {
  ...managedKeyCreateResponseSchema,
  properties: {
    data: openRouterRootManagedKeyDataSchema,
    key: managedKeyCreateResponseSchema.properties.key,
  },
};

const openRouterRootManagedKeysResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "array",
      items: openRouterRootManagedKeyDataSchema,
    },
  },
  additionalProperties: true,
};

const openRouterRootCurrentKeyResponseSchema = {
  ...currentKeyResponseSchema,
  required: ["data"],
  properties: {
    ...currentKeyResponseSchema.properties,
    data: {
      ...openRouterKeyDataSchema,
      required: openRouterKeyDataSchema.required.filter(
        (field) => field !== "disabled",
      ),
    },
  },
};

const openRouterKeyCreateRequestSchema = {
  type: "object",
  required: ["name"],
  properties: {
    creator_user_id: {
      minLength: 1,
      nullable: true,
      type: "string",
    },
    expires_at: {
      format: "date-time",
      type: ["string", "null"],
    },
    include_byok_in_limit: { type: "boolean" },
    limit: { type: "number", minimum: 0 },
    limit_reset: { type: "string", enum: ["daily", "weekly", "monthly"] },
    name: { type: "string" },
    workspace_id: { format: "uuid", type: "string" },
  },
  additionalProperties: false,
};

const openRouterKeyUpdateRequestSchema = {
  type: "object",
  properties: {
    disabled: { type: "boolean" },
    include_byok_in_limit: { type: "boolean" },
    limit: { type: "number", minimum: 0 },
    limit_reset: { type: "string", enum: ["daily", "weekly", "monthly"] },
    name: { type: "string" },
  },
  additionalProperties: false,
};

const managedKeyRevokeResponseSchema = {
  type: "object",
  required: ["deleted"],
  properties: {
    deleted: { type: "boolean", const: true },
  },
  additionalProperties: true,
};

const datasetMetaSchema = {
  type: "object",
  required: [
    "as_of",
    "citation",
    "end_date",
    "source",
    "start_date",
    "version",
  ],
  properties: {
    as_of: { type: "string" },
    citation: { type: "string" },
    end_date: { type: "string" },
    source: { type: "string" },
    start_date: { type: "string" },
    version: { type: "string" },
  },
  additionalProperties: true,
};

const rankingsDailyResponseSchema = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        required: ["date", "model_permaslug", "total_tokens"],
        properties: {
          date: { type: "string" },
          model_permaslug: {
            type: "string",
            description:
              "`other` is always present as the per-day remainder after the top model rows, even when the remainder is zero.",
          },
          total_tokens: { type: "string" },
        },
        additionalProperties: true,
      },
    },
    meta: datasetMetaSchema,
  },
  additionalProperties: true,
};

const appsDailyResponseSchema = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        required: [
          "app_categories",
          "app_title",
          "app_url",
          "date",
          "requests",
          "total_tokens",
        ],
        properties: {
          app_categories: { type: "array", items: { type: "string" } },
          app_title: { type: "string" },
          app_url: { type: "string" },
          date: { type: "string" },
          requests: { type: "string" },
          total_tokens: { type: "string" },
        },
        additionalProperties: true,
      },
    },
    meta: datasetMetaSchema,
  },
  additionalProperties: true,
};

const appRankingsResponseSchema = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        required: [
          "app_id",
          "app_name",
          "rank",
          "top_model",
          "top_model_tokens",
          "top_provider",
          "top_provider_tokens",
          "total_requests",
          "total_tokens",
        ],
        properties: {
          app_id: { type: "integer" },
          app_name: { type: "string" },
          rank: { type: "integer" },
          top_model: { type: ["string", "null"] },
          top_model_tokens: { type: "string" },
          top_provider: { type: ["string", "null"] },
          top_provider_tokens: { type: "string" },
          total_requests: { type: "integer" },
          total_tokens: { type: "string" },
        },
        additionalProperties: true,
      },
    },
    meta: datasetMetaSchema,
  },
  additionalProperties: true,
};

const providersDailyResponseSchema = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: {
      type: "array",
      items: {
        type: "object",
        required: [
          "avg_latency_ms",
          "date",
          "errors",
          "provider",
          "requests",
          "total_tokens",
        ],
        properties: {
          avg_latency_ms: {
            type: ["string", "null"],
            description:
              "Measured average latency in milliseconds, or null when the day has no latency samples. Public status treats 15000ms or higher as slow.",
          },
          date: { type: "string" },
          errors: {
            type: "string",
            description:
              "Count of non-2xx provider responses for this UTC day. Public status uses a 5xx error rate and treats 20% or higher as degraded.",
          },
          provider: { type: "string" },
          requests: { type: "string" },
          total_tokens: { type: "string" },
        },
        additionalProperties: true,
      },
    },
    meta: datasetMetaSchema,
  },
  additionalProperties: true,
};

const publicProviderStatusSchema = {
  type: "object",
  required: [
    "avgLatencyMs",
    "errorRate",
    "lastSeenAt",
    "provider",
    "requests",
    "status",
    "totalTokens",
  ],
  properties: {
    avgLatencyMs: { type: ["number", "null"] },
    errorRate: { type: "number" },
    lastSeenAt: { type: ["string", "null"], format: "date-time" },
    provider: { type: "string" },
    requests: { type: "number" },
    status: {
      type: "string",
      enum: ["healthy", "degraded", "slow", "ready"],
    },
    totalTokens: { type: "number" },
  },
  additionalProperties: true,
};

const providerIncidentSchema = {
  type: "object",
  required: [
    "body",
    "created_at",
    "id",
    "provider",
    "resolved_at",
    "severity",
    "source",
    "started_at",
    "status",
    "title",
    "updated_at",
  ],
  properties: {
    body: { type: ["string", "null"] },
    created_at: { type: "string", format: "date-time" },
    id: { type: "string" },
    provider: { type: "string" },
    resolved_at: { type: ["string", "null"], format: "date-time" },
    severity: {
      type: "string",
      enum: ["healthy", "ready", "slow", "degraded"],
    },
    source: { type: "string", enum: ["manual", "system"] },
    started_at: { type: "string", format: "date-time" },
    status: { type: "string", enum: ["active", "resolved"] },
    title: { type: "string" },
    updated_at: { type: "string", format: "date-time" },
  },
  additionalProperties: true,
};

const publicProviderIncidentSchema = {
  type: "object",
  required: [
    "body",
    "provider",
    "resolvedAt",
    "severity",
    "source",
    "startedAt",
    "title",
  ],
  properties: {
    body: { type: ["string", "null"] },
    provider: { type: "string" },
    resolvedAt: { type: ["string", "null"], format: "date-time" },
    severity: {
      type: "string",
      enum: ["healthy", "ready", "slow", "degraded"],
    },
    source: { type: "string", enum: ["manual", "system"] },
    startedAt: { type: "string", format: "date-time" },
    title: { type: "string" },
  },
  additionalProperties: false,
};

const providerIncidentListResponseSchema = {
  type: "object",
  required: [
    "data",
    "filters",
    "has_more",
    "limit",
    "object",
    "offset",
    "total",
  ],
  properties: {
    data: {
      type: "array",
      items: providerIncidentSchema,
    },
    filters: {
      type: "object",
      required: ["provider", "severity", "status"],
      properties: {
        provider: { type: ["string", "null"] },
        severity: { type: ["string", "null"] },
        status: { type: ["string", "null"] },
      },
      additionalProperties: false,
    },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    object: { type: "string", enum: ["list"] },
    offset: { type: "integer" },
    total: { type: "integer" },
  },
  additionalProperties: true,
};

const providerIncidentCreateRequestSchema = {
  type: "object",
  required: ["provider", "severity", "title"],
  properties: {
    body: { type: ["string", "null"] },
    provider: { type: "string" },
    severity: {
      type: "string",
      enum: ["healthy", "ready", "slow", "degraded"],
    },
    source: { type: "string", enum: ["manual", "system"] },
    started_at: { type: "string", format: "date-time" },
    title: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
};

const providerIncidentUpdateRequestSchema = {
  type: "object",
  properties: {
    body: { type: ["string", "null"] },
    resolved_at: { type: ["string", "null"], format: "date-time" },
    severity: {
      type: "string",
      enum: ["healthy", "ready", "slow", "degraded"],
    },
    source: { type: "string", enum: ["manual", "system"] },
    started_at: { type: "string", format: "date-time" },
    title: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
};

const publicStatusResponseSchema = {
  type: "object",
  required: [
    "generated_at",
    "incidents",
    "links",
    "object",
    "providers",
    "summary",
    "version",
  ],
  properties: {
    generated_at: { type: "string", format: "date-time" },
    incidents: {
      type: "array",
      items: publicProviderIncidentSchema,
    },
    links: {
      type: "object",
      required: ["rss", "self", "status_page"],
      properties: {
        rss: { type: "string", format: "uri" },
        self: { type: "string", format: "uri" },
        status_page: { type: "string", format: "uri" },
      },
      additionalProperties: false,
    },
    object: { type: "string", enum: ["status"] },
    providers: {
      type: "array",
      items: publicProviderStatusSchema,
    },
    summary: {
      type: "object",
      required: [
        "avgLatencyMs",
        "completedDayRequests",
        "errorRate",
        "systemStatus",
        "totalProviders",
      ],
      properties: {
        avgLatencyMs: { type: ["number", "null"] },
        completedDayRequests: { type: "number" },
        errorRate: { type: "number" },
        systemStatus: {
          type: "string",
          enum: ["healthy", "degraded", "slow", "ready"],
        },
        totalProviders: { type: "number" },
      },
      additionalProperties: true,
    },
    version: { type: "string", enum: ["v1"] },
  },
  additionalProperties: true,
};

const authKeyExchangeResponseSchema = {
  type: "object",
  required: ["key", "user_id"],
  properties: {
    key: { type: "string" },
    user_id: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const authKeyCodeResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["id", "app_id", "created_at"],
      properties: {
        app_id: { type: "integer" },
        created_at: { type: "string" },
        id: { type: "string" },
      },
    },
  },
  additionalProperties: true,
};

const managedKeysResponseSchema = {
  type: "object",
  required: [
    "data",
    "has_more",
    "limit",
    "object",
    "offset",
    "status_filter",
    "total",
  ],
  properties: {
    data: {
      type: "array",
      items: {
        ...openRouterKeyDataSchema,
        required: [
          "hash",
          "name",
          "label",
          "disabled",
          "limit",
          "limit_remaining",
          "limit_reset",
          "status",
          "include_byok_in_limit",
          "usage",
          "usage_daily",
          "usage_weekly",
          "usage_monthly",
          "byok_usage",
          "byok_usage_daily",
          "byok_usage_weekly",
          "byok_usage_monthly",
          "created_at",
          "updated_at",
          "creator_user_id",
          "workspace_id",
        ],
        properties: {
          ...managedKeyPublicProperties,
          created_at: { type: ["string", "null"] },
          disabled: { type: "boolean" },
          hash: { type: "string" },
          io_logging_id: {
            description:
              "Gateway extension: stable integer used by workspace io_logging_api_key_ids.",
            type: ["integer", "null"],
          },
          name: { type: "string" },
          status: { type: "string", enum: ["active", "disabled", "expired"] },
          updated_at: { type: ["string", "null"] },
          workspace_id: { type: ["string", "null"] },
        },
      },
    },
    has_more: { type: "boolean" },
    limit: { type: "integer", minimum: 1 },
    object: { type: "string", enum: ["list"] },
    offset: { type: "integer", minimum: 0 },
    status_filter: {
      type: "string",
      enum: ["active", "disabled", "expired", "all", "non_disabled"],
    },
    total: { type: "integer", minimum: 0 },
  },
  additionalProperties: true,
};

const openRouterAuthKeyCodeRequestSchema = {
  type: "object",
  required: ["callback_url"],
  properties: {
    callback_url: {
      description:
        "The callback URL to redirect to after authorization. HTTPS URLs are allowed; http is accepted only for loopback development hosts such as localhost, 127.0.0.1, and ::1.",
      example: "http://localhost:3000/auth/callback",
      format: "uri",
      type: "string",
    },
    code_challenge: {
      description: "PKCE code challenge for enhanced security",
      example: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      type: "string",
    },
    code_challenge_method: {
      description: "The method used to generate the code challenge",
      enum: ["S256", "plain"],
      example: "S256",
      type: "string",
      "x-speakeasy-unknown-values": "allow",
    },
    expires_at: {
      description: "Optional expiration time for the API key to be created",
      example: "2027-12-31T23:59:59Z",
      format: "date-time",
      nullable: true,
      type: "string",
    },
    key_label: {
      description:
        "Optional custom label for the API key. Defaults to the app name if not provided.",
      example: "My Custom Key",
      maxLength: 100,
      type: "string",
    },
    limit: {
      description: "Credit limit for the API key to be created",
      example: 100,
      format: "double",
      type: "number",
    },
    spawn_agent: {
      description: "Agent identifier for spawn telemetry",
      example: "my-agent",
      type: "string",
      "x-fern-ignore": true,
      "x-speakeasy-ignore": true,
    },
    spawn_cloud: {
      description: "Cloud identifier for spawn telemetry",
      example: "aws-us-east-1",
      type: "string",
      "x-fern-ignore": true,
      "x-speakeasy-ignore": true,
    },
    usage_limit_type: {
      description:
        "Optional credit limit reset interval. When set, the credit limit resets on this interval.",
      enum: ["daily", "weekly", "monthly"],
      example: "monthly",
      type: "string",
      "x-speakeasy-unknown-values": "allow",
    },
    workspace_id: {
      description:
        "Workspace id to associate with the API key created after code exchange. Accepted for OpenRouter compatibility; persistence is certified in the workspace auth-code follow-up.",
      example: "workspace_abc123",
      type: "string",
    },
  },
  example: {
    callback_url: "http://localhost:3000/auth/callback",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
    limit: 100,
    workspace_id: "workspace_abc123",
  },
};

const byokCredentialSchema = {
  type: "object",
  properties: {
    allowed_api_key_hashes: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    allowed_models: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    allowed_user_ids: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    created_at: { type: "string" },
    disabled: { type: "boolean" },
    id: { type: "string" },
    is_fallback: { type: "boolean" },
    label: { type: "string" },
    name: { type: ["string", "null"] },
    provider: { type: "string" },
    sort_order: { type: "integer" },
    workspace_id: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const byokCredentialListItemSchema = {
  ...byokCredentialSchema,
  // OpenRouter's list endpoint marks operational routing fields as required,
  // while single-object BYOK responses keep the payload intentionally loose.
  required: [
    "allowed_api_key_hashes",
    "allowed_models",
    "allowed_user_ids",
    "created_at",
    "disabled",
    "id",
    "is_fallback",
    "label",
    "provider",
    "sort_order",
    "workspace_id",
  ],
};

const byokListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: byokCredentialListItemSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const byokCredentialResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: byokCredentialSchema,
  },
  additionalProperties: true,
};

const byokCreateRequestSchema = {
  type: "object",
  required: ["provider", "key"],
  properties: {
    allowed_api_key_hashes: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    allowed_models: { type: ["array", "null"], items: { type: "string" } },
    allowed_user_ids: { type: ["array", "null"], items: { type: "string" } },
    disabled: { type: "boolean" },
    is_fallback: { type: "boolean" },
    key: { type: "string", minLength: 1 },
    name: { type: ["string", "null"], maxLength: 255 },
    provider: { type: "string" },
    workspace_id: { type: "string" },
  },
  additionalProperties: false,
};

const byokUpdateRequestSchema = {
  type: "object",
  properties: {
    allowed_api_key_hashes: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    allowed_models: { type: ["array", "null"], items: { type: "string" } },
    allowed_user_ids: { type: ["array", "null"], items: { type: "string" } },
    disabled: { type: "boolean" },
    is_fallback: { type: "boolean" },
    key: { type: "string", minLength: 1 },
    name: { type: ["string", "null"], maxLength: 255 },
  },
  additionalProperties: false,
};

const workspaceSchema = {
  type: "object",
  properties: {
    created_at: { type: "string" },
    created_by: { type: ["string", "null"] },
    default_image_model: { type: ["string", "null"] },
    default_provider_sort: { type: ["string", "null"] },
    default_text_model: { type: ["string", "null"] },
    description: { type: ["string", "null"] },
    id: { type: "string" },
    io_logging_api_key_ids: {
      type: ["array", "null"],
      items: { type: "integer" },
    },
    io_logging_sampling_rate: { type: "number" },
    is_data_discount_logging_enabled: { type: "boolean" },
    is_observability_broadcast_enabled: { type: "boolean" },
    is_observability_io_logging_enabled: { type: "boolean" },
    name: { type: "string" },
    slug: { type: "string" },
    updated_at: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const workspaceListItemSchema = {
  ...workspaceSchema,
  // The collection contract is stricter because SDKs can rely on these fields
  // when rendering workspace switchers and billing scopes.
  required: [
    "created_at",
    "created_by",
    "default_image_model",
    "default_provider_sort",
    "default_text_model",
    "description",
    "id",
    "io_logging_api_key_ids",
    "io_logging_sampling_rate",
    "is_data_discount_logging_enabled",
    "is_observability_broadcast_enabled",
    "is_observability_io_logging_enabled",
    "name",
    "slug",
    "updated_at",
  ],
};

const workspaceListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: workspaceListItemSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const workspaceResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: workspaceSchema,
  },
  additionalProperties: true,
};

const workspaceBudgetSchema = {
  type: "object",
  required: [
    "created_at",
    "id",
    "limit_usd",
    "reset_interval",
    "updated_at",
    "workspace_id",
  ],
  properties: {
    created_at: { type: "string" },
    id: { type: "string" },
    limit_usd: { type: ["number", "null"], minimum: 0 },
    reset_interval: {
      type: "string",
      enum: ["daily", "weekly", "monthly", "lifetime"],
    },
    updated_at: { type: "string" },
    workspace_id: { type: "string" },
  },
  additionalProperties: true,
};

const workspaceBudgetCapabilitySchema = {
  type: "object",
  required: [
    "dashboard_entrypoint",
    "object",
    "enforced_intervals",
    "supported_intervals",
  ],
  properties: {
    dashboard_entrypoint: {
      type: "string",
      enum: ["/dashboard#workspace-budget"],
    },
    object: { type: "string", enum: ["workspace_budget_capability"] },
    openrouter_reference: {
      type: "object",
      additionalProperties: true,
    },
    enforced_intervals: {
      type: "array",
      items: {
        type: "string",
        enum: ["daily", "weekly", "monthly", "lifetime"],
      },
    },
    supported_intervals: {
      type: "array",
      items: {
        type: "string",
        enum: ["daily", "weekly", "monthly", "lifetime"],
      },
    },
  },
  additionalProperties: true,
};

const workspaceBudgetListResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    capability: workspaceBudgetCapabilitySchema,
    data: { type: "array", items: workspaceBudgetSchema },
  },
  additionalProperties: true,
};

const workspaceBudgetResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      additionalProperties: true,
    },
  },
  additionalProperties: true,
};

const workspaceBudgetUpsertRequestSchema = {
  type: "object",
  required: ["limit_usd"],
  properties: {
    limit_usd: { type: ["number", "null"], minimum: 0 },
  },
  additionalProperties: false,
};

const workspaceWriteRequestSchema = {
  type: "object",
  required: ["name", "slug"],
  properties: {
    default_image_model: { type: ["string", "null"] },
    default_provider_sort: {
      type: ["string", "null"],
      enum: ["price", "throughput", "latency", "exacto", null],
    },
    default_text_model: { type: ["string", "null"] },
    description: { type: ["string", "null"], maxLength: 500 },
    io_logging_api_key_ids: {
      type: ["array", "null"],
      items: { type: "integer" },
    },
    io_logging_sampling_rate: { type: "number", minimum: 0.0001, maximum: 1 },
    is_data_discount_logging_enabled: { type: "boolean" },
    is_observability_broadcast_enabled: { type: "boolean" },
    is_observability_io_logging_enabled: { type: "boolean" },
    name: { type: "string", minLength: 1, maxLength: 100 },
    slug: {
      type: "string",
      minLength: 1,
      maxLength: 50,
      pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
    },
  },
  additionalProperties: false,
};

const workspaceUpdateRequestSchema = {
  ...workspaceWriteRequestSchema,
  required: [],
};

const workspaceMemberSchema = {
  type: "object",
  required: ["id", "workspace_id", "user_id", "role", "created_at"],
  properties: {
    created_at: { type: "string" },
    id: { type: "string" },
    role: { type: "string", enum: ["owner", "admin", "member", "viewer"] },
    user_id: { type: "string" },
    workspace_id: { type: "string" },
  },
  additionalProperties: true,
};

const workspaceMembersRequestSchema = {
  type: "object",
  required: ["user_ids"],
  properties: {
    user_ids: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      items: { type: "string", minLength: 1, maxLength: 160 },
    },
  },
  additionalProperties: false,
};

const workspaceMemberListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: workspaceMemberSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const workspaceMembersAddResponseSchema = {
  type: "object",
  required: ["data", "added_count"],
  properties: {
    added_count: { type: "integer" },
    data: { type: "array", items: workspaceMemberSchema },
  },
  additionalProperties: true,
};

const workspaceMembersRemoveResponseSchema = {
  type: "object",
  required: ["removed_count"],
  properties: {
    removed_count: { type: "integer" },
  },
  additionalProperties: true,
};

const contentFilterEntrySchema = {
  type: "object",
  required: ["pattern", "action"],
  properties: {
    action: { type: "string", enum: ["redact", "block"] },
    label: { type: ["string", "null"], maxLength: 100 },
    pattern: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
};

const contentFilterBuiltinEntrySchema = {
  type: "object",
  required: ["slug", "action"],
  properties: {
    action: { type: "string", enum: ["redact", "block", "flag"] },
    label: { type: "string", maxLength: 100 },
    slug: {
      type: "string",
      enum: [
        "email",
        "phone",
        "ssn",
        "credit-card",
        "ip-address",
        "person-name",
        "address",
        "regex-prompt-injection",
      ],
    },
  },
  additionalProperties: false,
};

const guardrailSchema = {
  type: "object",
  properties: {
    allowed_models: { type: ["array", "null"], items: { type: "string" } },
    allowed_providers: { type: ["array", "null"], items: { type: "string" } },
    content_filter_builtins: {
      type: ["array", "null"],
      items: contentFilterBuiltinEntrySchema,
    },
    content_filters: {
      type: ["array", "null"],
      items: contentFilterEntrySchema,
    },
    created_at: { type: "string" },
    description: { type: ["string", "null"] },
    enforce_zdr: { type: ["boolean", "null"], deprecated: true },
    enforce_zdr_anthropic: { type: ["boolean", "null"] },
    enforce_zdr_google: { type: ["boolean", "null"] },
    enforce_zdr_openai: { type: ["boolean", "null"] },
    enforce_zdr_other: { type: ["boolean", "null"] },
    enforce_zdr_xai: { type: ["boolean", "null"] },
    id: { type: "string" },
    ignored_models: { type: ["array", "null"], items: { type: "string" } },
    ignored_providers: { type: ["array", "null"], items: { type: "string" } },
    limit_usd: { type: ["number", "null"] },
    name: { type: "string" },
    reset_interval: {
      type: ["string", "null"],
      enum: ["daily", "weekly", "monthly", null],
    },
    updated_at: { type: ["string", "null"] },
    workspace_id: { type: "string" },
  },
  additionalProperties: true,
};

const guardrailListItemSchema = {
  ...guardrailSchema,
  // Match OpenRouter's collection response without over-constraining the
  // single-object create/get/update payloads.
  required: ["created_at", "id", "name", "workspace_id"],
};

const guardrailWriteRequestSchema = {
  type: "object",
  required: ["name"],
  properties: {
    allowed_models: {
      type: ["array", "null"],
      minItems: 1,
      items: { type: "string" },
    },
    allowed_providers: {
      type: ["array", "null"],
      minItems: 1,
      items: { type: "string" },
    },
    content_filter_builtins: {
      type: ["array", "null"],
      items: contentFilterBuiltinEntrySchema,
    },
    content_filters: {
      type: ["array", "null"],
      items: contentFilterEntrySchema,
    },
    description: { type: ["string", "null"], maxLength: 1000 },
    enforce_zdr: { type: ["boolean", "null"], deprecated: true },
    enforce_zdr_anthropic: { type: ["boolean", "null"] },
    enforce_zdr_google: { type: ["boolean", "null"] },
    enforce_zdr_openai: { type: ["boolean", "null"] },
    enforce_zdr_other: { type: ["boolean", "null"] },
    enforce_zdr_xai: { type: ["boolean", "null"] },
    ignored_models: {
      type: ["array", "null"],
      minItems: 1,
      items: { type: "string" },
    },
    ignored_providers: {
      type: ["array", "null"],
      minItems: 1,
      items: { type: "string" },
    },
    limit_usd: { type: ["number", "null"], minimum: 0 },
    name: { type: "string", minLength: 1, maxLength: 200 },
    reset_interval: {
      type: ["string", "null"],
      enum: ["daily", "weekly", "monthly", null],
    },
    workspace_id: { type: "string" },
  },
  additionalProperties: false,
};

const guardrailUpdateRequestSchema = {
  ...guardrailWriteRequestSchema,
  required: [],
  properties: Object.fromEntries(
    Object.entries(guardrailWriteRequestSchema.properties).filter(
      ([key]) => key !== "workspace_id",
    ),
  ),
};

const guardrailListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: guardrailListItemSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const guardrailResponseSchema = {
  type: "object",
  required: ["data"],
  properties: { data: guardrailSchema },
  additionalProperties: true,
};

const guardrailDeleteResponseSchema = {
  type: "object",
  required: ["deleted"],
  properties: { deleted: { type: "boolean" } },
  additionalProperties: true,
};

const guardrailKeyAssignmentSchema = {
  type: "object",
  required: [
    "id",
    "key_hash",
    "guardrail_id",
    "key_name",
    "key_label",
    "assigned_by",
    "created_at",
  ],
  properties: {
    assigned_by: { type: ["string", "null"] },
    created_at: { type: "string" },
    guardrail_id: { type: "string" },
    id: { type: "string" },
    key_hash: { type: "string" },
    key_label: { type: "string" },
    key_name: { type: "string" },
  },
  additionalProperties: true,
};

const guardrailMemberAssignmentSchema = {
  type: "object",
  required: [
    "id",
    "user_id",
    "organization_id",
    "guardrail_id",
    "assigned_by",
    "created_at",
  ],
  properties: {
    assigned_by: { type: ["string", "null"] },
    created_at: { type: "string" },
    guardrail_id: { type: "string" },
    id: { type: "string" },
    organization_id: { type: "string" },
    user_id: { type: "string" },
  },
  additionalProperties: true,
};

const guardrailKeyAssignmentListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: guardrailKeyAssignmentSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const guardrailMemberAssignmentListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: guardrailMemberAssignmentSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const guardrailKeysRequestSchema = {
  type: "object",
  required: ["key_hashes"],
  properties: {
    key_hashes: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      uniqueItems: true,
      items: { type: "string", minLength: 1, maxLength: 160 },
    },
  },
  additionalProperties: false,
};

const guardrailMembersRequestSchema = {
  type: "object",
  required: ["member_user_ids"],
  properties: {
    member_user_ids: {
      type: "array",
      minItems: 1,
      maxItems: 100,
      uniqueItems: true,
      items: { type: "string", minLength: 1, maxLength: 160 },
    },
  },
  additionalProperties: false,
};

const guardrailKeysAssignResponseSchema = {
  type: "object",
  required: ["assigned_count"],
  properties: {
    assigned_count: { type: "integer", minimum: 0, maximum: 100 },
  },
  additionalProperties: true,
};

const guardrailKeysRemoveResponseSchema = {
  type: "object",
  required: ["unassigned_count"],
  properties: {
    unassigned_count: { type: "integer", minimum: 0, maximum: 100 },
  },
  additionalProperties: true,
};

const guardrailMembersAssignResponseSchema = guardrailKeysAssignResponseSchema;
const guardrailMembersRemoveResponseSchema = guardrailKeysRemoveResponseSchema;

const organizationMemberSchema = {
  type: "object",
  required: ["id", "first_name", "last_name", "email", "role"],
  properties: {
    email: { type: "string" },
    first_name: { type: ["string", "null"] },
    id: { type: "string" },
    last_name: { type: ["string", "null"] },
    role: { type: "string", enum: ["org:admin", "org:member"] },
  },
  additionalProperties: true,
};

const organizationMembersResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: organizationMemberSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const presetDesignatedVersionSchema = {
  type: "object",
  required: [
    "id",
    "preset_id",
    "creator_id",
    "version",
    "system_prompt",
    "config",
    "created_at",
    "updated_at",
  ],
  properties: {
    config: { type: "object", additionalProperties: true },
    created_at: { type: "string" },
    creator_id: { type: ["string", "null"] },
    id: { type: "string" },
    preset_id: { type: "string" },
    system_prompt: { type: ["string", "null"] },
    updated_at: { type: "string" },
    version: { type: "integer" },
  },
  additionalProperties: true,
};

const presetFromInferenceResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: { type: "object", additionalProperties: true },
  },
  additionalProperties: true,
};

const presetApiSummarySchema = {
  type: "object",
  required: [
    "created_at",
    "creator_user_id",
    "description",
    "designated_version_id",
    "id",
    "name",
    "slug",
    "status",
    "status_updated_at",
    "updated_at",
    "workspace_id",
  ],
  properties: {
    created_at: { type: "string" },
    creator_user_id: { type: ["string", "null"] },
    description: { type: ["string", "null"] },
    designated_version_id: { type: ["string", "null"] },
    id: { type: "string" },
    name: { type: "string" },
    slug: { type: "string" },
    status: { type: "string", enum: ["active", "disabled", "archived"] },
    status_updated_at: { type: ["string", "null"] },
    updated_at: { type: "string" },
    workspace_id: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const presetApiListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: presetApiSummarySchema },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const presetApiGetResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: { type: "object", additionalProperties: true },
  },
  additionalProperties: true,
};

const presetApiVersionListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: presetDesignatedVersionSchema },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const presetApiVersionGetResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: presetDesignatedVersionSchema,
  },
  additionalProperties: true,
};

const presetAuditEventSchema = {
  type: "object",
  required: ["id", "action", "createdAt"],
  properties: {
    action: { type: "string" },
    actorApiKeyId: { type: ["string", "null"] },
    createdAt: { type: "string", format: "date-time" },
    id: { type: "string" },
    metadata: { type: ["object", "null"], additionalProperties: true },
    presetVersionId: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

const presetDashboardRowSchema = {
  type: "object",
  required: [
    "id",
    "name",
    "slug",
    "status",
    "versionCount",
    "versions",
    "createdAt",
    "updatedAt",
  ],
  properties: {
    configKeys: { type: "array", items: { type: "string" } },
    createdAt: { type: "string", format: "date-time" },
    designatedVersion: { type: ["integer", "null"] },
    id: { type: "string" },
    name: { type: "string" },
    slug: { type: "string" },
    status: { type: "string", enum: ["active", "disabled", "archived"] },
    systemPromptPreview: { type: ["string", "null"] },
    updatedAt: { type: "string", format: "date-time" },
    versionCount: { type: "integer" },
    versions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: true,
      },
    },
    workspaceId: { type: "string" },
  },
  additionalProperties: true,
};

const presetListResponseSchema = {
  type: "object",
  required: ["object", "data"],
  properties: {
    object: { type: "string", enum: ["list"] },
    data: { type: "array", items: presetDashboardRowSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer", minimum: 1, maximum: 100 },
    offset: { type: "integer", minimum: 0 },
    total: { type: "integer", minimum: 0 },
  },
  additionalProperties: true,
};

const presetAuditResponseSchema = {
  type: "object",
  required: ["object", "data"],
  properties: {
    object: { type: "string", enum: ["list"] },
    data: { type: "array", items: presetAuditEventSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer", minimum: 1, maximum: 100 },
    offset: { type: "integer", minimum: 0 },
    total: { type: "integer", minimum: 0 },
  },
  additionalProperties: true,
};

const presetDetailResponseSchema = {
  type: "object",
  required: ["object", "data"],
  properties: {
    object: { type: "string", enum: ["preset"] },
    data: {
      allOf: [
        presetDashboardRowSchema,
        {
          type: "object",
          required: ["auditEvents", "designatedVersionId", "versions"],
          properties: {
            auditEvents: { type: "array", items: presetAuditEventSchema },
            description: { type: ["string", "null"] },
            designatedVersionId: { type: ["string", "null"] },
            versions: {
              type: "array",
              items: { type: "object", additionalProperties: true },
            },
          },
          additionalProperties: true,
        },
      ],
    },
  },
  additionalProperties: true,
};

const presetBulkArchiveResponseSchema = {
  type: "object",
  required: ["object", "data", "archived_ids", "not_found_ids"],
  properties: {
    object: { type: "string", enum: ["list"] },
    data: { type: "array", items: presetDashboardRowSchema },
    archived_ids: { type: "array", items: { type: "string" } },
    not_found_ids: { type: "array", items: { type: "string" } },
  },
  additionalProperties: true,
};

const presetStatusPatchFields = {
  status: {
    type: "string",
    enum: ["active", "disabled", "archived"],
  },
};

const presetDesignatedVersionPatchFields = {
  designatedVersionId: { type: "string" },
};

const presetControlPlanePatchRequestSchema = {
  oneOf: [
    {
      type: "object",
      required: ["id", "status"],
      properties: {
        id: { type: "string" },
        ...presetStatusPatchFields,
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["id", "designatedVersionId"],
      properties: {
        id: { type: "string" },
        ...presetDesignatedVersionPatchFields,
      },
      additionalProperties: false,
    },
  ],
};

const presetPathPatchRequestSchema = {
  oneOf: [
    {
      type: "object",
      required: ["status"],
      properties: presetStatusPatchFields,
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["designatedVersionId"],
      properties: presetDesignatedVersionPatchFields,
      additionalProperties: false,
    },
  ],
};

const providerChannelSchema = {
  type: "object",
  required: [
    "base_url",
    "created_at",
    "data_policy",
    "failure_count",
    "features",
    "id",
    "key_configured",
    "last_error_code",
    "last_healthy_at",
    "name",
    "next_recovery_probe_at",
    "priority",
    "provider",
    "recovery_probe_due",
    "regions",
    "routing_group",
    "status",
    "supported_models",
    "updated_at",
    "weight",
  ],
  properties: {
    base_url: { type: ["string", "null"], format: "uri" },
    created_at: { type: "string", format: "date-time" },
    data_policy: {
      type: "string",
      enum: ["standard", "configurable", "zero-data-retention"],
    },
    failure_count: { type: "integer", minimum: 0 },
    features: {
      type: "object",
      required: ["streaming", "structured_outputs", "tools"],
      properties: {
        streaming: { type: "boolean" },
        structured_outputs: { type: "boolean" },
        tools: { type: "boolean" },
      },
      additionalProperties: false,
    },
    id: { type: "string" },
    key_configured: { type: "boolean" },
    last_error_code: {
      type: ["string", "null"],
      enum: ["provider_request_failed", null],
    },
    last_healthy_at: { type: ["string", "null"], format: "date-time" },
    name: { type: "string", maxLength: 120 },
    next_recovery_probe_at: {
      type: ["string", "null"],
      format: "date-time",
    },
    priority: { type: "integer", minimum: 0, maximum: 10_000 },
    provider: { type: "string", enum: managedProviderChannelProviders },
    recovery_probe_due: { type: "boolean" },
    regions: {
      type: "array",
      maxItems: 50,
      items: { type: "string", maxLength: 80 },
    },
    routing_group: { type: "string", maxLength: 80 },
    status: {
      type: "string",
      enum: ["enabled", "degraded", "disabled"],
    },
    supported_models: {
      type: "array",
      maxItems: 100,
      items: { type: "string", maxLength: 160 },
    },
    updated_at: { type: "string", format: "date-time" },
    weight: { type: "integer", minimum: 0, maximum: 10_000 },
  },
  additionalProperties: false,
};

const providerChannelMutationProperties = {
  base_url: { type: ["string", "null"], format: "uri" },
  data_policy: {
    type: "string",
    enum: ["standard", "configurable", "zero-data-retention"],
  },
  key_reference: {
    type: ["string", "null"],
    writeOnly: true,
    description:
      "Server-side credential reference. It is accepted on writes and never returned by this API.",
  },
  name: { type: "string", minLength: 1, maxLength: 120 },
  priority: { type: "integer", minimum: 0, maximum: 10_000 },
  provider: { type: "string", enum: managedProviderChannelProviders },
  regions: {
    type: "array",
    maxItems: 50,
    items: { type: "string", minLength: 1, maxLength: 80 },
  },
  routing_group: { type: "string", minLength: 1, maxLength: 80 },
  status: {
    type: "string",
    enum: ["enabled", "degraded", "disabled"],
  },
  supported_models: {
    type: "array",
    maxItems: 100,
    items: { type: "string", minLength: 1, maxLength: 160 },
  },
  supports_streaming: { type: "boolean" },
  supports_structured_outputs: { type: "boolean" },
  supports_tools: { type: "boolean" },
  weight: { type: "integer", minimum: 0, maximum: 10_000 },
};

const providerChannelCreateRequestSchema = {
  type: "object",
  required: ["name", "provider"],
  properties: providerChannelMutationProperties,
  additionalProperties: false,
};

const providerChannelUpdateRequestSchema = {
  type: "object",
  minProperties: 1,
  properties: providerChannelMutationProperties,
  additionalProperties: false,
};

const providerChannelListResponseSchema = {
  type: "object",
  required: ["data", "object"],
  properties: {
    data: { type: "array", items: providerChannelSchema },
    object: { type: "string", enum: ["list"] },
  },
  additionalProperties: false,
};

const fusionRunIdSchema = {
  type: "string",
  minLength: 1,
  maxLength: 160,
  pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$",
};

const fusionModelIdSchema = {
  type: "string",
  minLength: 1,
  maxLength: 200,
  pattern: "^[A-Za-z0-9][A-Za-z0-9._~:/-]{0,199}$",
};

const fusionRunUsageSchema = {
  type: "object",
  required: [
    "completionTokens",
    "costMicroUsd",
    "isByok",
    "promptTokens",
    "totalTokens",
  ],
  properties: {
    completionTokens: { type: ["integer", "null"], minimum: 0 },
    costMicroUsd: { type: ["integer", "null"], minimum: 0 },
    isByok: { type: "boolean" },
    promptTokens: { type: ["integer", "null"], minimum: 0 },
    totalTokens: { type: ["integer", "null"], minimum: 0 },
  },
  additionalProperties: false,
};

const fusionRunEvidenceSchema = {
  type: "object",
  required: [
    "cacheSourceId",
    "generationId",
    "model",
    "provider",
    "providerRequestId",
    "providerResponseId",
    "statusCode",
    "upstreamModel",
    "usage",
  ],
  properties: {
    cacheSourceId: { type: ["string", "null"], minLength: 1, maxLength: 256 },
    generationId: { type: ["string", "null"], minLength: 1, maxLength: 256 },
    model: { oneOf: [fusionModelIdSchema, { type: "null" }] },
    provider: {
      type: ["string", "null"],
      minLength: 1,
      maxLength: 80,
      pattern: "^[A-Za-z0-9][A-Za-z0-9._:/-]*$",
    },
    providerRequestId: {
      type: ["string", "null"],
      minLength: 1,
      maxLength: 256,
    },
    providerResponseId: {
      type: ["string", "null"],
      minLength: 1,
      maxLength: 256,
    },
    statusCode: { type: ["integer", "null"], minimum: 100, maximum: 599 },
    upstreamModel: { oneOf: [fusionModelIdSchema, { type: "null" }] },
    usage: { oneOf: [fusionRunUsageSchema, { type: "null" }] },
  },
  additionalProperties: false,
};

const fusionRunRecoverySchema = {
  type: "object",
  required: ["body", "kind"],
  properties: {
    body: { type: "string", minLength: 1, maxLength: 2_000 },
    kind: {
      type: "string",
      enum: ["auth", "credits", "model", "provider", "rate_limit", "unknown"],
    },
  },
  additionalProperties: false,
};

const fusionRunResultSchema = {
  type: "object",
  required: ["content", "error", "evidence", "model", "pending", "recovery"],
  properties: {
    content: { type: "string", maxLength: 200_000 },
    error: { type: ["string", "null"], minLength: 1, maxLength: 2_000 },
    evidence: { oneOf: [fusionRunEvidenceSchema, { type: "null" }] },
    model: fusionModelIdSchema,
    pending: { type: "boolean", const: false },
    recovery: { oneOf: [fusionRunRecoverySchema, { type: "null" }] },
  },
  additionalProperties: false,
};

const fusionRunCreateRequestSchema = {
  type: "object",
  description:
    "Completed Fusion result to retain for the current browser session and workspace. User identity and workspace ownership are derived server-side. API keys, Authorization values, credential references, and provider secrets are not accepted.",
  required: [
    "candidates",
    "degradationReason",
    "fused",
    "fuserModel",
    "preset",
    "prompt",
    "selectedModels",
    "status",
  ],
  properties: {
    candidates: {
      type: "array",
      minItems: 2,
      maxItems: 8,
      items: fusionRunResultSchema,
      description:
        "Exactly one terminal result for each selected model. Candidates plus fused must encode to at most 256 KiB.",
    },
    degradationReason: {
      type: ["string", "null"],
      enum: ["judge_failed", null],
    },
    fused: fusionRunResultSchema,
    fuserModel: fusionModelIdSchema,
    preset: {
      type: "string",
      enum: ["quality", "budget", "fast", "custom"],
    },
    prompt: { type: "string", minLength: 1, maxLength: 20_000 },
    selectedModels: {
      type: "array",
      minItems: 2,
      maxItems: 8,
      uniqueItems: true,
      items: fusionModelIdSchema,
    },
    status: { type: "string", enum: ["completed", "degraded"] },
  },
  additionalProperties: false,
};

const fusionRunSchema = {
  ...fusionRunCreateRequestSchema,
  description:
    "A session-owned Fusion history record. This Dashboard endpoint is not part of the public OpenAI-compatible API.",
  required: [
    ...fusionRunCreateRequestSchema.required,
    "createdAt",
    "id",
    "updatedAt",
    "userId",
    "workspaceId",
  ],
  properties: {
    ...fusionRunCreateRequestSchema.properties,
    createdAt: { type: "string", format: "date-time" },
    id: fusionRunIdSchema,
    updatedAt: { type: "string", format: "date-time" },
    userId: fusionRunIdSchema,
    workspaceId: fusionRunIdSchema,
  },
};

const fusionRunListResponseSchema = {
  type: "object",
  required: ["data", "object"],
  properties: {
    data: { type: "array", maxItems: 30, items: fusionRunSchema },
    object: { type: "string", const: "fusion_run_list" },
  },
  additionalProperties: false,
};

const fusionRunResponseSchema = {
  type: "object",
  required: ["data", "object"],
  properties: {
    data: fusionRunSchema,
    object: { type: "string", const: "fusion_run" },
  },
  additionalProperties: false,
};

const fusionRunDeleteResponseSchema = {
  type: "object",
  required: ["deleted", "id", "object"],
  properties: {
    deleted: { type: "boolean", const: true },
    id: fusionRunIdSchema,
    object: { type: "string", const: "fusion_run_delete_receipt" },
  },
  additionalProperties: false,
};

const fusionRunPrivateResponseHeaders = {
  "cache-control": {
    description:
      "Private Fusion history is never stored by browser or shared caches.",
    schema: { type: "string", enum: ["private, no-store"] },
  },
  vary: {
    description: "Responses vary on the Better Auth session cookie.",
    schema: { type: "string", enum: ["Cookie"] },
  },
};

const observabilityDestinationControlPlaneOnlyTypes = [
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
] as const;

const observabilitySecretHeadersWriteSchema = {
  type: "object",
  description:
    "Secret-bearing outbound HTTP headers. Values are encrypted at rest, are write-only in requests, and are returned only as masked values.",
  additionalProperties: { type: "string" },
  writeOnly: true,
};

const observabilityWebhookConfigWriteSchema = {
  type: "object",
  required: ["url"],
  properties: {
    headers: observabilitySecretHeadersWriteSchema,
    signing_secret: {
      type: "string",
      minLength: 32,
      maxLength: 512,
      description:
        "Optional webhook HMAC signing secret. It is encrypted at rest, write-only, and never returned in plaintext.",
      writeOnly: true,
    },
    url: {
      type: "string",
      format: "uri",
      description:
        "Public HTTPS webhook URL on port 443 without embedded credentials.",
    },
  },
  additionalProperties: false,
};

const observabilityOtlpHttpConfigWriteSchema = {
  type: "object",
  required: ["endpoint", "headers"],
  properties: {
    endpoint: {
      type: "string",
      format: "uri",
      description:
        "Public OTLP/HTTP logs endpoint using HTTPS on port 443, without embedded credentials, query parameters, or fragments, and with a path ending in /v1/logs.",
    },
    headers: observabilitySecretHeadersWriteSchema,
  },
  additionalProperties: false,
};

const observabilityDatadogHttpConfigWriteSchema = {
  type: "object",
  required: ["endpoint", "headers"],
  properties: {
    endpoint: {
      type: "string",
      format: "uri",
      description:
        "Public Datadog HTTP logs intake endpoint using HTTPS on port 443, without embedded credentials, query parameters, or fragments, and with a path ending in /api/v2/logs.",
    },
    headers: {
      ...observabilitySecretHeadersWriteSchema,
      description:
        "Secret-bearing Datadog intake headers. A non-placeholder DD-API-KEY is required at runtime; values are encrypted at rest, write-only, and returned only as masked values.",
    },
  },
  additionalProperties: false,
};

const observabilityNewRelicHttpConfigWriteSchema = {
  type: "object",
  required: ["endpoint", "headers"],
  properties: {
    endpoint: {
      type: "string",
      format: "uri",
      description:
        "New Relic HTTP Logs endpoint using HTTPS on port 443 at log-api.newrelic.com or log-api.eu.newrelic.com with the exact path /log/v1.",
    },
    headers: {
      ...observabilitySecretHeadersWriteSchema,
      description:
        "Secret-bearing New Relic intake headers. Exactly one non-placeholder Api-Key header is required at runtime; values are encrypted at rest, write-only, and returned only as masked values.",
    },
  },
  additionalProperties: false,
};

const observabilityGrafanaHttpConfigWriteSchema = {
  type: "object",
  required: ["endpoint", "headers"],
  properties: {
    endpoint: {
      type: "string",
      format: "uri",
      description:
        "Grafana Cloud OTLP/HTTP Logs endpoint using HTTPS on port 443 at an official otlp-gateway-prod-*.grafana.net host with the exact path /otlp/v1/logs.",
    },
    headers: {
      ...observabilitySecretHeadersWriteSchema,
      description:
        "Secret-bearing Grafana Cloud intake headers. Exactly one non-placeholder Basic Authorization header is required at runtime; values are encrypted at rest, write-only, and returned only as masked values.",
    },
  },
  additionalProperties: false,
};

const observabilityPosthogHttpConfigWriteSchema = {
  type: "object",
  required: ["endpoint", "projectKey"],
  properties: {
    endpoint: {
      type: "string",
      format: "uri",
      description:
        "PostHog Cloud batch endpoint using HTTPS on port 443 at us.i.posthog.com or eu.i.posthog.com with the exact path /batch/.",
    },
    projectKey: {
      type: "string",
      minLength: 20,
      maxLength: 256,
      pattern: "^phc_[A-Za-z0-9_-]+$",
      description:
        "PostHog project API key. It is encrypted at rest, write-only, and never returned in plaintext.",
      writeOnly: true,
    },
  },
  additionalProperties: false,
};

const observabilityDestinationSharedMutationProperties = {
  api_key_hashes: { type: ["array", "null"], items: { type: "string" } },
  enabled: { type: "boolean" },
  filter_rules: { type: ["object", "null"], additionalProperties: true },
  name: { type: ["string", "null"], maxLength: 100 },
  privacy_mode: { type: "boolean" },
  sampling_rate: { type: "number", minimum: 0, maximum: 1 },
  workspace_id: { type: "string" },
};

function observabilityDestinationCreateVariant(
  type: string | readonly string[],
  config: JsonSchema,
  description?: string,
) {
  return {
    type: "object",
    ...(description ? { description } : {}),
    required: ["type", "name", "config"],
    properties: {
      ...observabilityDestinationSharedMutationProperties,
      config,
      type: {
        type: "string",
        enum: typeof type === "string" ? [type] : [...type],
      },
    },
    additionalProperties: false,
  };
}

const observabilityMaskedHeadersResponseSchema = {
  type: "object",
  description:
    "Header names may be returned, but every secret-bearing value is replaced with ****.",
  additionalProperties: { type: "string", enum: ["****"] },
  readOnly: true,
};

const observabilityDestinationSchema = {
  type: "object",
  properties: {
    api_key_hashes: { type: ["array", "null"], items: { type: "string" } },
    config: {
      type: "object",
      description:
        "Encrypted destination configuration with secret-like values masked. Header values and signing secrets are never returned in plaintext.",
      properties: {
        headers: observabilityMaskedHeadersResponseSchema,
        signing_secret: {
          type: "string",
          enum: ["****"],
          readOnly: true,
        },
      },
      additionalProperties: true,
    },
    created_at: { type: "string" },
    enabled: { type: "boolean" },
    filter_rules: { type: ["object", "null"], additionalProperties: true },
    id: { type: "string" },
    last_delivery_at: { type: ["string", "null"], format: "date-time" },
    last_delivery_error_code: {
      type: ["string", "null"],
      enum: ["timeout", "rejected", "network", "unknown", null],
    },
    last_delivery_status: {
      type: ["string", "null"],
      enum: ["delivered", "failed", null],
    },
    name: { type: ["string", "null"] },
    privacy_mode: { type: "boolean" },
    sampling_rate: { type: "number" },
    type: { type: "string" },
    updated_at: { type: "string" },
    workspace_id: { type: "string" },
  },
  additionalProperties: true,
};

const observabilityDestinationListResponseSchema = {
  type: "object",
  required: ["data", "total_count"],
  properties: {
    data: { type: "array", items: observabilityDestinationSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
    total_count: { type: "integer" },
  },
  additionalProperties: true,
};

const observabilityDeliveryHistoryItemSchema = {
  type: "object",
  required: ["attempt_count", "error_code", "occurred_at", "status"],
  properties: {
    attempt_count: { type: "integer", minimum: 1, maximum: 3 },
    error_code: {
      type: ["string", "null"],
      enum: ["timeout", "rejected", "network", "unknown", null],
    },
    occurred_at: { type: "string", format: "date-time" },
    status: { type: "string", enum: ["delivered", "failed"] },
  },
  additionalProperties: false,
};

const observabilityDeliveryHistoryListResponseSchema = {
  type: "object",
  required: ["data", "has_more", "limit", "object", "offset", "total_count"],
  properties: {
    data: { type: "array", items: observabilityDeliveryHistoryItemSchema },
    has_more: { type: "boolean" },
    limit: { type: "integer", minimum: 1, maximum: 100 },
    object: { type: "string", const: "observability_delivery_history" },
    offset: { type: "integer", minimum: 0 },
    total_count: { type: "integer", minimum: 0, maximum: 100 },
  },
  additionalProperties: false,
};

const observabilityDestinationAuditEventSchema = {
  type: "object",
  required: ["action", "actor_user_id", "destination_id", "occurred_at"],
  properties: {
    action: {
      type: "string",
      enum: ["created", "enabled", "disabled", "deleted"],
    },
    actor_user_id: { type: ["string", "null"] },
    destination_id: { type: "string" },
    occurred_at: { type: "string", format: "date-time" },
  },
  additionalProperties: false,
};

const observabilityDestinationAuditEventListResponseSchema = {
  type: "object",
  required: ["data", "has_more", "limit", "object", "offset", "total_count"],
  properties: {
    data: {
      type: "array",
      items: observabilityDestinationAuditEventSchema,
    },
    has_more: { type: "boolean" },
    limit: { type: "integer", minimum: 1, maximum: 100 },
    object: {
      type: "string",
      const: "observability_destination_audit_events",
    },
    offset: { type: "integer", minimum: 0 },
    total_count: { type: "integer", minimum: 0 },
  },
  additionalProperties: false,
};

const observabilityDestinationResponseSchema = {
  type: "object",
  required: ["data"],
  properties: {
    data: observabilityDestinationSchema,
  },
  additionalProperties: true,
};

const observabilityDestinationRequestSchema = {
  discriminator: {
    propertyName: "type",
  },
  oneOf: [
    observabilityDestinationCreateVariant(
      "webhook",
      observabilityWebhookConfigWriteSchema,
    ),
    observabilityDestinationCreateVariant(
      "otel-collector",
      observabilityOtlpHttpConfigWriteSchema,
    ),
    observabilityDestinationCreateVariant(
      "datadog",
      observabilityDatadogHttpConfigWriteSchema,
    ),
    observabilityDestinationCreateVariant(
      "newrelic",
      observabilityNewRelicHttpConfigWriteSchema,
    ),
    observabilityDestinationCreateVariant(
      "grafana",
      observabilityGrafanaHttpConfigWriteSchema,
    ),
    observabilityDestinationCreateVariant(
      "posthog",
      observabilityPosthogHttpConfigWriteSchema,
    ),
    observabilityDestinationCreateVariant(
      observabilityDestinationControlPlaneOnlyTypes,
      { type: "object", additionalProperties: true },
      "Accepted for encrypted control-plane storage only. This release does not provide a runtime delivery adapter for these destination types.",
    ),
  ],
};

const observabilityDestinationUpdateRequestSchema = {
  type: "object",
  required: [],
  properties: {
    ...Object.fromEntries(
      Object.entries(observabilityDestinationSharedMutationProperties).filter(
        ([key]) => key !== "workspace_id",
      ),
    ),
    config: {
      description:
        "Replacement encrypted configuration. Its shape must match the destination type selected at creation; control-plane-only destination types remain accepted without implying runtime delivery support.",
      anyOf: [
        observabilityWebhookConfigWriteSchema,
        observabilityOtlpHttpConfigWriteSchema,
        observabilityDatadogHttpConfigWriteSchema,
        observabilityNewRelicHttpConfigWriteSchema,
        observabilityGrafanaHttpConfigWriteSchema,
        observabilityPosthogHttpConfigWriteSchema,
        { type: "object", additionalProperties: true },
      ],
    },
  },
  additionalProperties: false,
};

const byokDeleteResponseSchema = {
  type: "object",
  required: ["deleted"],
  properties: {
    deleted: { type: "boolean" },
  },
};

const apiKeyOperationFailureDiagnosticSchema = {
  type: "object",
  required: [
    "endpoint",
    "error",
    "method",
    "next_actions",
    "object",
    "operation",
    "readiness_endpoint",
    "retry_request",
    "retryable",
    "status",
    "support_owner",
    "support_ticket_request",
    "support_ticket_endpoint",
  ],
  properties: {
    endpoint: { type: "string", enum: ["/api/keys"] },
    error: { type: "string" },
    method: { type: "string", enum: ["GET", "POST", "PATCH", "DELETE"] },
    next_actions: { type: "array", items: { type: "string" } },
    object: {
      type: "string",
      enum: ["api_key_operation_failure_diagnostic"],
    },
    operation: {
      type: "string",
      enum: ["create", "delete", "read", "update"],
    },
    readiness_endpoint: { type: "string", enum: ["/api/keys"] },
    retry_request: {
      type: "object",
      required: ["body_required", "endpoint", "method", "next_operator_step"],
      properties: {
        body_required: { type: "boolean" },
        endpoint: { type: "string", enum: ["/api/keys"] },
        method: { type: "string", enum: ["GET", "POST", "PATCH", "DELETE"] },
        next_operator_step: { type: "string" },
      },
      additionalProperties: false,
    },
    retryable: { type: "boolean" },
    status: { type: "integer" },
    support_owner: { type: "string", enum: ["api_keys"] },
    support_ticket_request: {
      type: "object",
      required: ["body_template", "endpoint", "method", "next_operator_step"],
      properties: {
        body_template: {
          type: "object",
          required: ["action", "diagnostic_source", "evidence_hrefs"],
          properties: {
            action: {
              type: "string",
              enum: ["record_api_key_create_failure"],
            },
            diagnostic_source: {
              type: "string",
              enum: ["dashboard.api_key_create_failure_diagnostic"],
            },
            evidence_hrefs: { type: "array", items: { type: "string" } },
          },
          additionalProperties: false,
        },
        endpoint: {
          type: "string",
          enum: ["/api/billing/support-tickets"],
        },
        method: { type: "string", enum: ["POST"] },
        next_operator_step: { type: "string" },
      },
      additionalProperties: false,
    },
    support_ticket_endpoint: {
      type: "string",
      enum: ["/api/billing/support-tickets"],
    },
  },
  additionalProperties: false,
};

const apiKeyOperationFailureResponseSchema = {
  type: "object",
  required: ["code", "error", "support_diagnostic"],
  properties: {
    code: { type: "string", enum: ["api_key_operation_failed"] },
    error: { type: "string" },
    support_diagnostic: apiKeyOperationFailureDiagnosticSchema,
  },
  additionalProperties: false,
};

const dashboardApiKeyCreateAuthenticatedSmokePlanSchema = {
  type: "object",
  required: [
    "next_operator_step",
    "object",
    "purpose",
    "requires",
    "steps",
    "success_criteria",
  ],
  properties: {
    next_operator_step: { type: "string" },
    object: {
      type: "string",
      enum: ["dashboard_api_key_create_authenticated_smoke_plan"],
    },
    purpose: { type: "string" },
    requires: {
      type: "object",
      required: [
        "authenticated_session_cookie",
        "database",
        "one_time_plaintext_key",
      ],
      properties: {
        authenticated_session_cookie: { type: "boolean", enum: [true] },
        database: { type: "string" },
        one_time_plaintext_key: { type: "string" },
      },
      additionalProperties: false,
    },
    steps: {
      type: "array",
      minItems: 4,
      items: {
        type: "object",
        required: [
          "authentication",
          "endpoint",
          "expected_object",
          "method",
          "name",
          "rank",
        ],
        properties: {
          action: {
            type: "string",
            enum: ["record_api_key_models_probe_failure"],
          },
          authentication: { type: "string" },
          endpoint: {
            type: "string",
            enum: ["/api/keys", "/v1/models", "/api/billing/support-tickets"],
          },
          expected_object: {
            type: "string",
            enum: [
              "dashboard_api_keys_readiness",
              "dashboard_api_key_create_success",
              "list",
              "billing_support_api_key_models_probe_failure_receipt",
            ],
          },
          forbidden_created_key_fields: {
            type: "array",
            items: {
              type: "string",
              enum: ["plaintextKey", "plaintext_key", "api_key"],
            },
          },
          forbidden_probe_receipt_fields: {
            type: "array",
            items: {
              type: "string",
              enum: ["plaintextKey", "plaintext_key", "api_key"],
            },
          },
          method: { type: "string", enum: ["GET", "POST"] },
          name: {
            type: "string",
            enum: [
              "readiness",
              "create_key",
              "models_probe",
              "support_probe_failure_handoff",
            ],
          },
          rank: { type: "integer", minimum: 1 },
          receipt_object: {
            type: "string",
            enum: ["dashboard_api_key_models_probe_receipt"],
          },
          required_fields: {
            type: "array",
            items: { type: "string" },
          },
        },
        additionalProperties: false,
      },
    },
    success_criteria: { type: "array", items: { type: "string" } },
  },
  additionalProperties: false,
};

const dashboardApiKeyAutomationExecutionPolicySchema: JsonSchema = {
  type: "object",
  required: [
    "automated_execution_allowed",
    "next_operator_step",
    "object",
    "requires_explicit_operator_authorization",
    "restricted_actions",
  ],
  properties: {
    automated_execution_allowed: {
      type: "boolean",
      enum: [false],
    },
    next_operator_step: { type: "string" },
    object: {
      type: "string",
      enum: ["dashboard_api_key_automation_execution_policy"],
    },
    requires_explicit_operator_authorization: {
      type: "boolean",
      enum: [true],
    },
    restricted_actions: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      uniqueItems: true,
      items: {
        type: "string",
        enum: [
          "create_api_key",
          "provider_models_probe",
          "provider_chat_completion",
          "record_smoke_evidence",
        ],
      },
    },
  },
  additionalProperties: false,
};

const dashboardApiKeysReadinessSchema = {
  type: "object",
  required: [
    "controls",
    "create_contract",
    "default_workspace",
    "key_counts",
    "key_limit_summary",
    "key_limit_support",
    "keys",
    "object",
    "production_readiness_gate",
    "readiness",
    "workspace_counts",
  ],
  properties: {
    controls: {
      type: "object",
      required: [
        "can_create_key",
        "create_endpoint",
        "support_diagnostic_endpoint",
        "workspace_required",
      ],
      properties: {
        can_create_key: { type: "boolean" },
        create_endpoint: { type: "string", enum: ["/api/keys"] },
        support_diagnostic_endpoint: {
          type: "string",
          enum: ["/api/billing/support-tickets"],
        },
        workspace_required: { type: "boolean" },
      },
      additionalProperties: false,
    },
    create_contract: {
      type: "object",
      required: [
        "authenticated_smoke",
        "created_key_plaintext_policy",
        "expected_success_object",
        "required_success_fields",
        "safe_created_key_fields",
        "support_ticket_endpoint",
        "verification_endpoint",
      ],
      properties: {
        authenticated_smoke: dashboardApiKeyCreateAuthenticatedSmokePlanSchema,
        created_key_plaintext_policy: { type: "string" },
        expected_success_object: {
          type: "string",
          enum: ["dashboard_api_key_create_success"],
        },
        required_success_fields: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "object",
              "id",
              "name",
              "plaintextKey",
              "created_key",
              "create_receipt",
              "readiness",
            ],
          },
        },
        safe_created_key_fields: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "id",
              "name",
              "key_prefix",
              "key_last4",
              "workspace_id",
              "monthly_budget_micro_usd",
              "requests_per_minute",
              "allowed_models",
              "budget_reset_interval",
              "include_byok_usage_in_limits",
              "can_manage_keys",
              "created_at",
              "disabled_at",
              "expires_at",
              "hash",
            ],
          },
        },
        support_ticket_endpoint: {
          type: "string",
          enum: ["/api/billing/support-tickets"],
        },
        verification_endpoint: { type: "string", enum: ["/v1/models"] },
      },
      additionalProperties: false,
    },
    default_workspace: {
      type: "object",
      required: ["id", "name", "slug"],
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        slug: { type: "string" },
      },
      additionalProperties: false,
    },
    key_counts: {
      type: "object",
      required: ["active", "total"],
      properties: {
        active: { type: "integer" },
        total: { type: "integer" },
      },
      additionalProperties: false,
    },
    keys: {
      type: "array",
      items: {
        type: "object",
        required: [
          "budget_exhausted",
          "budget_remaining_micro_usd",
          "budget_used_micro_usd",
          "can_manage_keys",
          "disabled_at",
          "expires_at",
          "id",
          "include_byok_usage_in_limits",
          "key_last4",
          "key_prefix",
          "monthly_budget_micro_usd",
          "name",
          "requests_per_minute",
          "workspace_id",
        ],
        properties: {
          budget_exhausted: { type: "boolean" },
          budget_remaining_micro_usd: { type: ["integer", "null"] },
          budget_used_micro_usd: { type: ["integer", "null"] },
          budget_known_used_micro_usd: { type: "integer" },
          unknown_cost_requests: { type: "integer", minimum: 0 },
          can_manage_keys: { type: "boolean" },
          disabled_at: { type: ["string", "null"], format: "date-time" },
          expires_at: { type: ["string", "null"], format: "date-time" },
          id: { type: "string" },
          include_byok_usage_in_limits: { type: "boolean" },
          key_last4: { type: "string" },
          key_prefix: { type: "string" },
          monthly_budget_micro_usd: { type: ["integer", "null"] },
          name: { type: "string" },
          requests_per_minute: { type: ["integer", "null"] },
          workspace_id: { type: ["string", "null"] },
        },
        additionalProperties: false,
      },
    },
    key_limit_summary: {
      type: "object",
      required: [
        "active_keys",
        "budgeted_keys",
        "byok_excluded_from_limits",
        "exhausted_budget_keys",
        "object",
        "rate_limited_keys",
        "total_budget_remaining_micro_usd",
        "total_budget_used_micro_usd",
        "total_monthly_budget_micro_usd",
        "unlimited_active_keys",
      ],
      properties: {
        active_keys: { type: "integer" },
        budgeted_keys: { type: "integer" },
        byok_excluded_from_limits: { type: "integer" },
        exhausted_budget_keys: { type: "integer" },
        object: {
          type: "string",
          enum: ["dashboard_api_key_limit_summary"],
        },
        rate_limited_keys: { type: "integer" },
        total_budget_remaining_micro_usd: { type: ["integer", "null"] },
        total_budget_used_micro_usd: { type: ["integer", "null"] },
        total_budget_known_used_micro_usd: { type: "integer" },
        unknown_cost_requests: { type: "integer", minimum: 0 },
        total_monthly_budget_micro_usd: { type: "integer" },
        unlimited_active_keys: { type: "integer" },
      },
      additionalProperties: false,
    },
    key_limit_support: {
      type: "object",
      required: [
        "evidence_hrefs",
        "next_operator_step",
        "object",
        "risk_codes",
        "support_ticket_href",
      ],
      properties: {
        evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
        next_operator_step: { type: "string" },
        object: {
          type: "string",
          enum: ["dashboard_api_key_limit_support"],
        },
        risk_codes: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "unknown_cost",
              "budget_exhausted",
              "byok_excluded_from_limits",
              "unlimited_active_keys",
            ],
          },
        },
        support_ticket_href: { type: "string" },
      },
      additionalProperties: false,
    },
    object: { type: "string", enum: ["dashboard_api_keys_readiness"] },
    production_readiness_gate: {
      type: "object",
      required: [
        "automation_execution_policy",
        "audit_hrefs",
        "closeout_status",
        "create_key_allowed_now",
        "evidence_required",
        "launch_blocker_codes",
        "limit_risk_review_required",
        "models_probe_evidence",
        "models_probe_evidence_request",
        "models_probe_operator_packet",
        "models_probe_required_after_create",
        "next_operator_step",
        "object",
        "preflight_items",
        "preflight_summary",
        "production_launch_allowed_now",
        "readiness_review_request",
        "risk_codes",
        "support_ticket_href",
        "verification_commands",
      ],
      properties: {
        automation_execution_policy:
          dashboardApiKeyAutomationExecutionPolicySchema,
        audit_hrefs: { type: "array", items: { type: "string" } },
        closeout_status: {
          type: "string",
          enum: ["ready", "review_required"],
        },
        create_key_allowed_now: { type: "boolean" },
        evidence_required: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "dashboard_api_keys_readiness",
              "dashboard_api_key_create_success",
              "dashboard_api_key_create_authenticated_smoke_plan",
              "dashboard_api_key_create_authenticated_smoke_result",
              "dashboard_api_key_models_probe_receipt",
              "dashboard_api_key_first_chat_receipt",
              "dashboard_api_key_first_chat_debit_evidence",
              "dashboard_api_key_models_probe_operator_packet",
              "dashboard_api_key_production_first_chat_evidence",
              "dashboard_api_key_production_first_chat_debit_evidence",
              "dashboard_api_key_production_probe_evidence",
              "dashboard_api_key_limit_summary",
              "dashboard_api_key_limit_support",
            ],
          },
        },
        launch_blocker_codes: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "budget_exhausted",
              "byok_excluded_from_limits",
              "first_chat_debit_pending",
              "first_chat_pending",
              "models_probe_pending",
              "unlimited_active_keys",
            ],
          },
        },
        limit_risk_review_required: { type: "boolean" },
        models_probe_evidence: {
          type: "object",
          required: [
            "action_log_id",
            "api_key_id",
            "checked_at",
            "evidence_href",
            "first_chat_completion_satisfied",
            "first_chat_debit_evidence",
            "first_chat_evidence",
            "key_last4",
            "model_count",
            "next_operator_step",
            "object",
            "source",
            "status",
          ],
          properties: {
            action_log_id: { type: "string", nullable: true },
            api_key_id: { type: "string", nullable: true },
            checked_at: { type: "string", nullable: true },
            evidence_href: { type: "string", nullable: true },
            first_chat_completion_satisfied: { type: "boolean" },
            first_chat_debit_evidence: {
              type: "object",
              additionalProperties: false,
              required: [
                "billing_ledger_href",
                "credits_balance_after_micro_usd",
                "credits_href",
                "evidence_ready",
                "generation_href",
                "generation_id",
                "next_operator_step",
                "object",
                "usage_cost_micro_usd",
                "usage_cost_present",
                "wallet_balance_header_present",
              ],
              properties: {
                billing_ledger_href: { type: "string", nullable: true },
                credits_balance_after_micro_usd: {
                  type: "integer",
                  nullable: true,
                },
                credits_href: { type: "string", nullable: true },
                evidence_ready: { type: "boolean" },
                generation_href: { type: "string", nullable: true },
                generation_id: { type: "string", nullable: true },
                next_operator_step: { type: "string" },
                object: {
                  type: "string",
                  enum: [
                    "dashboard_api_key_production_first_chat_debit_evidence",
                  ],
                },
                usage_cost_micro_usd: { type: "integer", nullable: true },
                usage_cost_present: { type: "boolean" },
                wallet_balance_header_present: { type: "boolean" },
              },
            },
            first_chat_evidence: {
              type: "object",
              additionalProperties: false,
              required: [
                "endpoint",
                "evidence_ready",
                "expected_object",
                "next_operator_step",
                "object",
                "status",
                "usage_evidence_present",
              ],
              properties: {
                endpoint: { type: "string", nullable: true },
                evidence_ready: { type: "boolean" },
                expected_object: { type: "string", nullable: true },
                next_operator_step: { type: "string" },
                object: {
                  type: "string",
                  enum: ["dashboard_api_key_production_first_chat_evidence"],
                },
                status: {
                  type: "string",
                  enum: [
                    "blocked",
                    "failed",
                    "missing",
                    "not_applicable",
                    "passed",
                  ],
                },
                usage_evidence_present: { type: "boolean" },
              },
            },
            key_last4: { type: "string", nullable: true },
            model_count: { type: "integer", nullable: true },
            next_operator_step: { type: "string" },
            object: {
              type: "string",
              enum: ["dashboard_api_key_production_probe_evidence"],
            },
            source: {
              type: "string",
              enum: [
                "api_key_authenticated_smoke",
                "api_key_models_probe_failure",
                "none",
              ],
            },
            status: { type: "string", enum: ["passed", "pending"] },
          },
          additionalProperties: false,
        },
        models_probe_evidence_request: {
          type: "object",
          required: [
            "body_template",
            "endpoint",
            "method",
            "next_operator_step",
            "requires_successful_models_probe",
            "required_objects",
            "status",
          ],
          properties: {
            body_template: {
              type: "object",
              required: ["action", "evidence_hrefs", "operator_note"],
              properties: {
                action: {
                  type: "string",
                  enum: ["record_api_key_authenticated_smoke_result"],
                },
                evidence_hrefs: { type: "array", items: { type: "string" } },
                operator_note: { type: "string" },
              },
              additionalProperties: false,
            },
            endpoint: {
              type: "string",
              enum: ["/api/billing/support-tickets"],
            },
            method: { type: "string", enum: ["POST"] },
            next_operator_step: { type: "string" },
            requires_successful_models_probe: { type: "boolean" },
            required_objects: {
              type: "array",
              items: {
                type: "string",
                enum: [
                  "dashboard_api_key_create_authenticated_smoke_result",
                  "dashboard_api_key_models_probe_receipt",
                  "dashboard_api_key_first_chat_receipt",
                  "dashboard_api_key_first_chat_debit_evidence",
                ],
              },
            },
            status: { type: "string", enum: ["pending", "satisfied"] },
          },
          additionalProperties: false,
        },
        models_probe_operator_packet: {
          type: "object",
          required: [
            "acceptance_checks",
            "blocker_code",
            "evidence_hrefs",
            "next_operator_step",
            "object",
            "status",
            "support_submit_request",
            "test_request",
          ],
          properties: {
            acceptance_checks: { type: "array", items: { type: "string" } },
            blocker_code: {
              type: "string",
              enum: ["models_probe_pending"],
              nullable: true,
            },
            evidence_hrefs: { type: "array", items: { type: "string" } },
            next_operator_step: { type: "string" },
            object: {
              type: "string",
              enum: ["dashboard_api_key_models_probe_operator_packet"],
            },
            status: { type: "string", enum: ["pending", "satisfied"] },
            support_submit_request: {
              type: "object",
              required: [
                "body_template",
                "endpoint",
                "method",
                "required_objects",
              ],
              properties: {
                body_template: {
                  type: "object",
                  required: ["action", "evidence_hrefs", "operator_note"],
                  properties: {
                    action: {
                      type: "string",
                      enum: ["record_api_key_authenticated_smoke_result"],
                    },
                    evidence_hrefs: {
                      type: "array",
                      items: { type: "string" },
                    },
                    operator_note: { type: "string" },
                  },
                  additionalProperties: false,
                },
                endpoint: {
                  type: "string",
                  enum: ["/api/billing/support-tickets"],
                },
                method: { type: "string", enum: ["POST"] },
                required_objects: {
                  type: "array",
                  items: {
                    type: "string",
                    enum: [
                      "dashboard_api_key_create_authenticated_smoke_result",
                      "dashboard_api_key_models_probe_receipt",
                      "dashboard_api_key_first_chat_receipt",
                      "dashboard_api_key_first_chat_debit_evidence",
                    ],
                  },
                },
              },
              additionalProperties: false,
            },
            test_request: {
              type: "object",
              required: [
                "authorization_header",
                "endpoint",
                "expected_object",
                "method",
                "result_object",
              ],
              properties: {
                authorization_header: { type: "string" },
                endpoint: { type: "string", enum: ["/v1/models"] },
                expected_object: { type: "string", enum: ["list"] },
                method: { type: "string", enum: ["GET"] },
                result_object: {
                  type: "string",
                  enum: ["dashboard_api_key_models_probe_receipt"],
                },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
        models_probe_required_after_create: { type: "boolean" },
        next_operator_step: { type: "string" },
        object: {
          type: "string",
          enum: ["dashboard_api_key_production_readiness_gate"],
        },
        preflight_items: {
          type: "array",
          items: {
            type: "object",
            required: [
              "code",
              "evidence_href",
              "next_operator_step",
              "object",
              "required",
              "status",
            ],
            properties: {
              code: {
                type: "string",
                enum: [
                  "create_success_contract",
                  "default_workspace_ready",
                  "first_chat_after_create",
                  "first_chat_debit_after_create",
                  "limit_controls_review",
                  "models_probe_after_create",
                ],
              },
              evidence_href: { type: "string" },
              next_operator_step: { type: "string" },
              object: {
                type: "string",
                enum: ["dashboard_api_key_production_preflight_item"],
              },
              required: { type: "boolean" },
              status: {
                type: "string",
                enum: ["blocked", "passed", "pending"],
              },
            },
            additionalProperties: false,
          },
        },
        preflight_summary: {
          type: "object",
          required: [
            "blocked_items",
            "object",
            "passed_items",
            "pending_items",
            "total_items",
          ],
          properties: {
            blocked_items: { type: "integer" },
            object: {
              type: "string",
              enum: ["dashboard_api_key_production_preflight_summary"],
            },
            passed_items: { type: "integer" },
            pending_items: { type: "integer" },
            total_items: { type: "integer" },
          },
          additionalProperties: false,
        },
        production_launch_allowed_now: { type: "boolean" },
        readiness_review_request: {
          type: "object",
          required: ["body_template", "endpoint", "method", "required_objects"],
          properties: {
            body_template: {
              type: "object",
              required: [
                "action",
                "evidence_hrefs",
                "key_limit_summary",
                "key_limit_support",
                "operator_note",
              ],
              properties: {
                action: {
                  type: "string",
                  enum: ["record_api_key_limit_readiness_review"],
                },
                evidence_hrefs: { type: "array", items: { type: "string" } },
                key_limit_summary: {
                  type: "object",
                  required: ["object"],
                  properties: {
                    object: {
                      type: "string",
                      enum: ["dashboard_api_key_limit_summary"],
                    },
                  },
                  additionalProperties: true,
                },
                key_limit_support: {
                  type: "object",
                  required: ["object"],
                  properties: {
                    object: {
                      type: "string",
                      enum: ["dashboard_api_key_limit_support"],
                    },
                  },
                  additionalProperties: true,
                },
                operator_note: { type: "string" },
              },
              additionalProperties: false,
            },
            endpoint: {
              type: "string",
              enum: ["/api/billing/support-tickets"],
            },
            method: { type: "string", enum: ["POST"] },
            required_objects: {
              type: "array",
              items: {
                type: "string",
                enum: [
                  "dashboard_api_key_limit_summary",
                  "dashboard_api_key_limit_support",
                ],
              },
            },
          },
          additionalProperties: false,
        },
        risk_codes: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "budget_exhausted",
              "byok_excluded_from_limits",
              "unlimited_active_keys",
            ],
          },
        },
        support_ticket_href: { type: "string" },
        verification_commands: { type: "array", items: { type: "string" } },
      },
      additionalProperties: false,
    },
    readiness: {
      type: "object",
      required: [
        "code",
        "create_success_contract_required",
        "models_probe_required_after_create",
        "next_action",
      ],
      properties: {
        code: { type: "string", enum: ["ready"] },
        create_success_contract_required: { type: "boolean" },
        models_probe_required_after_create: { type: "boolean" },
        next_action: { type: "string" },
      },
      additionalProperties: false,
    },
    workspace_counts: {
      type: "object",
      required: ["total"],
      properties: { total: { type: "integer" } },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

const dashboardApiKeyWriteRequestSchema = {
  type: "object",
  properties: {
    allowedModels: {
      oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
    },
    budgetResetInterval: {
      type: "string",
      enum: ["daily", "weekly", "monthly"],
    },
    canManageKeys: { type: "boolean" },
    disabled: { type: "boolean" },
    expiresAt: { type: ["string", "null"], format: "date-time" },
    id: { type: "string" },
    includeByokUsageInLimits: { type: "boolean" },
    monthlyBudgetUsd: { type: "number", minimum: 0 },
    name: { type: "string", maxLength: 80 },
    requestsPerMinute: { type: "integer", minimum: 1 },
    tokensPerMinute: { type: "integer", minimum: 1 },
    workspace_id: { type: ["string", "null"] },
    workspaceId: { type: ["string", "null"] },
  },
  additionalProperties: false,
};

const dashboardApiKeyScopeUpdateReceiptSchema = {
  type: "object",
  required: [
    "allowed_model_count",
    "allowed_models",
    "api_key_id",
    "dashboard_href",
    "empty_allowed_models_behavior",
    "mode",
    "next_actions",
    "object",
    "playground_href",
    "recovery_hrefs",
    "test_request",
    "ui_selector",
    "workspace_id",
  ],
  properties: {
    allowed_model_count: { type: "integer" },
    allowed_models: { type: "array", items: { type: "string" } },
    api_key_id: { type: "string" },
    dashboard_href: { type: "string", enum: ["/dashboard#api-keys"] },
    empty_allowed_models_behavior: {
      type: "string",
      enum: ["all_models_allowed"],
    },
    key_last4: { type: ["string", "null"] },
    key_prefix: { type: ["string", "null"] },
    mode: { type: "string", enum: ["all_models", "scoped_models"] },
    name: { type: "string" },
    next_actions: {
      type: "array",
      items: {
        type: "string",
        enum: [
          "test_updated_scope",
          "open_playground",
          "verify_usage_after_first_success",
        ],
      },
    },
    object: {
      type: "string",
      enum: ["dashboard_api_key_scope_update_receipt"],
    },
    playground_href: { type: "string" },
    recovery_hrefs: {
      type: "object",
      required: ["create_scoped_key", "edit_key_scope", "open_playground"],
      properties: {
        create_scoped_key: {
          type: "string",
          enum: ["/dashboard#api-key-create"],
        },
        edit_key_scope: { type: "string", enum: ["/dashboard#api-keys"] },
        open_playground: { type: "string" },
      },
      additionalProperties: false,
    },
    test_request: {
      type: "object",
      required: [
        "endpoint",
        "expected_object",
        "method",
        "model",
        "request_body_summary",
      ],
      properties: {
        endpoint: { type: "string", enum: ["/v1/chat/completions"] },
        expected_object: { type: "string", enum: ["chat.completion"] },
        method: { type: "string", enum: ["POST"] },
        model: { type: "string" },
        request_body_summary: {
          type: "object",
          required: ["max_tokens", "message_count", "model"],
          properties: {
            max_tokens: { type: "integer" },
            message_count: { type: "integer" },
            model: { type: "string" },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    ui_selector: {
      type: "string",
      enum: ["[data-dashboard-api-key-scope-update-receipt]"],
    },
    workspace_id: { type: ["string", "null"] },
  },
  additionalProperties: false,
};

const dashboardApiKeyWriteResponseSchema = {
  type: "object",
  required: [
    "authenticated_smoke",
    "create_receipt",
    "created_key",
    "id",
    "name",
    "object",
    "readiness",
  ],
  properties: {
    allowedModels: { type: ["string", "null"] },
    authenticated_smoke: dashboardApiKeyCreateAuthenticatedSmokePlanSchema,
    budgetResetInterval: { type: ["string", "null"] },
    canManageKeys: { type: "boolean" },
    createdAt: { type: "string", format: "date-time" },
    created_key: {
      type: "object",
      required: [
        "hash",
        "id",
        "key_last4",
        "key_prefix",
        "name",
        "workspace_id",
      ],
      properties: {
        allowed_models: { type: ["string", "null"] },
        budget_reset_interval: { type: ["string", "null"] },
        can_manage_keys: { type: "boolean" },
        created_at: { type: "string", format: "date-time" },
        disabled_at: { type: ["string", "null"], format: "date-time" },
        expires_at: { type: ["string", "null"], format: "date-time" },
        hash: { type: "string" },
        id: { type: "string" },
        include_byok_usage_in_limits: { type: "boolean" },
        key_last4: { type: "string" },
        key_prefix: { type: "string" },
        monthly_budget_micro_usd: { type: ["integer", "null"] },
        name: { type: "string" },
        requests_per_minute: { type: ["integer", "null"] },
        workspace_id: { type: ["string", "null"] },
      },
      additionalProperties: false,
    },
    create_receipt: {
      type: "object",
      required: [
        "api_key_id",
        "authenticated_smoke",
        "browser_probe",
        "first_chat_request",
        "key_last4",
        "key_prefix",
        "key_scope",
        "next_actions",
        "object",
        "playground_href",
        "post_create_checklist",
        "sdk",
        "support_handoff",
        "test_request",
        "workspace_id",
      ],
      properties: {
        api_key_id: { type: "string" },
        authenticated_smoke: dashboardApiKeyCreateAuthenticatedSmokePlanSchema,
        browser_probe: {
          type: "object",
          required: [
            "authorization_header",
            "endpoint",
            "expected_object",
            "method",
            "result_object",
          ],
          properties: {
            authorization_header: {
              type: "string",
              enum: ["Bearer <one-time plaintext key>"],
            },
            endpoint: { type: "string", enum: ["/v1/models"] },
            expected_object: { type: "string", enum: ["list"] },
            method: { type: "string", enum: ["GET"] },
            result_object: {
              type: "string",
              enum: ["dashboard_api_key_models_probe_receipt"],
            },
          },
          additionalProperties: false,
        },
        first_chat_request: {
          type: "object",
          required: [
            "curl_command",
            "endpoint",
            "expected_object",
            "method",
            "model",
            "next_actions",
            "object",
            "playground_href",
            "python_openai_snippet",
            "request_body",
          ],
          properties: {
            curl_command: { type: "string" },
            endpoint: { type: "string", enum: ["/v1/chat/completions"] },
            expected_object: { type: "string", enum: ["chat.completion"] },
            method: { type: "string", enum: ["POST"] },
            model: { type: "string" },
            next_actions: { type: "array", items: { type: "string" } },
            object: {
              type: "string",
              enum: ["dashboard_api_key_first_chat_request"],
            },
            playground_href: { type: "string" },
            python_openai_snippet: { type: "string" },
            request_body: {
              type: "object",
              required: ["messages", "model"],
              properties: {
                max_tokens: { type: "integer" },
                messages: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["content", "role"],
                    properties: {
                      content: { type: "string" },
                      role: { type: "string" },
                    },
                    additionalProperties: false,
                  },
                },
                model: { type: "string" },
                temperature: { type: "number" },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
        key_last4: { type: "string" },
        key_prefix: { type: "string" },
        key_scope: {
          type: "object",
          required: [
            "allowed_model_count",
            "allowed_models",
            "empty_allowed_models_behavior",
            "mode",
            "object",
            "recovery_hint",
            "ui_selector",
          ],
          properties: {
            allowed_model_count: { type: "integer" },
            allowed_models: { type: "array", items: { type: "string" } },
            empty_allowed_models_behavior: {
              type: "string",
              enum: ["all_models_allowed"],
            },
            mode: {
              type: "string",
              enum: ["all_models", "scoped_models"],
            },
            object: {
              type: "string",
              enum: ["dashboard_api_key_create_scope_receipt"],
            },
            recovery_hint: { type: "string" },
            ui_selector: {
              type: "string",
              enum: ["[data-dashboard-api-key-create-scope-receipt]"],
            },
          },
          additionalProperties: false,
        },
        next_actions: { type: "array", items: { type: "string" } },
        object: {
          type: "string",
          enum: ["dashboard_api_key_create_receipt"],
        },
        playground_href: { type: "string", enum: ["/playground"] },
        post_create_checklist: {
          type: "object",
          required: [
            "object",
            "required_before_leaving_page",
            "steps",
            "ui_selector",
          ],
          properties: {
            object: {
              type: "string",
              enum: ["dashboard_api_key_post_create_checklist"],
            },
            required_before_leaving_page: {
              type: "array",
              items: {
                type: "string",
                enum: ["copy_secret", "test_models"],
              },
            },
            steps: {
              type: "array",
              items: {
                type: "object",
                required: ["endpoint", "key", "label", "status"],
                properties: {
                  endpoint: { type: ["string", "null"] },
                  key: {
                    type: "string",
                    enum: [
                      "copy_secret",
                      "test_models",
                      "run_first_chat",
                      "open_playground",
                      "verify_usage",
                    ],
                  },
                  label: { type: "string" },
                  status: {
                    type: "string",
                    enum: ["required_now", "recommended_next", "after_success"],
                  },
                },
                additionalProperties: false,
              },
            },
            ui_selector: {
              type: "string",
              enum: ["[data-dashboard-api-key-post-create-checklist]"],
            },
          },
          additionalProperties: false,
        },
        sdk: {
          type: "object",
          required: [
            "base_url",
            "chat_completions_endpoint",
            "models_endpoint",
            "openai_client_base_url",
          ],
          properties: {
            base_url: { type: "string", enum: ["/v1"] },
            chat_completions_endpoint: {
              type: "string",
              enum: ["/v1/chat/completions"],
            },
            models_endpoint: { type: "string", enum: ["/v1/models"] },
            openai_client_base_url: { type: "string" },
          },
          additionalProperties: false,
        },
        support_handoff: {
          type: "object",
          required: [
            "dashboard_href",
            "models_probe_failure_request",
            "support_ticket_endpoint",
          ],
          properties: {
            dashboard_href: {
              type: "string",
              enum: ["/dashboard#api-keys"],
            },
            models_probe_failure_request: {
              type: "object",
              required: [
                "body_template",
                "endpoint",
                "method",
                "next_operator_step",
                "probe_receipt_required_object",
              ],
              properties: {
                body_template: {
                  type: "object",
                  required: ["action", "evidence_hrefs", "operator_note"],
                  properties: {
                    action: {
                      type: "string",
                      enum: ["record_api_key_models_probe_failure"],
                    },
                    evidence_hrefs: {
                      type: "array",
                      items: { type: "string" },
                    },
                    operator_note: { type: "string" },
                  },
                  additionalProperties: false,
                },
                endpoint: {
                  type: "string",
                  enum: ["/api/billing/support-tickets"],
                },
                method: { type: "string", enum: ["POST"] },
                next_operator_step: { type: "string" },
                probe_receipt_required_object: {
                  type: "string",
                  enum: ["dashboard_api_key_models_probe_receipt"],
                },
              },
              additionalProperties: false,
            },
            support_ticket_endpoint: {
              type: "string",
              enum: ["/api/billing/support-tickets"],
            },
          },
          additionalProperties: false,
        },
        test_request: {
          type: "object",
          required: ["endpoint", "method", "next_operator_step"],
          properties: {
            endpoint: { type: "string", enum: ["/v1/models"] },
            method: { type: "string", enum: ["GET"] },
            next_operator_step: { type: "string" },
          },
          additionalProperties: false,
        },
        workspace_id: { type: ["string", "null"] },
      },
      additionalProperties: false,
    },
    disabledAt: { type: ["string", "null"], format: "date-time" },
    expiresAt: { type: ["string", "null"], format: "date-time" },
    id: { type: "string" },
    includeByokUsageInLimits: { type: "boolean" },
    keyLast4: { type: "string" },
    keyPrefix: { type: "string" },
    monthlyBudgetMicroUsd: { type: ["integer", "null"] },
    name: { type: "string" },
    object: {
      type: "string",
      enum: ["dashboard_api_key_create_success"],
    },
    plaintextKey: { type: ["string", "null"] },
    readiness: {
      type: "object",
      required: [
        "code",
        "models_probe_required",
        "next_action",
        "playground_href",
        "smoke_plan_object",
        "support_ticket_endpoint",
        "verification_endpoint",
      ],
      properties: {
        code: { type: "string", enum: ["created"] },
        models_probe_required: { type: "boolean" },
        next_action: { type: "string" },
        playground_href: { type: "string", enum: ["/playground"] },
        smoke_plan_object: {
          type: "string",
          enum: ["dashboard_api_key_create_authenticated_smoke_plan"],
        },
        support_ticket_endpoint: {
          type: "string",
          enum: ["/api/billing/support-tickets"],
        },
        verification_endpoint: { type: "string", enum: ["/v1/models"] },
      },
      additionalProperties: false,
    },
    requestsPerMinute: { type: ["integer", "null"] },
    tokensPerMinute: { type: ["integer", "null"] },
    update_receipt: dashboardApiKeyScopeUpdateReceiptSchema,
    workspaceId: { type: ["string", "null"] },
  },
  additionalProperties: true,
};

function dashboardApiKeyResponses(schema: JsonSchema, successStatus = 200) {
  return {
    [String(successStatus)]: {
      description: "Successful Dashboard API key response.",
      content: { "application/json": { schema } },
    },
    "401": {
      description: "Dashboard session is missing or expired.",
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["code", "error"],
            properties: {
              code: { type: "string", enum: ["unauthorized"] },
              error: { type: "string" },
            },
            additionalProperties: false,
          },
        },
      },
    },
    "4XX": {
      description:
        "Dashboard API key control-plane error with support diagnostic.",
      content: {
        "application/json": {
          schema: apiKeyOperationFailureResponseSchema,
        },
      },
    },
    "5XX": {
      description: "Dashboard API key backend failure with support diagnostic.",
      content: {
        "application/json": {
          schema: apiKeyOperationFailureResponseSchema,
        },
      },
    },
  };
}

const openRouterResponseStatusContracts = {
  "get /activity": [200, 400, 401, 403, 404, 500],
  "get /analytics/meta": [200, 401, 403, 500],
  "post /analytics/query": [200, 400, 401, 403, 408, 500],
  "post /audio/speech": [200, 400, 401, 402, 404, 429, 500, 502, 503, 524, 529],
  "post /audio/transcriptions": [
    200, 400, 401, 402, 404, 429, 500, 502, 503, 524, 529,
  ],
  "post /auth/keys": [200, 400, 403, 500],
  "post /auth/keys/code": [200, 400, 401, 403, 409, 500],
  "get /benchmarks": [200, 400, 401, 429, 500],
  "get /byok": [200, 401, 500],
  "get /classifications/task": [200, 400, 401, 429, 500],
  "post /byok": [201, 400, 401, 403, 500],
  "delete /byok/{id}": [200, 401, 404, 500],
  "get /byok/{id}": [200, 401, 404, 500],
  "patch /byok/{id}": [200, 400, 401, 404, 500],
  "post /chat/completions": [
    200, 400, 401, 402, 403, 404, 408, 413, 422, 429, 500, 502, 503, 524, 529,
  ],
  "get /credits": [200, 401, 403, 500],
  "post /credits/coinbase": [200, 410],
  "get /datasets/app-rankings": [200, 400, 401, 429, 500],
  "get /datasets/apps-daily": [200, 400, 401, 429, 500],
  "get /datasets/providers-daily": [200, 400, 401, 429, 500],
  "get /datasets/rankings-daily": [200, 400, 401, 429, 500],
  "post /embeddings": [200, 400, 401, 402, 404, 429, 500, 502, 503, 524, 529],
  "get /embeddings/models": [200, 400, 500],
  "get /endpoints/zdr": [200, 500],
  "get /files": [200, 400, 401, 429, 500],
  "post /files": [200, 400, 401, 403, 413, 429, 500],
  "delete /files/{file_id}": [200, 401, 404, 429, 500],
  "get /files/{file_id}": [200, 401, 404, 429, 500],
  "get /files/{file_id}/content": [200, 400, 401, 404, 429, 500],
  "get /generation": [200, 401, 402, 404, 429, 500, 502, 524, 529],
  "post /generation/feedback": [200, 400, 401, 404, 429, 500],
  "get /generation/content": [200, 401, 403, 404, 429, 500, 502, 524, 529],
  "get /guardrails": [200, 401, 500],
  "post /guardrails": [201, 400, 401, 403, 500],
  "delete /guardrails/{id}": [200, 401, 404, 500],
  "get /guardrails/{id}": [200, 401, 404, 500],
  "patch /guardrails/{id}": [200, 400, 401, 404, 500],
  "get /guardrails/{id}/assignments/keys": [200, 401, 404, 500],
  "post /guardrails/{id}/assignments/keys": [200, 400, 401, 404, 500],
  "post /guardrails/{id}/assignments/keys/remove": [200, 400, 401, 404, 500],
  "get /guardrails/{id}/assignments/members": [200, 401, 404, 500],
  "post /guardrails/{id}/assignments/members": [200, 400, 401, 404, 500],
  "post /guardrails/{id}/assignments/members/remove": [200, 400, 401, 404, 500],
  "get /guardrails/assignments/keys": [200, 401, 500],
  "get /guardrails/assignments/members": [200, 401, 500],
  "post /images": [200, 400, 401, 402, 403, 404, 413, 429, 500, 502, 524, 529],
  "get /images/models": [200, 500],
  "get /images/models/{author}/{slug}/endpoints": [200, 404, 500],
  "get /key": [200, 401, 500],
  "get /keys": [200, 401, 429, 500],
  "post /keys": [201, 400, 401, 403, 404, 429, 500],
  "delete /keys/{hash}": [200, 401, 404, 429, 500],
  "get /keys/{hash}": [200, 401, 404, 429, 500],
  "patch /keys/{hash}": [200, 400, 401, 404, 429, 500],
  "post /messages": [200, 400, 401, 403, 404, 429, 500, 503, 529],
  "get /model/{author}/{slug}": [200, 404, 500],
  "get /models": [200, 400, 500],
  "get /models/{author}/{slug}/endpoints": [200, 404, 500],
  "get /models/count": [200, 400, 500],
  "get /models/user": [200, 401, 404, 500],
  "get /observability/destinations": [200, 401, 500],
  "post /observability/destinations": [201, 400, 401, 403, 409, 500],
  "get /observability/destination-audit-events": [200, 400, 401, 403, 404, 500],
  "delete /observability/destinations/{id}": [200, 401, 404, 500],
  "get /observability/destinations/{id}": [200, 401, 404, 500],
  "get /observability/destinations/{id}/deliveries": [200, 401, 403, 404, 500],
  "patch /observability/destinations/{id}": [200, 400, 401, 404, 409, 500],
  "get /organization/members": [200, 401, 404, 500],
  "get /presets": [200, 400, 401, 500],
  "get /presets/{slug}": [200, 400, 401, 404, 500],
  "get /presets/{slug}/versions": [200, 400, 401, 404, 500],
  "get /presets/{slug}/versions/{version}": [200, 400, 401, 404, 500],
  "post /presets/{slug}/chat/completions": [200, 400, 401, 403, 404, 409, 500],
  "post /presets/{slug}/messages": [200, 400, 401, 403, 404, 409, 500],
  "post /presets/{slug}/responses": [200, 400, 401, 403, 404, 409, 500],
  "get /providers": [200, 500],
  "post /rerank": [200, 400, 401, 402, 404, 429, 500, 502, 503, 524, 529],
  "post /responses": [
    200, 400, 401, 402, 403, 404, 408, 413, 422, 429, 500, 502, 503, 524, 529,
  ],
  "post /videos": [202, 400, 401, 402, 404, 429, 500],
  "get /videos/{jobId}": [200, 401, 404, 500],
  "get /videos/{jobId}/content": [200, 400, 401, 404, 500, 502],
  "get /videos/models": [200, 400, 500],
  "get /workspaces": [200, 401, 500],
  "post /workspaces": [201, 400, 401, 403, 500],
  "delete /workspaces/{id}": [200, 400, 401, 403, 404, 500],
  "get /workspaces/{id}": [200, 401, 404, 500],
  "patch /workspaces/{id}": [200, 400, 401, 403, 404, 500],
  "get /workspaces/{id}/budgets": [200, 401, 404, 500],
  "delete /workspaces/{id}/budgets/{interval}": [200, 401, 404, 500],
  "put /workspaces/{id}/budgets/{interval}": [200, 400, 401, 404, 500],
  "get /workspaces/{id}/members": [200, 401, 403, 404, 500],
  "post /workspaces/{id}/members/add": [200, 400, 401, 403, 404, 500],
  "post /workspaces/{id}/members/remove": [200, 400, 401, 403, 404, 500],
} as const;

const openRouterOperationTags = {
  "get /activity": ["Analytics"],
  "get /analytics/meta": ["Analytics"],
  "post /analytics/query": ["Analytics"],
  "post /audio/speech": ["TTS"],
  "post /audio/transcriptions": ["STT"],
  "post /auth/keys": ["OAuth"],
  "post /auth/keys/code": ["OAuth"],
  "get /benchmarks": ["Benchmarks"],
  "get /classifications/task": ["Classifications"],
  "post /chat/completions": ["Chat"],
  "get /credits": ["Credits"],
  "get /datasets/app-rankings": ["Datasets"],
  "get /datasets/apps-daily": ["Datasets"],
  "get /datasets/providers-daily": ["Datasets"],
  "get /datasets/rankings-daily": ["Datasets"],
  "get /files": ["Files"],
  "post /files": ["Files"],
  "delete /files/{file_id}": ["Files"],
  "get /files/{file_id}": ["Files"],
  "get /files/{file_id}/content": ["Files"],
  "get /generation": ["Generations"],
  "post /generation/feedback": ["Generations"],
  "post /images": ["Images"],
  "get /images/models": ["Images"],
  "get /images/models/{author}/{slug}/endpoints": ["Images"],
  "get /key": ["API Keys"],
  "get /keys": ["API Keys"],
  "post /keys": ["API Keys"],
  "delete /keys/{hash}": ["API Keys"],
  "get /keys/{hash}": ["API Keys"],
  "patch /keys/{hash}": ["API Keys"],
  "post /messages": ["Anthropic Messages"],
  "get /model/{author}/{slug}": ["Models"],
  "get /models/{author}/{slug}/endpoints": ["Endpoints"],
  "get /observability/destination-audit-events": ["Observability"],
  "get /presets": ["Presets"],
  "get /presets/{slug}": ["Presets"],
  "get /presets/{slug}/versions": ["Presets"],
  "get /presets/{slug}/versions/{version}": ["Presets"],
  "post /presets/{slug}/chat/completions": ["Presets"],
  "post /presets/{slug}/messages": ["Presets"],
  "post /presets/{slug}/responses": ["Presets"],
  "get /providers": ["Providers"],
  "post /responses": ["Responses", "beta.responses"],
  "get /videos/models": ["Video Generation"],
} as const;

const openRouterOperationSummaries = {
  "get /activity": "Get user activity grouped by endpoint",
  "get /analytics/meta": "Get available analytics metrics and dimensions",
  "post /analytics/query": "Query analytics data",
  "post /audio/speech": "Create speech",
  "post /audio/transcriptions": "Create transcription",
  "post /auth/keys": "Exchange authorization code for API key",
  "post /auth/keys/code": "Create authorization code",
  "get /benchmarks": "List Benchmarks",
  "get /classifications/task": "Task classification market share",
  "get /credits": "Get remaining credits",
  "get /datasets/app-rankings": "Top apps by token usage",
  "get /datasets/apps-daily": "Daily request and token totals for public apps",
  "get /datasets/providers-daily":
    "Daily request, token, error, and latency totals for providers",
  "get /datasets/rankings-daily": "Daily token totals for top 50 models",
  "post /embeddings": "Submit an embedding request",
  "get /embeddings/models": "List all embeddings models",
  "get /endpoints/zdr": "Preview the impact of ZDR on the available endpoints",
  "get /files": "List files",
  "post /files": "Upload a file",
  "delete /files/{file_id}": "Delete a file",
  "get /files/{file_id}": "Get file metadata",
  "get /files/{file_id}/content": "Download file content",
  "get /generation": "Get request & usage metadata for a generation",
  "post /generation/feedback": "Submit feedback for a generation",
  "post /guardrails/{id}/assignments/keys": "Bulk assign keys to a guardrail",
  "post /guardrails/{id}/assignments/keys/remove":
    "Bulk unassign keys from a guardrail",
  "post /guardrails/{id}/assignments/members":
    "Bulk assign members to a guardrail",
  "post /guardrails/{id}/assignments/members/remove":
    "Bulk unassign members from a guardrail",
  "get /guardrails/assignments/keys": "List all key assignments",
  "get /guardrails/assignments/members": "List all member assignments",
  "post /images": "Generate an image",
  "get /images/models": "List image generation models",
  "get /images/models/{author}/{slug}/endpoints":
    "List endpoints for an image model",
  "get /key": "Get current API key",
  "get /keys": "List API keys",
  "post /keys": "Create a new API key",
  "delete /keys/{hash}": "Delete an API key",
  "get /keys/{hash}": "Get a single API key",
  "patch /keys/{hash}": "Update an API key",
  "get /model/{author}/{slug}": "Get a model by its slug",
  "get /models": "List all models and their properties",
  "get /models/{author}/{slug}/endpoints": "List all endpoints for a model",
  "get /models/count": "Get total count of available models",
  "get /observability/destination-audit-events":
    "List observability destination audit events",
  "get /presets": "List presets",
  "get /presets/{slug}": "Get a preset",
  "get /presets/{slug}/versions": "List versions of a preset",
  "get /presets/{slug}/versions/{version}":
    "Get a specific version of a preset",
  "post /presets/{slug}/messages":
    "Create a preset from a messages request body",
  "post /presets/{slug}/responses":
    "Create a preset from a responses request body",
  "get /providers": "List all providers",
  "post /rerank": "Submit a rerank request",
  "post /responses": "Create a response",
  "get /videos/models": "List all video generation models",
  "get /workspaces/{id}/budgets": "List workspace budgets",
  "delete /workspaces/{id}/budgets/{interval}": "Delete a workspace budget",
  "put /workspaces/{id}/budgets/{interval}":
    "Create or update a workspace budget",
  "get /workspaces/{id}/members": "List workspace members",
  "post /workspaces/{id}/members/add": "Bulk add members to a workspace",
  "post /workspaces/{id}/members/remove":
    "Bulk remove members from a workspace",
} as const;

const openRouterOperationSecurity = {
  "post /credits/coinbase": [],
  "get /models/user": [{ bearer: [] }],
  "get /observability/destination-audit-events": [{ bearerAuth: [] }],
  "get /observability/destinations/{id}/deliveries": [{ bearerAuth: [] }],
  "get /presets": [{ apiKey: [] }],
  "get /presets/{slug}": [{ apiKey: [] }],
  "get /presets/{slug}/versions": [{ apiKey: [] }],
  "get /presets/{slug}/versions/{version}": [{ apiKey: [] }],
  "post /presets/{slug}/chat/completions": [{ apiKey: [] }],
  "post /presets/{slug}/messages": [{ apiKey: [] }],
  "post /presets/{slug}/responses": [{ apiKey: [] }],
} as const;

const billingAlertsListSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "auth_type",
    "account_user_id",
    "links",
    "data",
    "generated_at",
    "summary",
    "page_info",
    "total",
    "has_more",
    "limit",
    "offset",
    "support_action_filter",
    "support_follow_up_by_action",
    "support_follow_up_by_code",
    "support_follow_up_total",
  ],
  properties: {
    object: { type: "string", enum: ["list"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    account_user_id: { type: "string" },
    links: {
      type: "object",
      required: [
        "self",
        "csv",
        "json",
        "export_json",
        "markdown_report",
        "next",
        "previous",
        "follow_up_queue",
        "all_follow_up_reasons",
        "all_support_actions",
        "guardrails",
        "receipts",
        "settings",
      ],
      properties: {
        self: { type: "string" },
        csv: { type: "string" },
        json: { type: "string" },
        export_json: { type: "string" },
        markdown_report: { type: "string" },
        next: { type: ["string", "null"] },
        previous: { type: ["string", "null"] },
        follow_up_queue: { type: "string" },
        all_follow_up_reasons: { type: "string" },
        all_support_actions: { type: "string" },
        guardrails: { type: "string" },
        receipts: { type: "string" },
        settings: { type: "string" },
      },
    },
    data: {
      type: "array",
      items: {
        type: "object",
        required: [
          "id",
          "type",
          "code",
          "severity",
          "message",
          "action",
          "href",
          "alert_href",
          "requires_support_follow_up",
          "support_action",
          "support_action_href",
          "resolve_href",
        ],
        properties: {
          id: { type: "string" },
          type: { type: "string", enum: ["billing"] },
          code: { type: "string" },
          severity: { type: "string", enum: ["info", "warning"] },
          message: { type: "string" },
          action: { type: "string" },
          href: { type: "string" },
          alert_href: { type: "string" },
          requires_support_follow_up: { type: "boolean" },
          support_action: { type: "string" },
          support_action_href: { type: "string" },
          resolve_href: {
            type: "string",
            description:
              "Direct Dashboard or API target for resolving this alert. Mirrors support_action_href for generated-client clarity.",
          },
          activity_href: { type: "string" },
          api_key_id: { type: "string" },
          api_key_name: { type: "string" },
          created_at: { type: "string", format: "date-time" },
          generation_href: { type: "string" },
          model: { type: "string" },
          provider: { type: "string" },
          status_code: { type: "string" },
        },
      },
    },
    generated_at: { type: "string", format: "date-time" },
    summary: {
      type: "object",
      required: [
        "filtered_alerts",
        "page_remaining",
        "returned_alerts",
        "support_follow_up_alerts",
        "total_alerts",
        "warning_alerts",
      ],
      properties: {
        filtered_alerts: { type: "integer" },
        page_remaining: { type: "integer" },
        returned_alerts: { type: "integer" },
        support_follow_up_alerts: { type: "integer" },
        total_alerts: { type: "integer" },
        warning_alerts: { type: "integer" },
      },
    },
    page_info: {
      type: "object",
      required: [
        "current_page",
        "range_end",
        "range_start",
        "remaining",
        "total_pages",
      ],
      properties: {
        current_page: { type: "integer" },
        range_end: { type: ["integer", "null"] },
        range_start: { type: ["integer", "null"] },
        remaining: { type: "integer" },
        total_pages: { type: "integer" },
      },
    },
    api_key_id_filter: { type: ["string", "null"] },
    code_filter: { type: ["string", "null"] },
    follow_up_filter: { type: ["boolean", "null"] },
    support_action_filter: { type: ["string", "null"] },
    support_follow_up_by_action: {
      type: "array",
      items: {
        type: "object",
        required: ["support_action", "count", "csv_href", "queue_href"],
        properties: {
          support_action: { type: "string" },
          count: { type: "integer" },
          csv_href: { type: "string" },
          queue_href: { type: "string" },
        },
      },
    },
    support_follow_up_by_code: {
      type: "array",
      items: {
        type: "object",
        required: ["code", "count", "csv_href", "queue_href"],
        properties: {
          code: { type: "string" },
          count: { type: "integer" },
          csv_href: { type: "string" },
          queue_href: { type: "string" },
        },
      },
    },
    support_follow_up_total: { type: "integer" },
    severity_filter: { type: "string" },
    total: { type: "integer" },
    has_more: { type: "boolean" },
    limit: { type: "integer" },
    offset: { type: "integer" },
  },
};

const billingSupportTicketRecentEventsSchema: JsonSchema = {
  type: "array",
  description:
    "Machine-consumable recent evidence pointers for the queue, including remediation apply audit links when available.",
  items: {
    type: "object",
    required: ["object", "action", "evidence_href", "label", "source"],
    properties: {
      object: {
        type: "string",
        enum: ["billing.support_ticket_recent_event"],
      },
      action: {
        type: "string",
        description:
          "Evidence action name such as billing.key_risk_remediation.apply.",
      },
      evidence_href: {
        type: ["string", "null"],
        description:
          "Direct URL the next 15-minute heartbeat can open before editing.",
      },
      label: { type: "string" },
      source: {
        type: "string",
        enum: ["activity", "audit", "guardrails", "manifest", "remediation"],
      },
    },
  },
};

const billingSupportTicketRemediationReviewSchema: JsonSchema = {
  type: ["object", "null"],
  description:
    "API-key risk remediation review package embedded in support-ticket manifests, ticket evidence, and automation task queues so operators can review patch safety before applying changes.",
  required: [
    "object",
    "operator_review_href",
    "audit_evidence_href",
    "support_ticket_manifest_href",
    "preview_available",
    "dry_run_request",
    "reviewed_apply_request",
    "apply_gate",
    "review_summary",
    "preview_review_items",
    "expected_preview_fields",
    "operator_action",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_remediation_review"],
    },
    operator_review_href: {
      type: ["string", "null"],
      description:
        "Direct GET /api/billing/key-risk-remediation preview URL for the operator review package.",
    },
    audit_evidence_href: {
      type: ["string", "null"],
      description:
        "Direct GET /api/billing/key-risk-remediation/audit evidence URL for recent apply attempts.",
    },
    support_ticket_manifest_href: { type: ["string", "null"] },
    preview_available: { type: "boolean" },
    dry_run_request: {
      type: ["object", "null"],
      description:
        "POST /api/billing/key-risk-remediation dry-run request body operators should execute before any API-key control changes.",
      required: ["object", "method", "href", "body"],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_remediation_request"],
        },
        method: { type: "string", enum: ["POST"] },
        href: { type: "string" },
        body: { type: "object", additionalProperties: true },
      },
    },
    reviewed_apply_request: {
      type: ["object", "null"],
      description:
        "POST /api/billing/key-risk-remediation apply request template with operator_approval. Operators should use it only when apply_gate.apply_allowed is true and they can fill reviewer, approved_at, approval_note, and approved_patch_ids.",
      required: [
        "object",
        "method",
        "href",
        "body",
        "approval_required",
        "apply_allowed",
        "blocked_reason",
        "verification_href",
        "audit_evidence_href",
        "approval_receipt_href",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_remediation_request"],
        },
        method: { type: "string", enum: ["POST"] },
        href: { type: "string" },
        body: { type: "object", additionalProperties: true },
        approval_required: { type: "boolean" },
        apply_allowed: { type: "boolean" },
        blocked_reason: { type: ["string", "null"] },
        verification_href: { type: ["string", "null"] },
        audit_evidence_href: { type: ["string", "null"] },
        approval_receipt_href: { type: ["string", "null"] },
      },
    },
    apply_gate: {
      type: "object",
      description:
        "Support-ops approval gate that blocks apply until every preview review item is approved and audit evidence is attached.",
      required: [
        "object",
        "apply_allowed",
        "blocked_reason",
        "required_approval_statuses",
        "current_approval_statuses",
        "patch_request_count",
        "pending_review_count",
        "approved_review_count",
        "audit_evidence_href",
        "approval_receipt_href",
        "verification_href",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_remediation_apply_gate"],
        },
        apply_allowed: { type: "boolean" },
        blocked_reason: { type: ["string", "null"] },
        required_approval_statuses: {
          type: "array",
          items: { type: "string" },
        },
        current_approval_statuses: {
          type: "array",
          items: { type: "string" },
        },
        patch_request_count: { type: "integer" },
        pending_review_count: { type: "integer" },
        approved_review_count: { type: "integer" },
        audit_evidence_href: { type: ["string", "null"] },
        approval_receipt_href: {
          type: ["string", "null"],
          description:
            "GET /api/billing/key-risk-remediation/audit URL that returns structured approval_receipt objects after apply.",
        },
        verification_href: { type: ["string", "null"] },
      },
    },
    review_summary: {
      type: "object",
      required: [
        "object",
        "key_risk",
        "support_action",
        "queue_count",
        "patch_count",
        "budget_patch_count",
        "rate_limit_patch_count",
        "requires_review",
        "safety_checks",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_remediation_review_summary"],
        },
        key_risk: { type: ["string", "null"] },
        support_action: { type: ["string", "null"] },
        queue_count: { type: ["integer", "null"] },
        patch_count: { type: ["integer", "null"] },
        budget_patch_count: { type: ["integer", "null"] },
        rate_limit_patch_count: { type: ["integer", "null"] },
        requires_review: { type: "boolean" },
        safety_checks: { type: "array", items: { type: "string" } },
      },
    },
    preview_review_items: {
      type: "array",
      description:
        "Sampled remediation review items copied from the key-risk remediation preview for ticket triage.",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "key_id",
          "key_name",
          "risk_level",
          "approval_status",
          "patch_request",
          "evidence_hrefs",
          "safety_checks",
          "operator_note",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_remediation_review_item"],
          },
          rank: { type: "integer" },
          key_id: { type: ["string", "null"] },
          key_name: { type: ["string", "null"] },
          risk_level: { type: ["string", "null"] },
          approval_status: { type: ["string", "null"] },
          patch_request: { type: "object", additionalProperties: true },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          safety_checks: { type: "array", items: { type: "string" } },
          operator_note: { type: ["string", "null"] },
        },
      },
    },
    expected_preview_fields: { type: "array", items: { type: "string" } },
    operator_action: { type: "string" },
  },
};

const billingSupportTicketRemediationReceiptClosureSchema: JsonSchema = {
  type: ["object", "null"],
  required: [
    "object",
    "approval_receipt_href",
    "audit_evidence_href",
    "receipt_summary_href",
    "support_ticket_manifest_href",
    "closure_status",
    "close_allowed",
    "reopen_required",
    "expected_receipt_count",
    "verified_receipt_count",
    "missing_approval_receipts",
    "required_receipt_fields",
    "close_conditions",
    "reopen_conditions",
    "export_attachments",
    "operator_action",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_remediation_receipt_closure"],
    },
    approval_receipt_href: { type: ["string", "null"] },
    audit_evidence_href: { type: ["string", "null"] },
    receipt_summary_href: { type: ["string", "null"] },
    support_ticket_manifest_href: { type: ["string", "null"] },
    closure_status: {
      type: "string",
      enum: [
        "not_applicable",
        "pending_audit_receipt",
        "ready_to_close",
        "reopen_missing_receipt",
      ],
    },
    close_allowed: { type: "boolean" },
    reopen_required: { type: "boolean" },
    expected_receipt_count: { type: ["integer", "null"] },
    verified_receipt_count: { type: ["integer", "null"] },
    missing_approval_receipts: { type: ["integer", "null"] },
    required_receipt_fields: { type: "array", items: { type: "string" } },
    close_conditions: { type: "array", items: { type: "string" } },
    reopen_conditions: { type: "array", items: { type: "string" } },
    export_attachments: {
      type: "array",
      items: {
        type: "object",
        required: ["object", "content_type", "href", "name", "purpose"],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_remediation_receipt_attachment"],
          },
          content_type: { type: "string" },
          href: { type: ["string", "null"] },
          name: { type: "string" },
          purpose: { type: "string" },
        },
      },
    },
    operator_action: { type: "string" },
  },
};

const billingSupportTicketCloseoutReplayHandoffSchema: JsonSchema = {
  type: ["object", "null"],
  description:
    "API-key risk closeout replay handoff embedded in support-ticket manifests, ticket drafts, CSV exports, and automation task queues so operators can close replayed_recorded batches and hold unresolved blocked batches with child receipt evidence.",
  required: [
    "object",
    "support_ticket_manifest_href",
    "batch_history_href",
    "batch_history_markdown_href",
    "batch_history_csv_href",
    "replayed_recorded_href",
    "unresolved_blocked_href",
    "mixed_replay_href",
    "replay_audit_status_filter",
    "close_allowed_when",
    "hold_required_when",
    "required_evidence_fields",
    "export_attachments",
    "operator_steps",
    "support_ticket_summary",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_closeout_replay_handoff"],
    },
    support_ticket_manifest_href: { type: ["string", "null"] },
    batch_history_href: {
      type: "string",
      description:
        "GET /api/billing/support-tickets?format=support-closeout-batch-history URL with replay audit evidence.",
    },
    batch_history_markdown_href: { type: "string" },
    batch_history_csv_href: { type: "string" },
    replayed_recorded_href: {
      type: "string",
      description:
        "Batch history URL filtered to replay_audit_status=replayed_recorded for close-ready evidence.",
    },
    unresolved_blocked_href: {
      type: "string",
      description:
        "Batch history URL filtered to replay_audit_status=unresolved_blocked for hold/replay evidence.",
    },
    mixed_replay_href: { type: "string" },
    replay_audit_status_filter: { type: "string", enum: ["all"] },
    close_allowed_when: {
      type: "string",
      enum: ["replayed_recorded"],
    },
    hold_required_when: {
      type: "array",
      items: {
        type: "string",
        enum: ["mixed_replay", "unresolved_blocked"],
      },
    },
    required_evidence_fields: { type: "array", items: { type: "string" } },
    export_attachments: {
      type: "array",
      items: {
        type: "object",
        required: ["object", "content_type", "href", "name", "purpose"],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_closeout_replay_attachment"],
          },
          content_type: { type: "string" },
          href: { type: "string" },
          name: { type: "string" },
          purpose: { type: "string" },
        },
      },
    },
    operator_steps: { type: "array", items: { type: "string" } },
    support_ticket_summary: {
      type: "object",
      required: [
        "object",
        "close_ready_status",
        "hold_statuses",
        "expected_batch_fields",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_closeout_replay_summary"],
        },
        close_ready_status: {
          type: "string",
          enum: ["replayed_recorded"],
        },
        hold_statuses: {
          type: "array",
          items: {
            type: "string",
            enum: ["mixed_replay", "unresolved_blocked"],
          },
        },
        expected_batch_fields: { type: "array", items: { type: "string" } },
        next_operator_step: { type: "string" },
      },
    },
  },
};

const billingSupportTicketRemediationClosureActionRequestSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "method",
    "href",
    "body",
    "expected_status",
    "required_evidence_hrefs",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_remediation_closure_action_request"],
    },
    method: { type: "string", enum: ["GET", "POST"] },
    href: { type: ["string", "null"] },
    body: { type: ["object", "null"], additionalProperties: true },
    expected_status: {
      type: "string",
      enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
    },
    required_evidence_hrefs: {
      type: "array",
      items: { type: "string" },
    },
  },
};

const billingSupportTicketRemediationClosureActionSchema: JsonSchema = {
  type: ["object", "null"],
  required: [
    "object",
    "action",
    "action_status",
    "target_href",
    "target_method",
    "evidence_hrefs",
    "close_allowed",
    "reopen_required",
    "missing_approval_receipts",
    "decision_reason",
    "operator_steps",
    "operator_apply_request",
    "audit_verification_request",
    "automation_payload",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_remediation_closure_action"],
    },
    action: {
      type: "string",
      enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
    },
    action_status: {
      type: "string",
      enum: [
        "not_applicable",
        "blocked_missing_receipt",
        "ready",
        "requires_reopen",
      ],
    },
    target_href: { type: ["string", "null"] },
    target_method: { type: "string", enum: ["GET", "POST"] },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    close_allowed: { type: "boolean" },
    reopen_required: { type: "boolean" },
    missing_approval_receipts: { type: ["integer", "null"] },
    decision_reason: { type: "string" },
    operator_steps: { type: "array", items: { type: "string" } },
    operator_apply_request:
      billingSupportTicketRemediationClosureActionRequestSchema,
    audit_verification_request: {
      anyOf: [
        billingSupportTicketRemediationClosureActionRequestSchema,
        { type: "null" },
      ],
    },
    automation_payload: {
      type: "object",
      required: [
        "object",
        "close_ticket",
        "reopen_queue",
        "wait_for_receipt",
        "operator_apply_request",
        "required_evidence_hrefs",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_remediation_closure_action_payload"],
        },
        close_ticket: { type: "boolean" },
        reopen_queue: { type: "boolean" },
        wait_for_receipt: { type: "boolean" },
        operator_apply_request:
          billingSupportTicketRemediationClosureActionRequestSchema,
        required_evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
  },
};

const billingSupportTicketDraftSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "auth_type",
    "account_user_id",
    "title",
    "severity",
    "summary",
    "links",
    "suggested_next_action",
    "evidence",
    "handoff_markdown",
  ],
  properties: {
    object: {
      type: "string",
      enum: [
        "billing_key_risk_support_ticket_draft",
        "billing_manifest_support_ticket_draft",
        "billing_receipt_support_ticket_draft",
        "billing_support_ticket_draft",
        "routing_diagnostic_support_ticket_draft",
      ],
    },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    account_user_id: { type: "string" },
    key_risk: { type: "string" },
    support_action: { type: "string" },
    receipt_evidence_status: { type: "string" },
    receipt_support_action: { type: "string" },
    title: { type: "string" },
    severity: { type: "string", enum: ["info", "warning"] },
    summary: {
      type: "object",
      properties: {
        filtered_receipts: { type: "integer" },
        filter_category: { type: "string" },
        filter_severity: { type: "string" },
        filter_support_action: { type: "string" },
        evidence_queue_count: { type: "integer" },
        exhausted_budget_keys: { type: ["integer", "null"] },
        exhausted_rate_limit_keys: { type: ["integer", "null"] },
        pending_receipt_link_count: { type: "integer" },
        receipt_link_count: { type: "integer" },
        remediation_patch_count: { type: "integer" },
        returned_alerts: { type: "integer" },
        returned_keys: { type: "integer" },
        selected_queue: { type: "boolean" },
        support_follow_up_alerts: { type: "integer" },
        total_alerts: { type: "integer" },
        total_queues: { type: "integer" },
        paid_usage_queues: { type: "integer" },
        receipt_queues: { type: "integer" },
        api_key_risk_queues: { type: "integer" },
        checklist_items: { type: "integer" },
        evidence_link_count: { type: "integer" },
        expected_response_fields: { type: "integer" },
        ready_work_items: { type: "integer" },
        required_minimum_items: { type: "integer" },
        support_queues_in_scope: { type: "integer" },
        total_keys: { type: ["integer", "null"] },
        unlimited_active_keys: { type: ["integer", "null"] },
        warning_alerts: { type: "integer" },
      },
    },
    links: {
      type: "object",
      required: [
        "queue_href",
        "csv_href",
        "report_href",
        "next_href",
        "previous_href",
      ],
      properties: {
        queue_href: { type: ["string", "null"] },
        csv_href: { type: ["string", "null"] },
        alerts_href: { type: ["string", "null"] },
        dashboard_patch_href: { type: ["string", "null"] },
        investigation_href: { type: ["string", "null"] },
        remediation_href: { type: ["string", "null"] },
        report_href: { type: ["string", "null"] },
        resolve_href: { type: ["string", "null"] },
        next_href: { type: ["string", "null"] },
        previous_href: { type: ["string", "null"] },
      },
    },
    suggested_next_action: { type: "string" },
    evidence: {
      type: "array",
      items: {
        type: "object",
        properties: {
          action: { type: ["string", "null"] },
          activity_href: { type: ["string", "null"] },
          amount_micro_usd: { type: "integer" },
          alert_href: { type: ["string", "null"] },
          automation_href: { type: ["string", "null"] },
          api_key_id: { type: ["string", "null"] },
          api_key_name: { type: ["string", "null"] },
          category: { type: ["string", "null"] },
          code: { type: ["string", "null"] },
          count: { type: ["integer", "null"] },
          csv_href: { type: ["string", "null"] },
          created_at: { type: ["string", "null"], format: "date-time" },
          generation_href: { type: ["string", "null"] },
          key_risk: { type: ["string", "null"] },
          ledger_id: { type: ["string", "null"] },
          message: { type: ["string", "null"] },
          model: { type: ["string", "null"] },
          monthly_budget_micro_usd: { type: ["integer", "null"] },
          monthly_budget_remaining_micro_usd: { type: ["integer", "null"] },
          monthly_cost_used_micro_usd: { type: ["integer", "null"] },
          name: { type: ["string", "null"] },
          provider: { type: ["string", "null"] },
          queue_href: { type: ["string", "null"] },
          reason: { type: ["string", "null"] },
          report_href: { type: ["string", "null"] },
          recent_events: billingSupportTicketRecentEventsSchema,
          closeout_replay_handoff:
            billingSupportTicketCloseoutReplayHandoffSchema,
          remediation_closure_action:
            billingSupportTicketRemediationClosureActionSchema,
          remediation_receipt_closure:
            billingSupportTicketRemediationReceiptClosureSchema,
          remediation_review: billingSupportTicketRemediationReviewSchema,
          receipt_detail_href: { type: ["string", "null"] },
          receipt_evidence_status: { type: ["string", "null"] },
          receipt_reconciliation_href: { type: ["string", "null"] },
          receipt_support_action: { type: ["string", "null"] },
          receipt_support_action_href: { type: ["string", "null"] },
          receipt_support_report_href: { type: ["string", "null"] },
          resolve_href: { type: ["string", "null"] },
          remediation_href: { type: ["string", "null"] },
          requests_per_minute: { type: ["integer", "null"] },
          requests_remaining_this_minute: { type: ["integer", "null"] },
          severity: { type: ["string", "null"] },
          status_code: { type: ["string", "null"] },
          source_endpoint: { type: ["string", "null"] },
          stripe_invoice_id: { type: ["string", "null"] },
          stripe_payment_intent_id: { type: ["string", "null"] },
          stripe_receipt_url: { type: ["string", "null"] },
          support_action: { type: ["string", "null"] },
          support_action_href: { type: ["string", "null"] },
          suggested_next_action: { type: ["string", "null"] },
          ticket_href: { type: ["string", "null"] },
          type: { type: ["string", "null"] },
        },
      },
    },
    handoff_markdown: {
      type: "string",
      description:
        "Preformatted support-ticket handoff with queue, report, and sampled evidence links.",
    },
    attachments: {
      type: "array",
      items: {
        type: "object",
        required: ["object", "name", "href", "content_type", "purpose"],
        properties: {
          object: {
            type: "string",
            enum: ["routing_diagnostic_ticket_attachment"],
          },
          name: { type: "string" },
          href: { type: "string" },
          content_type: { type: "string" },
          purpose: { type: "string" },
        },
      },
    },
    diagnostic_payload: {
      type: "object",
      description:
        "Embedded routing_support_diagnostic_package returned by format=routing-diagnostic.",
    },
  },
};

const billingSupportAutomationRunbookSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "auth_type",
    "account_user_id",
    "filters",
    "priority",
    "next_action",
    "implementation_slice",
    "task_queue",
    "verification",
    "links",
    "handoff_markdown",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_automation_runbook"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string" },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    account_user_id: { type: "string" },
    filters: {
      type: "object",
      additionalProperties: true,
    },
    priority: { type: "string" },
    next_action: { type: "string" },
    implementation_slice: {
      type: "object",
      required: [
        "title",
        "scope",
        "api_surface",
        "automation_plan_href",
        "acceptance_criteria",
      ],
      properties: {
        title: { type: "string" },
        scope: { type: "string" },
        api_surface: { type: ["string", "null"] },
        automation_plan_href: {
          type: ["string", "null"],
          description:
            "Direct endpoint the next 15-minute heartbeat can call before implementing this slice.",
        },
        acceptance_criteria: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
    task_queue: {
      type: "array",
      items: {
        type: "object",
        required: [
          "rank",
          "category",
          "count",
          "name",
          "automation_href",
          "audit_evidence_href",
          "recent_events",
          "remediation_closure_action",
          "remediation_receipt_closure",
          "remediation_review",
          "queue_href",
          "reason",
          "resolve_href",
          "severity",
          "support_action",
          "ticket_href",
        ],
        properties: {
          rank: { type: "integer" },
          category: { type: "string" },
          count: { type: ["integer", "null"] },
          name: { type: "string" },
          automation_href: {
            type: ["string", "null"],
            description:
              "Direct automation endpoint for this task queue item; API-key risk queues point at GET /api/billing/key-risk-remediation dry-run plans.",
          },
          audit_evidence_href: {
            type: ["string", "null"],
            description:
              "Direct audit evidence endpoint for this task queue item; API-key risk queues point at GET /api/billing/key-risk-remediation/audit.",
          },
          recent_events: billingSupportTicketRecentEventsSchema,
          remediation_closure_action:
            billingSupportTicketRemediationClosureActionSchema,
          remediation_receipt_closure:
            billingSupportTicketRemediationReceiptClosureSchema,
          remediation_review: billingSupportTicketRemediationReviewSchema,
          queue_href: { type: ["string", "null"] },
          reason: { type: ["string", "null"] },
          resolve_href: { type: ["string", "null"] },
          severity: { type: "string" },
          support_action: { type: ["string", "null"] },
          ticket_href: { type: ["string", "null"] },
        },
      },
    },
    verification: {
      type: "object",
      required: ["commands", "expected_signal"],
      properties: {
        commands: { type: "array", items: { type: "string" } },
        expected_signal: { type: "string" },
      },
    },
    links: {
      type: "object",
      required: [
        "manifest_href",
        "csv_href",
        "markdown_href",
        "ticket_href",
        "runbook_href",
        "investigation_href",
        "billing_console_href",
      ],
      properties: {
        manifest_href: { type: "string" },
        csv_href: { type: ["string", "null"] },
        markdown_href: { type: ["string", "null"] },
        ticket_href: { type: ["string", "null"] },
        runbook_href: { type: ["string", "null"] },
        investigation_href: { type: ["string", "null"] },
        billing_console_href: { type: ["string", "null"] },
      },
    },
    handoff_markdown: { type: "string" },
  },
};

const billingSupportAutomationNextInputSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "api_key_automation_execution_policy",
    "cadence",
    "generated_at",
    "account_user_id",
    "minimum_meaningful_items",
    "work_mode",
    "commercial_feature_focus",
    "priority_queue",
    "next_action",
    "next_full_slice",
    "next_entrypoint_href",
    "entrypoints",
    "work_item_summary",
    "required_work_items",
    "ready_work_items",
    "blocked_work_items",
    "task_queue",
    "verification",
    "risks",
    "next_candidate_slices",
    "structured_handoff",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_automation_next_input"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    api_key_automation_execution_policy:
      dashboardApiKeyAutomationExecutionPolicySchema,
    cadence: { type: "string" },
    generated_at: { type: "string", format: "date-time" },
    account_user_id: { type: "string" },
    minimum_meaningful_items: {
      type: "integer",
      minimum: 50,
      description:
        "Minimum count of meaningful implementation or verification items the next heartbeat should complete.",
    },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    commercial_feature_focus: {
      type: "string",
      description:
        "The commercial product capability this 15-minute heartbeat should prioritize over checklist-only automation churn.",
    },
    priority_queue: { type: ["object", "null"], additionalProperties: true },
    next_action: { type: "string" },
    next_full_slice: {
      type: "string",
      description:
        "Concrete commercial feature loop the next heartbeat should complete across API behavior, contract coverage, support evidence, and validation.",
    },
    next_entrypoint_href: {
      type: ["string", "null"],
      description:
        "First URL or API route the next 15-minute heartbeat should consume.",
    },
    entrypoints: {
      type: "object",
      required: [
        "manifest_href",
        "warning_manifest_href",
        "runbook_href",
        "runtime_manifest_href",
        "work_order_href",
        "work_order_markdown_href",
        "work_order_csv_href",
        "operator_checklist_href",
        "operator_checklist_ready_href",
        "operator_checklist_blocked_href",
        "operator_checklist_markdown_href",
        "operator_checklist_jsonl_href",
        "operator_checklist_csv_href",
        "operator_dispatch_href",
        "operator_dispatch_markdown_href",
        "operator_dispatch_jsonl_href",
        "operator_dispatch_csv_href",
        "operator_dispatch_report_href",
        "operator_dispatch_report_markdown_href",
        "operator_dispatch_report_csv_href",
        "operator_brief_href",
        "operator_brief_markdown_href",
        "operator_brief_csv_href",
        "operator_ready_pack_href",
        "operator_ready_pack_markdown_href",
        "operator_ready_pack_csv_href",
        "next_input_href",
        "next_input_markdown_href",
        "next_input_csv_href",
        "csv_href",
        "ticket_href",
        "investigation_href",
        "support_page_href",
      ],
      properties: {
        manifest_href: { type: "string" },
        warning_manifest_href: { type: "string" },
        runbook_href: { type: ["string", "null"] },
        runtime_manifest_href: { type: ["string", "null"] },
        work_order_href: { type: ["string", "null"] },
        work_order_markdown_href: { type: ["string", "null"] },
        work_order_csv_href: { type: ["string", "null"] },
        operator_checklist_href: { type: ["string", "null"] },
        operator_checklist_ready_href: { type: ["string", "null"] },
        operator_checklist_blocked_href: { type: ["string", "null"] },
        operator_checklist_markdown_href: { type: ["string", "null"] },
        operator_checklist_jsonl_href: { type: ["string", "null"] },
        operator_checklist_csv_href: { type: ["string", "null"] },
        operator_dispatch_href: { type: ["string", "null"] },
        operator_dispatch_markdown_href: { type: ["string", "null"] },
        operator_dispatch_jsonl_href: { type: ["string", "null"] },
        operator_dispatch_csv_href: { type: ["string", "null"] },
        operator_dispatch_report_href: { type: ["string", "null"] },
        operator_dispatch_report_markdown_href: { type: ["string", "null"] },
        operator_dispatch_report_csv_href: { type: ["string", "null"] },
        operator_brief_href: { type: ["string", "null"] },
        operator_brief_markdown_href: { type: ["string", "null"] },
        operator_brief_csv_href: { type: ["string", "null"] },
        operator_ready_pack_href: { type: ["string", "null"] },
        operator_ready_pack_markdown_href: { type: ["string", "null"] },
        operator_ready_pack_csv_href: { type: ["string", "null"] },
        next_input_href: { type: ["string", "null"] },
        next_input_markdown_href: { type: ["string", "null"] },
        next_input_csv_href: { type: ["string", "null"] },
        csv_href: { type: ["string", "null"] },
        ticket_href: { type: ["string", "null"] },
        investigation_href: { type: ["string", "null"] },
        support_page_href: { type: "string" },
      },
    },
    work_item_summary: {
      type: "object",
      required: [
        "total_items",
        "ready_items",
        "blocked_items",
        "done_items",
        "minimum_meaningful_items",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        ready_items: { type: "integer" },
        blocked_items: { type: "integer" },
        done_items: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
      },
    },
    required_work_items: {
      type: "array",
      minItems: 50,
      items: { type: "string" },
    },
    ready_work_items: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: [
          "rank",
          "status",
          "status_reason",
          "category",
          "item",
          "evidence_href",
          "expected_output",
          "operator_action",
          "owner_hint",
          "verification_command",
          "required",
          "can_execute_now",
        ],
        properties: {
          rank: { type: "integer" },
          status: { type: "string", enum: ["ready"] },
          status_reason: { type: "string" },
          category: { type: "string" },
          item: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          expected_output: { type: "string" },
          operator_action: { type: "string" },
          owner_hint: { type: "string" },
          verification_command: { type: "string" },
          required: { type: "boolean" },
          can_execute_now: { type: "boolean", enum: [true] },
        },
      },
    },
    blocked_work_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "rank",
          "status",
          "status_reason",
          "category",
          "item",
          "evidence_href",
          "expected_output",
          "operator_action",
          "owner_hint",
          "verification_command",
          "required",
          "can_execute_now",
        ],
        properties: {
          rank: { type: "integer" },
          status: { type: "string", enum: ["blocked"] },
          status_reason: { type: "string" },
          category: { type: "string" },
          item: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          expected_output: { type: "string" },
          operator_action: { type: "string" },
          owner_hint: { type: "string" },
          verification_command: { type: "string" },
          required: { type: "boolean" },
          can_execute_now: { type: "boolean", enum: [false] },
        },
      },
    },
    task_queue: {
      type: "array",
      items: {
        type: "object",
        required: [
          "rank",
          "category",
          "name",
          "severity",
          "support_action",
          "reason",
          "count",
          "automation_href",
          "audit_evidence_href",
          "recent_events",
          "remediation_closure_action",
          "remediation_receipt_closure",
          "remediation_review",
          "queue_href",
          "ticket_href",
          "resolve_href",
        ],
        properties: {
          rank: { type: "integer" },
          category: { type: "string" },
          name: { type: "string" },
          severity: { type: "string" },
          support_action: { type: ["string", "null"] },
          reason: { type: ["string", "null"] },
          count: { type: ["integer", "null"] },
          automation_href: { type: ["string", "null"] },
          audit_evidence_href: { type: ["string", "null"] },
          recent_events: billingSupportTicketRecentEventsSchema,
          remediation_closure_action:
            billingSupportTicketRemediationClosureActionSchema,
          remediation_receipt_closure:
            billingSupportTicketRemediationReceiptClosureSchema,
          remediation_review: billingSupportTicketRemediationReviewSchema,
          queue_href: { type: ["string", "null"] },
          ticket_href: { type: ["string", "null"] },
          resolve_href: { type: ["string", "null"] },
        },
      },
    },
    verification: {
      type: "object",
      required: ["commands", "expected_signal"],
      properties: {
        commands: { type: "array", items: { type: "string" } },
        expected_signal: { type: "string" },
      },
    },
    risks: { type: "array", items: { type: "string" } },
    next_candidate_slices: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          entrypoint_href: { type: ["string", "null"] },
          ticket_href: { type: ["string", "null"] },
          reason: { type: ["string", "null"] },
          support_action: { type: ["string", "null"] },
        },
      },
    },
    structured_handoff: { type: "string" },
  },
};

const automationRuntimeBlockerTaxonomySchema: JsonSchema = {
  type: "array",
  items: {
    type: "object",
    required: ["blocker", "detection", "next_action", "severity"],
    properties: {
      blocker: { type: "string" },
      detection: { type: "string" },
      next_action: { type: "string" },
      severity: { type: "string", enum: ["blocking", "warning"] },
    },
  },
};

const automationRuntimeVerificationSchema: JsonSchema = {
  type: "object",
  required: ["commands", "expected_signal"],
  properties: {
    commands: { type: "array", items: { type: "string" } },
    expected_signal: { type: "string" },
  },
};

const automationRuntimeNextHeartbeatInputSchema: JsonSchema = {
  type: "object",
  required: [
    "priority_queue",
    "next_entrypoint_url",
    "next_api",
    "verification_commands",
    "current_risks",
    "next_full_slice",
  ],
  properties: {
    priority_queue: { type: "array", items: { type: "string" } },
    next_entrypoint_url: { type: "string" },
    next_api: { type: "string" },
    verification_commands: { type: "array", items: { type: "string" } },
    current_risks: { type: "array", items: { type: "string" } },
    next_full_slice: { type: "string" },
  },
};

const automationRuntimeManifestSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "minimum_meaningful_items",
    "entrypoints",
    "blocker_taxonomy",
    "priority_queue",
    "required_work_items",
    "verification",
    "source_manifest",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["automation_runtime_manifest"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    account_user_id: { type: "string" },
    auth_type: { type: "string" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    minimum_meaningful_items: { type: "integer", minimum: 50 },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "manifest_href",
        "runbook_href",
        "runtime_manifest_href",
        "work_order_href",
        "work_order_markdown_href",
        "work_order_csv_href",
        "operator_checklist_href",
        "operator_checklist_ready_href",
        "operator_checklist_blocked_href",
        "operator_checklist_markdown_href",
        "operator_checklist_jsonl_href",
        "operator_checklist_csv_href",
        "operator_dispatch_href",
        "operator_dispatch_markdown_href",
        "operator_dispatch_jsonl_href",
        "operator_dispatch_csv_href",
        "operator_dispatch_report_href",
        "operator_dispatch_report_markdown_href",
        "operator_dispatch_report_csv_href",
        "operator_brief_href",
        "operator_brief_markdown_href",
        "operator_brief_csv_href",
        "operator_ready_pack_href",
        "operator_ready_pack_markdown_href",
        "operator_ready_pack_csv_href",
        "next_input_href",
        "next_input_markdown_href",
        "next_input_csv_href",
        "automation_contract",
        "automation_manifest",
        "automation_preflight",
        "automation_smoke",
        "hosted_smoke",
      ],
      properties: {
        support_page: { type: "string" },
        manifest_href: { type: "string" },
        runbook_href: { type: ["string", "null"] },
        runtime_manifest_href: { type: ["string", "null"] },
        work_order_href: { type: ["string", "null"] },
        work_order_markdown_href: { type: ["string", "null"] },
        work_order_csv_href: { type: ["string", "null"] },
        operator_checklist_href: { type: ["string", "null"] },
        operator_checklist_ready_href: { type: ["string", "null"] },
        operator_checklist_blocked_href: { type: ["string", "null"] },
        operator_checklist_markdown_href: { type: ["string", "null"] },
        operator_checklist_jsonl_href: { type: ["string", "null"] },
        operator_checklist_csv_href: { type: ["string", "null"] },
        operator_dispatch_href: { type: ["string", "null"] },
        operator_dispatch_markdown_href: { type: ["string", "null"] },
        operator_dispatch_jsonl_href: { type: ["string", "null"] },
        operator_dispatch_csv_href: { type: ["string", "null"] },
        operator_dispatch_report_href: { type: ["string", "null"] },
        operator_dispatch_report_markdown_href: { type: ["string", "null"] },
        operator_dispatch_report_csv_href: { type: ["string", "null"] },
        operator_brief_href: { type: ["string", "null"] },
        operator_brief_markdown_href: { type: ["string", "null"] },
        operator_brief_csv_href: { type: ["string", "null"] },
        operator_ready_pack_href: { type: ["string", "null"] },
        operator_ready_pack_markdown_href: { type: ["string", "null"] },
        operator_ready_pack_csv_href: { type: ["string", "null"] },
        next_input_href: { type: ["string", "null"] },
        next_input_markdown_href: { type: ["string", "null"] },
        next_input_csv_href: { type: ["string", "null"] },
        automation_contract: { type: "string" },
        automation_manifest: { type: "string" },
        automation_preflight: { type: "string" },
        automation_smoke: { type: "string" },
        hosted_smoke: { type: "string" },
      },
    },
    blocker_taxonomy: automationRuntimeBlockerTaxonomySchema,
    priority_queue: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    required_work_items: {
      type: "array",
      minItems: 50,
      items: { type: "string" },
    },
    verification: automationRuntimeVerificationSchema,
    source_manifest: {
      type: "object",
      additionalProperties: true,
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationWorkOrderSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "api_key_automation_execution_policy",
    "cadence",
    "generated_at",
    "account_user_id",
    "work_mode",
    "minimum_meaningful_items",
    "primary_objective",
    "entrypoints",
    "work_items",
    "task_queue",
    "recent_events",
    "blocker_taxonomy",
    "verification",
    "acceptance_report",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_automation_work_order"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    api_key_automation_execution_policy:
      dashboardApiKeyAutomationExecutionPolicySchema,
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    account_user_id: { type: "string" },
    auth_type: { type: "string" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    minimum_meaningful_items: { type: "integer", minimum: 50 },
    filters: { type: "object", additionalProperties: true },
    primary_objective: { type: "string" },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "manifest_href",
        "runbook_href",
        "runtime_manifest_href",
        "work_order_href",
        "work_order_markdown_href",
        "work_order_csv_href",
        "operator_checklist_href",
        "operator_checklist_ready_href",
        "operator_checklist_blocked_href",
        "operator_checklist_markdown_href",
        "operator_checklist_jsonl_href",
        "operator_checklist_csv_href",
        "operator_dispatch_href",
        "operator_dispatch_markdown_href",
        "operator_dispatch_jsonl_href",
        "operator_dispatch_csv_href",
        "operator_dispatch_report_href",
        "operator_dispatch_report_markdown_href",
        "operator_dispatch_report_csv_href",
        "operator_brief_href",
        "operator_brief_markdown_href",
        "operator_brief_csv_href",
        "operator_ready_pack_href",
        "operator_ready_pack_markdown_href",
        "operator_ready_pack_csv_href",
        "next_input_href",
        "next_input_markdown_href",
        "next_input_csv_href",
        "ticket_href",
        "csv_href",
        "markdown_href",
        "investigation_href",
        "billing_console_href",
      ],
      properties: {
        support_page: { type: "string" },
        manifest_href: { type: "string" },
        runbook_href: { type: ["string", "null"] },
        runtime_manifest_href: { type: ["string", "null"] },
        work_order_href: { type: ["string", "null"] },
        work_order_markdown_href: { type: ["string", "null"] },
        work_order_csv_href: { type: ["string", "null"] },
        operator_checklist_href: { type: ["string", "null"] },
        operator_checklist_ready_href: { type: ["string", "null"] },
        operator_checklist_blocked_href: { type: ["string", "null"] },
        operator_checklist_markdown_href: { type: ["string", "null"] },
        operator_checklist_jsonl_href: { type: ["string", "null"] },
        operator_checklist_csv_href: { type: ["string", "null"] },
        operator_dispatch_href: { type: ["string", "null"] },
        operator_dispatch_markdown_href: { type: ["string", "null"] },
        operator_dispatch_jsonl_href: { type: ["string", "null"] },
        operator_dispatch_csv_href: { type: ["string", "null"] },
        operator_dispatch_report_href: { type: ["string", "null"] },
        operator_dispatch_report_markdown_href: { type: ["string", "null"] },
        operator_dispatch_report_csv_href: { type: ["string", "null"] },
        operator_brief_href: { type: ["string", "null"] },
        operator_brief_markdown_href: { type: ["string", "null"] },
        operator_brief_csv_href: { type: ["string", "null"] },
        operator_ready_pack_href: { type: ["string", "null"] },
        operator_ready_pack_markdown_href: { type: ["string", "null"] },
        operator_ready_pack_csv_href: { type: ["string", "null"] },
        next_input_href: { type: ["string", "null"] },
        next_input_markdown_href: { type: ["string", "null"] },
        next_input_csv_href: { type: ["string", "null"] },
        ticket_href: { type: ["string", "null"] },
        csv_href: { type: ["string", "null"] },
        markdown_href: { type: ["string", "null"] },
        investigation_href: { type: ["string", "null"] },
        billing_console_href: { type: ["string", "null"] },
      },
    },
    work_items: {
      type: "array",
      minItems: 50,
      items: {
        type: "object",
        required: [
          "rank",
          "category",
          "item",
          "evidence_href",
          "expected_output",
          "status",
          "status_reason",
          "operator_action",
          "owner_hint",
          "verification_command",
          "required",
        ],
        properties: {
          rank: { type: "integer" },
          category: {
            type: "string",
            enum: [
              "diagnosis",
              "product_behavior",
              "api_contract",
              "automation_manifest",
              "support_export",
              "openapi",
              "source_contract",
              "smoke",
              "typescript",
              "handoff",
            ],
          },
          item: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          expected_output: { type: "string" },
          status: { type: "string", enum: ["ready", "blocked", "done"] },
          status_reason: { type: "string" },
          operator_action: { type: "string" },
          owner_hint: { type: "string" },
          verification_command: { type: "string" },
          required: { type: "boolean" },
        },
      },
    },
    task_queue: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    recent_events: billingSupportTicketRecentEventsSchema,
    blocker_taxonomy: automationRuntimeBlockerTaxonomySchema,
    verification: automationRuntimeVerificationSchema,
    acceptance_report: {
      type: "object",
      required: [
        "minimum_items",
        "actual_items",
        "rejects_padding",
        "expected_closeout",
      ],
      properties: {
        minimum_items: { type: "integer", minimum: 50 },
        actual_items: { type: "integer", minimum: 50 },
        rejects_padding: { type: "string" },
        expected_closeout: { type: "string" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorRemediationReviewEvidenceSchema: JsonSchema = {
  type: "object",
  required: ["object", "operator_review_href", "audit_evidence_href"],
  additionalProperties: false,
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_remediation_review_evidence"],
    },
    operator_review_href: { type: ["string", "null"] },
    audit_evidence_href: { type: ["string", "null"] },
  },
};

const automationOperatorChecklistSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "summary",
    "remediation_review_evidence",
    "entrypoints",
    "checklist_items",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_checklist"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    remediation_review_evidence:
      automationOperatorRemediationReviewEvidenceSchema,
    filters: {
      type: "object",
      required: ["category", "severity", "support_action", "work_item_status"],
      properties: {
        category: { type: "string" },
        severity: { type: "string" },
        support_action: { type: "string" },
        work_item_status: {
          type: "string",
          enum: ["all", "ready", "blocked", "done"],
        },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_items",
        "filtered_items",
        "ready_items",
        "blocked_items",
        "done_items",
        "minimum_meaningful_items",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        filtered_items: { type: "integer" },
        ready_items: { type: "integer" },
        blocked_items: { type: "integer" },
        done_items: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "work_order_href",
        "operator_checklist_href",
        "operator_checklist_ready_href",
        "operator_checklist_blocked_href",
        "operator_checklist_markdown_href",
        "operator_checklist_jsonl_href",
        "operator_checklist_csv_href",
        "operator_dispatch_href",
        "operator_dispatch_markdown_href",
        "operator_dispatch_jsonl_href",
        "operator_dispatch_csv_href",
        "operator_dispatch_report_href",
        "operator_dispatch_report_markdown_href",
        "operator_dispatch_report_csv_href",
        "operator_brief_href",
        "operator_brief_markdown_href",
        "operator_brief_csv_href",
        "operator_ready_pack_href",
        "operator_ready_pack_markdown_href",
        "operator_ready_pack_csv_href",
        "next_input_href",
        "runbook_href",
        "runtime_manifest_href",
      ],
      properties: {
        support_page: { type: "string" },
        work_order_href: { type: ["string", "null"] },
        operator_checklist_href: { type: ["string", "null"] },
        operator_checklist_ready_href: { type: ["string", "null"] },
        operator_checklist_blocked_href: { type: ["string", "null"] },
        operator_checklist_markdown_href: { type: ["string", "null"] },
        operator_checklist_jsonl_href: { type: ["string", "null"] },
        operator_checklist_csv_href: { type: ["string", "null"] },
        operator_dispatch_href: { type: ["string", "null"] },
        operator_dispatch_markdown_href: { type: ["string", "null"] },
        operator_dispatch_jsonl_href: { type: ["string", "null"] },
        operator_dispatch_csv_href: { type: ["string", "null"] },
        operator_dispatch_report_href: { type: ["string", "null"] },
        operator_dispatch_report_markdown_href: { type: ["string", "null"] },
        operator_dispatch_report_csv_href: { type: ["string", "null"] },
        operator_brief_href: { type: ["string", "null"] },
        operator_brief_markdown_href: { type: ["string", "null"] },
        operator_brief_csv_href: { type: ["string", "null"] },
        operator_ready_pack_href: { type: ["string", "null"] },
        operator_ready_pack_markdown_href: { type: ["string", "null"] },
        operator_ready_pack_csv_href: { type: ["string", "null"] },
        next_input_href: { type: ["string", "null"] },
        runbook_href: { type: ["string", "null"] },
        runtime_manifest_href: { type: ["string", "null"] },
      },
    },
    checklist_items: {
      type: "array",
      minItems: 0,
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "status",
          "status_reason",
          "category",
          "item",
          "evidence_href",
          "expected_output",
          "operator_action",
          "owner_hint",
          "verification_command",
          "required",
          "can_execute_now",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_checklist_item"],
          },
          rank: { type: "integer" },
          status: { type: "string", enum: ["ready", "blocked", "done"] },
          status_reason: { type: "string" },
          category: { type: "string" },
          item: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          expected_output: { type: "string" },
          operator_action: { type: "string" },
          owner_hint: { type: "string" },
          verification_command: { type: "string" },
          required: { type: "boolean" },
          can_execute_now: { type: "boolean" },
        },
      },
    },
    blocked_reason: { type: ["string", "null"] },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorDispatchSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "summary",
    "remediation_review_evidence",
    "entrypoints",
    "lanes",
    "dispatch_items",
    "blocked_items",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_dispatch_plan"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    remediation_review_evidence:
      automationOperatorRemediationReviewEvidenceSchema,
    filters: {
      type: "object",
      required: ["category", "severity", "support_action", "work_item_status"],
      properties: {
        category: { type: "string" },
        severity: { type: "string" },
        support_action: { type: "string" },
        work_item_status: {
          type: "string",
          enum: ["all", "ready", "blocked", "done"],
        },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_items",
        "ready_items",
        "queued_items",
        "blocked_items",
        "done_items",
        "minimum_meaningful_items",
        "lane_count",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        ready_items: { type: "integer", minimum: 1 },
        queued_items: { type: "integer", minimum: 1 },
        blocked_items: { type: "integer" },
        done_items: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
        lane_count: { type: "integer", minimum: 1 },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "work_order_href",
        "operator_checklist_href",
        "operator_checklist_ready_href",
        "operator_checklist_blocked_href",
        "operator_dispatch_href",
        "operator_dispatch_markdown_href",
        "operator_dispatch_jsonl_href",
        "operator_dispatch_csv_href",
        "operator_dispatch_report_href",
        "operator_dispatch_report_markdown_href",
        "operator_dispatch_report_csv_href",
        "operator_brief_href",
        "operator_brief_markdown_href",
        "operator_brief_csv_href",
        "operator_ready_pack_href",
        "operator_ready_pack_markdown_href",
        "operator_ready_pack_csv_href",
        "next_input_href",
        "runbook_href",
        "runtime_manifest_href",
      ],
      properties: {
        support_page: { type: "string" },
        work_order_href: { type: ["string", "null"] },
        operator_checklist_href: { type: ["string", "null"] },
        operator_checklist_ready_href: { type: ["string", "null"] },
        operator_checklist_blocked_href: { type: ["string", "null"] },
        operator_dispatch_href: { type: ["string", "null"] },
        operator_dispatch_markdown_href: { type: ["string", "null"] },
        operator_dispatch_jsonl_href: { type: ["string", "null"] },
        operator_dispatch_csv_href: { type: ["string", "null"] },
        operator_dispatch_report_href: { type: ["string", "null"] },
        operator_dispatch_report_markdown_href: { type: ["string", "null"] },
        operator_dispatch_report_csv_href: { type: ["string", "null"] },
        operator_brief_href: { type: ["string", "null"] },
        operator_brief_markdown_href: { type: ["string", "null"] },
        operator_brief_csv_href: { type: ["string", "null"] },
        operator_ready_pack_href: { type: ["string", "null"] },
        operator_ready_pack_markdown_href: { type: ["string", "null"] },
        operator_ready_pack_csv_href: { type: ["string", "null"] },
        next_input_href: { type: ["string", "null"] },
        runbook_href: { type: ["string", "null"] },
        runtime_manifest_href: { type: ["string", "null"] },
      },
    },
    lanes: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: [
          "object",
          "lane",
          "queued_items",
          "dispatch_ids",
          "first_rank",
          "verification_commands",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_dispatch_lane"],
          },
          lane: { type: "string" },
          queued_items: { type: "integer", minimum: 1 },
          dispatch_ids: { type: "array", items: { type: "string" } },
          first_rank: { type: "integer" },
          verification_commands: {
            type: "array",
            items: { type: "string" },
          },
        },
      },
    },
    dispatch_items: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: [
          "object",
          "dispatch_id",
          "rank",
          "source_rank",
          "lane",
          "source_item",
          "status",
          "status_reason",
          "evidence_href",
          "expected_output",
          "operator_action",
          "owner_hint",
          "verification_command",
          "next_api",
          "entrypoint_url",
          "acceptance",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_dispatch_item"],
          },
          dispatch_id: { type: "string" },
          rank: { type: "integer" },
          source_rank: { type: "integer" },
          lane: { type: "string" },
          source_item: { type: "string" },
          status: { type: "string", enum: ["queued"] },
          status_reason: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          expected_output: { type: "string" },
          operator_action: { type: "string" },
          owner_hint: { type: "string" },
          verification_command: { type: "string" },
          next_api: { type: "string" },
          entrypoint_url: { type: "string" },
          acceptance: { type: "array", items: { type: "string" } },
        },
      },
    },
    blocked_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "source_rank",
          "lane",
          "item",
          "status",
          "status_reason",
          "evidence_href",
          "verification_command",
        ],
        properties: {
          source_rank: { type: "integer" },
          lane: { type: "string" },
          item: { type: "string" },
          status: { type: "string", enum: ["blocked"] },
          status_reason: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          verification_command: { type: "string" },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorDispatchProperties =
  automationOperatorDispatchSchema.properties as Record<string, JsonSchema>;

const automationOperatorDispatchReportSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "summary",
    "remediation_review_evidence",
    "entrypoints",
    "lane_summaries",
    "verification_matrix",
    "blocked_items",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_dispatch_report"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    remediation_review_evidence:
      automationOperatorRemediationReviewEvidenceSchema,
    filters: automationOperatorDispatchProperties.filters,
    summary: {
      type: "object",
      required: [
        "total_items",
        "ready_items",
        "queued_items",
        "blocked_items",
        "done_items",
        "minimum_meaningful_items",
        "lane_count",
        "executable_lane_count",
        "verification_command_count",
        "ready_ratio",
        "blocked_ratio",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        ready_items: { type: "integer" },
        queued_items: { type: "integer" },
        blocked_items: { type: "integer" },
        done_items: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
        lane_count: { type: "integer" },
        executable_lane_count: { type: "integer" },
        verification_command_count: { type: "integer" },
        ready_ratio: { type: "number" },
        blocked_ratio: { type: "number" },
      },
    },
    entrypoints: automationOperatorDispatchProperties.entrypoints,
    lane_summaries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "lane",
          "queued_items",
          "first_rank",
          "dispatch_ids",
          "source_ranks",
          "owner_hints",
          "verification_commands",
          "evidence_hrefs",
          "next_api",
          "recommended_action",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_dispatch_report_lane"],
          },
          lane: { type: "string" },
          queued_items: { type: "integer" },
          first_rank: { type: "integer" },
          dispatch_ids: { type: "array", items: { type: "string" } },
          source_ranks: { type: "array", items: { type: "integer" } },
          owner_hints: { type: "array", items: { type: "string" } },
          verification_commands: {
            type: "array",
            items: { type: "string" },
          },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          next_api: { type: "string" },
          recommended_action: { type: "string" },
        },
      },
    },
    verification_matrix: {
      type: "array",
      items: {
        type: "object",
        required: ["object", "rank", "command", "lanes", "expected_signal"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_dispatch_report_verification"],
          },
          rank: { type: "integer" },
          command: { type: "string" },
          lanes: { type: "array", items: { type: "string" } },
          expected_signal: { type: "string" },
        },
      },
    },
    blocked_items: automationOperatorDispatchProperties.blocked_items,
    risks: {
      type: "array",
      items: {
        type: "object",
        required: ["object", "rank", "risk", "mitigation"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_dispatch_report_risk"],
          },
          rank: { type: "integer" },
          risk: { type: "string" },
          mitigation: { type: "string" },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorDispatchReportProperties =
  automationOperatorDispatchReportSchema.properties as Record<
    string,
    JsonSchema
  >;

const automationOperatorBriefSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "summary",
    "remediation_review_evidence",
    "entrypoints",
    "top_lanes",
    "verification_commands",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_brief"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    remediation_review_evidence:
      automationOperatorRemediationReviewEvidenceSchema,
    filters: {
      allOf: [automationOperatorDispatchReportProperties.filters],
      properties: {
        receipt_item_status: {
          type: "string",
          enum: ["all", "pending", "completed", "blocked", "failed"],
        },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_items",
        "ready_items",
        "queued_items",
        "blocked_items",
        "lane_count",
        "ready_ratio",
        "blocked_ratio",
        "top_lane_count",
        "first_ready_lane",
        "first_dispatch_id",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        ready_items: { type: "integer" },
        queued_items: { type: "integer" },
        blocked_items: { type: "integer" },
        lane_count: { type: "integer" },
        ready_ratio: { type: "number" },
        blocked_ratio: { type: "number" },
        top_lane_count: { type: "integer" },
        first_ready_lane: { type: ["string", "null"] },
        first_dispatch_id: { type: ["string", "null"] },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    top_lanes: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "lane",
          "queued_items",
          "first_rank",
          "first_dispatch_id",
          "dispatch_ids",
          "owner_hints",
          "verification_command",
          "evidence_href",
          "next_api",
          "recommended_action",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_brief_lane"],
          },
          rank: { type: "integer" },
          lane: { type: "string" },
          queued_items: { type: "integer" },
          first_rank: { type: "integer" },
          first_dispatch_id: { type: ["string", "null"] },
          dispatch_ids: { type: "array", items: { type: "string" } },
          owner_hints: { type: "array", items: { type: "string" } },
          verification_command: { type: ["string", "null"] },
          evidence_href: { type: ["string", "null"] },
          next_api: { type: "string" },
          recommended_action: { type: "string" },
        },
      },
    },
    verification_commands: { type: "array", items: { type: "string" } },
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorReadyPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "summary",
    "remediation_review_evidence",
    "entrypoints",
    "selected_lanes",
    "execution_items",
    "verification_matrix",
    "blocked_items",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_ready_pack"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    remediation_review_evidence:
      automationOperatorRemediationReviewEvidenceSchema,
    filters: automationOperatorDispatchReportProperties.filters,
    summary: {
      type: "object",
      required: [
        "total_items",
        "queued_items",
        "packed_items",
        "blocked_items",
        "lane_count",
        "minimum_meaningful_items",
        "first_lane",
        "first_dispatch_id",
        "ready_ratio",
        "blocked_ratio",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        queued_items: { type: "integer" },
        packed_items: { type: "integer", minimum: 1 },
        blocked_items: { type: "integer" },
        lane_count: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
        first_lane: { type: ["string", "null"] },
        first_dispatch_id: { type: ["string", "null"] },
        ready_ratio: { type: "number" },
        blocked_ratio: { type: "number" },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    selected_lanes: automationOperatorDispatchReportProperties.lane_summaries,
    execution_items: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: [
          "object",
          "pack_rank",
          "dispatch_id",
          "lane",
          "source_rank",
          "source_item",
          "operator_action",
          "expected_output",
          "evidence_href",
          "source_evidence_href",
          "override_evidence_href",
          "effective_evidence_href",
          "verification_command",
          "owner_hint",
          "acceptance",
          "closeout_replay_execution",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_ready_pack_item"],
          },
          pack_rank: { type: "integer" },
          dispatch_id: { type: "string" },
          lane: { type: "string" },
          source_rank: { type: "integer" },
          source_item: { type: "string" },
          operator_action: { type: "string" },
          expected_output: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          source_evidence_href: { type: ["string", "null"] },
          override_evidence_href: { type: ["string", "null"] },
          effective_evidence_href: { type: ["string", "null"] },
          verification_command: { type: "string" },
          owner_hint: { type: "string" },
          acceptance: { type: "array", items: { type: "string" } },
          closeout_replay_execution: {
            type: ["object", "null"],
            required: [
              "object",
              "close_ready_status",
              "hold_required_statuses",
              "replayed_recorded_href",
              "unresolved_blocked_href",
              "mixed_replay_href",
              "batch_history_href",
              "required_evidence_fields",
              "export_attachments",
              "close_operator_step",
              "hold_operator_step",
              "automation_payload",
            ],
            properties: {
              object: {
                type: "string",
                enum: [
                  "billing_support_operator_ready_pack_closeout_replay_execution",
                ],
              },
              close_ready_status: {
                type: "string",
                enum: ["replayed_recorded"],
              },
              hold_required_statuses: {
                type: "array",
                items: {
                  type: "string",
                  enum: ["mixed_replay", "unresolved_blocked"],
                },
              },
              replayed_recorded_href: { type: "string" },
              unresolved_blocked_href: { type: "string" },
              mixed_replay_href: { type: "string" },
              batch_history_href: { type: "string" },
              batch_history_markdown_href: { type: "string" },
              batch_history_csv_href: { type: "string" },
              required_evidence_fields: {
                type: "array",
                items: { type: "string" },
              },
              export_attachments: {
                type: "array",
                items: { type: "object", additionalProperties: true },
              },
              close_operator_step: { type: "string" },
              hold_operator_step: { type: "string" },
              automation_payload: {
                type: "object",
                additionalProperties: true,
              },
            },
          },
        },
      },
    },
    verification_matrix:
      automationOperatorDispatchReportProperties.verification_matrix,
    blocked_items: automationOperatorDispatchReportProperties.blocked_items,
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorReadyPackReportSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "report_status",
    "summary",
    "remediation_review_evidence",
    "entrypoints",
    "lane_coverage",
    "verification_coverage",
    "acceptance_checks",
    "blockers",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_ready_pack_report"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    remediation_review_evidence:
      automationOperatorRemediationReviewEvidenceSchema,
    filters: automationOperatorDispatchReportProperties.filters,
    report_status: { type: "string", enum: ["passed", "failed"] },
    summary: {
      type: "object",
      required: [
        "total_items",
        "queued_items",
        "packed_items",
        "remaining_ready_items",
        "blocked_items",
        "minimum_meaningful_items",
        "lane_count",
        "packed_lane_count",
        "verification_command_count",
        "owner_hint_count",
        "acceptance_checks",
        "failed_checks",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        queued_items: { type: "integer" },
        packed_items: { type: "integer", minimum: 50 },
        remaining_ready_items: { type: "integer" },
        blocked_items: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
        lane_count: { type: "integer" },
        packed_lane_count: { type: "integer" },
        verification_command_count: { type: "integer" },
        owner_hint_count: { type: "integer" },
        acceptance_checks: { type: "integer" },
        failed_checks: { type: "integer" },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    lane_coverage: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["object", "rank", "lane", "packed_items", "selected_lane"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_ready_pack_report_lane"],
          },
          rank: { type: "integer" },
          lane: { type: "string" },
          packed_items: { type: "integer" },
          selected_lane: { type: "boolean" },
        },
      },
    },
    verification_coverage: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["object", "rank", "command", "packed_items"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_ready_pack_report_verification"],
          },
          rank: { type: "integer" },
          command: { type: "string" },
          packed_items: { type: "integer" },
        },
      },
    },
    acceptance_checks: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["object", "check", "status", "actual", "expected"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_ready_pack_report_check"],
          },
          check: { type: "string" },
          status: { type: "string", enum: ["passed", "failed"] },
          actual: {},
          expected: {},
        },
      },
    },
    blockers: automationOperatorDispatchReportProperties.blocked_items,
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorApplyRequestPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "summary",
    "entrypoints",
    "request_items",
    "verification_matrix",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_apply_request_pack"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    filters: automationOperatorDispatchReportProperties.filters,
    summary: {
      type: "object",
      required: [
        "total_items",
        "execution_ready_items",
        "blocked_items",
        "close_ticket_items",
        "reopen_queue_items",
        "wait_for_receipt_items",
        "minimum_meaningful_items",
      ],
      properties: {
        total_items: { type: "integer" },
        execution_ready_items: { type: "integer" },
        blocked_items: { type: "integer" },
        close_ticket_items: { type: "integer" },
        reopen_queue_items: { type: "integer" },
        wait_for_receipt_items: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "operator_apply_request_pack_href",
        "operator_apply_request_pack_markdown_href",
        "operator_apply_request_pack_csv_href",
        "support_ticket_manifest_href",
        "work_order_href",
        "next_input_href",
        "runbook_href",
      ],
      properties: {
        support_page: { type: "string" },
        operator_apply_request_pack_href: { type: ["string", "null"] },
        operator_apply_request_pack_markdown_href: {
          type: ["string", "null"],
        },
        operator_apply_request_pack_csv_href: { type: ["string", "null"] },
        support_ticket_manifest_href: { type: "string" },
        work_order_href: { type: ["string", "null"] },
        next_input_href: { type: ["string", "null"] },
        runbook_href: { type: ["string", "null"] },
      },
    },
    request_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "queue_name",
          "action",
          "action_status",
          "execution_ready",
          "operator_apply_request",
          "audit_verification_request",
          "required_evidence_hrefs",
          "next_operator_step",
          "verification_command",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_apply_request_pack_item"],
          },
          rank: { type: "integer" },
          queue_name: { type: "string" },
          category: { type: "string", enum: ["api_key_risk"] },
          support_action: { type: ["string", "null"] },
          severity: { type: "string", enum: ["info", "warning"] },
          action: {
            type: "string",
            enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
          },
          action_status: {
            type: "string",
            enum: [
              "not_applicable",
              "blocked_missing_receipt",
              "ready",
              "requires_reopen",
            ],
          },
          execution_ready: { type: "boolean" },
          close_allowed: { type: "boolean" },
          reopen_required: { type: "boolean" },
          missing_approval_receipts: { type: ["integer", "null"] },
          decision_reason: { type: "string" },
          operator_apply_request:
            billingSupportTicketRemediationClosureActionRequestSchema,
          audit_verification_request: {
            anyOf: [
              billingSupportTicketRemediationClosureActionRequestSchema,
              { type: "null" },
            ],
          },
          required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          ticket_href: { type: ["string", "null"] },
          queue_href: { type: ["string", "null"] },
          resolve_href: { type: ["string", "null"] },
          automation_href: { type: ["string", "null"] },
          next_operator_step: { type: "string" },
          verification_command: { type: "string" },
        },
      },
    },
    verification_matrix: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["object", "rank", "command", "expected_signal"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_apply_request_pack_verification"],
          },
          rank: { type: "integer" },
          command: { type: "string" },
          expected_signal: { type: "string" },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorApplyReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "apply_status",
    "dry_run",
    "selected_request",
    "operator_apply_request",
    "audit_verification_request",
    "execution_record",
    "audit_verification_result",
    "support_action_log",
    "blocked_reasons",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_apply_receipt"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    apply_status: {
      type: "string",
      enum: ["blocked", "dry_run_recorded", "recorded"],
    },
    dry_run: { type: "boolean" },
    selected_request: {
      type: "object",
      required: [
        "object",
        "rank",
        "queue_name",
        "category",
        "severity",
        "support_action",
        "action",
        "action_status",
        "execution_ready",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing_support_operator_apply_selected_request"],
        },
        rank: { type: "integer" },
        queue_name: { type: "string" },
        category: { type: "string", enum: ["api_key_risk"] },
        severity: { type: "string", enum: ["info", "warning"] },
        support_action: { type: ["string", "null"] },
        action: {
          type: "string",
          enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
        },
        action_status: {
          type: "string",
          enum: [
            "not_applicable",
            "blocked_missing_receipt",
            "ready",
            "requires_reopen",
          ],
        },
        execution_ready: { type: "boolean" },
      },
    },
    operator_apply_request:
      billingSupportTicketRemediationClosureActionRequestSchema,
    audit_verification_request: {
      anyOf: [
        billingSupportTicketRemediationClosureActionRequestSchema,
        { type: "null" },
      ],
    },
    execution_record: {
      type: "object",
      required: [
        "object",
        "recorded_at",
        "recorded_only",
        "persistent_store",
        "action_log_id",
        "mutates_business_state",
        "action",
        "expected_status",
        "method",
        "href",
        "request_body",
        "operator_note",
        "evidence_hrefs",
        "required_evidence_hrefs",
        "missing_required_evidence_hrefs",
        "close_ticket_recorded",
        "reopen_queue_recorded",
        "wait_for_receipt_recorded",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing_support_operator_apply_execution_record"],
        },
        recorded_at: { type: "string", format: "date-time" },
        recorded_only: { type: "boolean" },
        persistent_store: {
          type: "string",
          enum: ["response_receipt", "support_action_log"],
        },
        action_log_id: { type: ["string", "null"] },
        mutates_business_state: { type: "boolean" },
        action: {
          type: "string",
          enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
        },
        expected_status: {
          type: "string",
          enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
        },
        method: { type: "string", enum: ["GET", "POST"] },
        href: { type: ["string", "null"] },
        request_body: { type: ["object", "null"], additionalProperties: true },
        operator_note: { type: ["string", "null"] },
        evidence_hrefs: { type: "array", items: { type: "string" } },
        required_evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
        missing_required_evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
        close_ticket_recorded: { type: "boolean" },
        reopen_queue_recorded: { type: "boolean" },
        wait_for_receipt_recorded: { type: "boolean" },
      },
    },
    audit_verification_result: {
      type: "object",
      required: [
        "object",
        "verification_status",
        "verification_href",
        "required_evidence_present",
        "required_evidence_count",
        "provided_evidence_count",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing_support_operator_apply_audit_verification_result"],
        },
        verification_status: {
          type: "string",
          enum: [
            "evidence_ready",
            "missing_required_evidence",
            "missing_verification_href",
          ],
        },
        verification_href: { type: ["string", "null"] },
        required_evidence_present: { type: "boolean" },
        required_evidence_count: { type: "integer" },
        provided_evidence_count: { type: "integer" },
      },
    },
    support_action_log: {
      anyOf: [
        {
          type: "object",
          required: [
            "object",
            "id",
            "auth_type",
            "actor_api_key_id",
            "href",
            "closeout_href",
            "closeout_status",
            "close_ticket_allowed",
            "closeout_readiness",
            "closeout_action",
            "persisted",
          ],
          properties: {
            object: {
              type: "string",
              enum: ["billing_support_action_log_receipt"],
            },
            id: { type: "string" },
            auth_type: {
              type: "string",
              enum: ["session", "management_key"],
            },
            actor_api_key_id: { type: ["string", "null"] },
            href: { type: "string" },
            closeout_href: { type: "string" },
            closeout_status: {
              type: "string",
              enum: [
                "ready_to_close",
                "dry_run_only",
                "missing_required_evidence",
                "missing_audit_verification",
              ],
            },
            close_ticket_allowed: { type: "boolean" },
            closeout_readiness: {
              type: "object",
              required: [
                "object",
                "status",
                "missing_required_evidence_count",
                "required_evidence_count",
                "audit_verification_required",
                "close_ticket_allowed",
                "next_operator_step",
              ],
              properties: {
                object: {
                  type: "string",
                  enum: ["billing_support_action_log_closeout_readiness"],
                },
                status: {
                  type: "string",
                  enum: [
                    "ready_to_close",
                    "dry_run_only",
                    "missing_required_evidence",
                    "missing_audit_verification",
                  ],
                },
                missing_required_evidence_count: { type: "integer" },
                required_evidence_count: { type: "integer" },
                audit_verification_required: { type: "boolean" },
                close_ticket_allowed: { type: "boolean" },
                next_operator_step: { type: "string" },
              },
            },
            closeout_action: {
              type: "object",
              required: [
                "object",
                "action",
                "action_log_id",
                "allowed",
                "href",
                "method",
                "request_body",
                "next_operator_step",
              ],
              properties: {
                object: {
                  type: "string",
                  enum: ["billing_support_action_log_closeout_action"],
                },
                action: {
                  type: "string",
                  enum: [
                    "attach_audit_verification",
                    "attach_evidence",
                    "close_ticket",
                    "rerun_apply",
                  ],
                },
                action_log_id: { type: "string" },
                allowed: { type: "boolean" },
                href: { type: "string" },
                method: { type: "string", enum: ["GET", "POST"] },
                request_body: {
                  type: "object",
                  additionalProperties: true,
                },
                next_operator_step: { type: "string" },
              },
            },
            persisted: { type: "boolean" },
          },
        },
        { type: "null" },
      ],
    },
    blocked_reasons: { type: "array", items: { type: "string" } },
    next_operator_step: { type: "string" },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportActionLogSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "auth_type",
    "actor_api_key_id",
    "account_user_id",
    "filters",
    "entries",
    "summary",
    "verification_gate_evaluation",
    "next_heartbeat_input",
  ],
  properties: {
    object: { type: "string", enum: ["billing_support_action_log"] },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    account_user_id: { type: "string" },
    filters: {
      type: "object",
      required: [
        "action_log_id",
        "apply_status",
        "closeout_status",
        "limit",
        "production_launch_status",
        "redaction_status",
        "retry_action",
        "retry_allowed",
        "support_action",
      ],
      properties: {
        action_log_id: { type: "string" },
        apply_status: { type: "string" },
        closeout_status: { type: "string" },
        limit: { type: "integer" },
        production_launch_status: { type: "string" },
        redaction_status: { type: "string" },
        retry_action: { type: "string" },
        retry_allowed: { type: "string" },
        support_action: { type: "string" },
      },
    },
    entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "created_at",
          "auth_type",
          "apply_status",
          "support_action",
          "dry_run",
          "queue_name",
          "request_item_rank",
          "evidence_hrefs",
          "audit_verification_href",
          "audit_verification_status",
          "redaction_summary",
          "production_launch_evidence",
          "retry_guidance",
          "closeout_readiness",
          "closeout_action",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_action_log_entry"],
          },
          id: { type: "string" },
          created_at: { type: "string", format: "date-time" },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          apply_status: {
            type: "string",
            enum: ["dry_run_recorded", "recorded"],
          },
          support_action: { type: ["string", "null"] },
          retry_guidance: {
            type: ["object", "null"],
            required: [
              "object",
              "recommended_action",
              "retry_allowed",
              "retry_endpoint",
              "readiness_endpoint",
              "support_ticket_endpoint",
              "user_message",
              "operator_steps",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing_support_action_log_retry_guidance_summary"],
              },
              recommended_action: {
                type: "string",
                enum: [
                  "refresh_session",
                  "retry_create_key",
                  "check_readiness",
                ],
              },
              retry_allowed: { type: "boolean" },
              retry_endpoint: { type: ["string", "null"] },
              readiness_endpoint: { type: ["string", "null"] },
              support_ticket_endpoint: { type: ["string", "null"] },
              user_message: { type: "string" },
              operator_steps: { type: "array", items: { type: "string" } },
            },
          },
          dry_run: { type: "boolean" },
          queue_name: { type: "string" },
          request_item_rank: { type: "integer" },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          missing_required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          audit_verification_href: { type: ["string", "null"] },
          audit_verification_status: { type: "string" },
          redaction_summary: {
            type: "object",
            required: [
              "object",
              "plaintext_key_removed",
              "redacted_field_count",
              "redacted_field_paths",
              "redaction_status",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing_support_action_log_redaction_summary"],
              },
              plaintext_key_removed: { type: "boolean" },
              redacted_field_count: { type: "integer" },
              redacted_field_paths: {
                type: "array",
                items: { type: "string" },
              },
              redaction_status: {
                type: "string",
                enum: ["clean", "redacted"],
              },
            },
          },
          production_launch_evidence: {
            type: "object",
            required: [
              "object",
              "status",
              "launch_evidence_allowed",
              "blocker_codes",
              "required_evidence_hrefs",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: [
                  "billing_support_action_log_production_launch_evidence_summary",
                ],
              },
              status: {
                type: "string",
                enum: [
                  "not_applicable",
                  "not_ready_for_launch",
                  "ready_for_launch",
                ],
              },
              launch_evidence_allowed: { type: "boolean" },
              blocker_codes: {
                type: "array",
                items: { type: "string" },
              },
              required_evidence_hrefs: {
                type: "array",
                items: { type: "string" },
              },
              next_operator_step: { type: "string" },
            },
          },
          closeout_readiness: {
            type: "object",
            required: [
              "object",
              "status",
              "missing_required_evidence_count",
              "required_evidence_count",
              "audit_verification_required",
              "close_ticket_allowed",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing_support_action_log_closeout_readiness"],
              },
              status: {
                type: "string",
                enum: [
                  "ready_to_close",
                  "dry_run_only",
                  "missing_required_evidence",
                  "missing_audit_verification",
                ],
              },
              missing_required_evidence_count: { type: "integer" },
              required_evidence_count: { type: "integer" },
              audit_verification_required: { type: "boolean" },
              close_ticket_allowed: { type: "boolean" },
              next_operator_step: { type: "string" },
            },
          },
          closeout_action: {
            type: "object",
            required: [
              "object",
              "action",
              "action_log_id",
              "allowed",
              "href",
              "method",
              "request_body",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing_support_action_log_closeout_action"],
              },
              action: {
                type: "string",
                enum: [
                  "attach_audit_verification",
                  "attach_evidence",
                  "close_ticket",
                  "rerun_apply",
                ],
              },
              action_log_id: { type: "string" },
              allowed: { type: "boolean" },
              href: { type: "string" },
              method: { type: "string", enum: ["GET", "POST"] },
              request_body: {
                type: "object",
                additionalProperties: true,
              },
              next_operator_step: { type: "string" },
            },
          },
          receipt: { type: "object", additionalProperties: true },
        },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_entries",
        "dry_run_entries",
        "recorded_entries",
        "closeout_ready_entries",
        "missing_required_evidence_entries",
        "missing_audit_verification_entries",
        "redacted_secret_entries",
        "clean_secret_entries",
        "retry_guidance_entries",
        "retry_allowed_entries",
        "retry_refresh_session_entries",
        "retry_create_key_entries",
        "retry_check_readiness_entries",
      ],
      properties: {
        total_entries: { type: "integer" },
        dry_run_entries: { type: "integer" },
        recorded_entries: { type: "integer" },
        closeout_ready_entries: { type: "integer" },
        missing_required_evidence_entries: { type: "integer" },
        missing_audit_verification_entries: { type: "integer" },
        redacted_secret_entries: { type: "integer" },
        clean_secret_entries: { type: "integer" },
        retry_guidance_entries: { type: "integer" },
        retry_allowed_entries: { type: "integer" },
        retry_refresh_session_entries: { type: "integer" },
        retry_create_key_entries: { type: "integer" },
        retry_check_readiness_entries: { type: "integer" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportActionLogLimitReadinessReviewPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "filters",
    "source_action_log_href",
    "export_hrefs",
    "summary",
    "review_items",
    "remediation_request_pack",
    "closeout_request_pack",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_action_log_limit_readiness_review_pack"],
    },
    generated_at: { type: "string", format: "date-time" },
    filters: (supportActionLogSchema.properties as { filters: JsonSchema })
      .filters,
    source_action_log_href: { type: "string" },
    export_hrefs: {
      type: "object",
      required: [
        "csv",
        "json",
        "markdown",
        "remediation_audit",
        "remediation_preview",
        "support_action_log_recorded",
      ],
      properties: {
        csv: { type: "string" },
        json: { type: "string" },
        markdown: { type: "string" },
        remediation_audit: { type: "string" },
        remediation_preview: { type: "string" },
        support_action_log_recorded: { type: "string" },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_entries",
        "clear_entries",
        "review_required_entries",
        "close_ready_entries",
        "needs_remediation_entries",
        "unlimited_active_keys",
        "exhausted_budget_keys",
        "byok_excluded_from_limits",
        "unique_risk_codes",
      ],
      properties: {
        total_entries: { type: "integer" },
        clear_entries: { type: "integer" },
        review_required_entries: { type: "integer" },
        close_ready_entries: { type: "integer" },
        needs_remediation_entries: { type: "integer" },
        unlimited_active_keys: { type: "integer" },
        exhausted_budget_keys: { type: "integer" },
        byok_excluded_from_limits: { type: "integer" },
        unique_risk_codes: { type: "array", items: { type: "string" } },
      },
    },
    review_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "action_log_id",
          "review_status",
          "operator_decision",
          "key_limit_summary",
          "key_limit_support",
          "support_closeout_recommendation",
          "closeout_request_body",
          "closeout_verification",
          "next_operator_step",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_action_log_limit_readiness_review_item"],
          },
          action_log_id: { type: "string" },
          apply_status: { type: "string" },
          close_ticket_allowed: { type: "boolean" },
          closeout_action: { type: "string" },
          closeout_action_href: { type: "string" },
          closeout_request_body: {
            type: "object",
            additionalProperties: true,
          },
          closeout_verification: {
            type: "object",
            required: [
              "object",
              "action_log_id",
              "closeout_status",
              "ready_for_external_close",
              "external_ticket_action",
              "required_evidence_hrefs",
              "missing_required_evidence_hrefs",
              "evidence_hrefs",
              "remediation_preview_href",
              "closeout_request_body",
              "verification_status",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: [
                  "billing_support_action_log_limit_readiness_closeout_verification",
                ],
              },
              action_log_id: { type: "string" },
              closeout_status: { type: "string" },
              ready_for_external_close: { type: "boolean" },
              external_ticket_action: {
                type: "string",
                enum: [
                  "attach_readiness_receipt_and_close",
                  "open_remediation_review",
                ],
              },
              required_evidence_hrefs: {
                type: "array",
                items: { type: "string" },
              },
              missing_required_evidence_hrefs: {
                type: "array",
                items: { type: "string" },
              },
              evidence_hrefs: { type: "array", items: { type: "string" } },
              remediation_preview_href: { type: ["string", "null"] },
              closeout_request_body: {
                type: "object",
                additionalProperties: true,
              },
              verification_status: {
                type: "string",
                enum: ["close_ready", "review_required"],
              },
              next_operator_step: { type: "string" },
            },
          },
          closeout_status: { type: "string" },
          created_at: { type: "string", format: "date-time" },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          key_limit_summary: {
            type: "object",
            required: [
              "active_keys",
              "budgeted_keys",
              "byok_excluded_from_limits",
              "exhausted_budget_keys",
              "rate_limited_keys",
              "total_budget_remaining_micro_usd",
              "total_budget_used_micro_usd",
              "total_monthly_budget_micro_usd",
              "unlimited_active_keys",
            ],
            properties: {
              active_keys: { type: "integer" },
              budgeted_keys: { type: "integer" },
              byok_excluded_from_limits: { type: "integer" },
              exhausted_budget_keys: { type: "integer" },
              rate_limited_keys: { type: "integer" },
              total_budget_remaining_micro_usd: { type: ["integer", "null"] },
              total_budget_used_micro_usd: { type: ["integer", "null"] },
              total_budget_known_used_micro_usd: { type: "integer" },
              unknown_cost_requests: { type: "integer", minimum: 0 },
              total_monthly_budget_micro_usd: { type: "integer" },
              unlimited_active_keys: { type: "integer" },
            },
          },
          key_limit_support: {
            type: "object",
            required: ["next_operator_step", "risk_codes"],
            properties: {
              next_operator_step: { type: "string" },
              risk_codes: { type: "array", items: { type: "string" } },
              support_ticket_href: { type: ["string", "null"] },
            },
          },
          missing_required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          operator_decision: {
            type: "string",
            enum: [
              "attach_readiness_receipt_and_close",
              "review_budget_rpm_byok_controls",
            ],
          },
          queue_name: { type: "string" },
          required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          review_status: {
            type: "string",
            enum: ["clear", "review_required"],
          },
          support_action: { type: ["string", "null"] },
          support_closeout_recommendation: {
            type: "object",
            required: [
              "close_ticket_allowed",
              "recommended_next_action",
              "required_evidence_hrefs",
            ],
            properties: {
              close_ticket_allowed: { type: "boolean" },
              recommended_next_action: { type: "string" },
              required_evidence_hrefs: {
                type: "array",
                items: { type: "string" },
              },
            },
          },
          next_operator_step: { type: "string" },
        },
      },
    },
    remediation_request_pack: {
      type: "object",
      required: [
        "object",
        "ready",
        "source_handoff_expectation",
        "preview_request",
        "dry_run_request_template",
        "reviewed_apply_request_template",
        "audit_verification_request",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_action_log_limit_readiness_remediation_request_pack",
          ],
        },
        ready: { type: "boolean" },
        source_handoff_expectation: {
          type: "object",
          required: ["object", "source", "support_action"],
          properties: {
            object: {
              type: "string",
              enum: ["billing.key_risk_remediation_source_handoff"],
            },
            source: {
              type: "string",
              enum: ["support_action_log_limit_readiness_review"],
            },
            support_action: {
              type: "string",
              enum: ["api_key_limit_readiness_review"],
            },
          },
        },
        preview_request: {
          type: "object",
          required: ["method", "href", "expected_fields"],
          properties: {
            method: { type: "string", enum: ["GET"] },
            href: { type: "string" },
            expected_fields: { type: "array", items: { type: "string" } },
          },
        },
        dry_run_request_template: {
          type: "object",
          required: ["method", "endpoint", "body_template"],
          properties: {
            method: { type: "string", enum: ["POST"] },
            endpoint: {
              type: "string",
              enum: ["/api/billing/key-risk-remediation"],
            },
            body_template: {
              type: "object",
              required: ["dry_run", "support_action", "patch_requests_source"],
              properties: {
                dry_run: { type: "boolean", enum: [true] },
                support_action: {
                  type: "string",
                  enum: ["api_key_limit_readiness_review"],
                },
                patch_requests_source: {
                  type: "string",
                  enum: ["preview.patch_requests"],
                },
              },
            },
          },
        },
        reviewed_apply_request_template: {
          type: "object",
          required: ["method", "endpoint", "body_template"],
          properties: {
            method: { type: "string", enum: ["POST"] },
            endpoint: {
              type: "string",
              enum: ["/api/billing/key-risk-remediation"],
            },
            body_template: {
              type: "object",
              required: [
                "dry_run",
                "support_action",
                "patch_requests_source",
                "operator_approval",
              ],
              properties: {
                dry_run: { type: "boolean", enum: [false] },
                support_action: {
                  type: "string",
                  enum: ["api_key_limit_readiness_review"],
                },
                patch_requests_source: {
                  type: "string",
                  enum: ["preview.patch_requests"],
                },
                operator_approval: {
                  type: "object",
                  required: [
                    "approved",
                    "approved_at",
                    "approved_patch_ids_source",
                    "approval_note",
                    "reviewer",
                  ],
                  properties: {
                    approved: { type: "boolean" },
                    approved_at: { type: ["string", "null"] },
                    approved_patch_ids_source: {
                      type: "string",
                      enum: ["preview.patch_requests[].id"],
                    },
                    approval_note: { type: "string" },
                    reviewer: { type: "string" },
                  },
                },
              },
            },
          },
        },
        audit_verification_request: {
          type: "object",
          required: ["method", "href", "expected_fields"],
          properties: {
            method: { type: "string", enum: ["GET"] },
            href: { type: "string" },
            expected_fields: { type: "array", items: { type: "string" } },
          },
        },
        next_operator_step: { type: "string" },
      },
    },
    closeout_request_pack: {
      type: "object",
      required: [
        "object",
        "ready_to_close_action_log_ids",
        "needs_remediation_action_log_ids",
        "remediation_preview_request",
        "closeout_batch_request",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_action_log_limit_readiness_closeout_request_pack",
          ],
        },
        ready_to_close_action_log_ids: {
          type: "array",
          items: { type: "string" },
        },
        needs_remediation_action_log_ids: {
          type: "array",
          items: { type: "string" },
        },
        remediation_preview_request: {
          type: "object",
          required: ["method", "href", "expected_fields"],
          properties: {
            method: { type: "string", enum: ["GET"] },
            href: { type: "string" },
            expected_fields: { type: "array", items: { type: "string" } },
          },
        },
        closeout_batch_request: {
          type: "object",
          required: ["method", "endpoint", "ready", "body_template"],
          properties: {
            method: { type: "string", enum: ["POST"] },
            endpoint: {
              type: "string",
              enum: ["/api/billing/support-tickets"],
            },
            ready: { type: "boolean" },
            body_template: {
              type: "object",
              required: [
                "action",
                "support_action",
                "closeout_status",
                "select_all_matching",
                "action_log_ids",
                "batch_lead_decision",
                "operator_note",
              ],
              properties: {
                action: { type: "string", enum: ["apply_closeout_batch"] },
                support_action: {
                  type: "string",
                  enum: ["api_key_limit_readiness_review"],
                },
                closeout_status: {
                  type: "string",
                  enum: ["ready_to_close"],
                },
                select_all_matching: { type: "boolean" },
                action_log_ids: {
                  type: "array",
                  items: { type: "string" },
                },
                batch_lead_decision: {
                  type: "string",
                  enum: ["close_ready"],
                },
                operator_note: { type: "string" },
              },
            },
          },
        },
        next_operator_step: { type: "string" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportActionLogRedactionReviewPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "filters",
    "source_action_log_href",
    "export_hrefs",
    "summary",
    "review_items",
    "closeout_batch_request",
    "post_batch_handoff",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_action_log_redaction_review_pack"],
    },
    generated_at: { type: "string", format: "date-time" },
    filters: (supportActionLogSchema.properties as { filters: JsonSchema })
      .filters,
    source_action_log_href: { type: "string" },
    export_hrefs: {
      type: "object",
      required: [
        "closeout_batch",
        "closeout_batch_csv",
        "closeout_batch_markdown",
        "csv",
        "json",
        "markdown",
      ],
      properties: {
        closeout_batch: { type: "string" },
        closeout_batch_csv: { type: "string" },
        closeout_batch_markdown: { type: "string" },
        csv: { type: "string" },
        json: { type: "string" },
        markdown: { type: "string" },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_entries",
        "redacted_entries",
        "clean_entries",
        "close_ready_entries",
        "production_launch_ready_entries",
        "production_launch_blocked_entries",
        "production_launch_not_applicable_entries",
        "review_required_entries",
        "redacted_field_count",
        "unique_redacted_field_paths",
      ],
      properties: {
        total_entries: { type: "integer" },
        redacted_entries: { type: "integer" },
        clean_entries: { type: "integer" },
        close_ready_entries: { type: "integer" },
        production_launch_ready_entries: { type: "integer" },
        production_launch_blocked_entries: { type: "integer" },
        production_launch_not_applicable_entries: { type: "integer" },
        review_required_entries: { type: "integer" },
        redacted_field_count: { type: "integer" },
        unique_redacted_field_paths: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
    review_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "action_log_id",
          "created_at",
          "queue_name",
          "support_action",
          "apply_status",
          "redaction_status",
          "redacted_field_count",
          "redacted_field_paths",
          "plaintext_key_removed",
          "production_launch_evidence",
          "closeout_status",
          "close_ticket_allowed",
          "closeout_action",
          "closeout_action_href",
          "closeout_request_body",
          "evidence_hrefs",
          "required_evidence_hrefs",
          "missing_required_evidence_hrefs",
          "operator_decision",
          "next_operator_step",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_action_log_redaction_review_item"],
          },
          action_log_id: { type: "string" },
          created_at: { type: "string", format: "date-time" },
          queue_name: { type: "string" },
          support_action: { type: ["string", "null"] },
          apply_status: { type: "string" },
          redaction_status: { type: "string", enum: ["clean", "redacted"] },
          redacted_field_count: { type: "integer" },
          redacted_field_paths: {
            type: "array",
            items: { type: "string" },
          },
          plaintext_key_removed: { type: "boolean" },
          production_launch_evidence: {
            type: "object",
            required: [
              "object",
              "status",
              "launch_evidence_allowed",
              "blocker_codes",
              "required_evidence_hrefs",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: [
                  "billing_support_action_log_production_launch_evidence_summary",
                ],
              },
              status: {
                type: "string",
                enum: [
                  "not_applicable",
                  "not_ready_for_launch",
                  "ready_for_launch",
                ],
              },
              launch_evidence_allowed: { type: "boolean" },
              blocker_codes: {
                type: "array",
                items: { type: "string" },
              },
              required_evidence_hrefs: {
                type: "array",
                items: { type: "string" },
              },
              next_operator_step: { type: "string" },
            },
          },
          closeout_status: {
            type: "string",
            enum: [
              "ready_to_close",
              "dry_run_only",
              "missing_required_evidence",
              "missing_audit_verification",
            ],
          },
          close_ticket_allowed: { type: "boolean" },
          closeout_action: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "attach_evidence",
              "close_ticket",
              "rerun_apply",
            ],
          },
          closeout_action_href: { type: "string" },
          closeout_request_body: {
            type: "object",
            additionalProperties: true,
          },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          missing_required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          operator_decision: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "attach_missing_evidence",
              "close_ticket",
              "review_clean_receipt",
              "rerun_apply",
            ],
          },
          next_operator_step: { type: "string" },
        },
      },
    },
    closeout_batch_request: {
      type: "object",
      required: [
        "object",
        "method",
        "endpoint",
        "ready",
        "selected_action_log_ids",
        "selected_count",
        "body_template",
        "required_followup_export_hrefs",
        "post_batch_reconciliation_expectation",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_action_log_redaction_review_closeout_batch_request",
          ],
        },
        method: { type: "string", enum: ["POST"] },
        endpoint: { type: "string", enum: ["/api/billing/support-tickets"] },
        ready: { type: "boolean" },
        selected_action_log_ids: {
          type: "array",
          items: { type: "string" },
        },
        selected_count: { type: "integer" },
        body_template: {
          type: "object",
          required: [
            "action",
            "support_action",
            "closeout_status",
            "select_all_matching",
            "action_log_ids",
            "batch_lead_decision",
            "operator_note",
          ],
          properties: {
            action: { type: "string", enum: ["apply_closeout_batch"] },
            support_action: { type: "string" },
            closeout_status: { type: "string", enum: ["ready_to_close"] },
            select_all_matching: { type: "boolean", enum: [false] },
            action_log_ids: { type: "array", items: { type: "string" } },
            batch_lead_decision: { type: "string", enum: ["close_ready"] },
            operator_note: { type: "string" },
          },
        },
        required_followup_export_hrefs: {
          type: "object",
          required: [
            "closeout_log",
            "closeout_reconciliation",
            "support_action_log_redaction_review",
          ],
          properties: {
            closeout_log: { type: "string" },
            closeout_reconciliation: { type: "string" },
            support_action_log_redaction_review: { type: "string" },
          },
        },
        post_batch_reconciliation_expectation: {
          type: "object",
          required: [
            "object",
            "expected_reconciliation_status",
            "expected_operator_decision",
            "expected_close_ready_count",
            "expected_replay_blocked_count",
            "expected_evidence_gap_count",
            "expected_audit_gap_count",
            "selected_action_log_ids",
            "verification_href",
            "required_summary_fields",
            "next_operator_step",
          ],
          properties: {
            object: {
              type: "string",
              enum: [
                "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
              ],
            },
            expected_reconciliation_status: {
              type: "string",
              enum: ["close_ready"],
            },
            expected_operator_decision: {
              type: "string",
              enum: ["close_ticket"],
            },
            expected_close_ready_count: { type: "integer" },
            expected_replay_blocked_count: { type: "integer", enum: [0] },
            expected_evidence_gap_count: { type: "integer", enum: [0] },
            expected_audit_gap_count: { type: "integer", enum: [0] },
            selected_action_log_ids: {
              type: "array",
              items: { type: "string" },
            },
            verification_href: { type: "string" },
            required_summary_fields: {
              type: "array",
              items: {
                type: "string",
                enum: [
                  "total",
                  "close_ready",
                  "blocked_needs_replay",
                  "evidence_attachment_required",
                  "audit_attachment_required",
                ],
              },
            },
            next_operator_step: { type: "string" },
          },
        },
        next_operator_step: { type: "string" },
      },
    },
    post_batch_handoff: {
      type: "object",
      required: [
        "object",
        "handoff_text",
        "selected_action_log_ids",
        "expected_close_ready_count",
        "expected_replay_blocked_count",
        "expected_evidence_gap_count",
        "expected_audit_gap_count",
        "verification_href",
        "verification_request",
        "verification_gate",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_action_log_redaction_review_post_batch_handoff",
          ],
        },
        handoff_text: { type: "string" },
        selected_action_log_ids: { type: "array", items: { type: "string" } },
        expected_close_ready_count: { type: "integer" },
        expected_replay_blocked_count: { type: "integer", enum: [0] },
        expected_evidence_gap_count: { type: "integer", enum: [0] },
        expected_audit_gap_count: { type: "integer", enum: [0] },
        verification_href: { type: "string" },
        verification_request: {
          type: "object",
          required: ["method", "href", "expected_summary"],
          properties: {
            method: { type: "string", enum: ["GET"] },
            href: { type: "string" },
            expected_summary: {
              type: "object",
              required: [
                "close_ready",
                "blocked_needs_replay",
                "evidence_attachment_required",
                "audit_attachment_required",
              ],
              properties: {
                close_ready: { type: "integer" },
                blocked_needs_replay: { type: "integer", enum: [0] },
                evidence_attachment_required: { type: "integer", enum: [0] },
                audit_attachment_required: { type: "integer", enum: [0] },
              },
            },
          },
        },
        verification_gate: {
          type: "object",
          required: [
            "object",
            "ready_to_verify",
            "pass_condition",
            "required_summary_match",
            "failure_conditions",
            "passed_status",
            "failed_status",
          ],
          properties: {
            object: {
              type: "string",
              enum: [
                "billing_support_action_log_redaction_review_post_batch_verification_gate",
              ],
            },
            ready_to_verify: { type: "boolean" },
            pass_condition: {
              type: "string",
              enum: ["summary_matches_expected_zero_blockers"],
            },
            required_summary_match: {
              type: "object",
              required: [
                "close_ready",
                "blocked_needs_replay",
                "evidence_attachment_required",
                "audit_attachment_required",
              ],
              properties: {
                close_ready: { type: "integer" },
                blocked_needs_replay: { type: "integer", enum: [0] },
                evidence_attachment_required: { type: "integer", enum: [0] },
                audit_attachment_required: { type: "integer", enum: [0] },
              },
            },
            failure_conditions: {
              type: "array",
              items: {
                type: "string",
                enum: [
                  "blocked_needs_replay_gt_0",
                  "evidence_attachment_required_gt_0",
                  "audit_attachment_required_gt_0",
                  "close_ready_mismatch",
                ],
              },
            },
            passed_status: {
              type: "string",
              enum: ["accepted_for_ticket_closeout"],
            },
            failed_status: {
              type: "string",
              enum: ["requires_replay_or_evidence_repair"],
            },
          },
        },
        next_operator_step: { type: "string" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportActionLogProductionLaunchReviewPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "filters",
    "source_action_log_href",
    "export_hrefs",
    "summary",
    "review_items",
    "operator_followup",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_action_log_production_launch_review_pack"],
    },
    generated_at: { type: "string", format: "date-time" },
    filters: (supportActionLogSchema.properties as { filters: JsonSchema })
      .filters,
    source_action_log_href: { type: "string" },
    export_hrefs: {
      type: "object",
      required: [
        "csv",
        "json",
        "markdown",
        "ready_queue",
        "blocked_queue",
        "redaction_review",
      ],
      properties: {
        csv: { type: "string" },
        json: { type: "string" },
        markdown: { type: "string" },
        ready_queue: { type: "string" },
        blocked_queue: { type: "string" },
        redaction_review: { type: "string" },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_entries",
        "ready_for_launch_entries",
        "not_ready_for_launch_entries",
        "not_applicable_entries",
        "launch_evidence_allowed_entries",
        "close_ready_entries",
        "redacted_secret_blockers",
        "missing_required_evidence_blockers",
        "missing_audit_verification_blockers",
        "unique_blocker_codes",
        "unique_required_evidence_hrefs",
      ],
      properties: {
        total_entries: { type: "integer" },
        ready_for_launch_entries: { type: "integer" },
        not_ready_for_launch_entries: { type: "integer" },
        not_applicable_entries: { type: "integer" },
        launch_evidence_allowed_entries: { type: "integer" },
        close_ready_entries: { type: "integer" },
        redacted_secret_blockers: { type: "integer" },
        missing_required_evidence_blockers: { type: "integer" },
        missing_audit_verification_blockers: { type: "integer" },
        unique_blocker_codes: {
          type: "array",
          items: { type: "string" },
        },
        unique_required_evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
    review_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "action_log_id",
          "created_at",
          "queue_name",
          "support_action",
          "apply_status",
          "production_launch_status",
          "launch_evidence_allowed",
          "blocker_codes",
          "required_evidence_hrefs",
          "evidence_hrefs",
          "missing_required_evidence_hrefs",
          "redaction_status",
          "redacted_field_paths",
          "closeout_status",
          "close_ticket_allowed",
          "closeout_action",
          "closeout_action_href",
          "closeout_reconciliation_href",
          "closeout_request_body",
          "operator_decision",
          "next_operator_step",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_action_log_production_launch_review_item"],
          },
          action_log_id: { type: "string" },
          created_at: { type: "string", format: "date-time" },
          queue_name: { type: "string" },
          support_action: { type: ["string", "null"] },
          apply_status: { type: "string" },
          production_launch_status: {
            type: "string",
            enum: [
              "not_applicable",
              "not_ready_for_launch",
              "ready_for_launch",
            ],
          },
          launch_evidence_allowed: { type: "boolean" },
          blocker_codes: { type: "array", items: { type: "string" } },
          required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          missing_required_evidence_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          redaction_status: { type: "string", enum: ["clean", "redacted"] },
          redacted_field_paths: {
            type: "array",
            items: { type: "string" },
          },
          closeout_status: {
            type: "string",
            enum: [
              "ready_to_close",
              "dry_run_only",
              "missing_required_evidence",
              "missing_audit_verification",
            ],
          },
          close_ticket_allowed: { type: "boolean" },
          closeout_action: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "attach_evidence",
              "close_ticket",
              "rerun_apply",
            ],
          },
          closeout_action_href: { type: "string" },
          closeout_reconciliation_href: { type: "string" },
          closeout_request_body: { type: "object", additionalProperties: true },
          operator_decision: {
            type: "string",
            enum: [
              "attach_launch_evidence",
              "attach_audit_verification",
              "attach_missing_evidence",
              "review_diagnostic_only",
              "rerun_authenticated_smoke",
            ],
          },
          next_operator_step: { type: "string" },
        },
      },
    },
    operator_followup: {
      type: "object",
      required: [
        "object",
        "ready_to_attach_action_log_ids",
        "blocked_action_log_ids",
        "support_action_log_ready_href",
        "support_action_log_blocked_href",
        "redaction_review_href",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_action_log_production_launch_operator_followup",
          ],
        },
        ready_to_attach_action_log_ids: {
          type: "array",
          items: { type: "string" },
        },
        blocked_action_log_ids: {
          type: "array",
          items: { type: "string" },
        },
        support_action_log_ready_href: { type: "string" },
        support_action_log_blocked_href: { type: "string" },
        redaction_review_href: { type: "string" },
        next_operator_step: { type: "string" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportActionLogRedactionReviewCloseoutBatchExportSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "filters",
    "source_redaction_review_href",
    "export_hrefs",
    "summary",
    "closeout_batch_request",
    "post_batch_handoff",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: [
        "billing_support_action_log_redaction_review_closeout_batch_export",
      ],
    },
    generated_at: { type: "string", format: "date-time" },
    filters: (supportActionLogSchema.properties as { filters: JsonSchema })
      .filters,
    source_redaction_review_href: { type: "string" },
    export_hrefs: {
      type: "object",
      required: ["csv", "json", "markdown"],
      properties: {
        csv: { type: "string" },
        json: { type: "string" },
        markdown: { type: "string" },
      },
    },
    summary: {
      type: "object",
      required: [
        "selected_count",
        "ready",
        "expected_close_ready_count",
        "expected_replay_blocked_count",
        "expected_evidence_gap_count",
        "expected_audit_gap_count",
      ],
      properties: {
        selected_count: { type: "integer" },
        ready: { type: "boolean" },
        expected_close_ready_count: { type: "integer" },
        expected_replay_blocked_count: { type: "integer", enum: [0] },
        expected_evidence_gap_count: { type: "integer", enum: [0] },
        expected_audit_gap_count: { type: "integer", enum: [0] },
      },
    },
    closeout_batch_request: (
      supportActionLogRedactionReviewPackSchema.properties as
        | Record<string, JsonSchema>
        | undefined
    )?.closeout_batch_request ?? {
      type: "object",
      additionalProperties: true,
    },
    post_batch_handoff: (
      supportActionLogRedactionReviewPackSchema.properties as
        | Record<string, JsonSchema>
        | undefined
    )?.post_batch_handoff ?? {
      type: "object",
      additionalProperties: true,
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action_log_id",
    "applied_status",
    "auth_type",
    "actor_api_key_id",
    "closeout_action",
    "closeout_status",
    "close_ticket_allowed",
    "evidence_hrefs",
    "operator_note",
    "blocked_reasons",
    "action_log_href",
    "closeout_action_href",
    "source_action_log",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_action_log_closeout_receipt"],
    },
    id: { type: "string" },
    action_log_id: { type: "string" },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    closeout_action: {
      type: "string",
      enum: [
        "attach_audit_verification",
        "attach_evidence",
        "close_ticket",
        "rerun_apply",
      ],
    },
    closeout_status: {
      type: "string",
      enum: [
        "ready_to_close",
        "dry_run_only",
        "missing_required_evidence",
        "missing_audit_verification",
      ],
    },
    close_ticket_allowed: { type: "boolean" },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    operator_note: { type: ["string", "null"] },
    blocked_reasons: { type: "array", items: { type: "string" } },
    action_log_href: { type: "string" },
    closeout_action_href: { type: "string" },
    source_action_log: (
      supportActionLogSchema.properties as {
        entries: { items: JsonSchema };
      }
    ).entries.items,
    next_operator_step: { type: "string" },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutReplayHandoffReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "applied_status",
    "auth_type",
    "actor_api_key_id",
    "close_ticket_allowed",
    "closeout_decision",
    "evidence_hrefs",
    "generated_at",
    "hold_required",
    "operator_note",
    "replay_audit_status",
    "source_batch_id",
    "source_child_receipt_ids",
    "durable_closeout_log_entries",
    "unresolved_blocked_receipt_ids",
    "blocked_reasons",
    "replay_handoff",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_closeout_replay_handoff_receipt"],
    },
    id: { type: "string" },
    action: { type: "string", enum: ["apply_closeout_replay_handoff"] },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    close_ticket_allowed: { type: "boolean" },
    closeout_decision: {
      type: "string",
      enum: ["close_ticket", "hold_ticket"],
    },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    generated_at: { type: "string" },
    hold_required: { type: "boolean" },
    operator_note: { type: ["string", "null"] },
    replay_audit_status: {
      type: "string",
      enum: ["mixed_replay", "replayed_recorded", "unresolved_blocked"],
    },
    source_batch_id: { type: "string" },
    source_child_receipt_ids: { type: "array", items: { type: "string" } },
    durable_closeout_log_entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_log_id",
          "applied_status",
          "closeout_action",
          "closeout_status",
          "close_ticket_allowed",
          "source_batch_id",
          "source_receipt_ids",
          "href",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_closeout_replay_handoff_log_entry"],
          },
          id: { type: "string" },
          action_log_id: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          closeout_action: {
            type: "string",
            enum: ["close_ticket", "rerun_apply"],
          },
          closeout_status: {
            type: "string",
            enum: ["ready_to_close", "missing_required_evidence"],
          },
          close_ticket_allowed: { type: "boolean" },
          source_batch_id: { type: "string" },
          source_receipt_ids: { type: "array", items: { type: "string" } },
          href: { type: "string" },
        },
      },
    },
    unresolved_blocked_receipt_ids: {
      type: "array",
      items: { type: "string" },
    },
    blocked_reasons: { type: "array", items: { type: "string" } },
    replay_handoff: {
      type: "object",
      required: [
        "object",
        "action_log_hrefs",
        "child_receipt_hrefs",
        "close_ticket_allowed",
        "closeout_decision",
        "hold_required",
        "replay_blocked_count",
        "replay_recorded_count",
        "selected_action_log_ids",
        "selected_receipt_ids",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing_support_closeout_replay_handoff_receipt_decision"],
        },
        action_log_hrefs: { type: "array", items: { type: "string" } },
        child_receipt_hrefs: { type: "array", items: { type: "string" } },
        close_ticket_allowed: { type: "boolean" },
        closeout_decision: {
          type: "string",
          enum: ["close_ticket", "hold_ticket"],
        },
        hold_required: { type: "boolean" },
        replay_blocked_count: { type: "integer" },
        replay_recorded_count: { type: "integer" },
        selected_action_log_ids: { type: "array", items: { type: "string" } },
        selected_receipt_ids: { type: "array", items: { type: "string" } },
      },
    },
    next_operator_step: { type: "string" },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportTicketReplayActionReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "applied_status",
    "auth_type",
    "actor_api_key_id",
    "close_ticket_allowed",
    "durable_closeout_log_entries",
    "evidence_hrefs",
    "generated_at",
    "operator_note",
    "recommended_ticket_action",
    "replay_handoff_decision",
    "source_batch_ids",
    "source_child_receipt_ids",
    "blocked_reasons",
    "summary",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_ticket_replay_receipt_action_receipt"],
    },
    id: { type: "string" },
    action: {
      type: "string",
      enum: ["record_support_ticket_replay_receipt_action"],
    },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    close_ticket_allowed: { type: "boolean" },
    durable_closeout_log_entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_log_id",
          "applied_status",
          "closeout_action",
          "closeout_status",
          "close_ticket_allowed",
          "durable_final_handoff_receipt_id",
          "final_ticket_decision",
          "replay_handoff_decision",
          "source_batch_ids",
          "source_child_receipt_ids",
          "href",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_ticket_replay_receipt_action_log_entry"],
          },
          id: { type: "string" },
          action_log_id: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          closeout_action: {
            type: "string",
            enum: ["close_ticket", "rerun_apply"],
          },
          closeout_status: {
            type: "string",
            enum: ["ready_to_close", "missing_required_evidence"],
          },
          close_ticket_allowed: { type: "boolean" },
          durable_final_handoff_receipt_id: { type: "string" },
          final_ticket_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
          },
          replay_handoff_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
          },
          source_batch_ids: { type: "array", items: { type: "string" } },
          source_child_receipt_ids: {
            type: "array",
            items: { type: "string" },
          },
          href: { type: "string" },
        },
      },
    },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    generated_at: { type: "string" },
    operator_note: { type: ["string", "null"] },
    recommended_ticket_action: {
      type: "string",
      enum: [
        "attach_receipts_and_close_ticket",
        "attach_receipts_and_hold_ticket",
      ],
    },
    replay_handoff_decision: {
      type: "string",
      enum: ["close_ticket", "hold_ticket"],
    },
    source_batch_ids: { type: "array", items: { type: "string" } },
    source_child_receipt_ids: { type: "array", items: { type: "string" } },
    blocked_reasons: { type: "array", items: { type: "string" } },
    summary: {
      type: "object",
      required: [
        "object",
        "requested_batch_count",
        "matched_batch_count",
        "source_child_receipt_count",
        "durable_entry_count",
        "evidence_href_count",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_ticket_replay_receipt_action_receipt_summary",
          ],
        },
        requested_batch_count: { type: "integer" },
        matched_batch_count: { type: "integer" },
        source_child_receipt_count: { type: "integer" },
        durable_entry_count: { type: "integer" },
        evidence_href_count: { type: "integer" },
      },
    },
    next_operator_step: { type: "string" },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutBatchReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "lead_decision",
    "requested_count",
    "recorded_count",
    "blocked_count",
    "skipped_count",
    "max_batch_items",
    "auth_type",
    "actor_api_key_id",
    "filters",
    "selected_receipt_ids",
    "selected_action_log_ids",
    "receipts",
    "skipped",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_closeout_batch_receipt"],
    },
    id: { type: "string" },
    action: { type: "string", enum: ["apply_closeout_batch"] },
    lead_decision: {
      type: "string",
      enum: [
        "attach_audit_verification",
        "close_ready",
        "replay_blocked_receipts",
      ],
    },
    requested_count: { type: "integer" },
    recorded_count: { type: "integer" },
    blocked_count: { type: "integer" },
    skipped_count: { type: "integer" },
    max_batch_items: { type: "integer" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    filters: { type: "object" },
    selected_receipt_ids: { type: "array", items: { type: "string" } },
    selected_action_log_ids: { type: "array", items: { type: "string" } },
    receipts: { type: "array", items: supportCloseoutReceiptSchema },
    skipped: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "closeout_receipt_id",
          "action_log_id",
          "reconciliation_status",
          "reason",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_closeout_batch_skip"],
          },
          closeout_receipt_id: { type: "string" },
          action_log_id: { type: "string" },
          reconciliation_status: { type: "string" },
          reason: { type: "string" },
        },
      },
    },
    next_operator_step: { type: "string" },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportTicketFinalHandoffApplyReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "applied_status",
    "auth_type",
    "actor_api_key_id",
    "blocked_reasons",
    "close_ticket_allowed",
    "durable_closeout_log_entries",
    "evidence_hrefs",
    "final_ticket_decision",
    "generated_at",
    "operator_note",
    "replay_handoff_decision",
    "requested_closeout_log_entry_ids",
    "source_closeout_log_entry_ids",
    "support_action",
    "ticket_state",
    "summary",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_ticket_final_handoff_apply_receipt"],
    },
    id: { type: "string" },
    action: {
      type: "string",
      enum: ["apply_support_ticket_final_handoff"],
    },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    blocked_reasons: { type: "array", items: { type: "string" } },
    close_ticket_allowed: { type: "boolean" },
    durable_closeout_log_entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_log_id",
          "applied_status",
          "closeout_action",
          "closeout_status",
          "close_ticket_allowed",
          "replay_handoff_decision",
          "source_closeout_log_entry_ids",
          "ticket_state",
          "href",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_ticket_final_handoff_apply_log_entry"],
          },
          id: { type: "string" },
          action_log_id: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          closeout_action: {
            type: "string",
            enum: ["close_ticket", "rerun_apply"],
          },
          closeout_status: {
            type: "string",
            enum: ["ready_to_close", "missing_required_evidence"],
          },
          close_ticket_allowed: { type: "boolean" },
          replay_handoff_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
          },
          source_closeout_log_entry_ids: {
            type: "array",
            items: { type: "string" },
          },
          ticket_state: {
            type: "string",
            enum: ["closed", "held_open", "blocked"],
          },
          href: { type: "string" },
        },
      },
    },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    final_ticket_decision: {
      type: "string",
      enum: ["close_ticket", "hold_ticket"],
    },
    generated_at: { type: "string" },
    operator_note: { type: ["string", "null"] },
    replay_handoff_decision: {
      type: "string",
      enum: ["close_ticket", "hold_ticket"],
    },
    requested_closeout_log_entry_ids: {
      type: "array",
      items: { type: "string" },
    },
    source_batch_ids: { type: "array", items: { type: "string" } },
    source_child_receipt_ids: { type: "array", items: { type: "string" } },
    source_closeout_log_entry_ids: {
      type: "array",
      items: { type: "string" },
    },
    support_action: { type: "string" },
    ticket_state: {
      type: "string",
      enum: ["closed", "held_open", "blocked"],
    },
    summary: { type: "object", additionalProperties: true },
    next_operator_step: { type: "string" },
    next_heartbeat_input: { type: "object", additionalProperties: true },
  },
};

const supportTicketFinalAuditGateReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "applied_status",
    "auth_type",
    "actor_api_key_id",
    "blocked_reasons",
    "close_ticket_allowed",
    "durable_closeout_log_entries",
    "evidence_hrefs",
    "final_handoff_receipt_ids",
    "gate_status",
    "generated_at",
    "operator_note",
    "source_action_log_ids",
    "support_action",
    "ticket_closure_gate",
    "ticket_closure_verification",
    "external_ticket_action_packet",
    "ticket_state",
    "summary",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_ticket_final_audit_gate_receipt"],
    },
    id: { type: "string" },
    action: {
      type: "string",
      enum: ["apply_support_ticket_final_audit_gate"],
    },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    blocked_reasons: { type: "array", items: { type: "string" } },
    close_ticket_allowed: { type: "boolean" },
    durable_closeout_log_entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_log_id",
          "applied_status",
          "closeout_action",
          "closeout_status",
          "close_ticket_allowed",
          "durable_final_audit_gate_receipt_id",
          "gate_status",
          "href",
          "ticket_state",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_ticket_final_audit_gate_log_entry"],
          },
          id: { type: "string" },
          action_log_id: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          closeout_action: {
            type: "string",
            enum: ["close_ticket", "rerun_apply"],
          },
          closeout_status: {
            type: "string",
            enum: ["ready_to_close", "missing_required_evidence"],
          },
          close_ticket_allowed: { type: "boolean" },
          durable_final_audit_gate_receipt_id: { type: "string" },
          gate_status: {
            type: "string",
            enum: [
              "empty",
              "ready_to_close",
              "hold_open",
              "coverage_required",
              "repair_required",
            ],
          },
          href: { type: "string" },
          ticket_state: {
            type: "string",
            enum: ["closed", "held_open", "blocked"],
          },
        },
      },
    },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    final_handoff_receipt_ids: { type: "array", items: { type: "string" } },
    gate_status: {
      type: "string",
      enum: [
        "empty",
        "ready_to_close",
        "hold_open",
        "coverage_required",
        "repair_required",
      ],
    },
    generated_at: { type: "string" },
    operator_note: { type: ["string", "null"] },
    source_action_log_ids: { type: "array", items: { type: "string" } },
    support_action: { type: "string" },
    ticket_closure_gate: { type: "object", additionalProperties: true },
    ticket_closure_verification: {
      type: "object",
      required: [
        "object",
        "audit_pack_hrefs",
        "closeout_log_filter_href",
        "external_ticket_action",
        "final_audit_gate_receipt_id",
        "gate_status",
        "ready_for_external_close",
        "required_evidence_hrefs",
        "ticket_state",
        "verification_status",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing.support_ticket_final_audit_gate_closure_verification",
          ],
        },
        audit_pack_hrefs: { type: "object", additionalProperties: true },
        closeout_log_filter_href: { type: "string" },
        external_ticket_action: {
          type: "string",
          enum: [
            "attach_blocked_gate_receipt",
            "attach_hold_receipt",
            "attach_receipt_and_close_ticket",
            "repair_gate_before_close",
          ],
        },
        final_audit_gate_receipt_id: { type: "string" },
        gate_status: {
          type: "string",
          enum: [
            "empty",
            "ready_to_close",
            "hold_open",
            "coverage_required",
            "repair_required",
          ],
        },
        ready_for_external_close: { type: "boolean" },
        required_evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
        ticket_state: {
          type: "string",
          enum: ["closed", "held_open", "blocked"],
        },
        verification_status: {
          type: "string",
          enum: [
            "blocked",
            "close_ready",
            "coverage_required",
            "held_open",
            "repair_required",
          ],
        },
        next_operator_step: { type: "string" },
      },
    },
    external_ticket_action_packet: {
      type: "object",
      required: [
        "object",
        "action",
        "allowed",
        "closeout_log_filter_href",
        "closeout_receipt_href",
        "evidence_hrefs",
        "final_audit_gate_receipt_id",
        "ready_for_external_close",
        "ticket_note_template",
        "ticket_state",
        "verification_status",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
          ],
        },
        action: {
          type: "string",
          enum: [
            "attach_blocked_gate_receipt",
            "attach_hold_receipt",
            "attach_receipt_and_close_ticket",
            "repair_gate_before_close",
          ],
        },
        allowed: { type: "boolean" },
        closeout_log_filter_href: { type: "string" },
        closeout_receipt_href: { type: "string" },
        evidence_hrefs: {
          type: "array",
          items: { type: "string" },
        },
        final_audit_gate_receipt_id: { type: "string" },
        ready_for_external_close: { type: "boolean" },
        ticket_note_template: { type: "string" },
        ticket_state: {
          type: "string",
          enum: ["closed", "held_open", "blocked"],
        },
        verification_status: {
          type: "string",
          enum: [
            "blocked",
            "close_ready",
            "coverage_required",
            "held_open",
            "repair_required",
          ],
        },
        next_operator_step: { type: "string" },
      },
    },
    ticket_state: {
      type: "string",
      enum: ["closed", "held_open", "blocked"],
    },
    summary: { type: "object", additionalProperties: true },
    next_operator_step: { type: "string" },
    next_heartbeat_input: { type: "object", additionalProperties: true },
  },
};

const externalTicketBulkHandoffResultReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "applied_status",
    "audit_summary_href",
    "blocked_reasons",
    "evidence_hrefs",
    "final_audit_gate_receipt_ids",
    "generated_at",
    "operator_note",
    "result_rows",
    "durable_closeout_log_entries",
    "support_closeout_log_href",
    "support_action",
    "summary",
    "next_operator_step",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_external_ticket_bulk_handoff_result_receipt"],
    },
    id: { type: "string" },
    action: {
      type: "string",
      enum: ["record_external_ticket_bulk_handoff_result"],
    },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    audit_summary_href: { type: "string" },
    blocked_reasons: { type: "array", items: { type: "string" } },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    final_audit_gate_receipt_ids: {
      type: "array",
      items: { type: "string" },
    },
    generated_at: { type: "string" },
    operator_note: { type: ["string", "null"] },
    result_rows: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "action",
          "applied_status",
          "result",
          "blocked_reasons",
          "evidence_hrefs",
          "final_audit_gate_receipt_id",
          "source_action_log_id",
          "source_closeout_log_entry_id",
          "ticket_note_template",
          "ticket_state",
          "verification_status",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_external_ticket_bulk_handoff_result_row"],
          },
          rank: { type: "integer" },
          action: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          result: { type: "string", enum: ["blocked", "recorded"] },
          blocked_reasons: { type: "array", items: { type: "string" } },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          final_audit_gate_receipt_id: { type: "string" },
          source_action_log_id: { type: "string" },
          source_closeout_log_entry_id: { type: ["string", "null"] },
          ticket_note_template: { type: "string" },
          ticket_state: {
            type: "string",
            enum: ["blocked", "closed", "held_open"],
          },
          verification_status: {
            type: "string",
            enum: [
              "blocked",
              "close_ready",
              "coverage_required",
              "held_open",
              "repair_required",
            ],
          },
        },
      },
    },
    durable_closeout_log_entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_log_id",
          "applied_status",
          "closeout_action",
          "closeout_status",
          "close_ticket_allowed",
          "durable_external_ticket_bulk_handoff_result_receipt_id",
          "source_closeout_log_entry_id",
          "ticket_state",
          "verification_status",
          "href",
        ],
        properties: {
          object: {
            type: "string",
            enum: [
              "billing_support_external_ticket_bulk_handoff_result_log_entry",
            ],
          },
          id: { type: "string" },
          action_log_id: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          closeout_action: {
            type: "string",
            enum: ["close_ticket", "rerun_apply"],
          },
          closeout_status: {
            type: "string",
            enum: ["missing_required_evidence", "ready_to_close"],
          },
          close_ticket_allowed: { type: "boolean" },
          durable_external_ticket_bulk_handoff_result_receipt_id: {
            type: "string",
          },
          source_closeout_log_entry_id: { type: ["string", "null"] },
          ticket_state: {
            type: "string",
            enum: ["blocked", "closed", "held_open"],
          },
          verification_status: {
            type: "string",
            enum: [
              "blocked",
              "close_ready",
              "coverage_required",
              "held_open",
              "repair_required",
            ],
          },
          href: { type: "string" },
        },
      },
    },
    support_closeout_log_href: { type: "string" },
    support_action: { type: "string" },
    summary: { type: "object", additionalProperties: true },
    next_operator_step: { type: "string" },
  },
};

const supportTicketFinalHandoffSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "automation_id",
    "summary",
    "entrypoints",
    "close_ready_handoffs",
    "hold_required_handoffs",
    "blocked_repair_prefills",
    "all_handoffs",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_final_handoff"],
    },
    generated_at: { type: "string" },
    automation_id: { type: "string", enum: ["openrouter"] },
    summary: {
      type: "object",
      required: [
        "object",
        "total_items",
        "close_ready_items",
        "hold_required_items",
        "repair_required_items",
        "durable_receipt_entries",
        "minimum_meaningful_items",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_final_handoff_summary"],
        },
        total_items: { type: "integer" },
        close_ready_items: { type: "integer" },
        hold_required_items: { type: "integer" },
        repair_required_items: { type: "integer" },
        durable_receipt_entries: { type: "integer" },
        close_ticket_receipt_hrefs: {
          type: "array",
          items: { type: "string" },
        },
        hold_ticket_receipt_hrefs: { type: "array", items: { type: "string" } },
        blocked_receipt_hrefs: { type: "array", items: { type: "string" } },
        minimum_meaningful_items: { type: "integer" },
        next_operator_step: { type: "string" },
      },
    },
    entrypoints: { type: "object", additionalProperties: true },
    close_ready_handoffs: { type: "array", items: { type: "object" } },
    hold_required_handoffs: { type: "array", items: { type: "object" } },
    blocked_repair_prefills: { type: "array", items: { type: "object" } },
    all_handoffs: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "replay_handoff_decision",
          "final_ticket_decision",
          "persisted_status",
          "repair_prefill_request",
          "ticket_state_apply_request",
          "final_handoff",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_final_handoff_item"],
          },
          rank: { type: "integer" },
          replay_handoff_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
          },
          final_ticket_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket", "repair_blocked_receipts"],
          },
          persisted_status: {
            type: "string",
            enum: ["blocked", "recorded", "not_recorded"],
          },
          durable_entry_count: { type: "integer" },
          latest_receipt_href: { type: ["string", "null"] },
          repair_prefill_request: { type: ["object", "null"] },
          ticket_state_apply_request: {
            type: ["object", "null"],
            description:
              "Prepared POST /api/billing/support-tickets request for action=apply_support_ticket_final_handoff; present only for close_ticket and hold_ticket final decisions after durable receipts are recorded.",
          },
          final_handoff: {
            type: "object",
            required: [
              "object",
              "ticket_action",
              "attach_evidence_hrefs",
              "close_ticket_allowed",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing.support_ticket_final_handoff_instruction"],
              },
              ticket_action: {
                type: "string",
                enum: ["close_ticket", "hold_ticket", "repair_receipts_first"],
              },
              attach_evidence_hrefs: {
                type: "array",
                items: { type: "string" },
              },
              close_ticket_allowed: { type: "boolean" },
            },
          },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportTicketFinalTimelineAttachmentCoverageReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "id",
    "action",
    "applied_status",
    "auth_type",
    "actor_api_key_id",
    "blocked_reasons",
    "close_ticket_allowed",
    "durable_closeout_log_entries",
    "evidence_hrefs",
    "final_handoff_receipt_id",
    "generated_at",
    "missing_attachment_hrefs",
    "operator_note",
    "required_attachment_hrefs",
    "source_closeout_log_entry_ids",
    "support_action",
    "verified_attachment_hrefs",
    "attachment_pack",
    "summary",
    "next_operator_step",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: [
        "billing_support_ticket_final_timeline_attachment_coverage_receipt",
      ],
    },
    id: { type: "string" },
    action: {
      type: "string",
      enum: ["record_final_timeline_attachment_coverage"],
    },
    applied_status: { type: "string", enum: ["blocked", "recorded"] },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    blocked_reasons: { type: "array", items: { type: "string" } },
    close_ticket_allowed: { type: "boolean" },
    durable_closeout_log_entries: {
      type: "array",
      items: { type: "object", additionalProperties: true },
    },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    final_handoff_receipt_id: { type: "string" },
    generated_at: { type: "string" },
    missing_attachment_hrefs: { type: "array", items: { type: "string" } },
    operator_note: { type: ["string", "null"] },
    required_attachment_hrefs: { type: "array", items: { type: "string" } },
    source_closeout_log_entry_ids: {
      type: "array",
      items: { type: "string" },
    },
    support_action: { type: "string" },
    verified_attachment_hrefs: { type: "array", items: { type: "string" } },
    attachment_pack: { type: "object", additionalProperties: true },
    summary: { type: "object", additionalProperties: true },
    next_operator_step: { type: "string" },
    next_heartbeat_input: { type: "object", additionalProperties: true },
  },
};

const supportTicketFinalTimelineSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "automation_id",
    "filters",
    "summary",
    "entrypoints",
    "drilldown_views",
    "timeline_events",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_final_timeline"],
    },
    generated_at: { type: "string" },
    automation_id: { type: "string", enum: ["openrouter"] },
    filters: {
      type: "object",
      required: [
        "action_type",
        "applied_status",
        "final_handoff_receipt_id",
        "final_ticket_decision",
        "final_ticket_state",
        "limit",
        "replay_handoff_decision",
        "timeline_scope",
      ],
      properties: {
        action_type: { type: "string" },
        applied_status: { type: "string" },
        final_handoff_receipt_id: { type: "string" },
        final_ticket_decision: { type: "string" },
        final_ticket_state: { type: "string" },
        limit: { type: "integer" },
        replay_handoff_decision: { type: "string" },
        timeline_scope: {
          type: "string",
          enum: ["final_handoff_and_replay_receipts"],
        },
      },
      additionalProperties: true,
    },
    summary: {
      type: "object",
      required: [
        "object",
        "total_events",
        "final_apply_events",
        "replay_handoff_events",
        "close_ticket_events",
        "hold_ticket_events",
        "unique_final_handoff_receipts",
        "unique_source_closeout_log_entries",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_final_timeline_summary"],
        },
        total_events: { type: "integer" },
        final_apply_events: { type: "integer" },
        replay_handoff_events: { type: "integer" },
        close_ticket_events: { type: "integer" },
        hold_ticket_events: { type: "integer" },
        blocked_events: { type: "integer" },
        closed_ticket_events: { type: "integer" },
        held_open_ticket_events: { type: "integer" },
        unique_final_handoff_receipts: { type: "integer" },
        unique_source_closeout_log_entries: { type: "integer" },
        next_operator_step: { type: "string" },
      },
    },
    entrypoints: { type: "object", additionalProperties: true },
    drilldown_views: {
      type: "object",
      required: [
        "object",
        "closed_tickets_href",
        "held_open_tickets_href",
        "blocked_receipts_href",
        "close_decision_href",
        "hold_decision_href",
        "receipt_hrefs",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_final_timeline_drilldown_views"],
        },
        closed_tickets_href: { type: "string" },
        held_open_tickets_href: { type: "string" },
        blocked_receipts_href: { type: "string" },
        close_decision_href: { type: "string" },
        hold_decision_href: { type: "string" },
        receipt_hrefs: {
          type: "array",
          items: {
            type: "object",
            required: [
              "object",
              "event_count",
              "final_handoff_receipt_id",
              "href",
              "markdown_href",
              "csv_href",
              "attachment_pack_href",
              "attachment_pack_markdown_href",
              "attachment_pack_csv_href",
            ],
            properties: {
              object: {
                type: "string",
                enum: [
                  "billing.support_ticket_final_timeline_receipt_drilldown",
                ],
              },
              event_count: { type: "integer" },
              final_handoff_receipt_id: { type: "string" },
              href: { type: "string" },
              markdown_href: { type: "string" },
              csv_href: { type: "string" },
              attachment_pack_href: { type: "string" },
              attachment_pack_markdown_href: { type: "string" },
              attachment_pack_csv_href: { type: "string" },
            },
          },
        },
      },
    },
    timeline_events: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "phase",
          "closeout_log_entry_id",
          "final_handoff_receipt_id",
          "final_ticket_decision",
          "final_ticket_state",
          "source_closeout_log_entry_ids",
          "closeout_receipt_href",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_final_timeline_entry"],
          },
          rank: { type: "integer" },
          created_at: { type: "string" },
          phase: {
            type: "string",
            enum: [
              "final_apply_recorded",
              "final_apply_blocked",
              "replay_handoff_recorded",
              "replay_handoff_blocked",
            ],
          },
          closeout_log_entry_id: { type: "string" },
          source_action_log_id: { type: "string" },
          final_handoff_receipt_id: { type: ["string", "null"] },
          final_ticket_decision: {
            type: ["string", "null"],
            enum: ["close_ticket", "hold_ticket", null],
          },
          final_ticket_state: {
            type: ["string", "null"],
            enum: ["blocked", "closed", "held_open", null],
          },
          replay_handoff_decision: {
            type: ["string", "null"],
            enum: ["close_ticket", "hold_ticket", null],
          },
          applied_status: {
            type: "string",
            enum: ["blocked", "recorded"],
          },
          closeout_status: { type: "string" },
          close_ticket_allowed: { type: "boolean" },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          blocked_reasons: { type: "array", items: { type: "string" } },
          source_closeout_log_entry_ids: {
            type: "array",
            items: { type: "string" },
          },
          source_child_receipt_ids: {
            type: "array",
            items: { type: "string" },
          },
          closeout_receipt_href: { type: "string" },
          action_log_href: { type: "string" },
          operator_note: { type: ["string", "null"] },
          next_operator_step: { type: "string" },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportTicketFinalTimelineProperties =
  supportTicketFinalTimelineSchema.properties as Record<string, JsonSchema>;

const supportTicketFinalTimelineAttachmentPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "automation_id",
    "filters",
    "summary",
    "entrypoints",
    "attachments",
    "coverage_verification_request",
    "timeline_events",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_final_timeline_attachment_pack"],
    },
    generated_at: { type: "string" },
    automation_id: { type: "string", enum: ["openrouter"] },
    filters: supportTicketFinalTimelineProperties.filters,
    summary: {
      type: "object",
      required: [
        "object",
        "final_handoff_receipt_id",
        "total_events",
        "attachment_count",
        "blocked_events",
        "closed_ticket_events",
        "held_open_ticket_events",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing.support_ticket_final_timeline_attachment_pack_summary",
          ],
        },
        final_handoff_receipt_id: { type: "string" },
        total_events: { type: "integer" },
        attachment_count: { type: "integer" },
        blocked_events: { type: "integer" },
        closed_ticket_events: { type: "integer" },
        held_open_ticket_events: { type: "integer" },
        next_operator_step: { type: "string" },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "attachment_pack_href",
        "attachment_pack_markdown_href",
        "attachment_pack_csv_href",
        "final_timeline_href",
        "final_timeline_markdown_href",
        "final_timeline_csv_href",
        "support_closeout_log_href",
      ],
      properties: {
        support_page: { type: "string" },
        attachment_pack_href: { type: "string" },
        attachment_pack_markdown_href: { type: "string" },
        attachment_pack_csv_href: { type: "string" },
        final_timeline_href: { type: "string" },
        final_timeline_markdown_href: { type: "string" },
        final_timeline_csv_href: { type: "string" },
        support_closeout_log_href: { type: "string" },
      },
    },
    attachments: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "label",
          "media_type",
          "href",
          "required_for_closeout",
          "operator_use",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_final_timeline_attachment"],
          },
          rank: { type: "integer" },
          label: { type: "string" },
          media_type: { type: "string" },
          href: { type: "string" },
          required_for_closeout: { type: "boolean" },
          operator_use: { type: "string" },
        },
      },
    },
    coverage_verification_request: {
      type: "object",
      required: [
        "object",
        "method",
        "href",
        "content_type",
        "expected_receipt_status",
        "body",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing.support_ticket_final_timeline_attachment_coverage_request",
          ],
        },
        method: { type: "string", enum: ["POST"] },
        href: { type: "string" },
        content_type: { type: "string", enum: ["application/json"] },
        expected_receipt_status: { type: "string", enum: ["recorded"] },
        body: {
          type: "object",
          required: [
            "action",
            "final_handoff_receipt_id",
            "support_action",
            "required_attachment_hrefs",
            "verified_attachment_hrefs",
            "evidence_hrefs",
            "operator_note",
          ],
          properties: {
            action: {
              type: "string",
              enum: ["record_final_timeline_attachment_coverage"],
            },
            final_handoff_receipt_id: { type: "string" },
            support_action: { type: "string" },
            required_attachment_hrefs: {
              type: "array",
              items: { type: "string" },
            },
            verified_attachment_hrefs: {
              type: "array",
              items: { type: "string" },
            },
            evidence_hrefs: { type: "array", items: { type: "string" } },
            operator_note: { type: ["string", "null"] },
          },
        },
      },
    },
    timeline_events: supportTicketFinalTimelineProperties.timeline_events,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportTicketFinalAuditPackSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "automation_id",
    "filters",
    "summary",
    "external_ticket_bulk_handoff_result_gate",
    "ticket_closure_gate",
    "ticket_closure_gate_apply_request",
    "entrypoints",
    "audit_items",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing.support_ticket_final_audit_pack"],
    },
    generated_at: { type: "string" },
    automation_id: { type: "string", enum: ["openrouter"] },
    filters: supportTicketFinalTimelineProperties.filters,
    summary: {
      type: "object",
      required: [
        "object",
        "total_receipts",
        "close_ready_receipts",
        "held_open_receipts",
        "blocked_receipts",
        "missing_coverage_receipts",
        "verified_coverage_receipts",
        "total_timeline_events",
        "total_evidence_hrefs",
        "external_ticket_bulk_result_entries",
        "external_ticket_bulk_recorded_entries",
        "external_ticket_bulk_blocked_entries",
        "external_ticket_bulk_closed_entries",
        "external_ticket_bulk_held_open_entries",
        "external_ticket_bulk_repair_required_entries",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_final_audit_pack_summary"],
        },
        total_receipts: { type: "integer" },
        close_ready_receipts: { type: "integer" },
        held_open_receipts: { type: "integer" },
        blocked_receipts: { type: "integer" },
        missing_coverage_receipts: { type: "integer" },
        verified_coverage_receipts: { type: "integer" },
        total_timeline_events: { type: "integer" },
        total_evidence_hrefs: { type: "integer" },
        external_ticket_bulk_result_entries: { type: "integer" },
        external_ticket_bulk_recorded_entries: { type: "integer" },
        external_ticket_bulk_blocked_entries: { type: "integer" },
        external_ticket_bulk_closed_entries: { type: "integer" },
        external_ticket_bulk_held_open_entries: { type: "integer" },
        external_ticket_bulk_repair_required_entries: { type: "integer" },
        next_operator_step: { type: "string" },
      },
    },
    external_ticket_bulk_handoff_result_gate: {
      type: "object",
      required: [
        "object",
        "gate_status",
        "close_allowed",
        "hold_required",
        "repair_required",
        "result_entries",
        "recorded_result_entries",
        "blocked_result_entries",
        "closed_ticket_entries",
        "held_open_ticket_entries",
        "repair_required_entries",
        "evidence_hrefs",
        "source_action_log_ids",
        "source_closeout_log_entry_ids",
        "closeout_log_href",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing.support_ticket_external_ticket_bulk_handoff_result_gate",
          ],
        },
        gate_status: {
          type: "string",
          enum: [
            "not_recorded",
            "ready_to_close",
            "hold_open",
            "repair_required",
          ],
        },
        close_allowed: { type: "boolean" },
        hold_required: { type: "boolean" },
        repair_required: { type: "boolean" },
        result_entries: { type: "integer" },
        recorded_result_entries: { type: "integer" },
        blocked_result_entries: { type: "integer" },
        closed_ticket_entries: { type: "integer" },
        held_open_ticket_entries: { type: "integer" },
        repair_required_entries: { type: "integer" },
        evidence_hrefs: { type: "array", items: { type: "string" } },
        source_action_log_ids: { type: "array", items: { type: "string" } },
        source_closeout_log_entry_ids: {
          type: "array",
          items: { type: "string" },
        },
        closeout_log_href: { type: "string" },
        next_operator_step: { type: "string" },
      },
    },
    ticket_closure_gate: {
      type: "object",
      required: [
        "object",
        "gate_status",
        "close_allowed",
        "hold_required",
        "repair_required",
        "coverage_required",
        "expected_conditions",
        "failed_conditions",
        "close_ready_receipts",
        "held_open_receipts",
        "blocked_receipts",
        "missing_coverage_receipts",
        "verified_coverage_receipts",
        "recommended_final_ticket_state",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_final_audit_ticket_closure_gate"],
        },
        gate_status: {
          type: "string",
          enum: [
            "empty",
            "ready_to_close",
            "hold_open",
            "coverage_required",
            "repair_required",
          ],
        },
        close_allowed: { type: "boolean" },
        hold_required: { type: "boolean" },
        repair_required: { type: "boolean" },
        coverage_required: { type: "boolean" },
        expected_conditions: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "no_blocked_final_receipts",
              "no_missing_attachment_coverage",
              "all_close_ticket_receipts_verified",
              "hold_receipts_attached_before_close",
              "external_ticket_bulk_results_recorded",
            ],
          },
        },
        failed_conditions: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "no_final_receipts",
              "blocked_final_receipts_present",
              "missing_attachment_coverage",
              "held_open_receipts_present",
              "no_close_ready_receipts",
              "external_ticket_bulk_results_missing",
              "external_ticket_bulk_results_blocked",
              "external_ticket_bulk_results_held_open",
            ],
          },
        },
        close_ready_receipts: { type: "integer" },
        held_open_receipts: { type: "integer" },
        blocked_receipts: { type: "integer" },
        missing_coverage_receipts: { type: "integer" },
        verified_coverage_receipts: { type: "integer" },
        recommended_final_ticket_state: {
          type: "string",
          enum: ["closed", "held_open", "blocked"],
        },
        next_operator_step: { type: "string" },
      },
    },
    ticket_closure_gate_apply_request: {
      type: "object",
      required: [
        "object",
        "method",
        "href",
        "content_type",
        "expected_receipt_status",
        "body",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing.support_ticket_final_audit_gate_apply_request"],
        },
        method: { type: "string", enum: ["POST"] },
        href: { type: "string", enum: ["/api/billing/support-tickets"] },
        content_type: { type: "string", enum: ["application/json"] },
        expected_receipt_status: {
          type: "string",
          enum: ["recorded", "blocked"],
        },
        body: {
          type: "object",
          required: [
            "action",
            "support_action",
            "expected_gate_status",
            "final_handoff_receipt_ids",
            "evidence_hrefs",
            "operator_note",
          ],
          properties: {
            action: {
              type: "string",
              enum: ["apply_support_ticket_final_audit_gate"],
            },
            support_action: { type: "string" },
            expected_gate_status: {
              type: "string",
              enum: [
                "empty",
                "ready_to_close",
                "hold_open",
                "coverage_required",
                "repair_required",
              ],
            },
            final_handoff_receipt_ids: {
              type: "array",
              items: { type: "string" },
            },
            evidence_hrefs: { type: "array", items: { type: "string" } },
            operator_note: { type: ["string", "null"] },
          },
        },
        next_operator_step: { type: "string" },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "support_page",
        "support_ticket_manifest_href",
        "support_ticket_final_handoff_href",
        "support_ticket_final_timeline_href",
        "support_ticket_final_audit_pack_href",
        "support_ticket_final_audit_pack_markdown_href",
        "support_ticket_final_audit_pack_csv_href",
        "support_closeout_log_href",
      ],
      properties: {
        support_page: { type: "string" },
        support_ticket_manifest_href: { type: "string" },
        support_ticket_final_handoff_href: { type: "string" },
        support_ticket_final_timeline_href: { type: "string" },
        support_ticket_final_audit_pack_href: { type: "string" },
        support_ticket_final_audit_pack_markdown_href: { type: "string" },
        support_ticket_final_audit_pack_csv_href: { type: "string" },
        support_closeout_log_href: { type: "string" },
      },
    },
    audit_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "final_handoff_receipt_id",
          "final_ticket_state",
          "final_ticket_decisions",
          "timeline_event_count",
          "source_closeout_log_entry_ids",
          "timeline_hrefs",
          "attachment_pack_hrefs",
          "coverage_receipt_hrefs",
          "coverage_status",
          "closeout_ready",
          "operator_decision",
          "next_operator_step",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_final_audit_pack_item"],
          },
          rank: { type: "integer" },
          final_handoff_receipt_id: { type: "string" },
          final_ticket_state: {
            type: "string",
            enum: ["blocked", "closed", "held_open"],
          },
          final_ticket_decisions: {
            type: "array",
            items: {
              type: "string",
              enum: ["close_ticket", "hold_ticket"],
            },
          },
          timeline_event_count: { type: "integer" },
          final_apply_event_count: { type: "integer" },
          replay_handoff_event_count: { type: "integer" },
          blocked_event_count: { type: "integer" },
          source_closeout_log_entry_ids: {
            type: "array",
            items: { type: "string" },
          },
          source_action_log_ids: { type: "array", items: { type: "string" } },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          timeline_hrefs: { type: "object", additionalProperties: true },
          attachment_pack_hrefs: {
            type: "object",
            additionalProperties: true,
          },
          coverage_receipt_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          coverage_status: {
            type: "string",
            enum: ["blocked", "missing", "verified"],
          },
          closeout_ready: { type: "boolean" },
          operator_decision: {
            type: "string",
            enum: [
              "attach_coverage_and_close_ticket",
              "attach_hold_evidence",
              "repair_blocked_receipts",
              "record_attachment_coverage",
            ],
          },
          next_operator_step: { type: "string" },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutLogSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "auth_type",
    "actor_api_key_id",
    "account_user_id",
    "filters",
    "entries",
    "summary",
    "verification_gate_evaluation",
    "next_heartbeat_input",
  ],
  properties: {
    object: { type: "string", enum: ["billing_support_closeout_log"] },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    account_user_id: { type: "string" },
    filters: {
      type: "object",
      required: [
        "action_type",
        "applied_status",
        "closeout_status",
        "final_audit_gate_receipt_id",
        "final_audit_gate_status",
        "final_handoff_receipt_id",
        "final_ticket_decision",
        "final_ticket_state",
        "limit",
        "replay_handoff_decision",
        "support_action",
      ],
      properties: {
        action_type: { type: "string" },
        applied_status: { type: "string" },
        closeout_status: { type: "string" },
        final_audit_gate_receipt_id: { type: "string" },
        final_audit_gate_status: {
          type: "string",
          enum: [
            "all",
            "coverage_required",
            "empty",
            "hold_open",
            "ready_to_close",
            "repair_required",
          ],
        },
        final_handoff_receipt_id: { type: "string" },
        final_ticket_decision: {
          type: "string",
          enum: ["all", "close_ticket", "hold_ticket"],
        },
        final_ticket_state: {
          type: "string",
          enum: ["all", "blocked", "closed", "held_open"],
        },
        limit: { type: "integer" },
        replay_handoff_decision: {
          type: "string",
          enum: ["all", "close_ticket", "hold_ticket"],
        },
        support_action: { type: "string" },
      },
    },
    entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_type",
          "action_log_id",
          "applied_status",
          "auth_type",
          "actor_api_key_id",
          "closeout_action",
          "closeout_status",
          "close_ticket_allowed",
          "blocked_reasons",
          "evidence_hrefs",
          "operator_note",
          "request",
          "external_ticket_bulk_handoff_result_receipt_id",
          "external_ticket_result_action",
          "external_ticket_source_closeout_log_entry_id",
          "external_ticket_verification_status",
          "final_audit_gate_receipt_id",
          "final_audit_gate_status",
          "ticket_closure_verification",
          "external_ticket_action_packet",
          "final_handoff_receipt_id",
          "final_ticket_decision",
          "final_ticket_state",
          "replay_handoff_decision",
          "replay_audit_status",
          "source_batch_id",
          "source_child_receipt_ids",
          "source_closeout_log_entry_ids",
          "readiness",
          "created_at",
          "action_log_href",
          "closeout_receipt_href",
          "coverage_repair_request",
          "source_action_log",
          "next_operator_step",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_closeout_log_entry"],
          },
          id: { type: "string" },
          action_type: { type: "string" },
          action_log_id: { type: "string" },
          applied_status: { type: "string", enum: ["blocked", "recorded"] },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          closeout_action: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "attach_evidence",
              "close_ticket",
              "rerun_apply",
            ],
          },
          closeout_status: {
            type: "string",
            enum: [
              "ready_to_close",
              "dry_run_only",
              "missing_required_evidence",
              "missing_audit_verification",
            ],
          },
          close_ticket_allowed: { type: "boolean" },
          blocked_reasons: { type: "array", items: { type: "string" } },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          operator_note: { type: ["string", "null"] },
          request: { type: "object", additionalProperties: true },
          external_ticket_bulk_handoff_result_receipt_id: {
            type: ["string", "null"],
          },
          external_ticket_result_action: {
            type: ["string", "null"],
            enum: [
              "attach_blocked_gate_receipt",
              "attach_hold_receipt",
              "attach_receipt_and_close_ticket",
              "repair_gate_before_close",
              null,
            ],
          },
          external_ticket_source_closeout_log_entry_id: {
            type: ["string", "null"],
          },
          external_ticket_verification_status: {
            type: ["string", "null"],
            enum: [
              "blocked",
              "close_ready",
              "coverage_required",
              "held_open",
              "repair_required",
              null,
            ],
          },
          final_audit_gate_receipt_id: { type: ["string", "null"] },
          final_audit_gate_status: {
            type: ["string", "null"],
            enum: [
              "coverage_required",
              "empty",
              "hold_open",
              "ready_to_close",
              "repair_required",
              null,
            ],
          },
          ticket_closure_verification: {
            anyOf: [
              {
                type: "object",
                required: [
                  "object",
                  "closeout_log_filter_href",
                  "external_ticket_action",
                  "final_audit_gate_receipt_id",
                  "gate_status",
                  "ready_for_external_close",
                  "required_evidence_hrefs",
                  "ticket_state",
                  "verification_status",
                  "next_operator_step",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: [
                      "billing.support_ticket_final_audit_gate_closure_verification",
                    ],
                  },
                  closeout_log_filter_href: { type: "string" },
                  external_ticket_action: {
                    type: "string",
                    enum: [
                      "attach_blocked_gate_receipt",
                      "attach_hold_receipt",
                      "attach_receipt_and_close_ticket",
                      "repair_gate_before_close",
                    ],
                  },
                  final_audit_gate_receipt_id: { type: "string" },
                  gate_status: {
                    type: "string",
                    enum: [
                      "coverage_required",
                      "empty",
                      "hold_open",
                      "ready_to_close",
                      "repair_required",
                    ],
                  },
                  ready_for_external_close: { type: "boolean" },
                  required_evidence_hrefs: {
                    type: "array",
                    items: { type: "string" },
                  },
                  ticket_state: {
                    type: "string",
                    enum: ["blocked", "closed", "held_open"],
                  },
                  verification_status: {
                    type: "string",
                    enum: [
                      "blocked",
                      "close_ready",
                      "coverage_required",
                      "held_open",
                      "repair_required",
                    ],
                  },
                  next_operator_step: { type: "string" },
                },
              },
              { type: "null" },
            ],
          },
          external_ticket_action_packet: {
            anyOf: [
              {
                type: "object",
                required: [
                  "object",
                  "action",
                  "allowed",
                  "closeout_log_filter_href",
                  "closeout_receipt_href",
                  "evidence_hrefs",
                  "final_audit_gate_receipt_id",
                  "ready_for_external_close",
                  "ticket_note_template",
                  "ticket_state",
                  "verification_status",
                  "next_operator_step",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: [
                      "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
                    ],
                  },
                  action: {
                    type: "string",
                    enum: [
                      "attach_blocked_gate_receipt",
                      "attach_hold_receipt",
                      "attach_receipt_and_close_ticket",
                      "repair_gate_before_close",
                    ],
                  },
                  allowed: { type: "boolean" },
                  closeout_log_filter_href: { type: "string" },
                  closeout_receipt_href: { type: "string" },
                  evidence_hrefs: {
                    type: "array",
                    items: { type: "string" },
                  },
                  final_audit_gate_receipt_id: { type: "string" },
                  ready_for_external_close: { type: "boolean" },
                  ticket_note_template: { type: "string" },
                  ticket_state: {
                    type: "string",
                    enum: ["blocked", "closed", "held_open"],
                  },
                  verification_status: {
                    type: "string",
                    enum: [
                      "blocked",
                      "close_ready",
                      "coverage_required",
                      "held_open",
                      "repair_required",
                    ],
                  },
                  next_operator_step: { type: "string" },
                },
              },
              { type: "null" },
            ],
          },
          final_handoff_receipt_id: { type: ["string", "null"] },
          final_ticket_decision: {
            type: ["string", "null"],
            enum: ["close_ticket", "hold_ticket", null],
          },
          final_ticket_state: {
            type: ["string", "null"],
            enum: ["blocked", "closed", "held_open", null],
          },
          replay_handoff_decision: {
            type: ["string", "null"],
            enum: ["close_ticket", "hold_ticket", null],
          },
          replay_audit_status: {
            type: ["string", "null"],
            enum: [
              "mixed_replay",
              "no_replay_needed",
              "replayed_recorded",
              "unresolved_blocked",
              null,
            ],
          },
          source_batch_id: { type: ["string", "null"] },
          source_child_receipt_ids: {
            type: "array",
            items: { type: "string" },
          },
          source_closeout_log_entry_ids: {
            type: "array",
            items: { type: "string" },
          },
          readiness: { type: "object", additionalProperties: true },
          created_at: { type: "string", format: "date-time" },
          action_log_href: { type: "string" },
          closeout_receipt_href: { type: "string" },
          coverage_repair_request: {
            anyOf: [
              {
                type: "object",
                required: [
                  "object",
                  "allowed",
                  "href",
                  "method",
                  "content_type",
                  "expected_receipt_status",
                  "missing_attachment_hrefs",
                  "required_attachment_hrefs",
                  "verified_attachment_hrefs",
                  "body",
                  "next_operator_step",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: [
                      "billing_support_attachment_coverage_repair_request",
                    ],
                  },
                  allowed: { type: "boolean" },
                  href: { type: "string" },
                  method: { type: "string", enum: ["POST"] },
                  content_type: {
                    type: "string",
                    enum: ["application/json"],
                  },
                  expected_receipt_status: {
                    type: "string",
                    enum: ["recorded"],
                  },
                  missing_attachment_hrefs: {
                    type: "array",
                    items: { type: "string" },
                  },
                  required_attachment_hrefs: {
                    type: "array",
                    items: { type: "string" },
                  },
                  verified_attachment_hrefs: {
                    type: "array",
                    items: { type: "string" },
                  },
                  body: {
                    type: "object",
                    required: [
                      "action",
                      "evidence_hrefs",
                      "final_handoff_receipt_id",
                      "required_attachment_hrefs",
                      "support_action",
                      "verified_attachment_hrefs",
                    ],
                    properties: {
                      action: {
                        type: "string",
                        enum: ["record_final_timeline_attachment_coverage"],
                      },
                      evidence_hrefs: {
                        type: "array",
                        items: { type: "string" },
                      },
                      final_handoff_receipt_id: { type: "string" },
                      operator_note: { type: "string" },
                      required_attachment_hrefs: {
                        type: "array",
                        items: { type: "string" },
                      },
                      support_action: { type: "string" },
                      verified_attachment_hrefs: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                    additionalProperties: true,
                  },
                  next_operator_step: { type: "string" },
                },
              },
              { type: "null" },
            ],
          },
          source_action_log: (
            supportActionLogSchema.properties as {
              entries: { items: JsonSchema };
            }
          ).entries.items,
          next_operator_step: { type: "string" },
        },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_entries",
        "attachment_coverage_entries",
        "attachment_coverage_recorded_entries",
        "attachment_coverage_blocked_entries",
        "recorded_entries",
        "blocked_entries",
        "close_ticket_entries",
        "evidence_attachment_entries",
        "audit_attachment_entries",
        "rerun_apply_entries",
        "replay_handoff_entries",
        "replay_handoff_close_ticket_entries",
        "replay_handoff_hold_ticket_entries",
        "final_handoff_apply_entries",
        "final_audit_gate_apply_entries",
        "final_audit_gate_recorded_entries",
        "final_audit_gate_blocked_entries",
        "final_audit_gate_ready_to_close_entries",
        "final_audit_gate_hold_open_entries",
        "final_audit_gate_coverage_required_entries",
        "final_audit_gate_repair_required_entries",
        "final_audit_gate_empty_entries",
        "unique_final_audit_gate_receipts",
        "external_ticket_bulk_result_entries",
        "external_ticket_bulk_result_recorded_entries",
        "external_ticket_bulk_result_blocked_entries",
        "external_ticket_bulk_result_closed_entries",
        "external_ticket_bulk_result_held_open_entries",
        "external_ticket_bulk_result_repair_entries",
        "unique_external_ticket_bulk_result_receipts",
        "final_handoff_close_ticket_entries",
        "final_handoff_hold_ticket_entries",
        "unique_final_handoff_receipts",
        "final_ticket_state_entries",
        "final_ticket_closed_entries",
        "final_ticket_held_open_entries",
        "final_ticket_blocked_entries",
      ],
      properties: {
        total_entries: { type: "integer" },
        attachment_coverage_entries: { type: "integer" },
        attachment_coverage_recorded_entries: { type: "integer" },
        attachment_coverage_blocked_entries: { type: "integer" },
        recorded_entries: { type: "integer" },
        blocked_entries: { type: "integer" },
        close_ticket_entries: { type: "integer" },
        evidence_attachment_entries: { type: "integer" },
        audit_attachment_entries: { type: "integer" },
        rerun_apply_entries: { type: "integer" },
        replay_handoff_entries: { type: "integer" },
        replay_handoff_close_ticket_entries: { type: "integer" },
        replay_handoff_hold_ticket_entries: { type: "integer" },
        final_handoff_apply_entries: { type: "integer" },
        final_audit_gate_apply_entries: { type: "integer" },
        final_audit_gate_recorded_entries: { type: "integer" },
        final_audit_gate_blocked_entries: { type: "integer" },
        final_audit_gate_ready_to_close_entries: { type: "integer" },
        final_audit_gate_hold_open_entries: { type: "integer" },
        final_audit_gate_coverage_required_entries: { type: "integer" },
        final_audit_gate_repair_required_entries: { type: "integer" },
        final_audit_gate_empty_entries: { type: "integer" },
        unique_final_audit_gate_receipts: { type: "integer" },
        external_ticket_bulk_result_entries: { type: "integer" },
        external_ticket_bulk_result_recorded_entries: { type: "integer" },
        external_ticket_bulk_result_blocked_entries: { type: "integer" },
        external_ticket_bulk_result_closed_entries: { type: "integer" },
        external_ticket_bulk_result_held_open_entries: { type: "integer" },
        external_ticket_bulk_result_repair_entries: { type: "integer" },
        unique_external_ticket_bulk_result_receipts: { type: "integer" },
        final_handoff_close_ticket_entries: { type: "integer" },
        final_handoff_hold_ticket_entries: { type: "integer" },
        unique_final_handoff_receipts: { type: "integer" },
        final_ticket_state_entries: { type: "integer" },
        final_ticket_closed_entries: { type: "integer" },
        final_ticket_held_open_entries: { type: "integer" },
        final_ticket_blocked_entries: { type: "integer" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutBatchHistoryEntrySchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "batch_id",
    "created_at",
    "lead_decision",
    "requested_count",
    "recorded_count",
    "blocked_count",
    "skipped_count",
    "support_action",
    "selected_receipt_ids",
    "selected_action_log_ids",
    "child_receipt_ids",
    "child_receipt_hrefs",
    "replay_audit_status",
    "replay_recorded_count",
    "replay_blocked_count",
    "replayed_source_receipt_ids",
    "unresolved_blocked_receipt_ids",
    "action_log_hrefs",
    "evidence_hrefs",
    "operator_notes",
    "close_ticket_allowed_count",
    "next_operator_step",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_closeout_batch_history_entry"],
    },
    batch_id: { type: "string" },
    created_at: { type: "string", format: "date-time" },
    lead_decision: {
      type: "string",
      enum: [
        "attach_audit_verification",
        "close_ready",
        "replay_blocked_receipts",
        "unknown",
      ],
    },
    requested_count: { type: "integer" },
    recorded_count: { type: "integer" },
    blocked_count: { type: "integer" },
    skipped_count: { type: "integer" },
    support_action: { type: "string" },
    selected_receipt_ids: { type: "array", items: { type: "string" } },
    selected_action_log_ids: { type: "array", items: { type: "string" } },
    child_receipt_ids: { type: "array", items: { type: "string" } },
    child_receipt_hrefs: { type: "array", items: { type: "string" } },
    replay_audit_status: {
      type: "string",
      enum: [
        "mixed_replay",
        "no_replay_needed",
        "replayed_recorded",
        "unresolved_blocked",
      ],
    },
    replay_recorded_count: { type: "integer" },
    replay_blocked_count: { type: "integer" },
    replayed_source_receipt_ids: {
      type: "array",
      items: { type: "string" },
    },
    unresolved_blocked_receipt_ids: {
      type: "array",
      items: { type: "string" },
    },
    action_log_hrefs: { type: "array", items: { type: "string" } },
    evidence_hrefs: { type: "array", items: { type: "string" } },
    operator_notes: { type: "array", items: { type: "string" } },
    close_ticket_allowed_count: { type: "integer" },
    next_operator_step: { type: "string" },
  },
};

const supportCloseoutBatchHistorySchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "auth_type",
    "actor_api_key_id",
    "account_user_id",
    "filters",
    "export_hrefs",
    "entries",
    "summary",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_closeout_batch_history"],
    },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    account_user_id: { type: "string" },
    filters: (supportCloseoutLogSchema.properties as { filters: JsonSchema })
      .filters,
    export_hrefs: {
      type: "object",
      required: ["json", "markdown", "csv"],
      properties: {
        json: { type: "string" },
        markdown: { type: "string" },
        csv: { type: "string" },
      },
    },
    entries: {
      type: "array",
      items: supportCloseoutBatchHistoryEntrySchema,
    },
    summary: {
      type: "object",
      required: [
        "total_batches",
        "total_child_receipts",
        "recorded_child_receipts",
        "blocked_child_receipts",
        "close_ticket_allowed_receipts",
        "batches_with_blocked_rows",
        "replayed_recorded_batches",
        "unresolved_blocked_batches",
        "mixed_replay_batches",
        "no_replay_needed_batches",
        "replay_recorded_child_receipts",
        "replay_blocked_child_receipts",
        "unresolved_blocked_child_receipts",
      ],
      properties: {
        total_batches: { type: "integer" },
        total_child_receipts: { type: "integer" },
        recorded_child_receipts: { type: "integer" },
        blocked_child_receipts: { type: "integer" },
        close_ticket_allowed_receipts: { type: "integer" },
        batches_with_blocked_rows: { type: "integer" },
        replayed_recorded_batches: { type: "integer" },
        unresolved_blocked_batches: { type: "integer" },
        mixed_replay_batches: { type: "integer" },
        no_replay_needed_batches: { type: "integer" },
        replay_recorded_child_receipts: { type: "integer" },
        replay_blocked_child_receipts: { type: "integer" },
        unresolved_blocked_child_receipts: { type: "integer" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutReconciliationSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "auth_type",
    "actor_api_key_id",
    "account_user_id",
    "filters",
    "entries",
    "summary",
    "verification_gate_evaluation",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_closeout_reconciliation"],
    },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    account_user_id: { type: "string" },
    filters: (supportCloseoutLogSchema.properties as { filters: JsonSchema })
      .filters,
    entries: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "id",
          "action_log_id",
          "closeout_receipt_id",
          "reconciliation_status",
          "operator_decision",
          "close_ticket_allowed",
          "source_applied_status",
          "closeout_action",
          "closeout_status",
          "blocked_reasons",
          "evidence_hrefs",
          "action_log_href",
          "closeout_receipt_href",
          "execution_control",
          "source_closeout_log",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_closeout_reconciliation_entry"],
          },
          id: { type: "string" },
          action_log_id: { type: "string" },
          closeout_receipt_id: { type: "string" },
          reconciliation_status: {
            type: "string",
            enum: [
              "blocked_needs_replay",
              "close_ready",
              "dry_run_requires_apply",
              "evidence_attachment_required",
              "audit_attachment_required",
              "rerun_required",
            ],
          },
          operator_decision: {
            type: "string",
            enum: [
              "attach_receipt_and_close_ticket",
              "attach_evidence_then_replay",
              "attach_audit_verification_then_replay",
              "rerun_non_dry_apply_then_replay",
              "rerun_apply_then_replay",
            ],
          },
          close_ticket_allowed: { type: "boolean" },
          source_applied_status: {
            type: "string",
            enum: ["blocked", "recorded"],
          },
          closeout_action: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "attach_evidence",
              "close_ticket",
              "rerun_apply",
            ],
          },
          closeout_status: {
            type: "string",
            enum: [
              "ready_to_close",
              "dry_run_only",
              "missing_required_evidence",
              "missing_audit_verification",
            ],
          },
          blocked_reasons: { type: "array", items: { type: "string" } },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          action_log_href: { type: "string" },
          closeout_receipt_href: { type: "string" },
          execution_control: {
            type: "object",
            required: [
              "object",
              "allowed",
              "method",
              "href",
              "content_type",
              "request_body",
              "expected_receipt_status",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing_support_closeout_execution_control"],
              },
              allowed: { type: "boolean" },
              method: { type: "string", enum: ["POST"] },
              href: { type: "string" },
              content_type: { type: "string", enum: ["application/json"] },
              request_body: { type: "object", additionalProperties: true },
              expected_receipt_status: {
                type: "string",
                enum: ["blocked", "recorded"],
              },
              next_operator_step: { type: "string" },
            },
          },
          source_closeout_log: (
            supportCloseoutLogSchema.properties as {
              entries: { items: JsonSchema };
            }
          ).entries.items,
        },
      },
    },
    summary: {
      type: "object",
      required: [
        "total_entries",
        "close_ready_entries",
        "blocked_replay_entries",
        "evidence_attachment_entries",
        "audit_attachment_entries",
        "dry_run_reapply_entries",
        "executable_controls",
      ],
      properties: {
        total_entries: { type: "integer" },
        close_ready_entries: { type: "integer" },
        blocked_replay_entries: { type: "integer" },
        evidence_attachment_entries: { type: "integer" },
        audit_attachment_entries: { type: "integer" },
        dry_run_reapply_entries: { type: "integer" },
        executable_controls: { type: "integer" },
      },
    },
    verification_gate_evaluation: {
      type: "object",
      required: [
        "object",
        "ready_to_verify",
        "passed",
        "pass_condition",
        "actual_summary",
        "expected_summary",
        "failed_conditions",
        "passed_status",
        "failed_status",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_closeout_reconciliation_post_batch_verification_gate_evaluation",
          ],
        },
        ready_to_verify: { type: "boolean" },
        passed: { type: "boolean" },
        pass_condition: {
          type: "string",
          enum: ["summary_matches_expected_zero_blockers"],
        },
        actual_summary: {
          type: "object",
          required: [
            "close_ready",
            "blocked_needs_replay",
            "evidence_attachment_required",
            "audit_attachment_required",
          ],
          properties: {
            close_ready: { type: "integer" },
            blocked_needs_replay: { type: "integer" },
            evidence_attachment_required: { type: "integer" },
            audit_attachment_required: { type: "integer" },
          },
        },
        expected_summary: {
          type: "object",
          required: [
            "close_ready",
            "blocked_needs_replay",
            "evidence_attachment_required",
            "audit_attachment_required",
          ],
          properties: {
            close_ready: { type: ["integer", "null"] },
            blocked_needs_replay: { type: "integer", enum: [0] },
            evidence_attachment_required: { type: "integer", enum: [0] },
            audit_attachment_required: { type: "integer", enum: [0] },
          },
        },
        failed_conditions: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "expected_close_ready_missing",
              "blocked_needs_replay_gt_0",
              "evidence_attachment_required_gt_0",
              "audit_attachment_required_gt_0",
              "close_ready_mismatch",
            ],
          },
        },
        passed_status: {
          type: "string",
          enum: ["accepted_for_ticket_closeout"],
        },
        failed_status: {
          type: "string",
          enum: ["requires_replay_or_evidence_repair"],
        },
        next_operator_step: { type: "string" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const supportCloseoutAuditSummarySchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "generated_at",
    "auth_type",
    "actor_api_key_id",
    "account_user_id",
    "filters",
    "source_reconciliation_href",
    "export_hrefs",
    "external_ticket_bulk_handoff",
    "lead_summary",
    "rows",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_closeout_audit_summary"],
    },
    generated_at: { type: "string", format: "date-time" },
    auth_type: { type: "string", enum: ["session", "management_key"] },
    actor_api_key_id: { type: ["string", "null"] },
    account_user_id: { type: "string" },
    filters: (supportCloseoutLogSchema.properties as { filters: JsonSchema })
      .filters,
    source_reconciliation_href: { type: "string" },
    export_hrefs: {
      type: "object",
      required: ["json", "markdown", "csv"],
      properties: {
        json: { type: "string" },
        markdown: { type: "string" },
        csv: { type: "string" },
      },
    },
    external_ticket_bulk_handoff: {
      type: "object",
      required: [
        "object",
        "action_packet_count",
        "allowed_action_count",
        "close_ticket_count",
        "hold_ticket_count",
        "repair_before_close_count",
        "attach_blocked_count",
        "evidence_hrefs",
        "final_audit_gate_receipt_ids",
        "action_rows",
        "result_receipt_request",
        "ticket_note_templates",
        "handoff_text",
        "next_operator_step",
      ],
      properties: {
        object: {
          type: "string",
          enum: [
            "billing_support_closeout_audit_summary_external_ticket_bulk_handoff",
          ],
        },
        action_packet_count: { type: "integer" },
        allowed_action_count: { type: "integer" },
        close_ticket_count: { type: "integer" },
        hold_ticket_count: { type: "integer" },
        repair_before_close_count: { type: "integer" },
        attach_blocked_count: { type: "integer" },
        evidence_hrefs: { type: "array", items: { type: "string" } },
        final_audit_gate_receipt_ids: {
          type: "array",
          items: { type: "string" },
        },
        action_rows: {
          type: "array",
          items: {
            type: "object",
            required: [
              "object",
              "rank",
              "action",
              "allowed",
              "closeout_log_filter_href",
              "closeout_receipt_href",
              "evidence_hrefs",
              "final_audit_gate_receipt_id",
              "ready_for_external_close",
              "source_action_log_id",
              "source_closeout_log_entry_id",
              "ticket_note_template",
              "ticket_state",
              "verification_status",
              "next_operator_step",
            ],
            properties: {
              object: {
                type: "string",
                enum: [
                  "billing_support_closeout_audit_summary_external_ticket_action_row",
                ],
              },
              rank: { type: "integer" },
              action: {
                type: "string",
                enum: [
                  "attach_blocked_gate_receipt",
                  "attach_hold_receipt",
                  "attach_receipt_and_close_ticket",
                  "repair_gate_before_close",
                ],
              },
              allowed: { type: "boolean" },
              closeout_log_filter_href: { type: "string" },
              closeout_receipt_href: { type: "string" },
              evidence_hrefs: { type: "array", items: { type: "string" } },
              final_audit_gate_receipt_id: { type: "string" },
              ready_for_external_close: { type: "boolean" },
              source_action_log_id: { type: "string" },
              source_closeout_log_entry_id: { type: "string" },
              ticket_note_template: { type: "string" },
              ticket_state: {
                type: "string",
                enum: ["blocked", "closed", "held_open"],
              },
              verification_status: {
                type: "string",
                enum: [
                  "blocked",
                  "close_ready",
                  "coverage_required",
                  "held_open",
                  "repair_required",
                ],
              },
              next_operator_step: { type: "string" },
            },
          },
        },
        result_receipt_request: {
          type: "object",
          required: [
            "object",
            "method",
            "href",
            "content_type",
            "expected_receipt_object",
            "body",
            "next_operator_step",
          ],
          properties: {
            object: {
              type: "string",
              enum: [
                "billing_support_closeout_audit_summary_external_ticket_result_receipt_request",
              ],
            },
            method: { type: "string", enum: ["POST"] },
            href: { type: "string" },
            content_type: { type: "string", enum: ["application/json"] },
            expected_receipt_object: {
              type: "string",
              enum: [
                "billing_support_external_ticket_bulk_handoff_result_receipt",
              ],
            },
            body: { type: "object", additionalProperties: true },
            next_operator_step: { type: "string" },
          },
        },
        ticket_note_templates: {
          type: "array",
          items: { type: "string" },
        },
        handoff_text: { type: "string" },
        next_operator_step: { type: "string" },
      },
    },
    lead_summary: {
      type: "object",
      required: [
        "total_receipts",
        "close_ready_receipts",
        "blocked_replay_receipts",
        "evidence_gap_receipts",
        "audit_gap_receipts",
        "dry_run_reapply_receipts",
        "executable_controls",
        "close_ticket_allowed_receipts",
        "final_audit_gate_receipts",
        "final_audit_gate_ready_to_close",
        "final_audit_gate_hold_open",
        "final_audit_gate_coverage_required",
        "final_audit_gate_repair_required",
        "final_audit_gate_empty",
        "final_audit_gate_blocked",
        "unique_final_audit_gate_receipts",
        "external_ticket_action_packets",
        "external_ticket_action_allowed",
        "external_ticket_action_close_ticket",
        "external_ticket_action_hold_ticket",
        "external_ticket_action_repair_before_close",
        "external_ticket_action_attach_blocked",
        "unique_external_ticket_action_evidence_hrefs",
        "support_lead_review_required",
      ],
      properties: {
        total_receipts: { type: "integer" },
        close_ready_receipts: { type: "integer" },
        blocked_replay_receipts: { type: "integer" },
        evidence_gap_receipts: { type: "integer" },
        audit_gap_receipts: { type: "integer" },
        dry_run_reapply_receipts: { type: "integer" },
        executable_controls: { type: "integer" },
        close_ticket_allowed_receipts: { type: "integer" },
        final_audit_gate_receipts: { type: "integer" },
        final_audit_gate_ready_to_close: { type: "integer" },
        final_audit_gate_hold_open: { type: "integer" },
        final_audit_gate_coverage_required: { type: "integer" },
        final_audit_gate_repair_required: { type: "integer" },
        final_audit_gate_empty: { type: "integer" },
        final_audit_gate_blocked: { type: "integer" },
        unique_final_audit_gate_receipts: { type: "integer" },
        external_ticket_action_packets: { type: "integer" },
        external_ticket_action_allowed: { type: "integer" },
        external_ticket_action_close_ticket: { type: "integer" },
        external_ticket_action_hold_ticket: { type: "integer" },
        external_ticket_action_repair_before_close: { type: "integer" },
        external_ticket_action_attach_blocked: { type: "integer" },
        unique_external_ticket_action_evidence_hrefs: { type: "integer" },
        support_lead_review_required: { type: "boolean" },
      },
    },
    rows: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "reconciliation_status",
          "lead_decision",
          "total_entries",
          "close_ticket_allowed_entries",
          "executable_controls",
          "blocked_receipts",
          "recorded_receipts",
          "missing_evidence_entries",
          "audit_gap_entries",
          "final_audit_gate_receipts",
          "final_audit_gate_ready_to_close",
          "final_audit_gate_hold_open",
          "final_audit_gate_coverage_required",
          "final_audit_gate_repair_required",
          "final_audit_gate_empty",
          "final_audit_gate_blocked",
          "external_ticket_action_packets",
          "external_ticket_action_allowed",
          "external_ticket_action_close_ticket",
          "external_ticket_action_hold_ticket",
          "external_ticket_action_repair_before_close",
          "external_ticket_action_attach_blocked",
          "external_ticket_action_evidence_hrefs",
          "sample_final_audit_gate_receipt_ids",
          "final_audit_gate_receipt_hrefs",
          "sample_external_ticket_note_templates",
          "sample_receipt_ids",
          "closeout_receipt_hrefs",
          "action_log_hrefs",
          "next_operator_step",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_closeout_audit_summary_row"],
          },
          reconciliation_status: (
            supportCloseoutReconciliationSchema.properties as {
              entries: { items: { properties: Record<string, JsonSchema> } };
            }
          ).entries.items.properties.reconciliation_status,
          lead_decision: {
            type: "string",
            enum: [
              "close_ready",
              "replay_blocked_receipts",
              "attach_missing_evidence",
              "attach_audit_verification",
              "rerun_non_dry_apply",
              "rerun_apply",
            ],
          },
          total_entries: { type: "integer" },
          close_ticket_allowed_entries: { type: "integer" },
          executable_controls: { type: "integer" },
          blocked_receipts: { type: "integer" },
          recorded_receipts: { type: "integer" },
          missing_evidence_entries: { type: "integer" },
          audit_gap_entries: { type: "integer" },
          final_audit_gate_receipts: { type: "integer" },
          final_audit_gate_ready_to_close: { type: "integer" },
          final_audit_gate_hold_open: { type: "integer" },
          final_audit_gate_coverage_required: { type: "integer" },
          final_audit_gate_repair_required: { type: "integer" },
          final_audit_gate_empty: { type: "integer" },
          final_audit_gate_blocked: { type: "integer" },
          external_ticket_action_packets: { type: "integer" },
          external_ticket_action_allowed: { type: "integer" },
          external_ticket_action_close_ticket: { type: "integer" },
          external_ticket_action_hold_ticket: { type: "integer" },
          external_ticket_action_repair_before_close: { type: "integer" },
          external_ticket_action_attach_blocked: { type: "integer" },
          external_ticket_action_evidence_hrefs: { type: "integer" },
          sample_final_audit_gate_receipt_ids: {
            type: "array",
            items: { type: "string" },
          },
          final_audit_gate_receipt_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          sample_external_ticket_note_templates: {
            type: "array",
            items: { type: "string" },
          },
          sample_receipt_ids: { type: "array", items: { type: "string" } },
          closeout_receipt_hrefs: {
            type: "array",
            items: { type: "string" },
          },
          action_log_hrefs: { type: "array", items: { type: "string" } },
          next_operator_step: { type: "string" },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorExecutionReceiptSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "source_object",
    "source_report_status",
    "receipt_status",
    "summary",
    "entrypoints",
    "receipt_items",
    "verification_matrix",
    "blockers",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_execution_receipt"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    filters: automationOperatorDispatchReportProperties.filters,
    source_object: {
      type: "string",
      enum: ["billing_support_operator_ready_pack"],
    },
    source_report_status: { type: "string", enum: ["passed", "failed"] },
    receipt_status: { type: "string", enum: ["pending"] },
    summary: {
      type: "object",
      required: [
        "total_items",
        "source_receipt_items",
        "receipt_items",
        "filtered_items",
        "pending_items",
        "completed_items",
        "blocked_items",
        "failed_items",
        "filter_receipt_item_status",
        "ready_pack_report_status",
        "verification_command_count",
        "minimum_meaningful_items",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        source_receipt_items: { type: "integer", minimum: 50 },
        receipt_items: { type: "integer" },
        filtered_items: { type: "integer" },
        pending_items: { type: "integer" },
        completed_items: { type: "integer" },
        blocked_items: { type: "integer" },
        failed_items: { type: "integer" },
        filter_receipt_item_status: {
          type: "string",
          enum: ["all", "pending", "completed", "blocked", "failed"],
        },
        ready_pack_report_status: {
          type: "string",
          enum: ["passed", "failed"],
        },
        verification_command_count: { type: "integer" },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    receipt_items: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "pack_rank",
          "dispatch_id",
          "lane",
          "source_rank",
          "source_item",
          "operator_action",
          "expected_output",
          "evidence_href",
          "source_evidence_href",
          "override_evidence_href",
          "effective_evidence_href",
          "verification_command",
          "owner_hint",
          "receipt_status",
          "completed_at",
          "completion_note",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_execution_receipt_item"],
          },
          pack_rank: { type: "integer" },
          dispatch_id: { type: "string" },
          lane: { type: "string" },
          source_rank: { type: "integer" },
          source_item: { type: "string" },
          operator_action: { type: "string" },
          expected_output: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          source_evidence_href: { type: ["string", "null"] },
          override_evidence_href: { type: ["string", "null"] },
          effective_evidence_href: { type: ["string", "null"] },
          verification_command: { type: "string" },
          owner_hint: { type: "string" },
          receipt_status: {
            type: "string",
            enum: ["pending", "completed", "blocked", "failed"],
          },
          completed_at: { type: ["string", "null"], format: "date-time" },
          completion_note: { type: ["string", "null"] },
        },
      },
    },
    verification_matrix:
      automationOperatorDispatchReportProperties.verification_matrix,
    blockers: automationOperatorDispatchReportProperties.blocked_items,
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorExecutionStatusOverrideArtifactPathsSchema: JsonSchema =
  {
    type: "object",
    required: [
      "local_json",
      "local_report_json",
      "source_execution_receipt_json",
      "source_ready_pack_json",
    ],
    properties: {
      local_json: { type: "string" },
      local_report_json: { type: "string" },
      source_execution_receipt_json: { type: "string" },
      source_ready_pack_json: { type: "string" },
    },
  };

const automationOperatorExecutionStatusOverrideItemsSchema: JsonSchema = {
  type: "array",
  minItems: 50,
  items: {
    type: "object",
    required: [
      "object",
      "pack_rank",
      "dispatch_id",
      "lane",
      "operator_action",
      "expected_output",
      "evidence_href",
      "verification_command",
      "source_receipt_status",
      "override_status",
      "update_command",
    ],
    properties: {
      object: {
        type: "string",
        enum: ["billing_support_operator_execution_status_override_item"],
      },
      pack_rank: { type: "integer" },
      dispatch_id: { type: "string" },
      lane: { type: "string" },
      operator_action: { type: "string" },
      expected_output: { type: "string" },
      evidence_href: { type: ["string", "null"] },
      verification_command: { type: "string" },
      source_receipt_status: {
        type: "string",
        enum: ["pending", "completed", "blocked", "failed"],
      },
      override_status: {
        type: "string",
        enum: ["pending", "completed", "blocked", "failed"],
      },
      update_command: { type: "string" },
    },
  },
};

const automationOperatorExecutionStatusOverridesSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "source_object",
    "override_status",
    "artifact_paths",
    "summary",
    "entrypoints",
    "override_items",
    "verification_matrix",
    "blockers",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_execution_status_overrides"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    filters: automationOperatorDispatchReportProperties.filters,
    source_object: {
      type: "string",
      enum: ["billing_support_operator_execution_receipt"],
    },
    source_report_status: { type: "string", enum: ["passed", "failed"] },
    override_status: { type: "string", enum: ["pending", "completed"] },
    artifact_paths:
      automationOperatorExecutionStatusOverrideArtifactPathsSchema,
    summary: {
      type: "object",
      required: [
        "total_items",
        "source_receipt_items",
        "override_items",
        "filtered_items",
        "pending_items",
        "completed_items",
        "blocked_items",
        "failed_items",
        "filter_receipt_item_status",
        "minimum_meaningful_items",
      ],
      properties: {
        total_items: { type: "integer", minimum: 50 },
        source_receipt_items: { type: "integer", minimum: 50 },
        override_items: { type: "integer", minimum: 50 },
        filtered_items: { type: "integer" },
        pending_items: { type: "integer" },
        completed_items: { type: "integer" },
        blocked_items: { type: "integer" },
        failed_items: { type: "integer" },
        filter_receipt_item_status: {
          type: "string",
          enum: ["all", "pending", "completed", "blocked", "failed"],
        },
        minimum_meaningful_items: { type: "integer", minimum: 50 },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    override_items: automationOperatorExecutionStatusOverrideItemsSchema,
    verification_matrix:
      automationOperatorDispatchReportProperties.verification_matrix,
    blockers: automationOperatorDispatchReportProperties.blocked_items,
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorExecutionStatusOverridesReportSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "source_object",
    "report_status",
    "artifact_paths",
    "summary",
    "entrypoints",
    "acceptance_checks",
    "status_coverage",
    "override_items",
    "blockers",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_execution_status_overrides_report"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    filters: automationOperatorDispatchReportProperties.filters,
    source_object: {
      type: "string",
      enum: ["billing_support_operator_execution_status_overrides"],
    },
    report_status: { type: "string", enum: ["passed", "failed"] },
    artifact_paths:
      automationOperatorExecutionStatusOverrideArtifactPathsSchema,
    summary: {
      type: "object",
      additionalProperties: true,
      required: [
        "source_receipt_items",
        "override_items",
        "pending_items",
        "completed_items",
        "failed_checks",
      ],
      properties: {
        source_receipt_items: { type: "integer", minimum: 50 },
        override_items: { type: "integer", minimum: 50 },
        pending_items: { type: "integer" },
        completed_items: { type: "integer" },
        failed_checks: { type: "integer" },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    acceptance_checks: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["object", "check", "status", "actual", "expected"],
        properties: {
          object: {
            type: "string",
            enum: ["billing_support_operator_execution_status_override_check"],
          },
          check: { type: "string" },
          status: { type: "string", enum: ["passed", "failed"] },
          actual: {},
          expected: {},
        },
      },
    },
    status_coverage: {
      type: "array",
      minItems: 4,
      items: {
        type: "object",
        required: ["object", "status", "items"],
        properties: {
          object: {
            type: "string",
            enum: [
              "billing_support_operator_execution_status_override_coverage",
            ],
          },
          status: {
            type: "string",
            enum: ["pending", "completed", "blocked", "failed"],
          },
          items: { type: "integer" },
        },
      },
    },
    override_items: automationOperatorExecutionStatusOverrideItemsSchema,
    blockers: automationOperatorDispatchReportProperties.blocked_items,
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationOperatorExecutionStatusOverridesBriefSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "cadence",
    "generated_at",
    "work_mode",
    "filters",
    "source_object",
    "brief_status",
    "summary",
    "entrypoints",
    "acceptance_checks",
    "status_coverage",
    "next_actions",
    "support_ticket",
    "blockers",
    "risks",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["billing_support_operator_execution_status_overrides_brief"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    cadence: { type: "string", enum: ["FREQ=MINUTELY;INTERVAL=15"] },
    generated_at: { type: "string", format: "date-time" },
    work_mode: { type: "string", enum: ["full_15_minute_product_slice"] },
    filters: automationOperatorDispatchReportProperties.filters,
    source_object: {
      type: "string",
      enum: ["billing_support_operator_execution_status_overrides_report"],
    },
    brief_status: {
      type: "string",
      enum: ["requires_attention", "ready_to_update", "ready_to_archive"],
    },
    summary: {
      type: "object",
      additionalProperties: true,
      required: [
        "source_receipt_items",
        "override_items",
        "pending_items",
        "completed_items",
        "failed_checks",
        "next_action_items",
        "attention_items",
      ],
      properties: {
        source_receipt_items: { type: "integer", minimum: 50 },
        override_items: { type: "integer", minimum: 50 },
        pending_items: { type: "integer" },
        completed_items: { type: "integer" },
        failed_checks: { type: "integer" },
        next_action_items: { type: "integer", minimum: 1 },
        attention_items: { type: "integer" },
      },
    },
    entrypoints: automationOperatorDispatchReportProperties.entrypoints,
    acceptance_checks: (
      automationOperatorExecutionStatusOverridesReportSchema.properties as Record<
        string,
        JsonSchema
      >
    ).acceptance_checks,
    status_coverage: (
      automationOperatorExecutionStatusOverridesReportSchema.properties as Record<
        string,
        JsonSchema
      >
    ).status_coverage,
    next_actions: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        type: "object",
        required: [
          "object",
          "pack_rank",
          "dispatch_id",
          "lane",
          "status",
          "support_action",
          "operator_action",
          "expected_output",
          "evidence_href",
          "update_command",
          "verification_command",
        ],
        properties: {
          object: {
            type: "string",
            enum: [
              "billing_support_operator_execution_status_overrides_brief_action",
            ],
          },
          pack_rank: { type: "integer" },
          dispatch_id: { type: "string" },
          lane: { type: "string" },
          status: {
            type: "string",
            enum: ["pending", "completed", "blocked", "failed"],
          },
          support_action: {
            type: "string",
            enum: ["update_execution_status", "archive_evidence"],
          },
          operator_action: { type: "string" },
          expected_output: { type: "string" },
          evidence_href: { type: ["string", "null"] },
          update_command: { type: "string" },
          verification_command: { type: "string" },
        },
      },
    },
    support_ticket: {
      type: "object",
      required: [
        "object",
        "title",
        "severity",
        "queue",
        "recommended_action",
        "evidence_hrefs",
      ],
      properties: {
        object: {
          type: "string",
          enum: ["billing_support_operator_execution_status_overrides_ticket"],
        },
        title: { type: "string" },
        severity: { type: "string", enum: ["info", "warning"] },
        queue: {
          type: "string",
          enum: ["automation_operator_execution_status_overrides"],
        },
        recommended_action: { type: "string" },
        evidence_hrefs: { type: "array", items: { type: "string" } },
      },
    },
    blockers: automationOperatorDispatchReportProperties.blocked_items,
    risks: automationOperatorDispatchReportProperties.risks,
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationRuntimeBlockersSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "base_url",
    "checked_at",
    "artifact_paths",
    "summary",
    "blocker_records",
    "next_heartbeat_input",
  ],
  properties: {
    object: { type: "string", enum: ["automation_runtime_blockers"] },
    automation_id: { type: "string", enum: ["openrouter"] },
    base_url: { type: "string" },
    checked_at: { type: "string", format: "date-time" },
    artifact_paths: {
      type: "object",
      required: ["json", "markdown", "csv"],
      properties: {
        json: { type: "string" },
        markdown: { type: "string" },
        csv: { type: "string" },
      },
    },
    summary: {
      type: "object",
      required: [
        "blocker_count",
        "critical_count",
        "failed_count",
        "warning_count",
        "offline_work_order_ready",
      ],
      properties: {
        blocker_count: { type: "integer" },
        critical_count: { type: "integer" },
        failed_count: { type: "integer" },
        warning_count: { type: "integer" },
        offline_work_order_ready: { type: "boolean" },
      },
    },
    blocker_records: {
      type: "array",
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "check_name",
          "status",
          "blocker_type",
          "severity",
          "action",
          "verification_command",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["automation_runtime_blocker_record"],
          },
          rank: { type: "integer" },
          check_name: { type: "string" },
          status: { type: "string", enum: ["failed", "warning"] },
          blocker_type: {
            type: "string",
            enum: [
              "automation",
              "database",
              "environment",
              "http",
              "smoke",
              "vite",
            ],
          },
          severity: { type: "string", enum: ["critical", "warning"] },
          action: { type: "string" },
          verification_command: { type: "string" },
          evidence: { type: "object", additionalProperties: true },
        },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const automationRuntimeRemediationPlanSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "generated_at",
    "source_artifact",
    "summary",
    "remediation_items",
    "support_ticket",
    "entrypoints",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["automation_runtime_remediation_plan"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    generated_at: { type: "string", format: "date-time" },
    source_artifact: { type: "string" },
    base_url: { type: "string" },
    summary: {
      type: "object",
      required: [
        "blocker_count",
        "critical_count",
        "warning_count",
        "remediation_item_count",
        "offline_work_order_ready",
      ],
      properties: {
        blocker_count: { type: "integer" },
        critical_count: { type: "integer" },
        warning_count: { type: "integer" },
        remediation_item_count: { type: "integer", minimum: 50 },
        offline_work_order_ready: { type: "boolean" },
      },
    },
    remediation_items: {
      type: "array",
      minItems: 50,
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "phase",
          "blocker_type",
          "check_name",
          "severity",
          "action",
          "expected_signal",
          "verification_command",
          "evidence_href",
          "can_execute_offline",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["automation_runtime_remediation_item"],
          },
          rank: { type: "integer" },
          phase: {
            type: "string",
            enum: ["environment", "runtime", "automation", "verification"],
          },
          blocker_type: { type: "string" },
          check_name: { type: "string" },
          severity: { type: "string", enum: ["critical", "warning"] },
          action: { type: "string" },
          expected_signal: { type: "string" },
          verification_command: { type: "string" },
          evidence_href: { type: "string" },
          can_execute_offline: { type: "boolean" },
        },
      },
    },
    support_ticket: {
      type: "object",
      required: ["title", "severity", "queue", "evidence_hrefs", "next_action"],
      properties: {
        title: { type: "string" },
        severity: { type: "string", enum: ["critical", "warning"] },
        queue: { type: "string", enum: ["automation_runtime_remediation"] },
        evidence_hrefs: { type: "array", items: { type: "string" } },
        next_action: { type: "string" },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "blockers_json_href",
        "blockers_markdown_href",
        "blockers_csv_href",
        "remediation_plan_href",
        "remediation_plan_markdown_href",
        "remediation_plan_csv_href",
        "support_page_href",
      ],
      properties: {
        blockers_json_href: { type: "string" },
        blockers_markdown_href: { type: "string" },
        blockers_csv_href: { type: "string" },
        remediation_plan_href: { type: "string" },
        remediation_plan_markdown_href: { type: "string" },
        remediation_plan_csv_href: { type: "string" },
        support_page_href: { type: "string" },
      },
    },
    next_heartbeat_input: automationRuntimeNextHeartbeatInputSchema,
  },
};

const routingSupportDiagnosticPackageSchema: JsonSchema = {
  type: "object",
  required: [
    "object",
    "automation_id",
    "generated_at",
    "account_user_id",
    "auth_type",
    "source_manifest_href",
    "summary",
    "entrypoints",
    "request_template",
    "expected_response_fields",
    "diagnostic_checklist",
    "support_ticket",
    "next_heartbeat_input",
  ],
  properties: {
    object: {
      type: "string",
      enum: ["routing_support_diagnostic_package"],
    },
    automation_id: { type: "string", enum: ["openrouter"] },
    generated_at: { type: "string", format: "date-time" },
    account_user_id: { type: "string" },
    auth_type: { type: "string" },
    source_manifest_href: { type: "string" },
    summary: {
      type: "object",
      required: [
        "checklist_items",
        "required_minimum_items",
        "support_queues_in_scope",
      ],
      properties: {
        checklist_items: { type: "integer", minimum: 50 },
        required_minimum_items: { type: "integer", minimum: 50 },
        support_queues_in_scope: { type: "integer" },
      },
    },
    entrypoints: {
      type: "object",
      required: [
        "dashboard_href",
        "filter_reasons_href",
        "markdown_href",
        "csv_href",
        "next_input_href",
        "simulation_endpoint",
        "support_page_href",
      ],
      properties: {
        dashboard_href: { type: "string" },
        filter_reasons_href: { type: "string" },
        markdown_href: { type: "string" },
        csv_href: { type: "string" },
        next_input_href: { type: "string" },
        simulation_endpoint: { type: "string" },
        support_page_href: { type: "string" },
      },
    },
    request_template: {
      type: "object",
      required: ["method", "path", "body"],
      properties: {
        method: { type: "string", enum: ["POST"] },
        path: { type: "string", enum: ["/api/routing/simulate"] },
        body: {
          type: "object",
          required: ["model", "provider"],
          additionalProperties: true,
          properties: {
            model: { type: "string" },
            provider: {
              type: "object",
              required: ["only", "sort", "max_price"],
              additionalProperties: true,
              properties: {
                only: { type: "array", items: { type: "string" } },
                sort: { type: "string", enum: ["latency"] },
                max_price: {
                  type: "object",
                  required: ["prompt", "completion"],
                  properties: {
                    prompt: { type: "string" },
                    completion: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    },
    expected_response_fields: {
      type: "array",
      items: { type: "string" },
      minItems: 10,
    },
    diagnostic_checklist: {
      type: "array",
      minItems: 50,
      items: {
        type: "object",
        required: [
          "object",
          "rank",
          "category",
          "item",
          "expected_signal",
          "evidence_href",
          "verification_command",
          "status",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["routing_support_diagnostic_check"],
          },
          rank: { type: "integer" },
          category: {
            type: "string",
            enum: [
              "api_contract",
              "automation",
              "dashboard",
              "pricing",
              "routing_policy",
              "signals",
              "support_ticket",
            ],
          },
          item: { type: "string" },
          expected_signal: { type: "string" },
          evidence_href: { type: "string" },
          verification_command: { type: "string" },
          status: { type: "string", enum: ["ready"] },
        },
      },
    },
    support_ticket: {
      type: "object",
      required: ["title", "severity", "queue", "evidence_hrefs", "next_action"],
      properties: {
        title: { type: "string" },
        severity: { type: "string", enum: ["warning"] },
        queue: { type: "string", enum: ["routing_diagnostic"] },
        evidence_hrefs: { type: "array", items: { type: "string" } },
        next_action: { type: "string" },
      },
    },
    next_heartbeat_input: {
      type: "object",
      required: [
        "priority_queue",
        "ready_work_items",
        "blocked_work_items",
        "next_api",
        "next_entrypoint_url",
        "next_full_slice",
        "verification_commands",
      ],
      properties: {
        priority_queue: { type: "array", items: { type: "string" } },
        ready_work_items: {
          type: "array",
          minItems: 50,
          items: { type: "object", additionalProperties: true },
        },
        blocked_work_items: {
          type: "array",
          items: { type: "object", additionalProperties: true },
        },
        next_api: { type: "string" },
        next_entrypoint_url: { type: "string" },
        next_full_slice: { type: "string" },
        verification_commands: { type: "array", items: { type: "string" } },
      },
    },
  },
};

const automationWorkOrderExample = {
  summary: "50-item billing support automation work order",
  value: {
    object: "billing_support_automation_work_order",
    automation_id: "openrouter",
    cadence: "FREQ=MINUTELY;INTERVAL=15",
    generated_at: "2026-06-03T04:00:00.000Z",
    account_user_id: "user_123",
    auth_type: "session",
    work_mode: "full_15_minute_product_slice",
    minimum_meaningful_items: 50,
    filters: {
      category: "api_key_risk",
      severity: "warning",
      support_action: "review_budget",
    },
    primary_objective:
      "Close api_key_risk/budget_exhausted through review_budget",
    entrypoints: {
      support_page: "/support",
      manifest_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget",
      runbook_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=runbook",
      runtime_manifest_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=runtime-manifest",
      work_order_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
      work_order_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order-markdown",
      work_order_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order-csv",
      operator_checklist_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist",
      operator_checklist_ready_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist&work_item_status=ready",
      operator_checklist_blocked_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist&work_item_status=blocked",
      operator_checklist_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist-markdown",
      operator_checklist_jsonl_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist-jsonl",
      operator_checklist_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist-csv",
      operator_dispatch_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch",
      operator_dispatch_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-markdown",
      operator_dispatch_jsonl_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-jsonl",
      operator_dispatch_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-csv",
      operator_dispatch_report_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-report",
      operator_dispatch_report_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-report-markdown",
      operator_dispatch_report_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-report-csv",
      operator_brief_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief",
      operator_brief_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief-markdown",
      operator_brief_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief-csv",
      operator_ready_pack_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack",
      operator_ready_pack_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-markdown",
      operator_ready_pack_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-csv",
      operator_ready_pack_report_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report",
      operator_ready_pack_report_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report-markdown",
      operator_ready_pack_report_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report-csv",
      operator_apply_request_pack_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-apply-request-pack",
      operator_apply_request_pack_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-apply-request-pack-markdown",
      operator_apply_request_pack_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-apply-request-pack-csv",
      operator_execution_receipt_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-receipt",
      operator_execution_receipt_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-receipt-markdown",
      operator_execution_receipt_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-receipt-csv",
      operator_execution_status_overrides_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides",
      operator_execution_status_overrides_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-markdown",
      operator_execution_status_overrides_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-csv",
      operator_execution_status_overrides_report_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-report",
      operator_execution_status_overrides_report_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-report-markdown",
      operator_execution_status_overrides_report_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-report-csv",
      operator_execution_status_overrides_brief_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-brief",
      operator_execution_status_overrides_brief_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-brief-markdown",
      operator_execution_status_overrides_brief_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-status-overrides-brief-csv",
      next_input_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input",
      ticket_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=ticket",
      csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=csv",
      markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=markdown",
      routing_diagnostic_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=routing-diagnostic",
      routing_diagnostic_markdown_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=routing-diagnostic-markdown",
      routing_diagnostic_csv_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=routing-diagnostic-csv",
      routing_diagnostic_ticket_href:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=routing-diagnostic-ticket",
      investigation_href:
        "/api/billing/investigation?severity=warning&support_action=review_budget",
      billing_console_href: "/billing",
    },
    work_items: Array.from({ length: 50 }, (_, index) => ({
      rank: index + 1,
      category: [
        "diagnosis",
        "product_behavior",
        "api_contract",
        "automation_manifest",
        "support_export",
        "openapi",
        "source_contract",
        "smoke",
        "typescript",
        "handoff",
      ][index % 10],
      item:
        index === 0
          ? "Inspect support queue evidence before choosing edits."
          : index === 2
            ? "Verify API key limit readiness summarizes budget, RPM, BYOK, and exhausted-key risk for support handoff."
            : index === 3
              ? "Verify Dashboard API key panel exposes limit-readiness risk counters and support brief entrypoint."
              : index === 4
                ? "Lock API key limit readiness support handoff in OpenAPI, Dashboard source, heartbeat contract, and focused tests."
                : `Complete meaningful billing support work item ${index + 1}.`,
      evidence_href:
        index === 2
          ? "/api/keys"
          : index === 3
            ? "/dashboard#api-keys"
            : index === 4
              ? "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts"
              : "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
      expected_output:
        index >= 2 && index <= 4
          ? "API-key limit readiness exposes key_limit_summary, key_limit_support, data-dashboard-api-key-limit-readiness, and support_ticket_href evidence."
          : "A product, contract, verification, or handoff artifact that advances the 15-minute heartbeat work order.",
      status: index % 10 === 7 ? "blocked" : "ready",
      status_reason:
        index % 10 === 7
          ? "Runtime smoke depends on local or hosted environment availability."
          : "Ready for heartbeat execution.",
      operator_action:
        index >= 2 && index <= 4
          ? "Verify /api/keys, Dashboard limit panel, OpenAPI schema, and source contracts before the next handoff."
          : "Execute this ranked work item or preserve the blocker reason in the next handoff.",
      owner_hint: index % 10 === 7 ? "runtime_operator" : "automation_agent",
      verification_command:
        index === 3
          ? "./node_modules/.bin/tsx scripts/check-openapi-contract.ts"
          : index % 10 === 7
            ? "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts"
            : "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      required: true,
    })),
    task_queue: [
      {
        rank: 1,
        category: "api_key_risk",
        name: "budget_exhausted",
        support_action: "review_budget",
        automation_href:
          "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input",
      },
    ],
    recent_events: [
      {
        action: "billing.support_automation_work_order",
        href: "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
        label: "Work order",
        source: "manifest",
      },
    ],
    blocker_taxonomy: [
      {
        blocker: "local_dev_server_unavailable",
        detection:
          "automation_runtime_preflight.checks.http_support_page.status",
        next_action:
          "Use this work-order JSON while local or hosted runtime is unavailable.",
        severity: "blocking",
      },
    ],
    verification: {
      commands: [
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      ],
      expected_signal:
        "Contracts pass and the next heartbeat can consume work_items directly.",
    },
    acceptance_report: {
      minimum_items: 50,
      actual_items: 50,
      rejects_padding:
        "Do not count formatting-only, comment-only, TODO-only, roadmap-only, or mechanical reorder edits unless required.",
      expected_closeout:
        "Final response lists 50+ meaningful completed items, validation, blockers, and structured next input.",
    },
    next_heartbeat_input: {
      priority_queue: ["api_key_risk/budget_exhausted"],
      next_entrypoint_url: "/support",
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
      current_risks: ["runtime may be unavailable; consume this work-order"],
      next_full_slice:
        "Use the top ranked work item to advance billing support automation.",
    },
  },
};

const developerAppSchema: JsonSchema = {
  type: "object",
  required: [
    "appUrl",
    "id",
    "isPublic",
    "name",
    "publicOptInAt",
    "verificationStatus",
    "verificationToken",
  ],
  properties: {
    appUrl: { type: "string", format: "uri" },
    id: { type: "string" },
    isPublic: { type: "boolean" },
    name: { type: "string" },
    publicOptInAt: { type: ["string", "null"], format: "date-time" },
    verificationStatus: {
      type: "string",
      enum: ["pending", "verified", "failed"],
    },
    verificationToken: { type: "string" },
  },
};

const developerAppCreateSchema: JsonSchema = {
  type: "object",
  required: ["appUrl", "name"],
  properties: {
    appUrl: { type: "string", format: "uri" },
    categories: { type: "array", items: { type: "string" } },
    description: { type: "string" },
    isPublic: {
      type: "boolean",
      default: false,
      description:
        "Explicitly opt into public discovery. Omitted apps remain private.",
    },
    name: { type: "string" },
    title: { type: "string" },
  },
  additionalProperties: false,
};

const developerAppMutationSchema: JsonSchema = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string" },
  },
  additionalProperties: false,
};

const paths: Record<string, Record<string, OpenApiOperation>> = {
  "/api/apps": {
    get: {
      operationId: "listDeveloperApps",
      summary: "List owned apps",
      description:
        "Dashboard control-plane endpoint. Returns app registration, visibility, opt-in, and ownership verification facts for the current browser session.",
      tags: ["Apps"],
      security: [{ betterAuthSession: [] }],
      responses: jsonResponses({
        type: "array",
        items: developerAppSchema,
      }),
    },
    post: {
      operationId: "createDeveloperApp",
      summary: "Register an app",
      description:
        "Same-origin Dashboard mutation. New apps are private unless isPublic is explicitly true. Requires the browser session cookie and matching Origin header.",
      tags: ["Apps"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(developerAppCreateSchema),
      responses: jsonResponses(developerAppSchema),
    },
    put: {
      operationId: "updateDeveloperAppVisibility",
      summary: "Update app visibility",
      description:
        "Same-origin Dashboard mutation. Explicit true records the opt-in time; false clears it. Public discovery also requires verified ownership.",
      tags: ["Apps"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody({
        ...developerAppMutationSchema,
        required: ["id", "isPublic"],
        properties: {
          id: { type: "string" },
          isPublic: { type: "boolean" },
        },
      }),
      responses: jsonResponses(developerAppSchema),
    },
    patch: {
      operationId: "verifyDeveloperAppOwnership",
      summary: "Verify app ownership",
      description:
        "Same-origin Dashboard mutation. Verifies an exact DNS TXT token or the fixed HTTPS well-known file; ordinary app page content is not accepted as ownership proof.",
      tags: ["Apps"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(developerAppMutationSchema),
      responses: jsonResponses(developerAppSchema),
    },
    delete: {
      operationId: "deleteDeveloperApp",
      summary: "Delete an owned app",
      description:
        "Same-origin Dashboard mutation requiring the browser session cookie and matching Origin header.",
      tags: ["Apps"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(developerAppMutationSchema),
      responses: jsonResponses({
        type: "object",
        required: ["deleted", "id"],
        properties: {
          deleted: { type: "boolean" },
          id: { type: "string" },
        },
      }),
    },
  },
  "/api/v1/chat/completions": {
    post: createChatCompletionOperation("createChatCompletion"),
  },
  "/v1/chat/completions": {
    post: createChatCompletionOperation("createChatCompletionOpenAiAlias"),
  },
  "/api/v1/responses": {
    post: createResponsesOperation("createGatewayResponses"),
  },
  "/api/v1/embeddings": {
    post: createEmbeddingsOperation("createGatewayEmbeddings"),
  },
  "/responses": {
    post: createResponsesOperation("createResponses"),
  },
  "/embeddings": {
    post: createEmbeddingsOperation("createEmbeddings"),
  },
  "/embeddings/models": {
    get: {
      operationId: "listEmbeddingsModels",
      summary: "List embeddings models",
      description:
        "OpenRouter-compatible embeddings model discovery. Returns an empty list until certified embeddings routes are configured.",
      tags: ["Embeddings"],
      security: optionalBearerSecurity,
      responses: jsonResponses(openRouterModelListResponseSchema),
    },
  },
  "/rerank": {
    post: {
      operationId: "createRerank",
      summary: "Create a rerank response",
      description:
        "Submits a rerank request to the rerank router. The gateway validates the current OpenRouter request shape and returns a stable 501 until a rerank adapter, pricing, and usage ledger are certified.",
      tags: ["Rerank"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(rerankRequestSchema),
      responses: {
        ...streamableJsonResponses(rerankResponseSchema),
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: {
            "application/json": {
              schema: openAIErrorSchema,
            },
          },
        },
      },
    },
  },
  "/audio/speech": {
    post: {
      operationId: "createAudioSpeech",
      summary: "Create speech audio",
      description:
        "Synthesizes audio from input text. The gateway validates the current OpenRouter request shape and returns a stable 501 until a TTS adapter, pricing, and usage ledger are certified.",
      tags: ["Audio"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(speechRequestSchema),
      responses: {
        ...binaryResponses("audio/*", {
          type: "string",
          format: "binary",
          description:
            "Raw audio bytestream. Content-Type varies by requested format.",
        }),
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
      },
    },
  },
  "/audio/transcriptions": {
    post: {
      operationId: "createAudioTranscriptions",
      summary: "Create an audio transcription",
      description:
        "Transcribes base64-encoded audio into text. The gateway validates the current OpenRouter request shape and returns a stable 501 until an STT adapter, pricing, and usage ledger are certified.",
      tags: ["Audio"],
      security: bearerSecurity,
      requestBody: {
        required: true,
        content: {
          "application/json": { schema: transcriptionRequestSchema },
          "multipart/form-data": {
            schema: transcriptionMultipartRequestSchema,
          },
        },
      },
      responses: {
        ...jsonResponses(transcriptionResponseSchema),
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
      },
    },
  },
  "/images": {
    post: {
      operationId: "createImages",
      summary: "Generate an image",
      description:
        "Generates an image from a prompt. Managed deployments require an explicit priced image-model allowlist and retain native cost/output receipts; otherwise the endpoint returns a stable 501.",
      tags: ["Images"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(imageGenerationRequestSchema),
      responses: {
        ...streamableJsonResponses(imageGenerationResponseSchema),
        "413": {
          description:
            "Payload Too Large - Request payload exceeds size limits.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
      },
    },
  },
  "/images/models": {
    get: createOpenRouterEmptyListOperation(
      "listImageModels",
      "List image generation models",
      "OpenRouter-compatible image model discovery. Returns only explicitly priced image models configured for the managed native adapter.",
      ["Images"],
      imageModelListResponseSchema,
    ),
  },
  "/images/models/{author}/{slug}/endpoints": {
    get: {
      operationId: "listImageModelEndpoints",
      summary: "List endpoints for an image model",
      description:
        "OpenRouter-compatible image model endpoint discovery for explicitly configured managed image models.",
      tags: ["Images"],
      security: bearerSecurity,
      parameters: [
        pathParam("author", "Image model author."),
        pathParam("slug", "Image model slug."),
      ],
      responses: jsonResponses(imageModelEndpointsResponseSchema),
    },
  },
  "/videos": {
    post: {
      operationId: "createVideos",
      summary: "Submit a video generation request",
      description:
        "Submits a video generation request. The gateway validates the current OpenRouter request shape and returns a stable 501 until video adapters, job storage, pricing, and usage ledgers are certified.",
      tags: ["Video Generation"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(videoGenerationRequestSchema),
      responses: {
        ...jsonResponses(videoGenerationResponseSchema, 202),
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
      },
    },
  },
  "/videos/models": {
    get: createOpenRouterEmptyListOperation(
      "listVideosModels",
      "List video models",
      "OpenRouter-compatible video model discovery. Returns an empty list until certified video routes are configured.",
      ["Videos"],
      videoModelsListResponseSchema,
    ),
  },
  "/videos/{jobId}": {
    get: {
      operationId: "getVideos",
      summary: "Poll video generation status",
      description:
        "Returns job status and content URLs when completed. The gateway validates the path parameter and returns a stable 501 until video job storage is certified.",
      tags: ["Video Generation"],
      security: bearerSecurity,
      parameters: [pathParam("jobId", "Video generation job id.")],
      responses: {
        ...jsonResponses(videoGenerationResponseSchema),
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
      },
    },
  },
  "/videos/{jobId}/content": {
    get: {
      operationId: "listVideosContent",
      summary: "Download generated video content",
      description:
        "Streams generated video content. The gateway validates jobId and index before returning a stable 501 until video storage is certified.",
      tags: ["Video Generation"],
      security: bearerSecurity,
      parameters: [
        pathParam("jobId", "Video generation job id."),
        queryParam("index", "Zero-based content index.", {
          type: "integer",
          minimum: 0,
          nullable: true,
        }),
      ],
      responses: {
        ...binaryResponses("video/mp4", {
          type: "string",
          format: "binary",
        }),
        "501": {
          description:
            "Endpoint recognized but not yet certified by this gateway.",
          content: { "application/json": { schema: openAIErrorSchema } },
        },
      },
    },
  },
  "/guardrails": {
    get: {
      operationId: "listGuardrails",
      summary: "List guardrails",
      description:
        "OpenRouter-compatible guardrail discovery for management keys, backed by local policy storage.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [
        ...paginationParameters(),
        workspaceIdQueryParam(
          "Workspace id. Defaults to the default workspace.",
        ),
      ],
      responses: jsonResponses(guardrailListResponseSchema),
    },
    post: {
      operationId: "createGuardrail",
      summary: "Create a guardrail",
      description:
        "Create an OpenRouter-compatible guardrail policy. Request-time enforcement is rolled out separately from control-plane storage.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(guardrailWriteRequestSchema),
      responses: jsonResponses(guardrailResponseSchema, 201),
    },
  },
  "/guardrails/{id}": {
    delete: {
      operationId: "deleteGuardrail",
      summary: "Delete a guardrail",
      description: "Soft-delete an OpenRouter-compatible guardrail policy.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      responses: jsonResponses(guardrailDeleteResponseSchema),
    },
    get: {
      operationId: "getGuardrail",
      summary: "Get a guardrail",
      description: "Fetch one OpenRouter-compatible guardrail policy.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      responses: jsonResponses(guardrailResponseSchema),
    },
    patch: {
      operationId: "updateGuardrail",
      summary: "Update a guardrail",
      description: "Update an OpenRouter-compatible guardrail policy.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      requestBody: jsonRequestBody(guardrailUpdateRequestSchema),
      responses: jsonResponses(guardrailResponseSchema),
    },
  },
  "/guardrails/assignments/keys": {
    get: {
      operationId: "listKeyAssignments",
      summary: "List guardrail key assignments",
      description:
        "List OpenRouter-compatible guardrail key assignments for all guardrails owned by the management key account.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: paginationParameters(),
      responses: jsonResponses(guardrailKeyAssignmentListResponseSchema),
    },
  },
  "/guardrails/assignments/members": {
    get: {
      operationId: "listMemberAssignments",
      summary: "List guardrail member assignments",
      description:
        "List OpenRouter-compatible guardrail member assignments for all guardrails owned by the management key account.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: paginationParameters(),
      responses: jsonResponses(guardrailMemberAssignmentListResponseSchema),
    },
  },
  "/guardrails/{id}/assignments/keys": {
    get: {
      operationId: "listGuardrailKeyAssignments",
      summary: "List key assignments for a guardrail",
      description: "List API-key assignments for a specific guardrail.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [
        uuidPathParam("id", "Guardrail id."),
        ...paginationParameters(),
      ],
      responses: jsonResponses(guardrailKeyAssignmentListResponseSchema),
    },
    post: {
      operationId: "bulkAssignKeysToGuardrail",
      summary: "Assign keys to a guardrail",
      description:
        "Bulk assign API-key hashes to an OpenRouter-compatible guardrail.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      requestBody: jsonRequestBody(guardrailKeysRequestSchema),
      responses: jsonResponses(guardrailKeysAssignResponseSchema),
    },
  },
  "/guardrails/{id}/assignments/keys/remove": {
    post: {
      operationId: "bulkUnassignKeysFromGuardrail",
      summary: "Remove key assignments from a guardrail",
      description: "Bulk remove API-key hash assignments from a guardrail.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      requestBody: jsonRequestBody(guardrailKeysRequestSchema),
      responses: jsonResponses(guardrailKeysRemoveResponseSchema),
    },
  },
  "/guardrails/{id}/assignments/members": {
    get: {
      operationId: "listGuardrailMemberAssignments",
      summary: "List member assignments for a guardrail",
      description: "List member assignments for a specific guardrail.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [
        uuidPathParam("id", "Guardrail id."),
        ...paginationParameters(),
      ],
      responses: jsonResponses(guardrailMemberAssignmentListResponseSchema),
    },
    post: {
      operationId: "bulkAssignMembersToGuardrail",
      summary: "Assign members to a guardrail",
      description: "Bulk assign organization member user ids to a guardrail.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      requestBody: jsonRequestBody(guardrailMembersRequestSchema),
      responses: jsonResponses(guardrailMembersAssignResponseSchema),
    },
  },
  "/guardrails/{id}/assignments/members/remove": {
    post: {
      operationId: "bulkUnassignMembersFromGuardrail",
      summary: "Remove member assignments from a guardrail",
      description:
        "Bulk remove organization member assignments from a guardrail.",
      tags: ["Guardrails"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Guardrail id.")],
      requestBody: jsonRequestBody(guardrailMembersRequestSchema),
      responses: jsonResponses(guardrailMembersRemoveResponseSchema),
    },
  },
  "/workspaces": {
    get: {
      operationId: "listWorkspaces",
      summary: "List workspaces",
      description:
        "OpenRouter-compatible workspace discovery for management keys, with offset/limit pagination.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: paginationParameters(),
      responses: jsonResponses(workspaceListResponseSchema),
    },
    post: {
      operationId: "createWorkspace",
      summary: "Create a workspace",
      description:
        "Create an OpenRouter-compatible workspace for the authenticated management-key owner.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(workspaceWriteRequestSchema),
      responses: jsonResponses(workspaceResponseSchema, 201),
    },
  },
  "/workspaces/{id}/members": {
    get: {
      operationId: "listWorkspaceMembers",
      summary: "List workspace members",
      description:
        "List OpenRouter-compatible workspace members for the authenticated management-key account.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      responses: jsonResponses(workspaceMemberListResponseSchema),
    },
  },
  "/workspaces/{id}/members/add": {
    post: {
      operationId: "bulkAddWorkspaceMembers",
      summary: "Add workspace members",
      description:
        "Bulk add workspace members. Member ids are stored as external identity strings so future SSO directories can be mapped without local Better Auth rows.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      requestBody: jsonRequestBody(workspaceMembersRequestSchema),
      responses: jsonResponses(workspaceMembersAddResponseSchema),
    },
  },
  "/workspaces/{id}/members/remove": {
    post: {
      operationId: "bulkRemoveWorkspaceMembers",
      summary: "Remove workspace members",
      description:
        "Bulk remove workspace members. The workspace owner is preserved to avoid orphaning the management surface, and members with active workspace API keys must delete or disable those keys before removal.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      requestBody: jsonRequestBody(workspaceMembersRequestSchema),
      responses: jsonResponses(workspaceMembersRemoveResponseSchema),
    },
  },
  "/api/workspace-invitations/{token}": {
    post: {
      operationId: "respondToWorkspaceInvitation",
      summary: "Accept or decline a workspace invitation",
      description:
        "Dashboard-session endpoint. The signed-in email must exactly match the invited address. Invitations are single-use, expire after seven days, and return the same unavailable response after acceptance, rejection, expiry, revocation, or token mismatch.",
      tags: ["Workspaces"],
      security: [{ betterAuthSession: [] }],
      parameters: [pathParam("token", "Opaque workspace invitation token.")],
      requestBody: jsonRequestBody({
        type: "object",
        required: ["decision"],
        properties: {
          decision: { type: "string", enum: ["accept", "reject"] },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses({
        type: "object",
        required: ["status"],
        properties: {
          status: { type: "string", enum: ["accepted", "rejected"] },
        },
        additionalProperties: false,
      }),
    },
  },
  "/api/workspace-invitations": {
    get: {
      operationId: "listWorkspaceInvitations",
      summary: "List pending workspace invitations",
      tags: ["Workspaces"],
      security: [{ betterAuthSession: [] }],
      parameters: [
        queryParam("workspace_id", "Workspace id or slug.", { type: "string" }),
      ],
      responses: jsonResponses({
        type: "object",
        required: ["data", "total_count"],
        properties: {
          data: {
            type: "array",
            items: { type: "object", additionalProperties: true },
          },
          total_count: { type: "integer" },
        },
        additionalProperties: true,
      }),
    },
    post: {
      operationId: "createWorkspaceInvitation",
      summary: "Create or resend a workspace invitation",
      description:
        "Owner/admin session endpoint. Rotates the single-use token, sets a seven-day expiry, records an audit event atomically, and sends through the configured account-email provider.",
      tags: ["Workspaces"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody({
        type: "object",
        required: ["workspace_id", "email"],
        properties: {
          workspace_id: { type: "string" },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["admin", "member", "viewer"] },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses(
        {
          type: "object",
          required: ["status", "inviteId", "email", "role", "delivery"],
          properties: {
            status: { type: "string", const: "invite_pending" },
            inviteId: { type: "string" },
            email: { type: "string", format: "email" },
            role: { type: "string", enum: ["admin", "member", "viewer"] },
            delivery: { type: "string", enum: ["sent", "unavailable"] },
          },
          additionalProperties: false,
        },
        201,
      ),
    },
    delete: {
      operationId: "revokeWorkspaceInvitation",
      summary: "Revoke a pending workspace invitation",
      description:
        "Owner/admin session endpoint. Revocation and its audit event commit in one transaction.",
      tags: ["Workspaces"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody({
        type: "object",
        required: ["workspace_id", "invite_id"],
        properties: {
          workspace_id: { type: "string" },
          invite_id: { type: "string" },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses({
        type: "object",
        required: ["cancelled_count"],
        properties: { cancelled_count: { type: "integer" } },
        additionalProperties: false,
      }),
    },
  },
  "/workspaces/{id}/budgets": {
    get: {
      operationId: "listWorkspaceBudgets",
      summary: "List workspace budgets",
      description:
        "List OpenRouter-compatible workspace budgets. WheelRouter enforces daily, weekly, monthly, and lifetime limits before provider dispatch; resetting intervals use UTC calendar boundaries.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      responses: jsonResponses(workspaceBudgetListResponseSchema),
    },
  },
  "/workspaces/{id}/budgets/{interval}": {
    delete: {
      operationId: "deleteWorkspaceBudget",
      summary: "Delete a workspace budget",
      description:
        "Delete the workspace budget for the requested interval. Daily, weekly, monthly, and lifetime limits are enforced before provider dispatch; lifetime does not reset.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [
        pathParam("id", "Workspace id or slug."),
        pathParam("interval", "Budget interval.", {
          type: "string",
          enum: ["daily", "weekly", "monthly", "lifetime"],
        }),
      ],
      responses: jsonResponses({
        type: "object",
        required: ["deleted"],
        properties: { deleted: { type: "boolean", const: true } },
        additionalProperties: true,
      }),
    },
    put: {
      operationId: "upsertWorkspaceBudget",
      summary: "Create or update a workspace budget",
      description:
        "Create or update the workspace budget for the requested interval. Daily, weekly, monthly, and lifetime limits are enforced before provider dispatch; resetting intervals use UTC calendar boundaries.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [
        pathParam("id", "Workspace id or slug."),
        pathParam("interval", "Budget interval.", {
          type: "string",
          enum: ["daily", "weekly", "monthly", "lifetime"],
        }),
      ],
      requestBody: jsonRequestBody(workspaceBudgetUpsertRequestSchema),
      responses: jsonResponses(workspaceBudgetResponseSchema),
    },
  },
  "/byok": {
    get: {
      operationId: "listBYOKKeys",
      summary: "List BYOK provider credentials",
      description:
        "OpenRouter-compatible BYOK credential discovery. Requires a management key and returns masked encrypted-provider credentials only.",
      tags: ["BYOK"],
      security: bearerSecurity,
      parameters: [
        ...paginationParameters(),
        byokProviderQueryParam(),
        workspaceIdQueryParam("Optional workspace id."),
      ],
      responses: jsonResponses(byokListResponseSchema),
    },
    post: {
      operationId: "createBYOKKey",
      summary: "Create a BYOK provider credential",
      description:
        "Create an encrypted bring-your-own-key provider credential. The raw provider key is encrypted at rest and never returned in API responses.",
      tags: ["BYOK"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(byokCreateRequestSchema),
      responses: jsonResponses(byokCredentialResponseSchema, 201),
    },
  },
  "/byok/{id}": {
    delete: {
      operationId: "deleteBYOKKey",
      summary: "Delete a BYOK provider credential",
      description:
        "Delete a bring-your-own-key provider credential by id. Requires a management key.",
      tags: ["BYOK"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "BYOK credential id.")],
      responses: jsonResponses(byokDeleteResponseSchema),
    },
    get: {
      operationId: "getBYOKKey",
      summary: "Get a BYOK provider credential",
      description:
        "Get a masked bring-your-own-key provider credential by id. Requires a management key.",
      tags: ["BYOK"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "BYOK credential id.")],
      responses: jsonResponses(byokCredentialResponseSchema),
    },
    patch: {
      operationId: "updateBYOKKey",
      summary: "Update a BYOK provider credential",
      description:
        "Update a BYOK provider credential by id. Supports name changes, key rotation, disabled state, fallback state, and model/user allow-list policy fields.",
      tags: ["BYOK"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "BYOK credential id.")],
      requestBody: jsonRequestBody(byokUpdateRequestSchema),
      responses: jsonResponses(byokCredentialResponseSchema),
    },
  },
  "/credits/coinbase": {
    post: {
      deprecated: true,
      operationId: "createCoinbaseCharge",
      summary: "Deprecated Coinbase Commerce charge endpoint",
      description:
        "Deprecated. The Coinbase APIs used by this endpoint have been deprecated, so Coinbase Commerce charges have been removed. Use the web credits purchase flow instead.",
      tags: ["Credits"],
      security: [],
      responses: {
        "200": {
          description:
            "This endpoint is deprecated and will never return a 200 response.",
        },
        "410": {
          description:
            "Gone - Endpoint has been permanently removed or deprecated",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["error"],
                properties: {
                  error: {
                    type: "object",
                    required: ["code", "message"],
                    properties: {
                      code: { type: "integer", enum: [410] },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  "/generation/content": {
    get: {
      operationId: "listGenerationContent",
      summary: "Get stored prompt and completion content for a generation",
      description:
        "OpenRouter-compatible generation content retrieval. Requires a management key. Content is returned only when opt-in generation content retention is enabled and the requested generation belongs to the authenticated account.",
      tags: ["Generations"],
      security: bearerSecurity,
      parameters: [
        requiredQueryParam("id", "The generation ID.", {
          type: "string",
          minLength: 1,
        }),
      ],
      responses: jsonResponses(generationContentResponseSchema),
    },
  },
  "/messages": {
    post: {
      operationId: "createMessages",
      summary: "Create a message",
      description:
        "OpenRouter-compatible non-streaming Anthropic Messages API. The gateway translates supported Messages requests through the shared chat-completions runtime so auth, billing, BYOK, routing, and usage metadata stay consistent.",
      tags: ["Messages"],
      security: bearerSecurity,
      parameters: [experimentalMetadataHeaderParam()],
      requestBody: jsonRequestBody(messagesRequestSchema),
      responses: streamableJsonResponses(messagesResultSchema),
    },
  },
  "/model/{author}/{slug}": {
    get: {
      operationId: "getModel",
      summary: "Get a model by its slug",
      description:
        "OpenRouter-compatible single-model catalog lookup. Anonymous requests can discover the public gateway catalog; bearer-key requests additionally respect API-key model allow-lists.",
      tags: ["Models"],
      security: optionalBearerSecurity,
      parameters: [
        pathParam("author", "Model namespace or provider author."),
        pathParam("slug", "Model slug."),
      ],
      responses: jsonResponses(openRouterModelDetailResponseSchema),
    },
  },
  "/models/user": {
    get: {
      operationId: "listModelsUser",
      summary:
        "List models filtered by user provider preferences, privacy settings, and guardrails",
      description:
        "OpenRouter-compatible authenticated model discovery. This gateway currently applies API-key allow-lists plus catalog query filters; workspace preferences, privacy policies, and guardrails are future policy inputs.",
      tags: ["Models"],
      security: bearerSecurity,
      parameters: modelCatalogFilterParameters(),
      responses: jsonResponses(openRouterModelListResponseSchema),
    },
  },
  "/observability/destinations": {
    get: {
      operationId: "listObservabilityDestinations",
      summary: "List observability destinations",
      description:
        "OpenRouter-compatible observability destination discovery for management keys. Config secrets are encrypted at rest and masked in responses.",
      tags: ["Observability"],
      security: bearerSecurity,
      parameters: [
        ...paginationParameters(),
        workspaceIdQueryParam(
          "Optional workspace id. Defaults to the default workspace.",
        ),
      ],
      responses: jsonResponses(observabilityDestinationListResponseSchema),
    },
    post: {
      operationId: "createObservabilityDestination",
      summary: "Create an observability destination",
      description:
        "Create an OpenRouter-compatible observability destination. The gateway stores destination config encrypted and only returns masked secret-like values.",
      tags: ["Observability"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(observabilityDestinationRequestSchema),
      responses: jsonResponses(observabilityDestinationResponseSchema, 201),
    },
  },
  "/api/v1/provider-channels": {
    get: {
      operationId: "listProviderChannels",
      summary: "List provider channels",
      description:
        "List provider routing channels using a management bearer key. Credential references are never returned; key_configured only reports whether a reference exists.",
      tags: ["Operations"],
      security: bearerSecurity,
      responses: providerChannelResponses(providerChannelListResponseSchema),
    },
    post: {
      operationId: "createProviderChannel",
      summary: "Create a provider channel",
      description:
        "Create a provider routing channel using a management bearer key. key_reference is write-only and responses expose key_configured instead. OpenRouter is intentionally excluded because its current runtime remains user-BYOK-only.",
      tags: ["Operations"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(providerChannelCreateRequestSchema),
      responses: providerChannelResponses(providerChannelSchema, 201),
    },
  },
  "/api/fusion/runs": {
    get: {
      operationId: "listFusionRuns",
      summary: "List saved Fusion runs",
      description:
        "Session-cookie Dashboard endpoint that returns up to 30 private Fusion runs from the selected accessible workspace. Omit workspace_id to use the signed-in user's default workspace. Every response is private, no-store, and varies on Cookie. This is not a public OpenAI-compatible endpoint.",
      tags: ["Fusion"],
      security: [{ betterAuthSession: [] }],
      parameters: [fusionWorkspaceIdQueryParam()],
      responses: fusionRunResponses(fusionRunListResponseSchema, 200, {
        includeWorkspaceNotFound: true,
      }),
    },
    post: {
      operationId: "createFusionRun",
      summary: "Save a completed Fusion run",
      description:
        "Same-origin session-cookie Dashboard mutation. Persists one terminal Fusion result in the selected accessible workspace and retains at most 30 runs. Identity is session-derived; API keys, Authorization values, credential references, and provider secrets are not accepted. Every response is private, no-store, and varies on Cookie.",
      tags: ["Fusion"],
      security: [{ betterAuthSession: [] }],
      parameters: [fusionWorkspaceIdQueryParam()],
      requestBody: jsonRequestBody(fusionRunCreateRequestSchema),
      responses: fusionRunResponses(fusionRunResponseSchema, 201, {
        includeOriginError: true,
        includeWorkspaceNotFound: true,
      }),
    },
  },
  "/api/fusion/runs/{id}": {
    get: {
      operationId: "getFusionRun",
      summary: "Read one saved Fusion run",
      description:
        "Session-cookie Dashboard endpoint that returns one Fusion run only when it belongs to the signed-in user and selected accessible workspace. Missing and out-of-scope records use the same private not-found response.",
      tags: ["Fusion"],
      security: [{ betterAuthSession: [] }],
      parameters: [
        pathParam("id", "Fusion run id.", fusionRunIdSchema),
        fusionWorkspaceIdQueryParam(),
      ],
      responses: fusionRunResponses(fusionRunResponseSchema, 200, {
        includeNotFound: true,
        includeWorkspaceNotFound: true,
      }),
    },
    delete: {
      operationId: "deleteFusionRun",
      summary: "Delete one saved Fusion run",
      description:
        "Same-origin session-cookie Dashboard mutation that deletes one Fusion run only within the signed-in user's selected accessible workspace. Missing and out-of-scope records use the same private not-found response.",
      tags: ["Fusion"],
      security: [{ betterAuthSession: [] }],
      parameters: [
        pathParam("id", "Fusion run id.", fusionRunIdSchema),
        fusionWorkspaceIdQueryParam(),
      ],
      responses: fusionRunResponses(fusionRunDeleteResponseSchema, 200, {
        includeNotFound: true,
        includeOriginError: true,
        includeWorkspaceNotFound: true,
      }),
    },
  },
  "/api/v1/provider-channels/{id}": {
    patch: {
      operationId: "updateProviderChannel",
      summary: "Update a provider channel",
      description:
        "Update provider routing, capability, health-state, or credential-reference configuration using a management bearer key.",
      tags: ["Operations"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Provider channel id.")],
      requestBody: jsonRequestBody(providerChannelUpdateRequestSchema),
      responses: providerChannelResponses(providerChannelSchema, 200, true),
    },
  },
  "/observability/destinations/{id}": {
    delete: {
      operationId: "deleteObservabilityDestination",
      summary: "Delete an observability destination",
      description:
        "Soft-delete an OpenRouter-compatible observability destination.",
      tags: ["Observability"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Observability destination id.")],
      responses: jsonResponses({
        type: "object",
        required: ["deleted"],
        properties: { deleted: { type: "boolean", const: true } },
        additionalProperties: true,
      }),
    },
    get: {
      operationId: "getObservabilityDestination",
      summary: "Get an observability destination",
      description: "Fetch one OpenRouter-compatible observability destination.",
      tags: ["Observability"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Observability destination id.")],
      responses: jsonResponses(observabilityDestinationResponseSchema),
    },
    patch: {
      operationId: "updateObservabilityDestination",
      summary: "Update an observability destination",
      description:
        "Update observability destination metadata, filters, sampling, or encrypted config.",
      tags: ["Observability"],
      security: bearerSecurity,
      parameters: [uuidPathParam("id", "Observability destination id.")],
      requestBody: jsonRequestBody(observabilityDestinationUpdateRequestSchema),
      responses: jsonResponses(observabilityDestinationResponseSchema),
    },
  },
  "/observability/destination-audit-events": {
    get: {
      operationId: "listObservabilityDestinationAuditEvents",
      summary: "List observability destination audit events",
      description:
        "List paginated destination-management audit events for one workspace using a management bearer key. Optional destination_id and action filters may each be supplied at most once; duplicate values, empty values, unsupported actions, or otherwise invalid query parameters return 400. Responses expose only the action, actor user id, destination id, and occurrence time; destination URLs, configuration, headers, secrets, payloads, model or generation identifiers, and raw errors are never returned.",
      tags: ["Observability"],
      security: bearerSecurity,
      parameters: [
        requiredQueryParam(
          "workspace_id",
          "Workspace id whose destination audit events should be returned.",
          { type: "string", format: "uuid" },
        ),
        queryParam(
          "destination_id",
          "Optional non-empty destination id filter. Supply at most once; duplicate or empty values return 400.",
          { type: "string", minLength: 1 },
        ),
        queryParam(
          "action",
          "Optional audit action filter. Supply at most once; duplicate or unsupported values return 400.",
          {
            type: "string",
            enum: ["created", "enabled", "disabled", "deleted"],
          },
        ),
        queryParam("limit", "Maximum audit events to return.", {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 25,
        }),
        queryParam("offset", "Number of audit events to skip.", {
          type: "integer",
          minimum: 0,
          default: 0,
        }),
      ],
      responses: jsonResponses(
        observabilityDestinationAuditEventListResponseSchema,
      ),
    },
  },
  "/observability/destinations/{id}/deliveries": {
    get: {
      operationId: "listObservabilityDestinationDeliveries",
      summary: "List recent observability destination deliveries",
      description:
        "List the latest retained delivery outcomes for an owned observability destination using a management bearer key. Responses contain status, safe error classification, attempt count, and occurrence time only; request payloads, destination URLs, headers, secrets, model or generation identifiers, and raw errors are never returned.",
      tags: ["Observability"],
      security: bearerSecurity,
      parameters: [
        uuidPathParam("id", "Observability destination id."),
        queryParam("offset", "Number of delivery records to skip.", {
          type: "integer",
          minimum: 0,
        }),
        queryParam("limit", "Maximum delivery records to return.", {
          type: "integer",
          minimum: 1,
          maximum: 100,
        }),
        workspaceIdQueryParam(
          "Optional workspace id used to restrict the destination lookup.",
        ),
      ],
      responses: jsonResponses(observabilityDeliveryHistoryListResponseSchema),
    },
  },
  "/organization/members": {
    get: {
      operationId: "listOrganizationMembers",
      summary: "List organization members",
      description:
        "List OpenRouter-compatible organization members for the authenticated management-key account.",
      tags: ["Organization"],
      security: bearerSecurity,
      parameters: paginationParameters(),
      responses: jsonResponses(organizationMembersResponseSchema),
    },
  },
  "/presets": {
    get: {
      operationId: "listPresets",
      summary: "List presets",
      description:
        "Lists all presets for the authenticated user, ordered by most recently updated first.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: paginationParameters(),
      responses: jsonResponses(presetApiListResponseSchema),
    },
  },
  "/presets/{slug}": {
    get: {
      operationId: "getPreset",
      summary: "Get a preset",
      description:
        "Retrieves a preset by its slug with its currently designated version inline.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("slug", "URL-safe slug identifying the preset.")],
      responses: jsonResponses(presetApiGetResponseSchema),
    },
  },
  "/presets/{slug}/versions": {
    get: {
      operationId: "listPresetVersions",
      summary: "List versions of a preset",
      description:
        "Lists all versions of a preset, ordered by version number ascending.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [
        pathParam("slug", "URL-safe slug identifying the preset."),
        ...paginationParameters(),
      ],
      responses: jsonResponses(presetApiVersionListResponseSchema),
    },
  },
  "/presets/{slug}/versions/{version}": {
    get: {
      operationId: "getPresetVersion",
      summary: "Get a specific version of a preset",
      description:
        "Retrieves a specific version of a preset by its slug and version number.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [
        pathParam("slug", "URL-safe slug identifying the preset."),
        pathParam("version", "Version number of the preset."),
      ],
      responses: jsonResponses(presetApiVersionGetResponseSchema),
    },
  },
  "/presets/{slug}/chat/completions": {
    post: {
      operationId: "createPresetsChatCompletions",
      summary: "Create a preset from a chat-completions request body",
      description:
        "Creates a preset, or a new version of an existing preset, from a chat-completions request body. Only preset-compatible config fields plus the system prompt are persisted; user messages, stream, and prompt are ignored.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("slug", "Preset slug.")],
      requestBody: jsonRequestBody(chatCompletionRequestSchema),
      responses: jsonResponses(presetFromInferenceResponseSchema),
    },
  },
  "/presets/{slug}/messages": {
    post: {
      operationId: "createPresetsMessages",
      summary: "Create a preset from a messages request body",
      description:
        "Creates a preset, or a new version of an existing preset, from an Anthropic Messages request body. Only preset-compatible config fields plus reusable system or instruction text are persisted; user messages, stream, and prompt content are ignored.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("slug", "Preset slug.")],
      requestBody: jsonRequestBody(messagesRequestSchema),
      responses: jsonResponses(presetFromInferenceResponseSchema),
    },
  },
  "/presets/{slug}/responses": {
    post: {
      operationId: "createPresetsResponses",
      summary: "Create a preset from a responses request body",
      description:
        "Creates a preset, or a new version of an existing preset, from a Responses API request body. Only preset-compatible config fields plus reusable system or instruction text are persisted; per-request input, stream, and prompt content are ignored.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("slug", "Preset slug.")],
      requestBody: jsonRequestBody(responsesRequestSchema),
      responses: jsonResponses(presetFromInferenceResponseSchema),
    },
  },
  "/api/presets": {
    get: {
      operationId: "listPresetControlPlaneRecords",
      summary: "List presets or preset audit events",
      description:
        "Gateway control-plane extension for management keys and Dashboard sessions. Without audit=1 it returns a paginated preset list for the authenticated account. With audit=1 it returns paginated preset audit events, optionally filtered by id.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [
        queryParam(
          "audit",
          "Set to 1 to return preset audit events instead of presets.",
          {
            type: "string",
            enum: ["1"],
          },
        ),
        queryParam("id", "Optional preset id when audit=1.", {
          type: "string",
        }),
        queryParam(
          "action",
          "Optional preset audit action filter when audit=1.",
          {
            type: "string",
            maxLength: 80,
          },
        ),
        queryParam(
          "status",
          "Optional preset lifecycle filter for preset lists.",
          {
            type: "string",
            enum: ["active", "disabled", "archived"],
          },
        ),
        queryParam(
          "q",
          "Optional case-insensitive preset name or slug search.",
          {
            type: "string",
            maxLength: 100,
          },
        ),
        queryParam(
          "limit",
          "Preset list page size. Defaults to 50 and caps at 100.",
          {
            type: "integer",
            minimum: 1,
            maximum: 100,
          },
        ),
        queryParam("offset", "Preset list offset for pagination.", {
          type: "integer",
          minimum: 0,
        }),
      ],
      responses: controlPlaneJsonResponses({
        oneOf: [presetListResponseSchema, presetAuditResponseSchema],
      }),
    },
    patch: {
      operationId: "updatePresetControlPlaneRecord",
      summary: "Update preset lifecycle or designated version",
      description:
        "Gateway control-plane extension for management keys and Dashboard sessions. Set exactly one of status or designatedVersionId. Management-key calls are recorded with actorApiKeyId in the preset audit trail.",
      tags: ["Presets"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(presetControlPlanePatchRequestSchema),
      responses: controlPlaneJsonResponses(presetDashboardRowSchema),
    },
    delete: {
      operationId: "archivePresetControlPlaneRecords",
      summary: "Bulk archive presets",
      description:
        "Gateway control-plane extension for management keys and Dashboard sessions. Archives up to 100 presets without physically deleting versions or audit history, reports archived_ids plus not_found_ids instead of failing the whole batch, then writes bulk.archive audit events for matched presets.",
      tags: ["Presets"],
      security: bearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        required: ["ids"],
        properties: {
          ids: {
            type: "array",
            minItems: 1,
            maxItems: 100,
            items: { type: "string" },
          },
        },
        additionalProperties: false,
      }),
      responses: controlPlaneJsonResponses(presetBulkArchiveResponseSchema),
    },
  },
  "/api/presets/{id}": {
    delete: {
      operationId: "archivePresetControlPlaneRecordById",
      summary: "Archive one preset",
      description:
        "Gateway control-plane extension for management keys and Dashboard sessions. Archives one preset by id, preserves versions and audit history, writes a bulk.archive audit event for the matched preset, and returns preset_not_found when the resource id is not owned or found.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Preset id.")],
      responses: controlPlaneJsonResponses(presetBulkArchiveResponseSchema),
    },
    get: {
      operationId: "getPresetControlPlaneRecord",
      summary: "Get preset detail",
      description:
        "Gateway control-plane extension for management keys and Dashboard sessions. Returns one preset with reusable config, versions, current designated version, and recent audit events.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Preset id.")],
      responses: controlPlaneJsonResponses(presetDetailResponseSchema),
    },
    patch: {
      operationId: "updatePresetControlPlaneRecordById",
      summary: "Update one preset",
      description:
        "Gateway control-plane extension for management keys and Dashboard sessions. Updates one preset lifecycle state or rolls back the designated preset version by id; status updates return preset_not_found for missing resources, while designatedVersionId updates return preset_version_not_found.",
      tags: ["Presets"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Preset id.")],
      requestBody: jsonRequestBody(presetPathPatchRequestSchema),
      responses: controlPlaneJsonResponses(presetDashboardRowSchema),
    },
  },
  "/workspaces/{id}": {
    delete: {
      operationId: "deleteWorkspace",
      summary: "Delete a workspace",
      description:
        "Delete an OpenRouter-compatible workspace by id or slug. The default workspace cannot be deleted. Workspaces with API keys cannot be deleted; delete the keys first.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      responses: jsonResponses({
        type: "object",
        required: ["deleted"],
        properties: { deleted: { type: "boolean", const: true } },
        additionalProperties: true,
      }),
    },
    get: {
      operationId: "getWorkspace",
      summary: "Get a workspace",
      description: "Get one OpenRouter-compatible workspace by id or slug.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      responses: jsonResponses(workspaceResponseSchema),
    },
    patch: {
      operationId: "updateWorkspace",
      summary: "Update a workspace",
      description:
        "Update OpenRouter-compatible workspace metadata and defaults.",
      tags: ["Workspaces"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Workspace id or slug.")],
      requestBody: jsonRequestBody(workspaceUpdateRequestSchema),
      responses: jsonResponses(workspaceResponseSchema),
    },
  },
  "/api/v1/completions": {
    post: {
      operationId: "createTextCompletion",
      summary: "Create a legacy text completion",
      description:
        "OpenAI-compatible legacy completions endpoint backed by the shared chat routing and billing pipeline. Set stream=true for text_completion Server-Sent Events terminated by [DONE].",
      tags: ["Compatibility"],
      security: bearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        required: ["model", "prompt"],
        properties: {
          model: { type: "string", examples: ["openai/gpt-4.1-mini"] },
          prompt: {
            oneOf: [
              { type: "string" },
              { type: "array", items: { type: "string" } },
            ],
          },
          max_tokens: { type: "integer", minimum: 1 },
          stream: { type: "boolean", default: false },
        },
        additionalProperties: true,
      }),
      responses: streamableJsonResponses(textCompletionResponseSchema),
    },
  },
  "/api/v1/models": {
    get: {
      operationId: "listModels",
      summary: "List available models",
      tags: ["Models"],
      security: optionalBearerSecurity,
      parameters: [
        ...modelCatalogFilterParameters(),
        queryParam(
          "use_rss",
          "Return the model catalog as RSS instead of JSON.",
        ),
        queryParam(
          "use_rss_chat_links",
          "Use /chat model links in RSS item URLs.",
        ),
      ],
      responses: jsonResponses(openRouterModelListResponseSchema),
    },
  },
  "/api/v1/providers": {
    get: {
      operationId: "listGatewayProviders",
      summary: "List available providers",
      description:
        "OpenRouter-compatible provider discovery with policy links, data-use flags, regions, model counts, and capability hints.",
      tags: ["Models"],
      security: optionalBearerSecurity,
      responses: jsonResponses({
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "array",
            items: {
              type: "object",
              required: ["name", "privacy_policy_url", "slug"],
              properties: {
                slug: { type: "string" },
                name: { type: "string" },
                datacenters: {
                  type: "array",
                  description:
                    "ISO 3166-1 Alpha-2 country codes for provider datacenter locations.",
                  items: { type: "string" },
                },
                headquarters: {
                  type: "string",
                  description:
                    "ISO 3166-1 Alpha-2 country code for provider headquarters.",
                },
                privacy_policy_url: { type: ["string", "null"] },
                terms_of_service_url: { type: ["string", "null"] },
                status_page_url: { type: ["string", "null"] },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      }),
    },
  },
  "/api/v1/models/count": {
    get: {
      operationId: "countModels",
      summary: "Count available models",
      tags: ["Models"],
      security: optionalBearerSecurity,
      parameters: modelCatalogFilterParameters(),
      responses: jsonResponses({
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "object",
            required: ["count"],
            properties: {
              count: { type: "integer" },
            },
          },
        },
        additionalProperties: true,
      }),
    },
  },
  "/api/v1/models/{author}/{slug}/endpoints": {
    get: {
      operationId: "listModelEndpoints",
      summary: "List provider endpoints for one model",
      tags: ["Models"],
      security: optionalBearerSecurity,
      parameters: [
        pathParam("author", "Model namespace or provider author."),
        pathParam("slug", "Model slug."),
        queryParam("provider", "Optional provider filter."),
        queryParam(
          "status",
          "Filter endpoints by available/unavailable status.",
          {
            type: ["string", "integer"],
            enum: ["available", "unavailable", 0, -1],
          },
        ),
        queryParam("zdr", "Filter endpoints by Zero Data Retention support.", {
          type: "boolean",
        }),
        queryParam("byok", "Filter endpoints by BYOK support.", {
          type: "boolean",
        }),
        queryParam(
          "shared_credits",
          "Filter endpoints by shared-credit support.",
          { type: "boolean" },
        ),
        queryParam(
          "data_policy",
          "Filter endpoints by standard, configurable, or zero-data-retention policy.",
          {
            type: "string",
            enum: ["standard", "configurable", "zero-data-retention"],
          },
        ),
      ],
      responses: jsonResponses(openRouterModelEndpointsResponseSchema),
    },
  },
  "/api/v1/endpoints/zdr": {
    get: {
      operationId: "listZdrEndpoints",
      summary: "Preview Zero Data Retention endpoints",
      description:
        "OpenRouter-compatible privacy preflight. Returns endpoints currently available under a Zero Data Retention policy and counts endpoints excluded by that policy.",
      tags: ["Endpoints"],
      security: bearerSecurity,
      responses: jsonResponses({
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "array",
            items: {
              type: "object",
              // Official ZDR discovery documents the routing-critical endpoint
              // fields as required so client filters can be generated safely.
              required: [
                "context_length",
                "latency_last_30m",
                "max_completion_tokens",
                "max_prompt_tokens",
                "model_id",
                "model_name",
                "name",
                "pricing",
                "provider_name",
                "quantization",
                "supported_parameters",
                "supports_implicit_caching",
                "tag",
                "throughput_last_30m",
                "uptime_last_1d",
                "uptime_last_30m",
                "uptime_last_5m",
              ],
              properties: {
                context_length: { type: "integer" },
                latency_last_30m: openRouterPercentileStatsSchema(),
                max_completion_tokens: { type: ["integer", "null"] },
                max_prompt_tokens: { type: ["integer", "null"] },
                model_id: { type: "string" },
                model_name: { type: "string" },
                name: { type: "string" },
                pricing: openRouterPricingSchema(),
                provider_name: { type: "string" },
                quantization: {
                  type: ["string", "null"],
                  enum: [
                    "int4",
                    "int8",
                    "fp4",
                    "fp6",
                    "fp8",
                    "fp16",
                    "bf16",
                    "fp32",
                    "unknown",
                    null,
                  ],
                },
                status: { type: "integer", enum: [0, -1, -2, -3, -5, -10] },
                supported_parameters: {
                  type: "array",
                  items: { type: "string" },
                },
                supports_implicit_caching: { type: "boolean" },
                sample_count: {
                  type: "integer",
                  minimum: 0,
                  description:
                    "Gateway extension: observed provider requests in the telemetry window.",
                },
                tag: { type: "string" },
                telemetry_status: {
                  type: "string",
                  enum: ["observed", "sample_insufficient"],
                },
                throughput_last_30m: openRouterPercentileStatsSchema(),
                uptime_last_1d: { type: ["number", "null"] },
                uptime_last_30m: { type: ["number", "null"] },
                uptime_last_5m: { type: ["number", "null"] },
                id: { type: "string" },
                provider_id: { type: "string" },
                upstream_model: { type: "string" },
                data_policy: {
                  type: "string",
                  enum: ["standard", "configurable", "zero-data-retention"],
                },
                regions: { type: "array", items: { type: "string" } },
                byok: { type: "boolean" },
                shared_credits: { type: "boolean" },
                zero_data_retention: { type: "boolean" },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      }),
    },
  },
  "/api/v1/key": {
    get: {
      operationId: "getCurrentGatewayKey",
      summary: "Inspect the current API key",
      tags: ["Keys"],
      security: bearerSecurity,
      responses: jsonResponses(currentKeyResponseSchema),
    },
  },
  "/api/keys": {
    get: {
      operationId: "getDashboardApiKeysReadiness",
      summary: "Read Dashboard API key create readiness",
      description:
        "Dashboard-session helper that returns safe API key metadata for one validated workspace, default workspace readiness, and support-diagnostic entrypoints for create-key troubleshooting.",
      tags: ["Dashboard"],
      security: [{ betterAuthSession: [] }],
      parameters: [
        {
          name: "workspace_id",
          in: "query",
          required: false,
          schema: { type: "string", minLength: 1, maxLength: 120 },
          description:
            "Accessible workspace id or slug. Omission selects the current user's default workspace.",
        },
      ],
      responses: dashboardApiKeyResponses(dashboardApiKeysReadinessSchema),
    },
    post: {
      operationId: "createDashboardApiKey",
      summary: "Create a Dashboard API key",
      description:
        "Creates a Dashboard API key for the current session. Missing or null workspace id uses the user's default workspace; empty or inaccessible workspace ids fail closed.",
      tags: ["Dashboard"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(dashboardApiKeyWriteRequestSchema),
      responses: dashboardApiKeyResponses(dashboardApiKeyWriteResponseSchema),
    },
    patch: {
      operationId: "updateDashboardApiKey",
      summary: "Update Dashboard API key controls",
      description:
        "Updates Dashboard API key controls within the exact validated workspace scope; keys cannot be moved across workspaces.",
      tags: ["Dashboard"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody({
        ...dashboardApiKeyWriteRequestSchema,
        required: ["id", "workspaceId"],
      }),
      responses: dashboardApiKeyResponses(dashboardApiKeyWriteResponseSchema),
    },
    delete: {
      operationId: "deleteDashboardApiKey",
      summary: "Revoke a Dashboard API key",
      description:
        "Revokes one Dashboard API key within the exact validated workspace scope. Revocation and its audit event commit atomically.",
      tags: ["Dashboard"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody({
        type: "object",
        required: ["id", "workspaceId"],
        properties: {
          id: { type: "string" },
          workspaceId: { type: "string", minLength: 1, maxLength: 120 },
        },
        additionalProperties: false,
      }),
      responses: dashboardApiKeyResponses({
        type: "object",
        required: ["id", "revoked"],
        properties: {
          id: { type: "string" },
          revoked: { type: "boolean" },
        },
        additionalProperties: true,
      }),
    },
  },
  "/api/chat/support-evidence": {
    post: {
      operationId: "recordChatSupportEvidence",
      summary: "Record redacted Chat support evidence",
      description:
        "Persists a signed-in user's Chat first-success or failure recovery receipt into the support action log without storing prompts, response content, API keys, or Authorization headers. first_success requires response_id and is verified against a successful completion owned by the current user before the receipt is recorded.",
      tags: ["Chat", "Support"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(chatSupportEvidenceRequestSchema),
      responses: jsonResponses(chatSupportEvidenceReceiptSchema),
    },
  },
  "/api/chat/rooms": {
    get: {
      operationId: "listChatRooms",
      summary: "List signed-in Chat rooms",
      description:
        "Private session-cookie API that returns only the signed-in user's server-synced Chat rooms so they can return to conversations across devices. This is not a public OpenAI-compatible endpoint. Room message payloads are stored for continuity, but API keys and Authorization headers are never stored. Every response is private, no-store, and varies on Cookie.",
      tags: ["Chat"],
      security: [{ betterAuthSession: [] }],
      responses: chatRoomResponses(chatRoomListResponseSchema),
    },
    post: {
      operationId: "syncChatRooms",
      summary: "Sync signed-in Chat rooms",
      description:
        "Private session-cookie API that upserts browser Chat rooms into the signed-in user's account storage after a conversation is created or updated. This is not a public OpenAI-compatible endpoint. The sync policy explicitly states that message payloads are stored while API keys and Authorization headers are not persisted. Every response is private, no-store, and varies on Cookie.",
      tags: ["Chat"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(chatRoomSyncRequestSchema),
      responses: chatRoomResponses(chatRoomSyncResponseSchema),
    },
    delete: {
      operationId: "deleteChatRoom",
      summary: "Delete a signed-in Chat room",
      description:
        "Private session-cookie API that deletes one or every server-synced Chat room in the signed-in user's selected scope. This is not a public OpenAI-compatible endpoint. Deletion scrubs the stored title, model selection, and message payloads while retaining only user- and Workspace-scoped tombstones so a stale client cannot restore deleted rooms. Local browser copies can still be cleared by the Chat client. Every response is private, no-store, and varies on Cookie.",
      tags: ["Chat"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(chatRoomDeleteRequestSchema),
      responses: chatRoomResponses(chatRoomDeleteResponseSchema),
    },
  },
  "/api/chat/rooms/export": {
    get: {
      operationId: "exportChatHistory",
      summary: "Export saved Chat history for the signed-in account",
      description:
        "Private session-cookie API that downloads the signed-in user's active saved Chat rooms across their personal scope and every accessible Workspace. Deleted rooms, API keys, and Authorization headers are excluded. Every response is private, no-store, and varies on Cookie.",
      tags: ["Chat"],
      security: [{ betterAuthSession: [] }],
      responses: chatRoomResponses(chatHistoryExportSchema),
    },
  },
  "/api/onboarding/readiness": {
    get: {
      operationId: "getPersonalOnboardingReadiness",
      summary: "Read personal user onboarding readiness",
      description:
        "Dashboard-session helper that reports the first-success path for a normal user: default workspace, credits, API key, provider runtime configuration, recommended model, and the `/v1/chat/completions` smoke request.",
      tags: ["Dashboard"],
      security: [{ betterAuthSession: [] }],
      responses: jsonResponses({
        type: "object",
        required: [
          "object",
          "status",
          "steps",
          "provider_runtime",
          "recommended_model",
          "recommended_models",
          "recommended_model_key_creation",
          "multi_model_readiness",
          "multi_model_smoke_matrix",
          "multi_model_quickstart",
          "first_success_smoke",
          "next_best_action",
          "api_key_acquisition",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["personal_user_onboarding_readiness"],
          },
          status: { type: "string", enum: ["ready", "blocked"] },
          steps: {
            type: "array",
            items: {
              type: "object",
              required: [
                "action_href",
                "blocker_code",
                "description",
                "key",
                "ready",
                "ui_action",
              ],
              properties: {
                action_href: { type: "string" },
                blocker_code: { type: ["string", "null"] },
                description: { type: "string" },
                key: { type: "string" },
                ready: { type: "boolean" },
                ui_action: {
                  type: "object",
                  required: ["kind", "target_id"],
                  description:
                    "UI behavior the Dashboard should execute for this readiness step. api_key_missing uses focus_create_key_form so the first-run CTA scrolls to and focuses the real create-key form.",
                  properties: {
                    kind: {
                      type: "string",
                      enum: ["navigate", "focus_create_key_form"],
                    },
                    target_id: { type: ["string", "null"] },
                  },
                  additionalProperties: false,
                },
              },
              additionalProperties: true,
            },
          },
          api_key_acquisition: {
            type: "object",
            description:
              "Dashboard-visible guide that explains how a normal personal user gets a WheelRouter platform key after signup, copies the one-time sk-agw secret, and opens Chat with that gateway key.",
            required: [
              "active_key_count",
              "create_href",
              "next_step",
              "object",
              "primary_action",
              "required_dashboard_selectors",
              "status",
              "steps",
              "support_copy_object",
            ],
            properties: {
              active_key_count: { type: "integer" },
              create_href: {
                type: "string",
                enum: ["/dashboard#api-key-create"],
              },
              next_step: {
                type: "string",
                enum: [
                  "create_platform_key",
                  "copy_one_time_secret",
                  "open_chat_with_gateway_key",
                ],
              },
              object: {
                type: "string",
                enum: ["personal_onboarding_api_key_acquisition_guide"],
              },
              primary_action: {
                type: "object",
                required: ["href", "kind", "target_id"],
                properties: {
                  href: {
                    type: "string",
                    enum: ["/dashboard#api-key-create", "/chat"],
                  },
                  kind: {
                    type: "string",
                    enum: ["focus_create_key_form", "open_chat"],
                  },
                  target_id: {
                    type: ["string", "null"],
                    enum: ["api-key-create", null],
                  },
                },
                additionalProperties: false,
              },
              required_dashboard_selectors: {
                type: "array",
                items: {
                  type: "string",
                  enum: [
                    "[data-dashboard-api-key-acquisition-guide]",
                    "[data-dashboard-api-key-acquisition-primary-action]",
                    '[data-dashboard-api-key-create-target="true"]',
                    "[data-dashboard-api-key-copy-secret]",
                    "[data-dashboard-api-key-open-chat-with-key]",
                  ],
                },
              },
              status: {
                type: "string",
                enum: ["key_missing", "key_ready"],
              },
              steps: {
                type: "array",
                items: {
                  type: "object",
                  required: ["key", "ready", "selector"],
                  properties: {
                    key: {
                      type: "string",
                      enum: [
                        "create_platform_key",
                        "copy_one_time_secret",
                        "open_chat_with_gateway_key",
                      ],
                    },
                    ready: { type: "boolean" },
                    selector: {
                      type: "string",
                      enum: [
                        '[data-dashboard-api-key-create-target="true"]',
                        "[data-dashboard-api-key-copy-secret]",
                        "[data-dashboard-api-key-open-chat-with-key]",
                      ],
                    },
                  },
                  additionalProperties: false,
                },
              },
              support_copy_object: {
                type: "string",
                enum: ["personal_onboarding_api_key_acquisition_guide"],
              },
            },
            additionalProperties: false,
          },
          provider_runtime: {
            type: "object",
            required: [
              "configured_providers",
              "missing_providers",
              "recommended_provider",
              "total_configured",
              "total_supported",
            ],
            properties: {
              configured_providers: {
                type: "array",
                items: { type: "string" },
              },
              missing_providers: { type: "array", items: { type: "string" } },
              recommended_provider: { type: ["string", "null"] },
              total_configured: { type: "integer" },
              total_supported: { type: "integer" },
            },
            additionalProperties: true,
          },
          recommended_model: {
            anyOf: [
              {
                type: "object",
                required: ["id", "name", "provider"],
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  provider: { type: "string" },
                },
                additionalProperties: true,
              },
              { type: "null" },
            ],
          },
          recommended_models: {
            type: "array",
            description:
              "Ordered model choices a personal user can try in Playground after signup. The first item remains mirrored in recommended_model for backward compatibility.",
            items: {
              type: "object",
              required: [
                "context_window",
                "id",
                "name",
                "playground_href",
                "provider",
                "reason",
              ],
              properties: {
                context_window: { type: "integer" },
                id: { type: "string" },
                name: { type: "string" },
                playground_href: { type: "string" },
                provider: { type: "string" },
                reason: {
                  type: "string",
                  enum: ["fast_text", "low_cost", "large_context"],
                },
              },
              additionalProperties: false,
            },
          },
          recommended_model_key_creation: {
            type: "object",
            description:
              "Dashboard contract for turning a recommended model into a scoped API key and then handing that key to Playground for the first request.",
            required: [
              "confirmation_panel",
              "create_form_preflight",
              "create_key_href",
              "field_mapping",
              "object",
              "post_create_handoff",
              "required_dashboard_selectors",
              "ui_selector",
            ],
            properties: {
              confirmation_panel: {
                type: "object",
                description:
                  "Dashboard confirmation panel that previews the selected API key model scope before creation.",
                required: [
                  "empty_allowed_models_behavior",
                  "fields",
                  "object",
                  "ui_selector",
                ],
                properties: {
                  empty_allowed_models_behavior: {
                    type: "string",
                    enum: ["all_models_allowed"],
                  },
                  fields: {
                    type: "array",
                    items: {
                      type: "string",
                      enum: [
                        "allowed_models",
                        "model_name",
                        "provider",
                        "next_step",
                      ],
                    },
                  },
                  object: {
                    type: "string",
                    enum: ["personal_onboarding_create_key_confirmation_panel"],
                  },
                  ui_selector: {
                    type: "string",
                    enum: ["[data-dashboard-api-key-create-confirmation]"],
                  },
                },
                additionalProperties: false,
              },
              create_form_preflight: {
                type: "object",
                description:
                  "Dashboard preflight checklist that explains the API key name, model scope, limits, expiration, and workspace before creation.",
                required: ["checks", "object", "ui_selector"],
                properties: {
                  checks: {
                    type: "array",
                    items: {
                      type: "string",
                      enum: [
                        "name_present",
                        "model_scope_reviewed",
                        "limits_reviewed",
                        "expiration_reviewed",
                        "workspace_selected",
                      ],
                    },
                  },
                  object: {
                    type: "string",
                    enum: ["personal_onboarding_create_key_preflight"],
                  },
                  ui_selector: {
                    type: "string",
                    enum: ["[data-dashboard-api-key-create-preflight]"],
                  },
                },
                additionalProperties: false,
              },
              create_key_href: {
                type: "string",
                enum: ["/dashboard#api-key-create"],
              },
              field_mapping: {
                type: "object",
                required: [
                  "allowed_models_field",
                  "model_source",
                  "playground_model_target",
                ],
                properties: {
                  allowed_models_field: {
                    type: "string",
                    enum: ["allowed_models"],
                  },
                  model_source: {
                    type: "string",
                    enum: ["recommended_models[].id"],
                  },
                  playground_model_target: {
                    type: "string",
                    enum: ["router_model"],
                  },
                },
                additionalProperties: false,
              },
              object: {
                type: "string",
                enum: ["personal_onboarding_recommended_model_key_creation"],
              },
              post_create_handoff: {
                type: "object",
                required: [
                  "authentication",
                  "expected_button_selector",
                  "target_href_template",
                ],
                properties: {
                  authentication: {
                    type: "string",
                    enum: ["server_session"],
                  },
                  expected_button_selector: {
                    type: "string",
                    enum: [
                      "[data-dashboard-api-key-first-chat-open-playground-with-key]",
                    ],
                  },
                  target_href_template: {
                    type: "string",
                    enum: ["/playground?model={model_id}"],
                  },
                },
                additionalProperties: false,
              },
              required_dashboard_selectors: {
                type: "array",
                minItems: 5,
                items: { type: "string" },
              },
              ui_selector: {
                type: "string",
                enum: [
                  '[data-personal-onboarding-recommended-model-key-creation="ready"]',
                ],
              },
            },
            additionalProperties: false,
          },
          multi_model_readiness: {
            type: "object",
            description:
              "Server-owned Dashboard contract for summarizing a personal user's progress from no model verified to two model requests with usage and billing evidence. Dashboard may overlay local Playground evidence onto this contract.",
            required: [
              "current_state_source",
              "dashboard_selector",
              "evidence_policy",
              "latest_evidence_source",
              "next_actions",
              "object",
              "status",
              "support_handoff",
              "target_verified_models",
              "verified_models",
            ],
            properties: {
              current_state_source: {
                type: "string",
                enum: ["server_contract_with_dashboard_evidence_overlay"],
              },
              dashboard_selector: {
                type: "string",
                enum: ["[data-dashboard-multi-model-readiness]"],
              },
              evidence_policy: {
                type: "object",
                required: [
                  "billing_ledger_required_for_complete",
                  "second_model_requires_source_flag",
                  "usage_required_for_verified_model",
                ],
                properties: {
                  billing_ledger_required_for_complete: {
                    type: "boolean",
                    enum: [true],
                  },
                  second_model_requires_source_flag: {
                    type: "string",
                    enum: ["evidence.source.second_model_handoff"],
                  },
                  usage_required_for_verified_model: {
                    type: "boolean",
                    enum: [true],
                  },
                },
                additionalProperties: false,
              },
              latest_evidence_source: {
                type: "string",
                enum: [
                  "none",
                  "first_model",
                  "scope_repair_retry",
                  "second_model_handoff",
                ],
              },
              next_actions: {
                type: "array",
                minItems: 2,
                items: {
                  type: "object",
                  required: ["href", "key", "label"],
                  properties: {
                    href: {
                      type: "string",
                      enum: [
                        "/playground",
                        "/billing",
                        "/activity",
                        "/dashboard#api-key-create",
                      ],
                    },
                    key: {
                      type: "string",
                      enum: [
                        "create_api_key",
                        "run_first_model",
                        "try_second_model",
                        "review_usage",
                        "review_billing_ledger",
                      ],
                    },
                    label: { type: "string" },
                  },
                  additionalProperties: false,
                },
              },
              object: {
                type: "string",
                enum: ["personal_onboarding_multi_model_readiness"],
              },
              status: {
                type: "string",
                enum: [
                  "no_model_verified",
                  "single_model_pending_usage",
                  "single_model_billing_pending",
                  "single_model_verified",
                  "second_model_pending_usage",
                  "second_model_billing_pending",
                  "multi_model_verified",
                ],
              },
              support_handoff: {
                type: "object",
                description:
                  "Redacted support handoff contract for copying the current multi-model readiness state from Dashboard without API keys or prompts.",
                required: [
                  "copy_object",
                  "next_operator_step",
                  "object",
                  "redaction",
                  "required_fields",
                  "status_lanes",
                  "support_queue",
                  "ui_selector",
                ],
                properties: {
                  copy_object: {
                    type: "string",
                    enum: [
                      "personal_onboarding_multi_model_readiness_support_handoff",
                    ],
                  },
                  next_operator_step: { type: "string" },
                  object: {
                    type: "string",
                    enum: [
                      "personal_onboarding_multi_model_readiness_support_handoff_contract",
                    ],
                  },
                  redaction: {
                    type: "object",
                    required: ["api_key_included", "prompt_included"],
                    properties: {
                      api_key_included: { type: "boolean", enum: [false] },
                      prompt_included: { type: "boolean", enum: [false] },
                    },
                    additionalProperties: false,
                  },
                  required_fields: {
                    type: "array",
                    minItems: 7,
                    items: {
                      type: "string",
                      enum: [
                        "status",
                        "verified_models",
                        "target_verified_models",
                        "latest_evidence_source",
                        "evidence_policy",
                        "next_actions",
                        "dashboard_selector",
                      ],
                    },
                  },
                  status_lanes: {
                    type: "array",
                    minItems: 7,
                    items: {
                      type: "string",
                      enum: [
                        "no_model_verified",
                        "single_model_pending_usage",
                        "single_model_billing_pending",
                        "single_model_verified",
                        "second_model_pending_usage",
                        "second_model_billing_pending",
                        "multi_model_verified",
                      ],
                    },
                  },
                  support_queue: {
                    type: "string",
                    enum: ["personal_onboarding_multi_model_readiness"],
                  },
                  ui_selector: {
                    type: "string",
                    enum: [
                      "[data-dashboard-multi-model-readiness-copy-support-handoff]",
                    ],
                  },
                },
                additionalProperties: false,
              },
              target_verified_models: {
                type: "integer",
                enum: [2],
              },
              verified_models: {
                type: "integer",
                minimum: 0,
                maximum: 2,
              },
            },
            additionalProperties: false,
          },
          multi_model_smoke_matrix: {
            type: "object",
            description:
              "Executable per-model first-request matrix for proving that a personal user can create scoped keys and try multiple recommended models.",
            required: [
              "expected_object",
              "key_scope_requirement",
              "object",
              "requests",
              "route_endpoint",
              "ui_selector",
            ],
            properties: {
              expected_object: {
                type: "string",
                enum: ["chat.completion"],
              },
              key_scope_requirement: {
                type: "object",
                required: ["allowed_models_field", "mode"],
                properties: {
                  allowed_models_field: {
                    type: "string",
                    enum: ["allowed_models"],
                  },
                  mode: {
                    type: "string",
                    enum: ["model_must_be_allowlisted"],
                  },
                },
                additionalProperties: false,
              },
              object: {
                type: "string",
                enum: ["personal_onboarding_multi_model_smoke_matrix"],
              },
              requests: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "curl_command",
                    "key_scope",
                    "model_id",
                    "name",
                    "playground_href",
                    "provider",
                    "reason",
                    "request_body",
                  ],
                  properties: {
                    curl_command: { type: "string" },
                    key_scope: {
                      type: "object",
                      required: ["allowed_models_value"],
                      properties: {
                        allowed_models_value: { type: "string" },
                      },
                      additionalProperties: false,
                    },
                    model_id: { type: "string" },
                    name: { type: "string" },
                    playground_href: { type: "string" },
                    provider: { type: "string" },
                    reason: {
                      type: "string",
                      enum: ["fast_text", "low_cost", "large_context"],
                    },
                    request_body: {
                      type: "object",
                      required: ["max_tokens", "messages", "model"],
                      properties: {
                        max_tokens: { type: "integer" },
                        messages: { type: "array", items: { type: "object" } },
                        model: { type: "string" },
                      },
                      additionalProperties: true,
                    },
                  },
                  additionalProperties: false,
                },
              },
              route_endpoint: {
                type: "string",
                enum: ["/v1/chat/completions"],
              },
              ui_selector: {
                type: "string",
                enum: [
                  '[data-personal-onboarding-multi-model-smoke-matrix="ready"]',
                ],
              },
            },
            additionalProperties: false,
          },
          multi_model_quickstart: {
            type: "object",
            description:
              "User-facing per-model quickstart cards that guide a personal user from model choice to scoped API key creation, Playground, and usage verification.",
            required: ["cards", "object", "primary_goal", "ui_selector"],
            properties: {
              cards: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "actions",
                    "model_id",
                    "name",
                    "provider",
                    "reason",
                    "request_body",
                    "steps",
                  ],
                  properties: {
                    actions: {
                      type: "object",
                      required: [
                        "copy_request_body",
                        "create_scoped_key",
                        "open_playground",
                      ],
                      properties: {
                        copy_request_body: {
                          type: "object",
                          required: ["label", "selector"],
                          properties: {
                            label: { type: "string" },
                            selector: {
                              type: "string",
                              enum: [
                                "[data-personal-onboarding-multi-model-copy-request]",
                              ],
                            },
                          },
                          additionalProperties: false,
                        },
                        create_scoped_key: {
                          type: "object",
                          required: [
                            "allowed_models_value",
                            "href",
                            "label",
                            "selector",
                          ],
                          properties: {
                            allowed_models_value: { type: "string" },
                            href: {
                              type: "string",
                              enum: ["/dashboard#api-key-create"],
                            },
                            label: { type: "string" },
                            selector: {
                              type: "string",
                              enum: [
                                "[data-personal-onboarding-multi-model-create-key]",
                              ],
                            },
                          },
                          additionalProperties: false,
                        },
                        open_playground: {
                          type: "object",
                          required: ["href", "label"],
                          properties: {
                            href: { type: "string" },
                            label: { type: "string" },
                          },
                          additionalProperties: false,
                        },
                      },
                      additionalProperties: false,
                    },
                    model_id: { type: "string" },
                    name: { type: "string" },
                    provider: { type: "string" },
                    reason: {
                      type: "string",
                      enum: ["fast_text", "low_cost", "large_context"],
                    },
                    request_body: {
                      type: "object",
                      required: ["max_tokens", "messages", "model"],
                      properties: {
                        max_tokens: { type: "integer" },
                        messages: { type: "array", items: { type: "object" } },
                        model: { type: "string" },
                      },
                      additionalProperties: true,
                    },
                    steps: {
                      type: "array",
                      minItems: 4,
                      items: {
                        type: "object",
                        required: ["key", "label"],
                        properties: {
                          key: {
                            type: "string",
                            enum: [
                              "choose_model",
                              "create_scoped_key",
                              "run_playground",
                              "verify_usage",
                            ],
                          },
                          label: { type: "string" },
                        },
                        additionalProperties: false,
                      },
                    },
                  },
                  additionalProperties: false,
                },
              },
              object: {
                type: "string",
                enum: ["personal_onboarding_multi_model_quickstart"],
              },
              primary_goal: {
                type: "string",
                enum: ["create_scoped_key_then_run_playground"],
              },
              ui_selector: {
                type: "string",
                enum: [
                  '[data-personal-onboarding-multi-model-quickstart="ready"]',
                ],
              },
            },
            additionalProperties: false,
          },
          first_success_smoke: {
            type: "object",
            required: [
              "models_endpoint",
              "operator_packet",
              "playground_href",
              "post_success_next_actions",
              "post_success_verification",
              "request_body",
              "request_headers",
              "route_endpoint",
              "chat_success_verification",
              "second_model_success_verification",
              "support_handoff_contract",
            ],
            properties: {
              models_endpoint: { type: "string" },
              operator_packet: {
                type: "object",
                required: [
                  "acceptance_checks",
                  "blocked_until",
                  "curl_command",
                  "evidence_hrefs",
                  "next_operator_step",
                  "result_object",
                  "steps",
                ],
                properties: {
                  acceptance_checks: {
                    type: "array",
                    items: { type: "string" },
                  },
                  blocked_until: { type: "array", items: { type: "string" } },
                  curl_command: { type: "string" },
                  evidence_hrefs: { type: "array", items: { type: "string" } },
                  next_operator_step: { type: "string" },
                  result_object: {
                    type: "string",
                    enum: ["chat.completion"],
                  },
                  steps: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["href", "key", "label", "method"],
                      properties: {
                        href: { type: "string" },
                        key: { type: "string" },
                        label: { type: "string" },
                        method: { type: "string", enum: ["GET", "POST"] },
                      },
                      additionalProperties: true,
                    },
                  },
                },
                additionalProperties: true,
              },
              playground_href: { type: "string" },
              post_success_verification: {
                type: "object",
                required: [
                  "object",
                  "required_panels",
                  "support_copy_object",
                  "ui_selector",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: ["personal_onboarding_post_success_verification"],
                  },
                  required_panels: {
                    type: "array",
                    minItems: 3,
                    items: {
                      type: "object",
                      required: ["expected_evidence", "href", "key", "label"],
                      properties: {
                        expected_evidence: { type: "string" },
                        href: {
                          type: "string",
                          enum: [
                            "/activity?generation={generation_id}",
                            "/billing?generation={generation_id}#ledger",
                            "/dashboard#api-keys",
                          ],
                        },
                        key: {
                          type: "string",
                          enum: [
                            "usage_activity",
                            "credit_ledger",
                            "api_key_status",
                          ],
                        },
                        label: { type: "string" },
                      },
                      additionalProperties: false,
                    },
                  },
                  support_copy_object: {
                    type: "string",
                    enum: ["playground_first_success_support_handoff"],
                  },
                  ui_selector: {
                    type: "string",
                    enum: [
                      '[data-personal-onboarding-post-success-verification="ready"]',
                    ],
                  },
                },
                additionalProperties: false,
              },
              post_success_next_actions: {
                type: "object",
                description:
                  "Dashboard actions that move a personal user from the first successful model request into repeat usage, another recommended model, and scoped key creation.",
                required: [
                  "actions",
                  "object",
                  "primary_goal",
                  "required_dashboard_selectors",
                  "ui_selector",
                ],
                properties: {
                  actions: {
                    type: "object",
                    required: [
                      "continue_playground",
                      "copy_next_model_preflight",
                      "copy_generation",
                      "create_scoped_key",
                      "try_next_model",
                    ],
                    properties: {
                      continue_playground: {
                        type: "object",
                        required: ["href_template", "label", "selector"],
                        properties: {
                          href_template: {
                            type: "string",
                            enum: ["/playground?model={model_id}"],
                          },
                          label: { type: "string" },
                          selector: {
                            type: "string",
                            enum: [
                              "[data-dashboard-playground-first-success-continue-playground]",
                            ],
                          },
                        },
                        additionalProperties: false,
                      },
                      copy_generation: {
                        type: "object",
                        required: ["copies", "label", "selector"],
                        properties: {
                          copies: {
                            type: "string",
                            enum: ["generation_id"],
                          },
                          label: { type: "string" },
                          selector: {
                            type: "string",
                            enum: [
                              "[data-dashboard-playground-first-success-copy-generation]",
                            ],
                          },
                        },
                        additionalProperties: false,
                      },
                      copy_next_model_preflight: {
                        type: "object",
                        required: ["copies", "label", "selector"],
                        properties: {
                          copies: {
                            type: "string",
                            enum: [
                              "dashboard_playground_first_success_next_model_preflight",
                            ],
                          },
                          label: { type: "string" },
                          selector: {
                            type: "string",
                            enum: [
                              "[data-dashboard-playground-first-success-copy-next-preflight]",
                            ],
                          },
                        },
                        additionalProperties: false,
                      },
                      create_scoped_key: {
                        type: "object",
                        required: [
                          "field_mapping",
                          "href",
                          "label",
                          "selector",
                        ],
                        properties: {
                          field_mapping: {
                            type: "object",
                            required: ["allowed_models_field", "model_source"],
                            properties: {
                              allowed_models_field: {
                                type: "string",
                                enum: ["allowed_models"],
                              },
                              model_source: {
                                type: "string",
                                enum: ["recommended_models[].id"],
                              },
                            },
                            additionalProperties: false,
                          },
                          href: {
                            type: "string",
                            enum: ["/dashboard#api-key-create"],
                          },
                          label: { type: "string" },
                          selector: {
                            type: "string",
                            enum: [
                              "[data-dashboard-playground-first-success-create-next-key]",
                            ],
                          },
                        },
                        additionalProperties: false,
                      },
                      try_next_model: {
                        type: "object",
                        required: [
                          "href_template",
                          "label",
                          "model_source",
                          "selector",
                        ],
                        properties: {
                          href_template: {
                            type: "string",
                            enum: ["/playground?model={model_id}"],
                          },
                          label: { type: "string" },
                          model_source: {
                            type: "string",
                            enum: ["recommended_models[].id"],
                          },
                          selector: {
                            type: "string",
                            enum: [
                              "[data-dashboard-playground-first-success-try-next-model]",
                            ],
                          },
                        },
                        additionalProperties: false,
                      },
                    },
                    additionalProperties: false,
                  },
                  object: {
                    type: "string",
                    enum: ["personal_onboarding_post_success_next_actions"],
                  },
                  primary_goal: {
                    type: "string",
                    enum: ["continue_multi_model_usage_after_first_success"],
                  },
                  required_dashboard_selectors: {
                    type: "array",
                    minItems: 6,
                    items: { type: "string" },
                  },
                  ui_selector: {
                    type: "string",
                    enum: [
                      "[data-dashboard-playground-first-success-next-actions]",
                    ],
                  },
                },
                additionalProperties: false,
              },
              request_body: { type: "object", additionalProperties: true },
              request_headers: { type: "object", additionalProperties: true },
              route_endpoint: { type: "string" },
              chat_success_verification: {
                type: "object",
                description:
                  "Server-owned contract for verifying a Dashboard-created API key handoff into Chat and the resulting first-success evidence on Dashboard.",
                required: [
                  "evidence_storage_key",
                  "object",
                  "required_chat_selectors",
                  "required_dashboard_selectors",
                  "required_evidence_fields",
                  "support_copy_object",
                  "ui_selector",
                ],
                properties: {
                  evidence_storage_key: {
                    type: "string",
                    enum: ["ai-gateway-chat-first-success-evidence"],
                  },
                  object: {
                    type: "string",
                    enum: ["personal_onboarding_chat_success_verification"],
                  },
                  required_chat_selectors: {
                    type: "array",
                    minItems: 3,
                    items: {
                      type: "string",
                      enum: [
                        '[data-chat-first-success-evidence="true"]',
                        '[data-chat-dashboard-key-handoff="true"]',
                        '[data-chat-send="true"]',
                      ],
                    },
                  },
                  required_dashboard_selectors: {
                    type: "array",
                    minItems: 3,
                    items: {
                      type: "string",
                      enum: [
                        "[data-dashboard-chat-first-success-record]",
                        "[data-dashboard-chat-first-success-open-activity]",
                        "[data-dashboard-chat-first-success-open-billing]",
                      ],
                    },
                  },
                  required_evidence_fields: {
                    type: "array",
                    minItems: 6,
                    items: {
                      type: "string",
                      enum: [
                        "object",
                        "response_id",
                        "model",
                        "endpoint",
                        "has_usage",
                        "room_id",
                      ],
                    },
                  },
                  support_copy_object: {
                    type: "string",
                    enum: ["chat_first_success_evidence"],
                  },
                  ui_selector: {
                    type: "string",
                    enum: ["[data-dashboard-chat-first-success-record]"],
                  },
                },
                additionalProperties: false,
              },
              second_model_success_verification: {
                type: "object",
                description:
                  "Server-owned contract for verifying the post-first-success second-model Playground handoff and Dashboard evidence record.",
                required: [
                  "expected_playground_handoff_href_template",
                  "object",
                  "required_dashboard_selectors",
                  "required_evidence_fields",
                  "required_playground_selectors",
                  "support_copy_object",
                  "ui_selector",
                ],
                properties: {
                  expected_playground_handoff_href_template: {
                    type: "string",
                    enum: ["/playground?model={model_id}&handoff=second_model"],
                  },
                  object: {
                    type: "string",
                    enum: [
                      "personal_onboarding_second_model_success_verification",
                    ],
                  },
                  required_dashboard_selectors: {
                    type: "array",
                    minItems: 3,
                    items: {
                      type: "string",
                      enum: [
                        "[data-dashboard-playground-second-model-success-record]",
                        "[data-dashboard-playground-second-model-open-activity]",
                        "[data-dashboard-playground-second-model-open-billing]",
                      ],
                    },
                  },
                  required_evidence_fields: {
                    type: "array",
                    minItems: 6,
                    items: {
                      type: "string",
                      enum: [
                        "evidence.model",
                        "evidence.status",
                        "evidence.source.second_model_handoff",
                        "evidence.generation_id",
                        "dashboard_hrefs.usage_activity",
                        "dashboard_hrefs.billing_ledger",
                      ],
                    },
                  },
                  required_playground_selectors: {
                    type: "array",
                    minItems: 3,
                    items: {
                      type: "string",
                      enum: [
                        '[data-playground-dashboard-second-model="ready"]',
                        '[data-playground-first-success-evidence="ready"]',
                        '[data-playground-first-success-support-handoff="ready"]',
                      ],
                    },
                  },
                  support_copy_object: {
                    type: "string",
                    enum: ["playground_first_success_support_handoff"],
                  },
                  ui_selector: {
                    type: "string",
                    enum: [
                      '[data-personal-onboarding-second-model-success-verification="ready"]',
                    ],
                  },
                },
                additionalProperties: false,
              },
              support_handoff_contract: {
                type: "object",
                required: [
                  "copy_object",
                  "dashboard_hrefs",
                  "object",
                  "redaction",
                  "required_fields",
                  "ui_selector",
                ],
                properties: {
                  copy_object: {
                    type: "string",
                    enum: ["playground_first_success_support_handoff"],
                  },
                  dashboard_hrefs: {
                    type: "object",
                    required: ["api_keys", "billing_ledger", "usage_activity"],
                    properties: {
                      api_keys: { type: "string" },
                      billing_ledger: { type: "string" },
                      usage_activity: { type: "string" },
                    },
                    additionalProperties: false,
                  },
                  object: {
                    type: "string",
                    enum: ["playground_first_success_support_handoff_contract"],
                  },
                  redaction: {
                    type: "object",
                    required: [
                      "api_key_included",
                      "prompt_included",
                      "required_header_policy",
                    ],
                    properties: {
                      api_key_included: { type: "boolean", enum: [false] },
                      prompt_included: { type: "boolean", enum: [false] },
                      required_header_policy: {
                        type: "string",
                        enum: ["redacted_authorization_only"],
                      },
                    },
                    additionalProperties: false,
                  },
                  required_fields: {
                    type: "array",
                    items: { type: "string" },
                  },
                  ui_selector: {
                    type: "string",
                    enum: [
                      '[data-playground-first-success-support-handoff="ready"]',
                    ],
                  },
                },
                additionalProperties: false,
              },
            },
            additionalProperties: true,
          },
          next_best_action: {
            type: "object",
            required: ["code", "href", "label", "ui_action"],
            properties: {
              code: { type: "string" },
              href: { type: "string" },
              label: { type: "string" },
              ui_action: {
                type: "object",
                required: ["kind", "target_id"],
                properties: {
                  kind: {
                    type: "string",
                    enum: ["navigate", "focus_create_key_form"],
                  },
                  target_id: { type: ["string", "null"] },
                },
                additionalProperties: false,
              },
            },
            additionalProperties: true,
          },
        },
        additionalProperties: true,
      }),
    },
  },
  "/api/v1/keys": {
    get: {
      operationId: "listManagedKeys",
      summary: "List managed API keys",
      tags: ["Keys"],
      security: bearerSecurity,
      parameters: [
        queryParam("include_disabled", "Include disabled API keys.", {
          type: "boolean",
        }),
        queryParam("status", "Filter keys by lifecycle status.", {
          type: "string",
          enum: ["active", "disabled", "expired", "all"],
        }),
        queryParam("offset", "Number of records to skip for pagination.", {
          type: "integer",
          minimum: 0,
        }),
        queryParam("limit", "Maximum number of records to return.", {
          type: "integer",
          minimum: 1,
          maximum: 100,
        }),
        workspaceIdQueryParam("Optional workspace id."),
      ],
      responses: jsonResponses(managedKeysResponseSchema),
    },
    post: {
      operationId: "createManagedKey",
      summary: "Create a managed API key",
      tags: ["Keys"],
      security: bearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string" },
          creator_user_id: {
            description:
              "Optional user ID of the key creator. Reserved for organization-owned keys.",
            minLength: 1,
            nullable: true,
            type: "string",
          },
          expires_at: {
            type: ["string", "null"],
            format: "date-time",
            description: "Optional ISO 8601 UTC expiration timestamp.",
          },
          requestsPerMinute: { type: "integer", minimum: 1 },
          tokensPerMinute: { type: "integer", minimum: 1 },
          monthlyBudgetUsd: { type: "number", minimum: 0 },
          limit: { type: "number", minimum: 0 },
          limit_reset: { type: "string", enum: ["daily", "weekly", "monthly"] },
          allowedModels: {
            oneOf: [
              { type: "string" },
              { type: "array", items: { type: "string" } },
            ],
          },
          canManageKeys: { type: "boolean" },
          include_byok_in_limit: { type: "boolean" },
          include_byok_usage_in_limits: { type: "boolean" },
          workspace_id: {
            description:
              "The workspace to create the API key in. Defaults to the default workspace if not provided.",
            format: "uuid",
            type: "string",
          },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses(managedKeyCreateResponseSchema, 201),
    },
    patch: {
      operationId: "updateManagedKey",
      summary: "Update managed API key controls",
      tags: ["Keys"],
      security: bearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string" },
          allowedModels: {
            oneOf: [
              { type: "string" },
              { type: "array", items: { type: "string" } },
            ],
          },
          canManageKeys: { type: "boolean" },
          disabled: { type: "boolean" },
          expires_at: { type: ["string", "null"], format: "date-time" },
          expiresAt: { type: ["string", "null"], format: "date-time" },
          includeByokUsageInLimits: { type: "boolean" },
          include_byok_in_limit: { type: "boolean" },
          include_byok_usage_in_limits: { type: "boolean" },
          limit: { type: "number", minimum: 0 },
          limit_reset: { type: "string", enum: ["daily", "weekly", "monthly"] },
          monthlyBudgetUsd: { type: "number", minimum: 0 },
          requestsPerMinute: { type: "integer", minimum: 1 },
          tokensPerMinute: { type: "integer", minimum: 1 },
          workspace_id: {
            description:
              "ai-gateway extension: move the API key to a workspace, or use null to remove its workspace scope. Cannot be combined with disabled.",
            format: "uuid",
            type: ["string", "null"],
          },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses({ type: "object", additionalProperties: true }),
    },
    delete: {
      operationId: "revokeManagedKeyByBody",
      summary: "Revoke one managed API key by request body",
      tags: ["Keys"],
      security: bearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string" },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses(managedKeyRevokeResponseSchema),
    },
  },
  "/api/v1/keys/{id}": {
    get: {
      operationId: "getManagedKey",
      summary: "Read one managed API key",
      tags: ["Keys"],
      security: bearerSecurity,
      parameters: [pathParam("id", "API key id or OpenRouter-style key hash.")],
      responses: jsonResponses(managedKeyResponseSchema),
    },
    delete: {
      operationId: "revokeManagedKey",
      summary: "Revoke one managed API key",
      tags: ["Keys"],
      security: bearerSecurity,
      parameters: [pathParam("id", "API key id or OpenRouter-style key hash.")],
      responses: jsonResponses(managedKeyRevokeResponseSchema),
    },
    patch: {
      operationId: "updateManagedKeyByPath",
      summary: "Update one managed API key by path id",
      description:
        "OpenRouter-compatible partial update. Supports internal camelCase controls plus limit, limit_reset, and include_byok_in_limit aliases.",
      tags: ["Keys"],
      security: bearerSecurity,
      parameters: [pathParam("id", "API key id or OpenRouter-style key hash.")],
      requestBody: jsonRequestBody({
        type: "object",
        properties: {
          allowedModels: { type: "array", items: { type: "string" } },
          canManageKeys: { type: "boolean" },
          disabled: { type: "boolean" },
          expires_at: { type: ["string", "null"], format: "date-time" },
          expiresAt: { type: ["string", "null"], format: "date-time" },
          includeByokUsageInLimits: { type: "boolean" },
          include_byok_in_limit: { type: "boolean" },
          limit: { type: "number", minimum: 0 },
          limit_reset: {
            type: "string",
            enum: ["daily", "weekly", "monthly"],
          },
          monthlyBudgetUsd: { type: "number", minimum: 0 },
          name: { type: "string", maxLength: 80 },
          requestsPerMinute: { type: "integer", minimum: 1 },
          tokensPerMinute: { type: "integer", minimum: 1 },
          workspace_id: {
            description:
              "ai-gateway extension: move the API key to a workspace, or use null to remove its workspace scope. Cannot be combined with disabled.",
            format: "uuid",
            type: ["string", "null"],
          },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses(managedKeyResponseSchema),
    },
  },
  "/api/v1/activity": {
    get: {
      operationId: "listKeyActivity",
      summary: "Summarize current-key activity",
      tags: ["Usage"],
      security: bearerSecurity,
      parameters: [
        queryParam(
          "date",
          "Filter by a single UTC date in the last 30 days (YYYY-MM-DD format).",
        ),
        queryParam(
          "api_key_hash",
          "Filter by API key hash. This gateway currently scopes activity to the bearer key.",
        ),
        queryParam(
          "user_id",
          "Filter by organization member user id. Reserved until organization activity rollups are certified.",
        ),
        queryParam(
          "endpoint",
          "Gateway extension: filter by normalized endpoint id.",
        ),
        queryParam("limit", "Gateway extension: page size."),
        queryParam("page", "Gateway extension: page number."),
      ],
      responses: jsonResponses(activityResponseSchema),
    },
  },
  "/api/v1/cache/analytics": {
    get: {
      operationId: "getResponseCacheAnalytics",
      summary: "Inspect response cache analytics",
      description:
        "Returns 30-day cache hit, token, and savings metrics for the current bearer key plus account-level response cache entry counts.",
      tags: ["Usage"],
      security: bearerSecurity,
      responses: jsonResponses(responseCacheAnalyticsResponseSchema),
    },
  },
  "/analytics/meta": {
    get: {
      operationId: "getAnalyticsMeta",
      summary: "Get available analytics metrics and dimensions",
      tags: ["Analytics"],
      security: bearerSecurity,
      responses: jsonResponses(analyticsMetaResponseSchema),
    },
  },
  "/analytics/query": {
    post: {
      operationId: "queryAnalytics",
      summary: "Query analytics data",
      tags: ["Analytics"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(analyticsQueryRequestSchema),
      responses: jsonResponses(analyticsQueryResponseSchema),
    },
  },
  "/benchmarks": {
    get: {
      operationId: "getBenchmarks",
      summary: "List Benchmarks",
      description:
        "OpenRouter-compatible benchmark listing. This gateway returns local catalog readiness rows derived from configured models until external benchmark datasets are certified.",
      tags: ["Benchmarks"],
      security: bearerSecurity,
      parameters: [
        queryParam("source", "Benchmark source.", {
          type: "string",
          enum: ["artificial-analysis", "design-arena"],
        }),
        queryParam("task_type", "Benchmark task type.", {
          type: "string",
          enum: ["coding", "intelligence", "agentic"],
        }),
        queryParam("arena", "Design Arena scope.", {
          type: "string",
          enum: ["models", "builders", "agents"],
        }),
        queryParam("category", "Optional benchmark category filter."),
        queryParam(
          "max_results",
          "Maximum number of benchmark rows to return.",
          {
            type: "integer",
            minimum: 1,
            nullable: true,
          },
        ),
      ],
      responses: jsonResponses(benchmarkListResponseSchema),
    },
  },
  "/classifications/task": {
    get: {
      operationId: "getTaskClassifications",
      summary: "Task classification market share",
      description:
        "OpenRouter-compatible task classification market-share endpoint. This gateway returns local catalog-derived task shares until external market-share datasets are certified.",
      tags: ["Classifications"],
      security: bearerSecurity,
      parameters: [
        queryParam("window", "Market-share window.", {
          type: "string",
          enum: ["7d"],
          default: "7d",
        }),
      ],
      responses: jsonResponses(taskClassificationResponseSchema),
    },
  },
  "/api/routing/simulate": {
    post: {
      operationId: "simulateRoutingPolicy",
      summary: "Simulate provider routing",
      description:
        "Authenticated Dashboard helper for explaining how provider preferences, fallback settings, privacy constraints, and model capabilities resolve into candidate routes. This endpoint uses the user's Better Auth session rather than an API key.",
      tags: ["Routing"],
      security: [{ betterAuthSession: [] }],
      requestBody: jsonRequestBody(routingSimulationRequestSchema),
      responses: jsonResponses(routingSimulationResponseSchema),
    },
  },
  "/api/routing/filter-reasons": {
    get: {
      operationId: "listRoutingFilterReasons",
      summary: "List routing diagnostic reason codes",
      description:
        "Public catalog of provider-routing filter reason codes, labels, operator actions, and safe response headers used by routing simulations, Playground debug reports, and openrouter_metadata.filtered_routes.",
      tags: ["Routing"],
      responses: jsonResponses(routeFilterReasonListResponseSchema),
    },
  },
  "/files": {
    get: {
      operationId: "listFiles",
      summary: "List files",
      description:
        "OpenRouter-compatible file metadata listing for the current bearer key.",
      tags: ["Files"],
      security: bearerSecurity,
      parameters: [
        queryParam("limit", "Maximum number of files to return.", {
          type: "integer",
          minimum: 1,
          maximum: 1000,
          nullable: true,
        }),
        queryParam("cursor", "Cursor file id for pagination."),
        workspaceIdQueryParam(
          "Optional workspace id; must match the bearer key's workspace. Runtime files remain isolated to that key and workspace.",
        ),
      ],
      responses: jsonResponses(openRouterFileListResponseSchema),
    },
    post: {
      operationId: "uploadFile",
      summary: "Upload a file",
      description:
        "OpenRouter-compatible multipart file upload, persisted across application restarts and scoped to the authenticated user, key and original workspace. User-uploaded files have downloadable=false and cannot be downloaded through the content endpoint. Uploads must be 100MB or smaller; generated downloadable files and workspace-wide sharing are not yet supported.",
      tags: ["Files"],
      security: bearerSecurity,
      requestBody: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: openRouterFileUploadRequestSchema,
          },
        },
      },
      responses: jsonResponses(openRouterFileSchema),
    },
  },
  "/files/{file_id}": {
    delete: {
      operationId: "deleteFile",
      summary: "Delete a file",
      description: "Delete a previously uploaded OpenRouter-compatible file.",
      tags: ["Files"],
      security: bearerSecurity,
      parameters: [pathParam("file_id", "File id.")],
      responses: jsonResponses(openRouterFileDeleteResponseSchema),
    },
    get: {
      operationId: "getFileMetadata",
      summary: "Get file metadata",
      description: "Fetch metadata for a previously uploaded file.",
      tags: ["Files"],
      security: bearerSecurity,
      parameters: [pathParam("file_id", "File id.")],
      responses: jsonResponses(openRouterFileSchema),
    },
  },
  "/files/{file_id}/content": {
    get: {
      operationId: "downloadFileContent",
      summary: "Download file content",
      description:
        "Download content only for files marked downloadable. User-uploaded files return 400 file_not_downloadable. Generated downloadable files are not yet supported by this gateway.",
      tags: ["Files"],
      security: bearerSecurity,
      parameters: [pathParam("file_id", "File id.")],
      responses: binaryResponses("application/octet-stream", {
        type: "string",
        format: "binary",
      }),
    },
  },
  "/api/v1/generation": {
    get: {
      operationId: "getGatewayGeneration",
      summary: "Fetch generation metadata",
      tags: ["Usage"],
      security: bearerSecurity,
      parameters: [
        requiredQueryParam("id", "Generation id from x-generation-id.", {
          type: "string",
          minLength: 1,
        }),
      ],
      responses: jsonResponses(generationResponseSchema),
    },
  },
  "/api/v1/credits": {
    get: {
      operationId: "getGatewayCredits",
      summary: "Read credits summary",
      tags: ["Billing"],
      security: bearerSecurity,
      responses: jsonResponses({
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "object",
            required: ["total_credits", "total_usage"],
            properties: {
              total_credits: { type: "number" },
              total_usage: { type: "number" },
              balance: { type: "number" },
              balance_micro_usd: { type: "integer" },
              total_credits_micro_usd: { type: "integer" },
              total_usage_micro_usd: { type: "integer" },
              currency: { type: "string", enum: ["USD"] },
              is_low_balance: { type: "boolean" },
              low_balance_alert: { type: "number" },
              low_balance_alert_micro_usd: { type: "integer" },
              auto_top_up_enabled: { type: "boolean" },
              auto_top_up_amount: { type: "number" },
              auto_top_up_amount_micro_usd: { type: "integer" },
              top_up_required_to_threshold: { type: "number" },
              top_up_required_to_threshold_micro_usd: { type: "integer" },
            },
          },
        },
        additionalProperties: true,
      }),
    },
  },
  "/api/billing/checkout": {
    post: {
      operationId: "createBillingCheckoutSession",
      summary: "Create billing checkout session",
      description:
        "Create a Stripe Checkout session for buying credits in the configured billing environment. Stripe test-mode receipts are isolated from live spendable credit. The response includes follow-up links so clients can return to billing status, ledger history, receipts, and wallet settings.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }],
      requestBody: {
        required: false,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                amountUsd: { type: "number", minimum: 1 },
              },
              additionalProperties: false,
            },
          },
        },
      },
      responses: {
        "200": {
          description: "Stripe Checkout session created.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["links", "url"],
                properties: {
                  links: billingCheckoutLinksSchema(),
                  url: { type: ["string", "null"] },
                },
              },
            },
          },
        },
        "501": {
          description: "Stripe is not configured for this environment.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["code", "error", "links"],
                properties: {
                  code: { type: "string", enum: ["stripe_not_configured"] },
                  error: { type: "string" },
                  links: billingCheckoutLinksSchema(),
                },
              },
            },
          },
        },
        "4XX": {
          description:
            "Client or session error using the compact control-plane error shape.",
          content: {
            "application/json": {
              schema: controlPlaneErrorSchema,
            },
          },
        },
      },
    },
  },
  "/api/billing/status": {
    get: {
      operationId: "getBillingStatus",
      summary: "Read billing status",
      description:
        "Session or management-key authenticated Stripe billing status and follow-up links for checkout, wallet settings, guardrails, ledger history, and receipts.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "key_risk",
          "Optional API-key risk queue filter: budget_exhausted, missing_monthly_budget, rate_limit_exhausted, or all. Defaults to all.",
        ),
        queryParam(
          "support_action",
          "Optional support-action filter for API-key risk queues: review_budget, review_limit, or all. Defaults to all.",
        ),
      ],
      responses: jsonResponses({
        type: "object",
        required: [
          "accountUserId",
          "actorApiKeyId",
          "authType",
          "configured",
          "billingEnvironment",
          "links",
          "paymentMethodConfigured",
          "paymentMethodConfiguredAt",
          "readiness",
          "status",
          "stripeCheckoutConfigured",
          "stripeCustomerConfigured",
          "stripeSubscriptionConfigured",
        ],
        properties: {
          accountUserId: { type: "string" },
          actorApiKeyId: { type: ["string", "null"] },
          authType: { type: "string", enum: ["session", "management_key"] },
          configured: { type: "boolean" },
          billingEnvironment: {
            type: ["string", "null"],
            enum: ["test", "live", null],
          },
          paymentMethodConfigured: { type: "boolean" },
          paymentMethodConfiguredAt: {
            type: ["string", "null"],
            format: "date-time",
          },
          readiness: billingStatusReadinessSchema(),
          status: { type: "string" },
          stripeCheckoutConfigured: { type: "boolean" },
          stripeCustomerConfigured: { type: "boolean" },
          stripeSubscriptionConfigured: { type: "boolean" },
          links: {
            type: "object",
            required: [
              "alerts",
              "auto_top_up_attempt",
              "billing_console",
              "checkout",
              "export_csv",
              "export_json",
              "guardrails",
              "investigation",
              "ledger",
              "payment_method_setup",
              "receipts",
              "self",
              "settings",
              "status",
              "support_report",
            ],
            properties: {
              alerts: { type: "string" },
              auto_top_up_attempt: { type: "string" },
              billing_console: { type: "string" },
              checkout: { type: "string" },
              export_csv: { type: "string" },
              export_json: { type: "string" },
              guardrails: { type: "string" },
              investigation: { type: "string" },
              ledger: { type: "string" },
              payment_method_setup: { type: "string" },
              receipts: { type: "string" },
              self: { type: "string" },
              settings: { type: "string" },
              status: { type: "string" },
              support_report: { type: "string" },
            },
          },
        },
      }),
    },
  },
  "/api/billing/payment-method/setup": {
    post: {
      operationId: "createBillingPaymentMethodSetup",
      summary: "Create payment method setup session",
      description:
        "Create a Stripe Checkout setup session for collecting an off-session payment method used by future auto top-up billing.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }],
      responses: {
        "200": {
          description: "Stripe payment method setup session created.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["links", "url"],
                properties: {
                  links: billingCheckoutLinksSchema(),
                  url: { type: ["string", "null"] },
                },
              },
            },
          },
        },
        "501": {
          description: "Stripe is not configured.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["code", "error", "links"],
                properties: {
                  code: { type: "string", enum: ["stripe_not_configured"] },
                  error: { type: "string" },
                  links: billingCheckoutLinksSchema(),
                },
              },
            },
          },
        },
        "4XX": {
          description:
            "Client or session error using the compact control-plane error shape.",
          content: {
            "application/json": {
              schema: controlPlaneErrorSchema,
            },
          },
        },
      },
    },
  },
  "/api/billing/export": {
    get: {
      operationId: "exportBillingLedger",
      summary: "Export billing ledger",
      description:
        "Session or management-key authenticated billing ledger export. Defaults to CSV for spreadsheets and supports format=json for finance, support, and admin integrations.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam("format", "Export format: csv or json. Defaults to csv."),
        queryParam(
          "type",
          "Optional ledger type filter: grant, topup, debit, refund, dispute, adjustment, reservation, reservation_release, or all.",
        ),
        queryParam(
          "start_date",
          "Optional inclusive export window start. Accepts YYYY-MM-DD or ISO date-time.",
        ),
        queryParam(
          "end_date",
          "Optional inclusive export window end. Accepts YYYY-MM-DD or ISO date-time.",
        ),
      ],
      responses: {
        "200": {
          description: "Successful billing export.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: [
                  "object",
                  "format",
                  "auth_type",
                  "account_user_id",
                  "generated_at",
                  "type_filter",
                  "start_date",
                  "end_date",
                  "total",
                  "links",
                  "data",
                ],
                properties: {
                  object: { type: "string", enum: ["billing.export"] },
                  format: { type: "string", enum: ["json"] },
                  auth_type: {
                    type: "string",
                    enum: ["session", "management_key"],
                  },
                  actor_api_key_id: { type: ["string", "null"] },
                  account_user_id: { type: "string" },
                  generated_at: { type: "string", format: "date-time" },
                  type_filter: { type: "string" },
                  start_date: { type: ["string", "null"], format: "date-time" },
                  end_date: { type: ["string", "null"], format: "date-time" },
                  total: { type: "integer" },
                  links: {
                    type: "object",
                    required: [
                      "self",
                      "alerts",
                      "billing_console",
                      "csv",
                      "guardrails",
                      "investigation",
                      "json",
                      "ledger",
                      "markdown_report",
                      "receipts",
                      "settings",
                      "support_report",
                    ],
                    properties: {
                      self: { type: "string" },
                      alerts: { type: "string" },
                      billing_console: { type: "string" },
                      csv: { type: "string" },
                      guardrails: { type: "string" },
                      investigation: { type: "string" },
                      json: { type: "string" },
                      ledger: { type: "string" },
                      markdown_report: { type: "string" },
                      receipts: { type: "string" },
                      settings: { type: "string" },
                      support_report: { type: "string" },
                    },
                  },
                  data: {
                    type: "array",
                    items: {
                      type: "object",
                      required: [
                        "created_at",
                        "id",
                        "billing_environment",
                        "type",
                        "amount_micro_usd",
                        "balance_after_micro_usd",
                        "receipt_evidence_status",
                        "receipt_support_action",
                        "receipt_support_action_href",
                        "receipt_support_report_href",
                        "receipt_reconciliation_href",
                        "resolve_href",
                      ],
                      properties: {
                        created_at: { type: "string", format: "date-time" },
                        id: { type: "string" },
                        billing_environment: {
                          type: "string",
                          enum: ["test", "live", "legacy_unknown"],
                        },
                        type: { type: "string" },
                        amount_micro_usd: { type: "integer" },
                        balance_after_micro_usd: { type: "integer" },
                        description: { type: ["string", "null"] },
                        external_id: { type: ["string", "null"] },
                        stripe_checkout_session_id: {
                          type: ["string", "null"],
                        },
                        stripe_payment_intent_id: { type: ["string", "null"] },
                        stripe_invoice_id: { type: ["string", "null"] },
                        stripe_receipt_url: { type: ["string", "null"] },
                        receipt_evidence_status: { type: "string" },
                        receipt_support_action: { type: "string" },
                        receipt_support_action_href: { type: "string" },
                        receipt_support_report_href: { type: "string" },
                        receipt_reconciliation_href: { type: "string" },
                        resolve_href: {
                          type: "string",
                          description:
                            "Direct receipt support target. Mirrors receipt_support_action_href for generated-client clarity.",
                        },
                      },
                    },
                  },
                },
              },
            },
            "text/csv": {
              schema: { type: "string" },
            },
          },
        },
        "4XX": {
          description:
            "Client or session error using OpenAI-compatible error shape where possible.",
          content: {
            "application/json": {
              schema: openAIErrorSchema,
            },
          },
        },
      },
    },
  },
  "/api/billing/ledger": {
    get: {
      operationId: "listBillingLedger",
      summary: "List billing ledger entries",
      description:
        "Session or management-key authenticated ledger for support tools, admin workflows, dashboard integrations, and spreadsheet-ready CSV exports.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "type",
          "Optional ledger type filter: grant, topup, debit, refund, dispute, adjustment, reservation, reservation_release, or all.",
        ),
        queryParam(
          "start_date",
          "Optional inclusive ledger window start. Accepts YYYY-MM-DD or ISO date-time.",
        ),
        queryParam(
          "end_date",
          "Optional inclusive ledger window end. Accepts YYYY-MM-DD or ISO date-time.",
        ),
        queryParam(
          "generation",
          "Optional exact usage generation id filter. Matches ledger rows whose usage_event_id equals this value.",
        ),
        queryParam(
          "format",
          "Response format: json, csv, or ticket. Defaults to json. Use ticket to return a normalized receipt support-ticket draft with queue/report/evidence handoff fields.",
        ),
        queryParam("limit", "Page size from 1 to 100. Defaults to 50."),
        queryParam("offset", "Zero-based pagination offset."),
      ],
      responses: csvTicketAndJsonResponses({
        type: "object",
        required: [
          "object",
          "data",
          "total",
          "has_more",
          "limit",
          "offset",
          "links",
        ],
        properties: {
          object: { type: "string", enum: ["list"] },
          data: {
            type: "array",
            items: {
              type: "object",
              required: [
                "id",
                "billing_environment",
                "type",
                "amount",
                "amount_micro_usd",
                "balance_after",
                "balance_after_micro_usd",
                "created_at",
                "receipt_evidence_status",
                "receipt_support_action",
                "receipt_support_action_href",
                "receipt_support_report_href",
                "receipt_reconciliation_href",
                "resolve_href",
              ],
              properties: {
                id: { type: "string" },
                billing_environment: {
                  type: "string",
                  enum: ["test", "live", "legacy_unknown"],
                },
                usage_event_id: { type: ["string", "null"] },
                type: { type: "string" },
                amount: { type: "number" },
                amount_micro_usd: { type: "integer" },
                balance_after: { type: "number" },
                balance_after_micro_usd: { type: "integer" },
                description: { type: ["string", "null"] },
                external_id: { type: ["string", "null"] },
                stripe_checkout_session_id: { type: ["string", "null"] },
                stripe_invoice_id: { type: ["string", "null"] },
                stripe_payment_intent_id: { type: ["string", "null"] },
                stripe_receipt_url: { type: ["string", "null"] },
                receipt_evidence_status: { type: "string" },
                receipt_support_action: { type: "string" },
                receipt_support_action_href: { type: "string" },
                receipt_support_report_href: { type: "string" },
                receipt_reconciliation_href: { type: "string" },
                resolve_href: {
                  type: "string",
                  description:
                    "Direct receipt support target. Mirrors receipt_support_action_href for generated-client clarity.",
                },
                created_at: { type: "string", format: "date-time" },
              },
            },
          },
          type_filter: { type: "string" },
          generation_filter: { type: ["string", "null"] },
          start_date: { type: ["string", "null"], format: "date-time" },
          end_date: { type: ["string", "null"], format: "date-time" },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          total: { type: "integer" },
          has_more: { type: "boolean" },
          limit: { type: "integer" },
          offset: { type: "integer" },
          links: {
            type: "object",
            required: [
              "self",
              "alerts",
              "billing_console",
              "csv",
              "guardrails",
              "investigation",
              "markdown_report",
              "next",
              "previous",
              "export_csv",
              "export_json",
              "receipts",
              "settings",
              "support_report",
            ],
            properties: {
              self: { type: "string" },
              alerts: { type: "string" },
              billing_console: { type: "string" },
              csv: { type: "string" },
              guardrails: { type: "string" },
              investigation: { type: "string" },
              markdown_report: { type: "string" },
              next: { type: ["string", "null"] },
              previous: { type: ["string", "null"] },
              export_csv: { type: "string" },
              export_json: { type: "string" },
              receipts: { type: "string" },
              settings: { type: "string" },
              support_report: { type: "string" },
            },
          },
        },
      }),
    },
  },
  "/api/billing/auto-top-up/attempt": {
    post: {
      operationId: "attemptBillingAutoTopUp",
      summary: "Attempt billing auto top-up",
      description:
        "Session-authenticated recovery action that attempts an off-session Stripe auto top-up when wallet controls and payment method state are ready.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }],
      responses: {
        "200": {
          description:
            "Auto top-up attempt completed or was skipped for a non-error reason.",
          content: {
            "application/json": {
              schema: billingAutoTopUpAttemptSchema(),
            },
          },
        },
        "501": {
          description: "Stripe is not configured.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["code", "links", "reason", "status"],
                properties: {
                  code: { type: "string", enum: ["stripe_not_configured"] },
                  links: billingCheckoutLinksSchema(),
                  reason: { type: "string", enum: ["stripe_not_configured"] },
                  status: { type: "string", enum: ["skipped"] },
                },
              },
            },
          },
        },
      },
    },
  },
  "/api/billing/guardrails": {
    get: {
      operationId: "getBillingGuardrails",
      summary: "Inspect billing guardrails",
      description:
        "Session or management-key authenticated spend-risk summary for support and admin tools. It derives low-balance, auto top-up, budget exposure, unlimited key, and runway findings from wallet, key, and usage facts.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "format",
          "Response format: json or ticket. Defaults to json. Use ticket to return a normalized API-key risk support-ticket draft with key evidence, queue/report links, and remediation dry-run handoff fields.",
        ),
        queryParam(
          "key_risk",
          "Optional API-key risk queue filter: budget_exhausted, missing_monthly_budget, rate_limit_exhausted, or all. Defaults to all.",
        ),
        queryParam(
          "support_action",
          "Optional support-action filter for API-key risk queues: review_budget, review_limit, or all. Defaults to all.",
        ),
      ],
      responses: ticketAndJsonResponses({
        type: "object",
        required: [
          "object",
          "auth_type",
          "account_user_id",
          "wallet",
          "auto_top_up",
          "paid_usage_readiness",
          "usage_30d",
          "keys",
          "key_support_queues",
          "key_risk_queue",
          "findings",
          "links",
        ],
        properties: {
          object: { type: "string", enum: ["billing.guardrails"] },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          wallet: {
            type: "object",
            required: [
              "balance_micro_usd",
              "low_balance_alert_micro_usd",
              "is_low_balance",
              "auto_top_up_enabled",
              "suggested_top_up_micro_usd",
            ],
            properties: {
              balance: { type: "number" },
              balance_micro_usd: { type: "integer" },
              low_balance_alert: { type: "number" },
              low_balance_alert_micro_usd: { type: "integer" },
              is_low_balance: { type: "boolean" },
              auto_top_up_enabled: { type: "boolean" },
              auto_top_up_amount: { type: "number" },
              auto_top_up_amount_micro_usd: { type: "integer" },
              suggested_top_up: { type: ["number", "null"] },
              suggested_top_up_micro_usd: { type: ["integer", "null"] },
              runway_days: { type: ["integer", "null"] },
            },
          },
          auto_top_up: billingAutoTopUpVisibilitySchema(),
          paid_usage_readiness: billingStatusReadinessSchema(),
          usage_30d: {
            type: "object",
            properties: {
              requests: { type: "integer" },
              tokens: { type: "integer" },
              cost: { type: ["number", "null"] },
              cost_micro_usd: { type: ["integer", "null"] },
              known_cost_micro_usd: { type: "integer" },
              unknown_cost_requests: { type: "integer", minimum: 0 },
              daily_burn: { type: ["number", "null"] },
              daily_burn_micro_usd: { type: ["integer", "null"] },
            },
          },
          keys: {
            type: "object",
            properties: {
              total: { type: "integer" },
              limited: { type: "integer" },
              unlimited: { type: "integer" },
              disabled: { type: "integer" },
              expired: { type: "integer" },
              rate_limited: { type: "integer" },
              exhausted_rate_limit: { type: "integer" },
              exhausted_budget: { type: "integer" },
              total_budget: { type: "number" },
              total_budget_micro_usd: { type: "integer" },
              wallet_coverage_percent: { type: ["integer", "null"] },
            },
          },
          key_limits: {
            type: "array",
            items: {
              type: "object",
              required: [
                "id",
                "name",
                "status",
                "requests_per_minute",
                "requests_remaining_this_minute",
                "risk_codes",
              ],
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                status: {
                  type: "string",
                  enum: ["active", "disabled", "expired"],
                },
                can_manage_keys: { type: "boolean" },
                requests_per_minute: { type: "integer" },
                requests_remaining_this_minute: { type: "integer" },
                monthly_budget_micro_usd: { type: ["integer", "null"] },
                monthly_budget_remaining_micro_usd: {
                  type: ["integer", "null"],
                },
                monthly_cost_used_micro_usd: { type: ["integer", "null"] },
                known_monthly_cost_used_micro_usd: { type: "integer" },
                unknown_cost_requests: { type: "integer", minimum: 0 },
                budget_reset_interval: { type: "string" },
                include_byok_usage_in_limits: { type: "boolean" },
                expires_at: { type: ["string", "null"], format: "date-time" },
                last_used_at: { type: ["string", "null"], format: "date-time" },
                risk_codes: {
                  type: "array",
                  items: { type: "string" },
                },
              },
            },
          },
          workspace_guardrails: {
            type: "array",
            items: {
              type: "object",
              properties: {
                workspace_id: { type: ["string", "null"] },
                usage_30d: { type: ["number", "null"] },
                usage_30d_micro_usd: { type: ["integer", "null"] },
                known_usage_30d_micro_usd: { type: "integer" },
                unknown_cost_requests: { type: "integer", minimum: 0 },
                remaining: { type: ["number", "null"] },
                remaining_micro_usd: { type: ["integer", "null"] },
                cost_share: { type: ["number", "null"] },
              },
              additionalProperties: true,
            },
          },
          key_support_queues: {
            type: "array",
            items: {
              type: "object",
              required: [
                "object",
                "action",
                "reason",
                "count",
                "action_href",
                "resolve_href",
                "queue_href",
                "key_risk_href",
                "csv_href",
                "report_href",
              ],
              properties: {
                object: { type: "string", enum: ["billing.key_support_queue"] },
                action: {
                  type: "string",
                  enum: ["review_budget", "review_limit"],
                },
                reason: {
                  type: "string",
                  enum: [
                    "budget_exhausted",
                    "missing_monthly_budget",
                    "rate_limit_exhausted",
                  ],
                },
                count: { type: "integer" },
                action_href: { type: "string" },
                resolve_href: {
                  type: "string",
                  description:
                    "Direct Dashboard target for resolving API-key budget or quota risk. Mirrors action_href for generated-client clarity.",
                },
                queue_href: { type: "string" },
                key_risk_href: {
                  type: "string",
                  description:
                    "Filtered /api/billing/guardrails href that returns concrete key rows for this support queue.",
                },
                csv_href: { type: "string" },
                report_href: { type: "string" },
              },
            },
          },
          key_risk_queue: {
            type: "object",
            required: [
              "object",
              "key_risk",
              "support_action",
              "selected",
              "count",
              "keys",
              "resolve_href",
              "queue_href",
              "alerts_href",
              "csv_href",
              "report_href",
              "remediation_plan",
              "suggested_next_action",
            ],
            properties: {
              object: { type: "string", enum: ["billing.key_risk_queue"] },
              key_risk: {
                type: "string",
                enum: [
                  "all",
                  "budget_exhausted",
                  "missing_monthly_budget",
                  "rate_limit_exhausted",
                ],
              },
              support_action: {
                type: "string",
                enum: [
                  "all",
                  "review_budget",
                  "review_limit",
                  "api_key_limit_readiness_review",
                ],
              },
              selected: { type: "boolean" },
              count: { type: "integer" },
              keys: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "id",
                    "name",
                    "status",
                    "dashboard_href",
                    "alert_hrefs",
                    "remediation",
                    "requests_per_minute",
                    "requests_remaining_this_minute",
                    "risk_codes",
                  ],
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    status: {
                      type: "string",
                      enum: ["active", "disabled", "expired"],
                    },
                    can_manage_keys: { type: "boolean" },
                    dashboard_href: { type: "string" },
                    alert_hrefs: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["code", "href"],
                        properties: {
                          code: {
                            type: "string",
                            enum: [
                              "budget_exhausted",
                              "missing_monthly_budget",
                              "rate_limit_exhausted",
                            ],
                          },
                          href: { type: "string" },
                        },
                      },
                    },
                    remediation: {
                      type: "object",
                      required: [
                        "object",
                        "reason",
                        "action",
                        "management_patch_href",
                        "dashboard_patch_href",
                        "recommended_patch",
                        "resolution_note",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: ["billing.key_risk_remediation"],
                        },
                        reason: {
                          type: "string",
                          enum: [
                            "budget_exhausted",
                            "missing_monthly_budget",
                            "rate_limit_exhausted",
                          ],
                        },
                        action: {
                          type: "string",
                          enum: ["review_budget", "review_limit"],
                        },
                        management_patch_href: { type: "string" },
                        dashboard_patch_href: { type: "string" },
                        recommended_patch: {
                          type: "object",
                          required: ["id"],
                          properties: {
                            id: { type: "string" },
                            monthlyBudgetUsd: { type: "number" },
                            requestsPerMinute: { type: "integer" },
                            tokensPerMinute: { type: "integer" },
                          },
                        },
                        resolution_note: { type: "string" },
                      },
                    },
                    requests_per_minute: { type: "integer" },
                    requests_remaining_this_minute: { type: "integer" },
                    monthly_budget_micro_usd: { type: ["integer", "null"] },
                    monthly_budget_remaining_micro_usd: {
                      type: ["integer", "null"],
                    },
                    monthly_cost_used_micro_usd: { type: ["integer", "null"] },
                    known_monthly_cost_used_micro_usd: { type: "integer" },
                    unknown_cost_requests: { type: "integer", minimum: 0 },
                    budget_reset_interval: { type: "string" },
                    include_byok_usage_in_limits: { type: "boolean" },
                    workspace_id: { type: ["string", "null"] },
                    expires_at: {
                      type: ["string", "null"],
                      format: "date-time",
                    },
                    last_used_at: {
                      type: ["string", "null"],
                      format: "date-time",
                    },
                    risk_codes: {
                      type: "array",
                      items: { type: "string" },
                    },
                  },
                },
              },
              resolve_href: { type: "string" },
              queue_href: { type: "string" },
              alerts_href: { type: "string" },
              csv_href: { type: "string" },
              report_href: { type: "string" },
              remediation_plan: {
                ...billingKeyRiskRemediationPlanSchema,
              },
              suggested_next_action: {
                type: "string",
                enum: ["review_budget", "review_limit"],
              },
            },
          },
          blocked_budget_keys: {
            type: "array",
            items: {
              type: "object",
              required: [
                "budget_reset_interval",
                "href",
                "id",
                "monthly_budget_micro_usd",
                "monthly_budget_remaining_micro_usd",
                "monthly_cost_used_micro_usd",
                "name",
              ],
              properties: {
                budget_reset_interval: { type: "string" },
                href: { type: "string" },
                id: { type: "string" },
                monthly_budget_micro_usd: { type: ["integer", "null"] },
                monthly_budget_remaining_micro_usd: {
                  type: ["integer", "null"],
                },
                monthly_cost_used_micro_usd: { type: ["integer", "null"] },
                known_monthly_cost_used_micro_usd: { type: "integer" },
                unknown_cost_requests: { type: "integer", minimum: 0 },
                name: { type: "string" },
              },
            },
          },
          findings: {
            type: "array",
            items: {
              type: "object",
              required: ["code", "severity", "message"],
              properties: {
                code: { type: "string" },
                severity: { type: "string", enum: ["info", "warning"] },
                message: { type: "string" },
              },
            },
          },
          guardrail_rejections_30d: {
            type: "object",
            properties: {
              by_code: {
                type: "object",
                additionalProperties: { type: "integer" },
              },
              by_key: {
                type: "array",
                items: {
                  type: "object",
                  required: ["activity_href", "api_key_name", "count"],
                  properties: {
                    activity_href: { type: "string" },
                    api_key_id: { type: ["string", "null"] },
                    api_key_name: { type: "string" },
                    count: { type: "integer" },
                  },
                },
              },
              by_model: {
                type: "array",
                items: {
                  type: "object",
                  required: ["activity_href", "count", "model"],
                  properties: {
                    activity_href: { type: "string" },
                    count: { type: "integer" },
                    model: { type: "string" },
                  },
                },
              },
              by_provider: {
                type: "array",
                items: {
                  type: "object",
                  required: ["activity_href", "count", "provider"],
                  properties: {
                    activity_href: { type: "string" },
                    count: { type: "integer" },
                    provider: { type: "string" },
                  },
                },
              },
              by_workspace: {
                type: "array",
                items: {
                  type: "object",
                  required: ["activity_href", "workspace_name", "count"],
                  properties: {
                    activity_href: { type: "string" },
                    count: { type: "integer" },
                    workspace_id: { type: ["string", "null"] },
                    workspace_name: { type: "string" },
                    workspace_slug: { type: ["string", "null"] },
                  },
                },
              },
              recent: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "activity_href",
                    "api_key_name",
                    "code",
                    "created_at",
                    "generation_href",
                    "id",
                    "model",
                    "provider",
                    "status_code",
                  ],
                  properties: {
                    activity_href: { type: "string" },
                    api_key_id: { type: ["string", "null"] },
                    api_key_name: { type: "string" },
                    code: { type: "string" },
                    created_at: { type: "string", format: "date-time" },
                    generation_href: {
                      type: "string",
                      description:
                        "Direct generation metadata lookup for this rejected request.",
                    },
                    id: { type: "string" },
                    model: { type: "string" },
                    provider: { type: "string" },
                    status_code: { type: "string" },
                  },
                },
              },
              total: { type: "integer" },
              window_days: { type: "integer" },
            },
          },
          links: {
            type: "object",
            required: [
              "self",
              "billing_console",
              "settings",
              "alerts",
              "investigation",
              "export_csv",
              "export_json",
              "ledger",
              "receipts",
              "support_report",
              "auto_top_up_attempt",
              "payment_method_setup",
              "activity_guardrails",
            ],
            properties: {
              self: { type: "string" },
              billing_console: { type: "string" },
              settings: { type: "string" },
              alerts: { type: "string" },
              investigation: { type: "string" },
              export_csv: { type: "string" },
              export_json: { type: "string" },
              ledger: { type: "string" },
              receipts: { type: "string" },
              support_report: { type: "string" },
              auto_top_up_attempt: { type: "string" },
              payment_method_setup: { type: "string" },
              activity_guardrails: { type: "string" },
            },
          },
        },
      }),
    },
  },
  "/api/billing/key-risk-remediation": {
    get: {
      operationId: "previewBillingKeyRiskRemediation",
      summary: "Preview billing key risk remediation",
      description:
        "Session or management-key authenticated dry-run plan endpoint for API-key budget and quota risk remediation. It returns the selected key-risk queue, recommended patch requests, and POST bodies for dry-run review and reviewed apply automation.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "key_risk",
          "Optional key risk filter: all, budget_exhausted, missing_monthly_budget, or rate_limit_exhausted. Defaults to all.",
        ),
        queryParam(
          "support_action",
          "Optional key-risk support action filter: all, review_budget, review_limit, or api_key_limit_readiness_review. Defaults to all. Use api_key_limit_readiness_review when opening a remediation preview from support-action-log-limit-readiness-review.",
        ),
        queryParam(
          "source",
          "Optional support evidence source such as support_action_log_limit_readiness_review. The preview echoes source_handoff so operators can trace remediation back to readiness review receipts.",
        ),
      ],
      responses: jsonResponses({
        type: "object",
        required: [
          "object",
          "auth_type",
          "account_user_id",
          "key_risk",
          "support_action",
          "selected_queue",
          "source_handoff",
          "requested",
          "remediation_plan",
          "dry_run_request",
          "apply_request",
          "automation_next_input",
          "links",
          "next_action",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.key_risk_remediation_plan_preview"],
          },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          key_risk: {
            type: "string",
            enum: [
              "all",
              "budget_exhausted",
              "missing_monthly_budget",
              "rate_limit_exhausted",
            ],
          },
          support_action: {
            type: "string",
            enum: [
              "all",
              "review_budget",
              "review_limit",
              "api_key_limit_readiness_review",
            ],
          },
          selected_queue: { type: "boolean" },
          source_handoff: billingKeyRiskRemediationSourceHandoffSchema,
          requested: { type: "integer" },
          remediation_plan: {
            ...billingKeyRiskRemediationPlanSchema,
          },
          dry_run_request: {
            type: "object",
            required: ["method", "href", "body"],
            properties: {
              method: { type: "string", enum: ["POST"] },
              href: { type: "string" },
              body: { type: "object", additionalProperties: true },
            },
          },
          apply_request: {
            type: "object",
            required: ["method", "href", "body"],
            properties: {
              method: { type: "string", enum: ["POST"] },
              href: { type: "string" },
              body: { type: "object", additionalProperties: true },
            },
          },
          automation_next_input: {
            ...billingKeyRiskRemediationAutomationNextInputSchema,
          },
          links: {
            type: "object",
            required: [
              "activity",
              "alerts",
              "dashboard_keys",
              "guardrails",
              "key_management",
              "report",
              "support_report",
            ],
            properties: {
              activity: { type: "string" },
              alerts: { type: "string" },
              dashboard_keys: { type: "string" },
              guardrails: { type: "string" },
              key_management: { type: "string" },
              report: { type: "string" },
              support_report: { type: "string" },
            },
          },
          next_action: { type: "string" },
        },
      }),
    },
    post: {
      operationId: "applyBillingKeyRiskRemediation",
      summary: "Apply billing key risk remediation",
      description:
        "Session or management-key authenticated support endpoint for API-key budget and quota risk remediation. It defaults to dry-run; passing dry_run:false requires operator_approval that covers every patch id before applying key control changes and recording API-key audit events.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      requestBody: {
        required: false,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                dry_run: {
                  type: "boolean",
                  default: true,
                  description:
                    "Defaults to true. Set false only after reviewing the returned patch plan and filling operator_approval.",
                },
                key_risk: {
                  type: "string",
                  enum: [
                    "all",
                    "budget_exhausted",
                    "missing_monthly_budget",
                    "rate_limit_exhausted",
                  ],
                },
                support_action: {
                  type: "string",
                  enum: [
                    "all",
                    "review_budget",
                    "review_limit",
                    "api_key_limit_readiness_review",
                  ],
                },
                patch_requests: {
                  type: "array",
                  maxItems: 25,
                  items: {
                    type: "object",
                    required: ["id"],
                    properties: {
                      id: { type: "string" },
                      monthlyBudgetUsd: { type: "number", minimum: 0 },
                      requestsPerMinute: { type: "integer", minimum: 1 },
                      tokensPerMinute: { type: "integer", minimum: 1 },
                    },
                  },
                },
                operator_approval: {
                  ...billingKeyRiskOperatorApprovalSchema,
                },
              },
            },
          },
        },
      },
      responses: jsonResponses({
        type: "object",
        required: [
          "object",
          "auth_type",
          "account_user_id",
          "dry_run",
          "key_risk",
          "support_action",
          "requested",
          "approval_receipts",
          "reviewed_apply_request",
          "source_handoff",
          "receipt_summary",
          "automation_next_input",
          "applied",
          "skipped",
          "results",
          "links",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.key_risk_remediation_apply"],
          },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          dry_run: { type: "boolean" },
          key_risk: {
            type: "string",
            enum: [
              "all",
              "budget_exhausted",
              "missing_monthly_budget",
              "rate_limit_exhausted",
            ],
          },
          support_action: {
            type: "string",
            enum: [
              "all",
              "review_budget",
              "review_limit",
              "api_key_limit_readiness_review",
            ],
          },
          requested: { type: "integer" },
          applied: { type: "integer" },
          skipped: { type: "integer" },
          approval_receipts: {
            type: "array",
            items: billingKeyRiskApprovalReceiptSchema,
          },
          receipt_summary: billingKeyRiskReceiptSummarySchema,
          source_handoff: billingKeyRiskRemediationSourceHandoffSchema,
          reviewed_apply_request: {
            type: "object",
            required: [
              "dry_run",
              "key_risk",
              "operator_approval",
              "patch_requests",
              "support_action",
            ],
            properties: {
              dry_run: { type: "boolean", enum: [false] },
              key_risk: {
                type: "string",
                enum: [
                  "all",
                  "budget_exhausted",
                  "missing_monthly_budget",
                  "rate_limit_exhausted",
                ],
              },
              support_action: {
                type: "string",
                enum: ["all", "review_budget", "review_limit"],
              },
              operator_approval: {
                ...billingKeyRiskOperatorApprovalSchema,
              },
              patch_requests: {
                type: "array",
                maxItems: 25,
                items: {
                  type: "object",
                  required: ["id"],
                  properties: {
                    id: { type: "string" },
                    monthlyBudgetUsd: { type: "number", minimum: 0 },
                    requestsPerMinute: { type: "integer", minimum: 1 },
                    tokensPerMinute: { type: "integer", minimum: 1 },
                  },
                },
              },
            },
          },
          automation_next_input: {
            ...billingKeyRiskRemediationAutomationNextInputSchema,
          },
          results: {
            type: "array",
            items: {
              type: "object",
              required: ["object", "id", "status"],
              properties: {
                object: {
                  type: "string",
                  enum: ["billing.key_risk_remediation_result"],
                },
                id: { type: "string" },
                activity_href: { type: "string" },
                audit_href: { type: "string" },
                dashboard_href: { type: "string" },
                status: {
                  type: "string",
                  enum: ["dry_run", "applied", "not_found"],
                },
                recommended_patch: {
                  type: "object",
                  required: ["id"],
                  properties: {
                    id: { type: "string" },
                    monthlyBudgetUsd: { type: "number", minimum: 0 },
                    requestsPerMinute: { type: "integer", minimum: 1 },
                    tokensPerMinute: { type: "integer", minimum: 1 },
                  },
                },
                approval_receipt: billingKeyRiskApprovalReceiptSchema,
              },
            },
          },
          links: {
            type: "object",
            required: [
              "activity",
              "audit_evidence",
              "guardrails",
              "key_management",
              "dashboard_keys",
              "support_report",
            ],
            properties: {
              activity: { type: "string" },
              audit_evidence: { type: "string" },
              guardrails: { type: "string" },
              key_management: { type: "string" },
              dashboard_keys: { type: "string" },
              support_report: { type: "string" },
            },
          },
        },
      }),
    },
  },
  "/api/billing/key-risk-remediation/audit": {
    get: {
      operationId: "listBillingKeyRiskRemediationAuditEvidence",
      summary: "List billing key risk remediation audit evidence",
      description:
        "Session or management-key authenticated evidence endpoint for API-key budget and quota remediation applies. Returns recent billing.key_risk_remediation.apply audit events plus a 50+ item automation next-input package for the next 15-minute heartbeat.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "key_risk",
          "Optional key risk filter: all, budget_exhausted, missing_monthly_budget, or rate_limit_exhausted. Defaults to all.",
        ),
        queryParam(
          "support_action",
          "Optional key-risk support action filter: all, review_budget, or review_limit. Defaults to all.",
        ),
        queryParam(
          "target_api_key_id",
          "Optional target API key id to narrow audit evidence.",
        ),
        queryParam("limit", "Maximum audit events to inspect.", {
          type: "integer",
          minimum: 1,
          maximum: 100,
        }),
        queryParam("offset", "Audit event offset.", {
          type: "integer",
          minimum: 0,
        }),
      ],
      responses: jsonResponses({
        type: "object",
        required: [
          "object",
          "auth_type",
          "account_user_id",
          "action",
          "key_risk",
          "support_action",
          "limit",
          "offset",
          "returned",
          "receipt_summary",
          "total_matching_action_events",
          "has_more",
          "data",
          "automation_next_input",
          "links",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.key_risk_remediation_audit_evidence"],
          },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          action: {
            type: "string",
            enum: ["billing.key_risk_remediation.apply"],
          },
          key_risk: {
            type: "string",
            enum: [
              "all",
              "budget_exhausted",
              "missing_monthly_budget",
              "rate_limit_exhausted",
            ],
          },
          support_action: {
            type: "string",
            enum: ["all", "review_budget", "review_limit"],
          },
          target_api_key_id: { type: ["string", "null"] },
          limit: { type: "integer", minimum: 1, maximum: 100 },
          offset: { type: "integer", minimum: 0 },
          returned: { type: "integer", minimum: 0 },
          receipt_summary: billingKeyRiskReceiptSummarySchema,
          total_matching_action_events: { type: "integer", minimum: 0 },
          has_more: { type: "boolean" },
          data: {
            type: "array",
            items: {
              type: "object",
              required: [
                "id",
                "action",
                "approval_receipt",
                "created_at",
                "metadata",
                "evidence_hrefs",
              ],
              properties: {
                id: { type: "string" },
                action: {
                  type: "string",
                  enum: ["billing.key_risk_remediation.apply"],
                },
                actorApiKeyId: { type: ["string", "null"] },
                targetApiKeyId: { type: ["string", "null"] },
                createdAt: { type: "string", format: "date-time" },
                created_at: { type: "string", format: "date-time" },
                metadata: { type: "object", additionalProperties: true },
                approval_receipt: billingKeyRiskApprovalReceiptSchema,
                evidence_hrefs: {
                  type: "object",
                  required: [
                    "activity_href",
                    "audit_href",
                    "dashboard_key_href",
                  ],
                  properties: {
                    activity_href: { type: "string" },
                    audit_href: { type: "string" },
                    dashboard_key_href: { type: "string" },
                  },
                },
              },
            },
          },
          automation_next_input: {
            type: "object",
            required: [
              "object",
              "automation_id",
              "account_user_id",
              "minimum_meaningful_items",
              "work_mode",
              "priority",
              "next_entrypoint_href",
              "required_work_items",
              "receipt_summary",
              "verification",
              "links",
              "risks",
              "next_candidate_slices",
              "structured_handoff",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing.key_risk_remediation_audit_next_input"],
              },
              automation_id: { type: "string", enum: ["openrouter"] },
              account_user_id: { type: "string" },
              minimum_meaningful_items: { type: "integer", minimum: 50 },
              work_mode: {
                type: "string",
                enum: ["full_15_minute_product_slice"],
              },
              priority: { type: "string" },
              next_entrypoint_href: { type: "string" },
              required_work_items: {
                type: "array",
                minItems: 50,
                items: { type: "string" },
              },
              verification: {
                type: "object",
                required: ["commands", "expected_signal"],
                properties: {
                  commands: { type: "array", items: { type: "string" } },
                  expected_signal: { type: "string" },
                },
              },
              links: { type: "object", additionalProperties: true },
              receipt_summary: billingKeyRiskReceiptSummarySchema,
              risks: { type: "array", items: { type: "string" } },
              next_candidate_slices: {
                type: "array",
                items: { type: "object", additionalProperties: true },
              },
              structured_handoff: { type: "string" },
            },
          },
          links: {
            type: "object",
            required: [
              "self",
              "dashboard_keys",
              "guardrails",
              "remediation_preview",
              "support_ticket_manifest",
            ],
            properties: {
              self: { type: "string" },
              dashboard_keys: { type: "string" },
              guardrails: { type: "string" },
              remediation_preview: { type: "string" },
              support_ticket_manifest: { type: "string" },
            },
          },
        },
      }),
    },
  },
  "/api/billing/support-tickets": {
    get: {
      operationId: "listBillingSupportTicketQueues",
      summary: "List billing support-ticket queues",
      description:
        "Session or management-key authenticated support-ticket manifest. It lists the paid usage, receipt evidence, and API-key risk queues that can produce normalized billing support-ticket drafts.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "format",
          "Response format: json, markdown, csv, ticket, runbook, next-input, next-input-markdown, next-input-csv, runtime-manifest, runtime-blockers, runtime-blockers-markdown, runtime-blockers-csv, runtime-remediation-plan, runtime-remediation-plan-markdown, runtime-remediation-plan-csv, routing-diagnostic, routing-diagnostic-markdown, routing-diagnostic-csv, routing-diagnostic-ticket, work-order, work-order-markdown, work-order-csv, operator-checklist, operator-checklist-markdown, operator-checklist-jsonl, operator-checklist-csv, operator-dispatch, operator-dispatch-markdown, operator-dispatch-jsonl, operator-dispatch-csv, operator-dispatch-report, operator-dispatch-report-markdown, operator-dispatch-report-csv, operator-brief, operator-brief-markdown, operator-brief-csv, operator-ready-pack, operator-ready-pack-markdown, operator-ready-pack-csv, operator-ready-pack-report, operator-ready-pack-report-markdown, operator-ready-pack-report-csv, operator-apply-request-pack, operator-apply-request-pack-markdown, operator-apply-request-pack-csv, support-ticket-action-pack, support-ticket-action-pack-markdown, support-ticket-action-pack-csv, support-ticket-final-handoff, support-ticket-final-handoff-markdown, support-ticket-final-handoff-csv, support-ticket-final-timeline, support-ticket-final-timeline-markdown, support-ticket-final-timeline-csv, support-ticket-final-timeline-attachment-pack, support-ticket-final-timeline-attachment-pack-markdown, support-ticket-final-timeline-attachment-pack-csv, support-ticket-final-audit-pack, support-ticket-final-audit-pack-markdown, support-ticket-final-audit-pack-csv, support-action-log, support-action-log-markdown, support-action-log-csv, support-action-log-limit-readiness-review, support-action-log-limit-readiness-review-markdown, support-action-log-limit-readiness-review-csv, support-action-log-production-launch-review, support-action-log-production-launch-review-markdown, support-action-log-production-launch-review-csv, support-action-log-redaction-review, support-action-log-redaction-review-markdown, support-action-log-redaction-review-csv, support-action-log-redaction-review-closeout-batch, support-action-log-redaction-review-closeout-batch-markdown, support-action-log-redaction-review-closeout-batch-csv, support-closeout-log, support-closeout-log-markdown, support-closeout-log-csv, support-closeout-audit-summary, support-closeout-audit-summary-markdown, support-closeout-audit-summary-csv, support-closeout-reconciliation, support-closeout-reconciliation-markdown, support-closeout-reconciliation-csv, support-closeout-batch-history, support-closeout-batch-history-markdown, support-closeout-batch-history-csv, operator-execution-receipt, operator-execution-receipt-markdown, operator-execution-receipt-csv, operator-execution-status-overrides, operator-execution-status-overrides-markdown, operator-execution-status-overrides-csv, operator-execution-status-overrides-report, operator-execution-status-overrides-report-markdown, operator-execution-status-overrides-report-csv, operator-execution-status-overrides-brief, operator-execution-status-overrides-brief-markdown, or operator-execution-status-overrides-brief-csv. Defaults to json. Use support-ticket-final-handoff to return final close/hold support-ticket handoff rows with blocked receipt repair_prefill_request payloads, final_ticket_decision, and ticket-state evidence links; use support-ticket-final-handoff-markdown or support-ticket-final-handoff-csv to download that handoff. Use support-ticket-final-timeline to return final apply and replay handoff closeout-log events in ticket audit order; use support-ticket-final-timeline-markdown or support-ticket-final-timeline-csv to download the timeline. Use support-ticket-final-timeline-attachment-pack with a specific final_handoff_receipt_id to bundle JSON, Markdown, CSV, and source closeout-log evidence links for one final receipt. Use support-ticket-final-audit-pack to combine receipt-level timeline evidence, attachment-pack links, coverage_status, closeout_ready, and operator_decision into one final close/hold audit export; use support-ticket-final-audit-pack-markdown or support-ticket-final-audit-pack-csv to download it. Use support-action-log-limit-readiness-review to split Dashboard-submitted API key limit readiness receipts into clear closeout rows and review_required budget/RPM/BYOK remediation rows; use support-action-log-limit-readiness-review-markdown or support-action-log-limit-readiness-review-csv to download that queue. Use support-action-log-production-launch-review to split authenticated-smoke action-log receipts into attachable launch evidence, blocked launch rows, and diagnostic-only rows; use support-action-log-production-launch-review-markdown or support-action-log-production-launch-review-csv to download that queue. Use support-action-log-redaction-review to return operator decisions, closeout request bodies, and redacted field evidence for API key smoke/probe support receipts; use support-action-log-redaction-review-closeout-batch to return only the executable closeout batch request plus post-batch reconciliation expectation; use support-action-log-redaction-review-markdown, support-action-log-redaction-review-csv, support-action-log-redaction-review-closeout-batch-markdown, or support-action-log-redaction-review-closeout-batch-csv to download those queues. Other formats preserve their existing billing support, automation, routing diagnostic, support closeout, and operator execution behaviors.",
        ),
        queryParam(
          "work_item_status",
          "Optional operator checklist item status filter: all, ready, blocked, or done. Defaults to all and only applies to operator-checklist formats.",
        ),
        queryParam(
          "receipt_item_status",
          "Optional operator execution receipt item status filter: all, pending, completed, blocked, or failed. Defaults to all and applies to operator-execution-receipt and operator-execution-status-overrides formats so automation can poll pending work separately from completed or blocked receipts.",
        ),
        queryParam(
          "category",
          "Optional queue category filter: all, paid_usage, receipt, or api_key_risk. Defaults to all.",
        ),
        queryParam(
          "severity",
          "Optional queue severity filter: all, info, or warning. Defaults to all.",
        ),
        queryParam(
          "support_action",
          "Optional support action filter such as review_budget, review_limit, reconcile_stripe_receipt, api_key_create_failure, api_key_models_probe_failure, api_key_authenticated_smoke, api_key_limit_readiness_review, or all. Defaults to all. Use api_key_models_probe_failure with support-action-log formats to review Dashboard-submitted /v1/models probe receipts, api_key_authenticated_smoke to review Dashboard-submitted authenticated create-key smoke receipts without plaintext API keys, and api_key_limit_readiness_review to review Dashboard-submitted API key budget/RPM/BYOK limit readiness receipts.",
        ),
        queryParam(
          "action_log_id",
          "Optional durable support action-log id filter. Defaults to all and applies to support-action-log JSON, Markdown, and CSV formats so retry outcome receipts can link back to the exact original API key failure receipt.",
        ),
        queryParam(
          "apply_status",
          "Optional durable support action-log filter: all, dry_run_recorded, or recorded. Defaults to all and only applies to support-action-log formats.",
        ),
        queryParam(
          "retry_action",
          "Optional durable support action-log retry guidance filter: all, refresh_session, retry_create_key, or check_readiness. Defaults to all and applies to support-action-log JSON, Markdown, and CSV formats for API key create failure receipts.",
        ),
        queryParam(
          "retry_allowed",
          "Optional durable support action-log retry guidance boolean filter: all, true, or false. Defaults to all and applies to support-action-log JSON, Markdown, and CSV formats for API key create failure receipts.",
        ),
        queryParam(
          "redaction_status",
          "Optional durable support action-log secret redaction filter: all, redacted, or clean. Defaults to all and applies to support-action-log JSON, Markdown, CSV, and support-action-log-redaction-review formats for API key smoke/probe receipts so operators can isolate receipts where plaintextKey, api_key, or Authorization fields were stripped.",
        ),
        queryParam(
          "production_launch_status",
          "Optional durable support action-log production launch evidence filter: all, ready_for_launch, not_ready_for_launch, or not_applicable. Defaults to all and applies to support-action-log JSON, Markdown, CSV, and support-action-log-redaction-review formats so operators can isolate authenticated-smoke evidence that is launch-ready from evidence blocked by missing endpoint proof, audit verification, dry-run state, or redacted secret fields.",
        ),
        queryParam(
          "action_type",
          "Optional durable support closeout-log action type filter. Defaults to all and applies to support-closeout-log JSON, Markdown, and CSV formats so support leads can isolate record_final_timeline_attachment_coverage receipts or record_external_ticket_bulk_handoff_result rows from replay, final handoff, and generic closeout evidence.",
        ),
        queryParam(
          "applied_status",
          "Optional durable support closeout-log filter: all, blocked, or recorded. Defaults to all and applies to support-closeout-log, support-ticket-final-timeline, support-closeout-audit-summary, support-closeout-reconciliation, and support-closeout-batch-history formats.",
        ),
        queryParam(
          "closeout_status",
          "Optional durable support action-log or closeout-log closeout filter: all, ready_to_close, dry_run_only, missing_required_evidence, or missing_audit_verification. Defaults to all and applies to support-action-log, support-closeout-log, support-closeout-audit-summary, support-closeout-reconciliation, and support-closeout-batch-history formats.",
        ),
        queryParam(
          "expected_close_ready_count",
          "Optional post-batch verification expectation for support-closeout-reconciliation. When present, the response includes a verification_gate_evaluation that passes only when close_ready matches this count and replay/evidence/audit blockers are zero.",
        ),
        queryParam(
          "replay_audit_status",
          "Optional support closeout batch-history replay audit filter: all, replayed_recorded, unresolved_blocked, mixed_replay, or no_replay_needed. Defaults to all and applies to support-closeout-batch-history formats.",
        ),
        queryParam(
          "replay_handoff_decision",
          "Optional durable support closeout-log replay handoff decision filter: all, close_ticket, or hold_ticket. Defaults to all and applies to support-closeout-log and support-ticket-final-timeline JSON, Markdown, and CSV formats so support leads can isolate replay handoff closure evidence from hold-open evidence.",
        ),
        queryParam(
          "final_handoff_receipt_id",
          "Optional durable support closeout-log final handoff apply receipt filter. Defaults to all and applies to support-closeout-log, support-ticket-final-timeline, and support-ticket-final-audit-pack JSON, Markdown, and CSV formats so support leads can audit exactly which closeout-log rows were written by a final support-ticket close/hold apply receipt.",
        ),
        queryParam(
          "final_audit_gate_receipt_id",
          "Optional durable support closeout-log final audit gate receipt filter. Defaults to all and applies to support-closeout-log, support-closeout-audit-summary, and support-closeout-reconciliation JSON, Markdown, and CSV formats so support leads can audit exactly which closeout-log rows were written by apply_support_ticket_final_audit_gate.",
        ),
        queryParam(
          "final_audit_gate_status",
          "Optional durable support closeout-log final audit gate status filter: all, ready_to_close, hold_open, coverage_required, repair_required, or empty. Defaults to all and applies to support-closeout-log, support-closeout-audit-summary, and support-closeout-reconciliation JSON, Markdown, and CSV formats so support leads can isolate final audit gate close, hold, coverage, and repair outcomes.",
        ),
        queryParam(
          "final_ticket_decision",
          "Optional durable support closeout-log final handoff decision filter: all, close_ticket, or hold_ticket. Defaults to all and applies to support-closeout-log, support-ticket-final-timeline, and support-ticket-final-audit-pack JSON, Markdown, and CSV formats so support leads can isolate final close-ticket apply receipts from held-open blocker receipts.",
        ),
        queryParam(
          "final_ticket_state",
          "Optional durable support closeout-log final handoff ticket-state filter: all, closed, held_open, or blocked. Defaults to all and applies to support-closeout-log, support-ticket-final-timeline, and support-ticket-final-audit-pack JSON, Markdown, and CSV formats so support leads can isolate final closed-ticket receipts from held-open or blocked receipts.",
        ),
        queryParam(
          "limit",
          "Optional durable support action-log or closeout-log limit from 1 to 100. Defaults to 50 and applies to support-action-log, support-closeout-log, support-closeout-audit-summary, support-closeout-reconciliation, and support-closeout-batch-history formats.",
        ),
      ],
      responses: csvMarkdownTicketRunbookAndJsonResponses({
        type: "object",
        required: [
          "object",
          "generated_at",
          "auth_type",
          "account_user_id",
          "summary",
          "action_plan",
          "filters",
          "queues",
          "links",
        ],
        properties: {
          object: {
            type: "string",
            enum: ["billing.support_ticket_manifest"],
          },
          generated_at: { type: "string", format: "date-time" },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          summary: {
            type: "object",
            required: [
              "total_queues",
              "warning_queues",
              "paid_usage_queues",
              "receipt_queues",
              "api_key_risk_queues",
            ],
            properties: {
              total_queues: { type: "integer" },
              warning_queues: { type: "integer" },
              paid_usage_queues: { type: "integer" },
              receipt_queues: { type: "integer" },
              api_key_risk_queues: { type: "integer" },
            },
          },
          action_plan: {
            type: "object",
            required: [
              "object",
              "next_action",
              "primary_queue",
              "recommended_order",
              "exports",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing.support_ticket_manifest_action_plan"],
              },
              next_action: { type: "string" },
              primary_queue: {
                type: ["object", "null"],
                additionalProperties: true,
              },
              recommended_order: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    category: { type: "string" },
                    count: { type: ["integer", "null"] },
                    name: { type: "string" },
                    automation_href: {
                      type: ["string", "null"],
                      description:
                        "Direct automation endpoint for this recommended queue; API-key risk queues point at GET /api/billing/key-risk-remediation dry-run plans.",
                    },
                    audit_evidence_href: {
                      type: ["string", "null"],
                      description:
                        "Direct remediation apply audit evidence endpoint; API-key risk queues point at GET /api/billing/key-risk-remediation/audit.",
                    },
                    recent_events: billingSupportTicketRecentEventsSchema,
                    remediation_closure_action:
                      billingSupportTicketRemediationClosureActionSchema,
                    remediation_receipt_closure:
                      billingSupportTicketRemediationReceiptClosureSchema,
                    remediation_review:
                      billingSupportTicketRemediationReviewSchema,
                    queue_href: { type: ["string", "null"] },
                    reason: { type: ["string", "null"] },
                    resolve_href: { type: ["string", "null"] },
                    severity: { type: "string" },
                    support_action: { type: ["string", "null"] },
                    ticket_href: { type: ["string", "null"] },
                  },
                },
              },
              exports: {
                type: "object",
                required: [
                  "json_href",
                  "csv_href",
                  "markdown_href",
                  "routing_diagnostic_href",
                  "routing_diagnostic_markdown_href",
                  "routing_diagnostic_csv_href",
                  "routing_diagnostic_ticket_href",
                  "runtime_manifest_href",
                  "work_order_href",
                  "operator_checklist_href",
                  "operator_checklist_markdown_href",
                  "operator_checklist_jsonl_href",
                  "operator_checklist_csv_href",
                  "operator_dispatch_href",
                  "operator_dispatch_markdown_href",
                  "operator_dispatch_jsonl_href",
                  "operator_dispatch_csv_href",
                  "operator_apply_request_pack_href",
                  "operator_apply_request_pack_markdown_href",
                  "operator_apply_request_pack_csv_href",
                  "operator_execution_receipt_href",
                  "operator_execution_receipt_markdown_href",
                  "operator_execution_receipt_csv_href",
                  "operator_execution_status_overrides_href",
                  "operator_execution_status_overrides_markdown_href",
                  "operator_execution_status_overrides_csv_href",
                  "operator_execution_status_overrides_report_href",
                  "operator_execution_status_overrides_report_markdown_href",
                  "operator_execution_status_overrides_report_csv_href",
                  "operator_execution_status_overrides_brief_href",
                  "operator_execution_status_overrides_brief_markdown_href",
                  "operator_execution_status_overrides_brief_csv_href",
                  "runbook_href",
                  "next_input_href",
                  "next_input_markdown_href",
                  "next_input_csv_href",
                  "ticket_href",
                ],
                properties: {
                  json_href: { type: "string" },
                  csv_href: { type: "string" },
                  markdown_href: { type: "string" },
                  routing_diagnostic_href: { type: "string" },
                  routing_diagnostic_markdown_href: { type: "string" },
                  routing_diagnostic_csv_href: { type: "string" },
                  routing_diagnostic_ticket_href: { type: "string" },
                  runtime_manifest_href: { type: "string" },
                  work_order_href: { type: "string" },
                  operator_checklist_href: { type: "string" },
                  operator_checklist_markdown_href: { type: "string" },
                  operator_checklist_jsonl_href: { type: "string" },
                  operator_checklist_csv_href: { type: "string" },
                  operator_dispatch_href: { type: "string" },
                  operator_dispatch_markdown_href: { type: "string" },
                  operator_dispatch_jsonl_href: { type: "string" },
                  operator_dispatch_csv_href: { type: "string" },
                  operator_apply_request_pack_href: { type: "string" },
                  operator_apply_request_pack_markdown_href: {
                    type: "string",
                  },
                  operator_apply_request_pack_csv_href: { type: "string" },
                  operator_execution_receipt_href: { type: "string" },
                  operator_execution_receipt_markdown_href: { type: "string" },
                  operator_execution_receipt_csv_href: { type: "string" },
                  operator_execution_status_overrides_href: { type: "string" },
                  operator_execution_status_overrides_markdown_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_csv_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_report_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_report_markdown_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_report_csv_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_brief_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_brief_markdown_href: {
                    type: "string",
                  },
                  operator_execution_status_overrides_brief_csv_href: {
                    type: "string",
                  },
                  runbook_href: { type: "string" },
                  next_input_href: { type: "string" },
                  next_input_markdown_href: { type: "string" },
                  next_input_csv_href: { type: "string" },
                  ticket_href: { type: "string" },
                },
              },
            },
          },
          filters: {
            type: "object",
            required: ["category", "severity", "support_action"],
            properties: {
              category: {
                type: "string",
                enum: ["all", "api_key_risk", "paid_usage", "receipt"],
              },
              severity: { type: "string", enum: ["all", "info", "warning"] },
              support_action: { type: "string" },
            },
          },
          queues: {
            type: "array",
            items: {
              type: "object",
              required: [
                "object",
                "category",
                "name",
                "support_action",
                "reason",
                "count",
                "severity",
                "source_endpoint",
                "automation_href",
                "audit_evidence_href",
                "recent_events",
                "closeout_replay_handoff",
                "remediation_closure_action",
                "remediation_receipt_closure",
                "remediation_review",
                "queue_href",
                "ticket_href",
                "csv_href",
                "report_href",
                "resolve_href",
                "suggested_next_action",
              ],
              properties: {
                object: {
                  type: "string",
                  enum: ["billing.support_ticket_manifest_entry"],
                },
                category: {
                  type: "string",
                  enum: ["api_key_risk", "paid_usage", "receipt"],
                },
                name: { type: "string" },
                support_action: { type: ["string", "null"] },
                reason: { type: ["string", "null"] },
                count: { type: ["integer", "null"] },
                severity: { type: "string", enum: ["info", "warning"] },
                source_endpoint: { type: "string" },
                automation_href: {
                  type: ["string", "null"],
                  description:
                    "Direct automation endpoint for this queue; API-key risk queues point at GET /api/billing/key-risk-remediation dry-run plans.",
                },
                audit_evidence_href: {
                  type: ["string", "null"],
                  description:
                    "Direct remediation apply audit evidence endpoint; API-key risk queues point at GET /api/billing/key-risk-remediation/audit.",
                },
                recent_events: billingSupportTicketRecentEventsSchema,
                closeout_replay_handoff:
                  billingSupportTicketCloseoutReplayHandoffSchema,
                remediation_closure_action:
                  billingSupportTicketRemediationClosureActionSchema,
                remediation_receipt_closure:
                  billingSupportTicketRemediationReceiptClosureSchema,
                remediation_review: billingSupportTicketRemediationReviewSchema,
                queue_href: { type: ["string", "null"] },
                ticket_href: {
                  type: ["string", "null"],
                  description:
                    "Direct endpoint that returns application/vnd.ai-gateway.billing-ticket+json for this queue.",
                },
                csv_href: { type: ["string", "null"] },
                report_href: { type: ["string", "null"] },
                resolve_href: { type: ["string", "null"] },
                suggested_next_action: { type: ["string", "null"] },
              },
            },
          },
          links: {
            type: "object",
            required: [
              "self",
              "investigation_href",
              "report_href",
              "billing_console_href",
              "alert_follow_up_href",
              "receipt_all_href",
              "guardrails_href",
            ],
            properties: {
              self: { type: "string" },
              investigation_href: { type: ["string", "null"] },
              report_href: { type: ["string", "null"] },
              billing_console_href: { type: ["string", "null"] },
              alert_follow_up_href: { type: ["string", "null"] },
              receipt_all_href: { type: ["string", "null"] },
              guardrails_href: { type: ["string", "null"] },
            },
          },
        },
      }),
    },
    post: {
      operationId: "applyBillingSupportTicketOperatorRequest",
      summary: "Record billing support operator apply receipt",
      description:
        "Session or management-key authenticated support operator endpoint. It consumes one operator-apply-request-pack item, records a structured close_ticket, reopen_queue, or wait_for_receipt receipt, persists non-blocked receipts into the durable support action log, and returns audit verification plus support_action_log closeout readiness evidence for the next support action.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "category",
          "Optional queue category filter. Defaults to api_key_risk for operator apply receipts.",
        ),
        queryParam(
          "severity",
          "Optional queue severity filter. Defaults to warning.",
        ),
        queryParam(
          "support_action",
          "Optional support action filter such as review_budget, review_limit, or all. Defaults to all.",
        ),
      ],
      requestBody: jsonRequestBody({
        type: "object",
        required: ["action"],
        properties: {
          action: {
            type: "string",
            enum: [
              "apply_operator_request",
              "apply_closeout_action",
              "apply_closeout_batch",
              "dispatch_limit_readiness_remediation",
              "apply_closeout_replay_handoff",
              "record_api_key_create_failure",
              "record_api_key_models_probe_failure",
              "record_api_key_authenticated_smoke_result",
              "record_api_key_limit_readiness_review",
              "record_api_key_retry_outcome",
              "record_support_ticket_replay_receipt_action",
              "apply_support_ticket_final_handoff",
              "record_final_timeline_attachment_coverage",
              "apply_support_ticket_final_audit_gate",
              "record_external_ticket_bulk_handoff_result",
              "reconcile_closeout_history",
            ],
          },
          action_log_id: {
            type: "string",
            description:
              "Required when action=apply_closeout_action. Use support_action_log.closeout_action.request_body.action_log_id.",
          },
          closeout_action: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "attach_evidence",
              "close_ticket",
              "rerun_apply",
            ],
            description:
              "Required when action=apply_closeout_action. Must match support_action_log.closeout_action.action.",
          },
          closeout_status: {
            type: "string",
            enum: [
              "ready_to_close",
              "dry_run_only",
              "missing_required_evidence",
              "missing_audit_verification",
            ],
            description:
              "Required when action=apply_closeout_action. Must match support_action_log.closeout_readiness.status.",
          },
          lead_decision: {
            type: "string",
            enum: [
              "attach_audit_verification",
              "close_ready",
              "replay_blocked_receipts",
            ],
            description:
              "Optional when action=apply_closeout_batch. Defaults to close_ready and maps reconciliation rows to close-ticket or replay actions.",
          },
          selected_receipt_ids: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional when action=apply_closeout_batch. Selects closeout reconciliation rows by source closeout receipt id.",
          },
          selected_action_log_ids: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional when action=apply_closeout_batch or action=dispatch_limit_readiness_remediation. Selects closeout reconciliation rows or API-key limit readiness action-log rows by action log id.",
          },
          select_all_matching: {
            type: "boolean",
            description:
              "Optional when action=apply_closeout_batch. Requires explicit true to batch apply all rows matching filters and lead_decision.",
          },
          source_batch_id: {
            type: "string",
            description:
              "Required when action=apply_closeout_replay_handoff. Selects the closeout batch-history row whose replay audit status drives the close/hold receipt.",
          },
          source_child_receipt_ids: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional when action=apply_closeout_replay_handoff. Must be a subset of the selected batch-history child receipt ids.",
          },
          replay_audit_status: {
            type: "string",
            enum: ["mixed_replay", "replayed_recorded", "unresolved_blocked"],
            description:
              "Optional guard when action=apply_closeout_replay_handoff. Must match the selected batch-history replay audit status.",
          },
          expected_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
            description:
              "Optional guard when action=apply_closeout_replay_handoff. replayed_recorded with no unresolved child receipts closes; mixed or unresolved replay holds.",
          },
          diagnostic: {
            type: "object",
            additionalProperties: true,
            description:
              "Required when action=record_api_key_create_failure. Must be the dashboard.api_key_create_failure_diagnostic object generated after a failed dashboard API key create request.",
          },
          probe_receipt: {
            type: "object",
            additionalProperties: true,
            description:
              "Required when action=record_api_key_models_probe_failure. Must be the dashboard_api_key_models_probe_receipt object generated by the Dashboard /v1/models probe and must not include the plaintext API key.",
          },
          smoke_result: {
            type: "object",
            additionalProperties: true,
            description:
              "Required when action=record_api_key_authenticated_smoke_result. Must be the dashboard_api_key_create_authenticated_smoke_result object generated by the authenticated Dashboard create-key smoke and must not include plaintext API keys or Authorization headers.",
          },
          key_limit_summary: {
            type: "object",
            additionalProperties: true,
            description:
              "Required when action=record_api_key_limit_readiness_review. Must be the dashboard_api_key_limit_summary object from GET /api/keys readiness.",
          },
          key_limit_support: {
            type: "object",
            additionalProperties: true,
            description:
              "Required when action=record_api_key_limit_readiness_review. Must be the dashboard_api_key_limit_support object from GET /api/keys readiness.",
          },
          retry_action: {
            type: "string",
            enum: ["check_readiness", "refresh_session", "retry_create_key"],
            description:
              "Required when action=record_api_key_retry_outcome. Copies the retry_guidance.recommended_action from the source API key create failure receipt.",
          },
          retry_outcome: {
            type: "string",
            enum: [
              "key_created",
              "readiness_blocked",
              "retry_failed",
              "session_refresh_required",
            ],
            description:
              "Required when action=record_api_key_retry_outcome. key_created marks the support ticket close-ready; blocked outcomes preserve evidence and keep it open.",
          },
          source_action_log_id: {
            type: ["string", "null"],
            description:
              "Optional when action=record_api_key_retry_outcome. Durable support action-log id for the original record_api_key_create_failure receipt.",
          },
          replay_handoff_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
            description:
              "Required when action=record_support_ticket_replay_receipt_action or action=apply_support_ticket_final_handoff. Selects whether the persisted ticket action receipt closes the support ticket or holds it open.",
          },
          final_ticket_decision: {
            type: "string",
            enum: ["close_ticket", "hold_ticket"],
            description:
              "Required when action=apply_support_ticket_final_handoff. Must match replay_handoff_decision and records the final ticket-state audit receipt.",
          },
          durable_closeout_log_entry_ids: {
            type: "array",
            items: { type: "string" },
            description:
              "Required when action=apply_support_ticket_final_handoff. Use support-ticket-final-handoff ticket_state_apply_request.body.durable_closeout_log_entry_ids.",
          },
          expected_persisted_status: {
            type: "string",
            enum: ["recorded"],
            description:
              "Required when action=apply_support_ticket_final_handoff. Guards against closing tickets before replay receipts are persisted.",
          },
          final_handoff_receipt_id: {
            type: "string",
            description:
              "Required when action=record_final_timeline_attachment_coverage. Selects the final handoff receipt whose attachment pack is being verified.",
          },
          required_attachment_hrefs: {
            type: "array",
            items: { type: "string" },
            description:
              "Required when action=record_final_timeline_attachment_coverage. Usually copied from support-ticket-final-timeline-attachment-pack.coverage_verification_request.body.",
          },
          verified_attachment_hrefs: {
            type: "array",
            items: { type: "string" },
            description:
              "Required when action=record_final_timeline_attachment_coverage. Must include every required final timeline attachment href to record a close-ready coverage receipt.",
          },
          expected_gate_status: {
            type: "string",
            enum: [
              "empty",
              "ready_to_close",
              "hold_open",
              "coverage_required",
              "repair_required",
            ],
            description:
              "Optional when action=apply_support_ticket_final_audit_gate. Guards the final audit pack gate before recording a close, hold, or blocked receipt.",
          },
          final_handoff_receipt_ids: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional when action=apply_support_ticket_final_audit_gate. Defaults to every receipt in support-ticket-final-audit-pack.",
          },
          action_rows: {
            type: "array",
            items: { type: "object", additionalProperties: true },
            description:
              "Required when action=record_external_ticket_bulk_handoff_result. Copy from support-closeout-audit-summary external_ticket_bulk_handoff.action_rows after processing external close, hold, repair, or blocked-ticket actions.",
          },
          recommended_ticket_action: {
            type: "string",
            enum: [
              "attach_receipts_and_close_ticket",
              "attach_receipts_and_hold_ticket",
            ],
            description:
              "Required when action=record_support_ticket_replay_receipt_action. Must match replay_handoff_decision.",
          },
          source_batch_ids: {
            type: "array",
            items: { type: "string" },
            description:
              "Required when action=record_support_ticket_replay_receipt_action. Source support-closeout batch ids from support-ticket-action-pack.",
          },
          request_item_rank: {
            type: "integer",
            minimum: 1,
            description:
              "Rank from operator-apply-request-pack request_items. Preferred selector.",
          },
          queue_name: {
            type: "string",
            description:
              "Fallback selector when request_item_rank is not supplied.",
          },
          support_action: {
            type: "string",
            description:
              "Fallback selector such as review_budget or review_limit.",
          },
          expected_status: {
            type: "string",
            enum: ["wait_for_receipt", "close_ticket", "reopen_queue"],
          },
          dry_run: {
            type: "boolean",
            description:
              "Defaults to true. Set false to persist a non-dry-run support action-log receipt without mutating business state, or to mark a limit-readiness remediation dispatch as operator-recorded.",
          },
          operator_note: { type: "string" },
          evidence_hrefs: { type: "array", items: { type: "string" } },
          applied_status: {
            type: "string",
            enum: ["all", "blocked", "recorded"],
            description:
              "Optional when action=reconcile_closeout_history or action=dispatch_limit_readiness_remediation. Filters closeout receipts or source API-key limit readiness action-log entries by recorded or blocked apply status.",
          },
          expected_close_ready_count: {
            type: "integer",
            minimum: 0,
            description:
              "Optional when action=reconcile_closeout_history. Drives verification_gate_evaluation expected_summary.close_ready for post-batch closeout verification.",
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            description:
              "Optional when action=reconcile_closeout_history or action=dispatch_limit_readiness_remediation. Defaults to 50.",
          },
          operator_apply_request:
            billingSupportTicketRemediationClosureActionRequestSchema,
        },
      }),
      responses: {
        "200": {
          description:
            "Operator apply receipt was persisted in the durable support action log.",
          content: {
            "application/vnd.ai-gateway.operator-apply-receipt+json": {
              schema: automationOperatorApplyReceiptSchema,
            },
            "application/vnd.ai-gateway.support-closeout-receipt+json": {
              schema: supportCloseoutReceiptSchema,
            },
            "application/vnd.ai-gateway.support-closeout-batch-receipt+json": {
              schema: supportCloseoutBatchReceiptSchema,
            },
            "application/vnd.ai-gateway.limit-readiness-remediation-dispatch-receipt+json":
              {
                schema: {
                  type: "object",
                  additionalProperties: true,
                  required: [
                    "object",
                    "action",
                    "apply_status",
                    "dispatch_ready",
                    "dispatch_execution_gate",
                    "source_review_pack",
                    "clear_closeout_dispatch",
                    "remediation_dispatch",
                    "operator_runbook",
                    "support_action_log",
                    "next_operator_step",
                    "next_heartbeat_input",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: [
                        "billing_support_limit_readiness_remediation_dispatch_receipt",
                      ],
                    },
                    action: {
                      type: "string",
                      enum: ["dispatch_limit_readiness_remediation"],
                    },
                    apply_status: {
                      type: "string",
                      enum: ["blocked", "dry_run_recorded", "recorded"],
                    },
                    dry_run: { type: "boolean" },
                    dispatch_ready: { type: "boolean" },
                    blocked_reasons: {
                      type: "array",
                      items: { type: "string" },
                    },
                    dispatch_execution_gate: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "audit_verification_required",
                        "blocked_until",
                        "clear_closeout_ready",
                        "remediation_approval_required",
                        "ticket_close_allowed_now",
                        "next_operator_step",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_limit_readiness_dispatch_execution_gate",
                          ],
                        },
                        audit_verification_href: { type: "string" },
                        audit_verification_required: { type: "boolean" },
                        blocked_until: {
                          type: "array",
                          items: { type: "string" },
                        },
                        clear_closeout_action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                        clear_closeout_ready: { type: "boolean" },
                        remediation_action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                        remediation_approval_required: { type: "boolean" },
                        ticket_close_allowed_now: { type: "boolean" },
                        next_operator_step: { type: "string" },
                      },
                    },
                    selected_scope: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "selected_action_log_ids",
                        "matched_action_log_ids",
                        "missing_selected_action_log_ids",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_limit_readiness_remediation_dispatch_scope",
                          ],
                        },
                        selected_action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                        matched_action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                        missing_selected_action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                      },
                    },
                    source_review_pack: {
                      type: "object",
                      additionalProperties: true,
                      required: ["object", "summary", "export_hrefs"],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_action_log_limit_readiness_review_pack",
                          ],
                        },
                        summary: { type: "object", additionalProperties: true },
                        export_hrefs: {
                          type: "object",
                          additionalProperties: true,
                        },
                      },
                    },
                    clear_closeout_dispatch: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "ready",
                        "action_log_ids",
                        "request",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_limit_readiness_clear_closeout_dispatch",
                          ],
                        },
                        ready: { type: "boolean" },
                        action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                        request: { type: "object", additionalProperties: true },
                      },
                    },
                    remediation_dispatch: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "ready",
                        "action_log_ids",
                        "preview_request",
                        "dry_run_request_template",
                        "reviewed_apply_request_template",
                        "audit_verification_request",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_limit_readiness_remediation_dispatch",
                          ],
                        },
                        ready: { type: "boolean" },
                        action_log_ids: {
                          type: "array",
                          items: { type: "string" },
                        },
                        preview_request: {
                          type: "object",
                          additionalProperties: true,
                        },
                        dry_run_request_template: {
                          type: "object",
                          additionalProperties: true,
                        },
                        reviewed_apply_request_template: {
                          type: "object",
                          additionalProperties: true,
                        },
                        audit_verification_request: {
                          type: "object",
                          additionalProperties: true,
                        },
                      },
                    },
                    operator_runbook: {
                      type: "object",
                      additionalProperties: true,
                    },
                    support_action_log: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "id",
                        "href",
                        "closeout_href",
                        "closeout_status",
                        "close_ticket_allowed",
                        "closeout_readiness",
                        "closeout_action",
                        "persisted",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: ["billing_support_action_log_receipt"],
                        },
                        id: { type: "string" },
                        href: { type: "string" },
                        closeout_href: { type: "string" },
                        closeout_status: { type: "string" },
                        close_ticket_allowed: { type: "boolean" },
                        closeout_readiness: {
                          type: "object",
                          additionalProperties: true,
                        },
                        closeout_action: {
                          type: "object",
                          additionalProperties: true,
                        },
                        persisted: { type: "boolean", enum: [true] },
                      },
                    },
                    next_operator_step: { type: "string" },
                    next_heartbeat_input: {
                      type: "object",
                      additionalProperties: true,
                    },
                  },
                },
              },
            "application/vnd.ai-gateway.support-closeout-replay-handoff-receipt+json":
              {
                schema: supportCloseoutReplayHandoffReceiptSchema,
              },
            "application/vnd.ai-gateway.api-key-create-failure-receipt+json": {
              schema: {
                type: "object",
                additionalProperties: true,
                required: [
                  "object",
                  "action",
                  "apply_status",
                  "diagnostic",
                  "retry_guidance",
                  "server_diagnostic_summary",
                  "support_action_log",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: ["billing_support_api_key_create_failure_receipt"],
                  },
                  action: {
                    type: "string",
                    enum: ["record_api_key_create_failure"],
                  },
                  apply_status: { type: "string", enum: ["recorded"] },
                  diagnostic: { type: "object", additionalProperties: true },
                  retry_guidance: {
                    type: "object",
                    additionalProperties: false,
                    required: [
                      "object",
                      "recommended_action",
                      "retry_allowed",
                      "retry_endpoint",
                      "readiness_endpoint",
                      "support_ticket_endpoint",
                      "user_message",
                      "operator_steps",
                    ],
                    properties: {
                      object: {
                        type: "string",
                        enum: [
                          "billing_support_api_key_create_failure_retry_guidance",
                        ],
                      },
                      recommended_action: {
                        type: "string",
                        enum: [
                          "check_readiness",
                          "refresh_session",
                          "retry_create_key",
                        ],
                      },
                      retry_allowed: { type: "boolean" },
                      retry_endpoint: { type: "string", nullable: true },
                      readiness_endpoint: { type: "string" },
                      support_ticket_endpoint: { type: "string" },
                      user_message: { type: "string" },
                      operator_steps: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                  },
                  server_diagnostic_summary: {
                    type: "object",
                    additionalProperties: false,
                    required: [
                      "object",
                      "captured",
                      "retryable",
                      "status",
                      "operation",
                      "method",
                      "endpoint",
                      "readiness_endpoint",
                      "support_ticket_endpoint",
                      "next_actions",
                    ],
                    properties: {
                      object: {
                        type: "string",
                        enum: [
                          "billing_support_api_key_create_failure_server_diagnostic_summary",
                        ],
                      },
                      captured: { type: "boolean" },
                      retryable: { type: "boolean", nullable: true },
                      status: { type: "integer", nullable: true },
                      operation: { type: "string", nullable: true },
                      method: { type: "string", nullable: true },
                      endpoint: { type: "string" },
                      readiness_endpoint: { type: "string" },
                      support_ticket_endpoint: { type: "string" },
                      next_actions: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                  },
                  support_action_log: {
                    type: "object",
                    additionalProperties: true,
                  },
                },
              },
            },
            "application/vnd.ai-gateway.api-key-models-probe-failure-receipt+json":
              {
                schema: {
                  type: "object",
                  additionalProperties: true,
                  required: [
                    "object",
                    "action",
                    "apply_status",
                    "plaintext_key_policy",
                    "probe_receipt",
                    "probe_receipt_sanitization",
                    "support_closeout_recommendation",
                    "probe_closeout_action",
                    "support_action_log",
                    "next_heartbeat_input",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: [
                        "billing_support_api_key_models_probe_failure_receipt",
                      ],
                    },
                    action: {
                      type: "string",
                      enum: ["record_api_key_models_probe_failure"],
                    },
                    apply_status: { type: "string", enum: ["recorded"] },
                    plaintext_key_policy: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "plaintext_key_allowed",
                        "receipt_must_omit_fields",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_models_probe_plaintext_key_policy",
                          ],
                        },
                        plaintext_key_allowed: {
                          type: "boolean",
                          enum: [false],
                        },
                        receipt_must_omit_fields: {
                          type: "array",
                          items: {
                            type: "string",
                            enum: ["plaintextKey", "plaintext_key", "api_key"],
                          },
                        },
                      },
                    },
                    probe_receipt: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "checked_at",
                        "endpoint",
                        "ok",
                        "status",
                        "status_text",
                        "model_count",
                        "support_handoff",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: ["dashboard_api_key_models_probe_receipt"],
                        },
                        checked_at: { type: "string", format: "date-time" },
                        endpoint: { type: "string", enum: ["/v1/models"] },
                        ok: { type: "boolean" },
                        status: { type: "integer" },
                        status_text: { type: "string" },
                        model_count: { type: ["integer", "null"] },
                        support_handoff: {
                          anyOf: [
                            {
                              type: "object",
                              additionalProperties: false,
                              required: [
                                "api_key_id",
                                "key_last4",
                                "receipt_href",
                              ],
                              properties: {
                                api_key_id: { type: ["string", "null"] },
                                key_last4: { type: ["string", "null"] },
                                receipt_href: { type: "string" },
                              },
                            },
                            { type: "null" },
                          ],
                        },
                      },
                    },
                    probe_receipt_sanitization: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "sanitized",
                        "redacted_fields",
                        "retained_fields",
                        "plaintext_key_removed",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_models_probe_receipt_sanitization",
                          ],
                        },
                        sanitized: { type: "boolean", enum: [true] },
                        redacted_fields: {
                          type: "array",
                          items: {
                            type: "string",
                            enum: ["plaintextKey", "plaintext_key", "api_key"],
                          },
                        },
                        retained_fields: {
                          type: "array",
                          items: {
                            type: "string",
                            enum: [
                              "checked_at",
                              "endpoint",
                              "model_count",
                              "object",
                              "ok",
                              "status",
                              "status_text",
                              "support_handoff",
                            ],
                          },
                        },
                        plaintext_key_removed: { type: "boolean" },
                      },
                    },
                    support_closeout_recommendation: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "close_ticket_allowed",
                        "recommended_next_action",
                        "required_evidence_hrefs",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_models_probe_closeout_recommendation",
                          ],
                        },
                        close_ticket_allowed: { type: "boolean" },
                        recommended_next_action: {
                          type: "string",
                          enum: ["attach_audit_verification", "close_ticket"],
                        },
                        required_evidence_hrefs: {
                          type: "array",
                          items: { type: "string" },
                        },
                      },
                    },
                    probe_closeout_action: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "action",
                        "action_log_id",
                        "close_ticket_allowed",
                        "closeout_status",
                        "method",
                        "request_body",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: ["billing_support_action_log_closeout_action"],
                        },
                        action: {
                          type: "string",
                          enum: ["attach_audit_verification", "close_ticket"],
                        },
                        action_log_id: { type: "string" },
                        close_ticket_allowed: { type: "boolean" },
                        closeout_status: {
                          type: "string",
                          enum: [
                            "missing_audit_verification",
                            "ready_to_close",
                          ],
                        },
                        method: { type: "string", enum: ["POST"] },
                        request_body: {
                          type: "object",
                          additionalProperties: true,
                          required: ["action", "action_log_id"],
                          properties: {
                            action: {
                              type: "string",
                              enum: ["apply_closeout_action"],
                            },
                            action_log_id: { type: "string" },
                            closeout_action: { type: "string" },
                            closeout_status: { type: "string" },
                          },
                        },
                      },
                    },
                    support_action_log: {
                      type: "object",
                      additionalProperties: true,
                    },
                    next_heartbeat_input: {
                      type: "object",
                      additionalProperties: true,
                    },
                  },
                },
              },
            "application/vnd.ai-gateway.api-key-authenticated-smoke-receipt+json":
              {
                schema: {
                  type: "object",
                  additionalProperties: true,
                  required: [
                    "object",
                    "action",
                    "apply_status",
                    "plaintext_key_policy",
                    "smoke_contract",
                    "first_chat_evidence",
                    "first_chat_debit_evidence",
                    "smoke_result",
                    "smoke_result_sanitization",
                    "smoke_status",
                    "production_launch_evidence",
                    "support_closeout_recommendation",
                    "smoke_closeout_action",
                    "support_action_log",
                    "next_heartbeat_input",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: [
                        "billing_support_api_key_authenticated_smoke_receipt",
                      ],
                    },
                    action: {
                      type: "string",
                      enum: ["record_api_key_authenticated_smoke_result"],
                    },
                    apply_status: {
                      type: "string",
                      enum: ["blocked", "recorded"],
                    },
                    plaintext_key_policy: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "plaintext_key_allowed",
                        "receipt_must_omit_fields",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_plaintext_key_policy",
                          ],
                        },
                        plaintext_key_allowed: {
                          type: "boolean",
                          enum: [false],
                        },
                        receipt_must_omit_fields: {
                          type: "array",
                          items: {
                            type: "string",
                            enum: [
                              "plaintextKey",
                              "plaintext_key",
                              "api_key",
                              "authorization",
                            ],
                          },
                        },
                      },
                    },
                    smoke_contract: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "source_object",
                        "required_steps",
                        "observed_steps",
                        "missing_steps",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_contract",
                          ],
                        },
                        source_object: {
                          type: "string",
                          enum: [
                            "dashboard_api_key_create_authenticated_smoke_plan",
                          ],
                        },
                        required_steps: {
                          type: "array",
                          items: { type: "string" },
                        },
                        observed_steps: {
                          type: "array",
                          items: { type: "string" },
                        },
                        missing_steps: {
                          type: "array",
                          items: { type: "string" },
                        },
                      },
                    },
                    first_chat_evidence: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "status",
                        "evidence_ready",
                        "endpoint",
                        "expected_object",
                        "usage_evidence_present",
                        "required_evidence_hrefs",
                        "next_operator_step",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_first_chat_evidence",
                          ],
                        },
                        status: {
                          type: "string",
                          enum: ["blocked", "failed", "missing", "passed"],
                        },
                        evidence_ready: { type: "boolean" },
                        endpoint: {
                          type: "string",
                          enum: ["/v1/chat/completions"],
                        },
                        expected_object: {
                          type: "string",
                          enum: ["chat.completion"],
                        },
                        usage_evidence_present: { type: "boolean" },
                        required_evidence_hrefs: {
                          type: "array",
                          items: { type: "string" },
                        },
                        next_operator_step: { type: "string" },
                      },
                    },
                    first_chat_debit_evidence: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "evidence_ready",
                        "generation_id",
                        "usage_cost_micro_usd",
                        "credits_balance_after_micro_usd",
                        "usage_cost_present",
                        "wallet_balance_header_present",
                        "generation_href",
                        "credits_href",
                        "billing_ledger_href",
                        "required_evidence_hrefs",
                        "next_operator_step",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_first_chat_debit_evidence",
                          ],
                        },
                        evidence_ready: { type: "boolean" },
                        generation_id: { type: "string", nullable: true },
                        usage_cost_micro_usd: {
                          type: "integer",
                          nullable: true,
                        },
                        credits_balance_after_micro_usd: {
                          type: "integer",
                          nullable: true,
                        },
                        usage_cost_present: { type: "boolean" },
                        wallet_balance_header_present: { type: "boolean" },
                        generation_href: { type: "string" },
                        credits_href: { type: "string" },
                        billing_ledger_href: { type: "string" },
                        required_evidence_hrefs: {
                          type: "array",
                          items: { type: "string" },
                        },
                        next_operator_step: { type: "string" },
                      },
                    },
                    smoke_result: {
                      type: "object",
                      additionalProperties: true,
                      description:
                        "A passed result is accepted only when every required step is present exactly once and passed. The models_probe step must report endpoint=/v1/models, expected_object=list, response_object=list, and a positive integer model_count; contradictory top-level and step status fails closed.",
                      required: ["object"],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "dashboard_api_key_create_authenticated_smoke_result",
                          ],
                        },
                      },
                    },
                    smoke_result_sanitization: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "sanitized",
                        "redacted_field_paths",
                        "plaintext_key_removed",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_result_sanitization",
                          ],
                        },
                        sanitized: { type: "boolean", enum: [true] },
                        redacted_field_paths: {
                          type: "array",
                          items: { type: "string" },
                        },
                        plaintext_key_removed: { type: "boolean" },
                      },
                    },
                    smoke_status: {
                      type: "string",
                      enum: ["blocked", "failed", "passed"],
                    },
                    production_launch_evidence: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "status",
                        "launch_evidence_allowed",
                        "blocker_codes",
                        "requires_successful_models_probe",
                        "requires_successful_first_chat_completion",
                        "requires_first_chat_debit_evidence",
                        "required_evidence_hrefs",
                        "next_operator_step",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_launch_evidence",
                          ],
                        },
                        status: {
                          type: "string",
                          enum: ["not_ready_for_launch", "ready_for_launch"],
                        },
                        launch_evidence_allowed: { type: "boolean" },
                        blocker_codes: {
                          type: "array",
                          items: {
                            type: "string",
                            enum: [
                              "first_chat_evidence_missing",
                              "first_chat_debit_evidence_missing",
                              "missing_required_smoke_steps",
                              "models_probe_evidence_missing",
                              "secret_fields_redacted",
                              "smoke_status_blocked",
                              "smoke_status_failed",
                            ],
                          },
                        },
                        requires_successful_models_probe: {
                          type: "boolean",
                          enum: [true],
                        },
                        requires_successful_first_chat_completion: {
                          type: "boolean",
                          enum: [true],
                        },
                        requires_first_chat_debit_evidence: {
                          type: "boolean",
                          enum: [true],
                        },
                        required_evidence_hrefs: {
                          type: "array",
                          items: { type: "string" },
                        },
                        next_operator_step: { type: "string" },
                      },
                    },
                    support_closeout_recommendation: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "close_ticket_allowed",
                        "recommended_next_action",
                        "required_evidence_hrefs",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_authenticated_smoke_closeout_recommendation",
                          ],
                        },
                        close_ticket_allowed: { type: "boolean" },
                        recommended_next_action: {
                          type: "string",
                          enum: [
                            "close_ticket",
                            "rerun_smoke",
                            "resolve_runtime_blocker",
                          ],
                        },
                        required_evidence_hrefs: {
                          type: "array",
                          items: { type: "string" },
                        },
                      },
                    },
                    smoke_closeout_action: {
                      type: "object",
                      additionalProperties: true,
                    },
                    support_action_log: {
                      type: "object",
                      additionalProperties: true,
                    },
                    next_heartbeat_input: {
                      type: "object",
                      additionalProperties: true,
                    },
                  },
                },
              },
            "application/vnd.ai-gateway.api-key-limit-readiness-review-receipt+json":
              {
                schema: {
                  type: "object",
                  additionalProperties: true,
                  required: [
                    "object",
                    "action",
                    "apply_status",
                    "key_limit_summary",
                    "key_limit_support",
                    "review_status",
                    "support_closeout_recommendation",
                    "limit_readiness_closeout_action",
                    "support_action_log",
                    "next_heartbeat_input",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: [
                        "billing_support_api_key_limit_readiness_review_receipt",
                      ],
                    },
                    action: {
                      type: "string",
                      enum: ["record_api_key_limit_readiness_review"],
                    },
                    apply_status: {
                      type: "string",
                      enum: ["recorded"],
                    },
                    key_limit_summary: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "active_keys",
                        "budgeted_keys",
                        "rate_limited_keys",
                        "unlimited_active_keys",
                        "exhausted_budget_keys",
                        "byok_excluded_from_limits",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: ["dashboard_api_key_limit_summary"],
                        },
                        active_keys: { type: "number" },
                        budgeted_keys: { type: "number" },
                        rate_limited_keys: { type: "number" },
                        unlimited_active_keys: { type: "number" },
                        exhausted_budget_keys: { type: "number" },
                        byok_excluded_from_limits: { type: "number" },
                        total_budget_remaining_micro_usd: {
                          type: ["number", "null"],
                        },
                        total_budget_used_micro_usd: {
                          type: ["number", "null"],
                        },
                        total_budget_known_used_micro_usd: { type: "integer" },
                        unknown_cost_requests: { type: "integer", minimum: 0 },
                        total_monthly_budget_micro_usd: { type: "number" },
                      },
                    },
                    key_limit_support: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "risk_codes",
                        "support_ticket_href",
                        "next_operator_step",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: ["dashboard_api_key_limit_support"],
                        },
                        risk_codes: {
                          type: "array",
                          items: {
                            type: "string",
                            enum: [
                              "unlimited_active_keys",
                              "budget_exhausted",
                              "byok_excluded_from_limits",
                            ],
                          },
                        },
                        support_ticket_href: { type: "string" },
                        next_operator_step: { type: "string" },
                      },
                    },
                    review_status: {
                      type: "string",
                      enum: ["clear", "review_required"],
                    },
                    support_closeout_recommendation: {
                      type: "object",
                      additionalProperties: false,
                      required: [
                        "object",
                        "close_ticket_allowed",
                        "recommended_next_action",
                        "required_evidence_hrefs",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_api_key_limit_readiness_closeout_recommendation",
                          ],
                        },
                        close_ticket_allowed: { type: "boolean" },
                        recommended_next_action: {
                          type: "string",
                          enum: [
                            "close_ticket",
                            "review_budget_rpm_byok_controls",
                          ],
                        },
                        required_evidence_hrefs: {
                          type: "array",
                          items: { type: "string" },
                        },
                      },
                    },
                    limit_readiness_closeout_action: {
                      type: "object",
                      additionalProperties: true,
                    },
                    support_action_log: {
                      type: "object",
                      additionalProperties: true,
                    },
                    next_heartbeat_input: {
                      type: "object",
                      additionalProperties: true,
                    },
                  },
                },
              },
            "application/vnd.ai-gateway.api-key-retry-outcome-receipt+json": {
              schema: {
                type: "object",
                additionalProperties: true,
                required: [
                  "object",
                  "action",
                  "apply_status",
                  "retry_action",
                  "retry_outcome",
                  "source_action_log_href",
                  "support_closeout_recommendation",
                  "retry_closeout_action",
                  "support_action_log",
                  "next_heartbeat_input",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: ["billing_support_api_key_retry_outcome_receipt"],
                  },
                  action: {
                    type: "string",
                    enum: ["record_api_key_retry_outcome"],
                  },
                  apply_status: {
                    type: "string",
                    enum: ["recorded", "blocked"],
                  },
                  retry_action: {
                    type: "string",
                    enum: [
                      "check_readiness",
                      "refresh_session",
                      "retry_create_key",
                    ],
                  },
                  retry_outcome: {
                    type: "string",
                    enum: [
                      "key_created",
                      "readiness_blocked",
                      "retry_failed",
                      "session_refresh_required",
                    ],
                  },
                  source_action_log_href: { type: "string" },
                  support_closeout_recommendation: {
                    type: "object",
                    additionalProperties: false,
                    required: [
                      "object",
                      "close_ticket_allowed",
                      "recommended_next_action",
                      "required_evidence_hrefs",
                    ],
                    properties: {
                      object: {
                        type: "string",
                        enum: [
                          "billing_support_api_key_retry_outcome_closeout_recommendation",
                        ],
                      },
                      close_ticket_allowed: { type: "boolean" },
                      recommended_next_action: {
                        type: "string",
                        enum: [
                          "check_readiness",
                          "close_ticket",
                          "refresh_session",
                        ],
                      },
                      required_evidence_hrefs: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                  },
                  support_action_log: {
                    type: "object",
                    additionalProperties: true,
                  },
                  retry_closeout_action: {
                    type: "object",
                    additionalProperties: false,
                    required: [
                      "object",
                      "action",
                      "allowed",
                      "method",
                      "href",
                      "request_body",
                      "next_operator_step",
                      "close_ticket_allowed",
                      "closeout_status",
                      "support_action_log_href",
                    ],
                    properties: {
                      object: {
                        type: "string",
                        enum: ["billing_support_action_log_closeout_action"],
                      },
                      action: {
                        type: "string",
                        enum: [
                          "close_ticket",
                          "attach_evidence",
                          "attach_audit_verification",
                          "rerun_apply",
                        ],
                      },
                      allowed: { type: "boolean" },
                      method: { type: "string", enum: ["POST"] },
                      href: { type: "string" },
                      request_body: {
                        type: "object",
                        additionalProperties: true,
                        required: [
                          "action",
                          "action_log_id",
                          "closeout_action",
                          "closeout_status",
                          "close_ticket_allowed",
                          "support_action",
                        ],
                        properties: {
                          action: {
                            type: "string",
                            enum: ["apply_closeout_action"],
                          },
                          action_log_id: { type: "string" },
                          closeout_action: { type: "string" },
                          closeout_status: { type: "string" },
                          close_ticket_allowed: { type: "boolean" },
                          support_action: { type: "string" },
                        },
                      },
                      next_operator_step: { type: "string" },
                      close_ticket_allowed: { type: "boolean" },
                      closeout_status: { type: "string" },
                      support_action_log_href: { type: "string" },
                    },
                  },
                  next_heartbeat_input: {
                    type: "object",
                    additionalProperties: true,
                  },
                },
              },
            },
            "application/vnd.ai-gateway.support-ticket-replay-action-receipt+json":
              {
                schema: supportTicketReplayActionReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-final-handoff-receipt+json":
              {
                schema: supportTicketFinalHandoffApplyReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-coverage-receipt+json":
              {
                schema:
                  supportTicketFinalTimelineAttachmentCoverageReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-final-audit-gate-receipt+json":
              {
                schema: supportTicketFinalAuditGateReceiptSchema,
              },
            "application/vnd.ai-gateway.external-ticket-bulk-handoff-result-receipt+json":
              {
                schema: externalTicketBulkHandoffResultReceiptSchema,
              },
            "application/vnd.ai-gateway.support-closeout-reconciliation+json": {
              schema: supportCloseoutReconciliationSchema,
            },
          },
        },
        "409": {
          description:
            "Operator apply receipt was blocked by missing evidence or request mismatch.",
          content: {
            "application/vnd.ai-gateway.operator-apply-receipt+json": {
              schema: automationOperatorApplyReceiptSchema,
            },
            "application/vnd.ai-gateway.support-closeout-receipt+json": {
              schema: supportCloseoutReceiptSchema,
            },
            "application/vnd.ai-gateway.support-closeout-batch-receipt+json": {
              schema: supportCloseoutBatchReceiptSchema,
            },
            "application/vnd.ai-gateway.limit-readiness-remediation-dispatch-receipt+json":
              {
                schema: {
                  type: "object",
                  additionalProperties: true,
                  required: [
                    "object",
                    "action",
                    "apply_status",
                    "dispatch_ready",
                    "blocked_reasons",
                    "dispatch_execution_gate",
                    "selected_scope",
                    "clear_closeout_dispatch",
                    "remediation_dispatch",
                    "support_action_log",
                    "next_operator_step",
                    "next_heartbeat_input",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: [
                        "billing_support_limit_readiness_remediation_dispatch_receipt",
                      ],
                    },
                    action: {
                      type: "string",
                      enum: ["dispatch_limit_readiness_remediation"],
                    },
                    apply_status: {
                      type: "string",
                      enum: ["blocked", "dry_run_recorded", "recorded"],
                    },
                    dispatch_ready: { type: "boolean" },
                    blocked_reasons: {
                      type: "array",
                      items: { type: "string" },
                    },
                    dispatch_execution_gate: {
                      type: "object",
                      additionalProperties: true,
                      required: [
                        "object",
                        "audit_verification_required",
                        "blocked_until",
                        "clear_closeout_ready",
                        "remediation_approval_required",
                        "ticket_close_allowed_now",
                        "next_operator_step",
                      ],
                      properties: {
                        object: {
                          type: "string",
                          enum: [
                            "billing_support_limit_readiness_dispatch_execution_gate",
                          ],
                        },
                        audit_verification_href: { type: "string" },
                        audit_verification_required: { type: "boolean" },
                        blocked_until: {
                          type: "array",
                          items: { type: "string" },
                        },
                        clear_closeout_ready: { type: "boolean" },
                        remediation_approval_required: { type: "boolean" },
                        ticket_close_allowed_now: { type: "boolean" },
                        next_operator_step: { type: "string" },
                      },
                    },
                    selected_scope: {
                      type: "object",
                      additionalProperties: true,
                    },
                    clear_closeout_dispatch: {
                      type: "object",
                      additionalProperties: true,
                    },
                    remediation_dispatch: {
                      type: "object",
                      additionalProperties: true,
                    },
                    support_action_log: {
                      type: "object",
                      nullable: true,
                      additionalProperties: true,
                    },
                    next_operator_step: { type: "string" },
                    next_heartbeat_input: {
                      type: "object",
                      additionalProperties: true,
                    },
                  },
                },
              },
            "application/vnd.ai-gateway.support-closeout-replay-handoff-receipt+json":
              {
                schema: supportCloseoutReplayHandoffReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-replay-action-receipt+json":
              {
                schema: supportTicketReplayActionReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-final-handoff-receipt+json":
              {
                schema: supportTicketFinalHandoffApplyReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-coverage-receipt+json":
              {
                schema:
                  supportTicketFinalTimelineAttachmentCoverageReceiptSchema,
              },
            "application/vnd.ai-gateway.support-ticket-final-audit-gate-receipt+json":
              {
                schema: supportTicketFinalAuditGateReceiptSchema,
              },
            "application/vnd.ai-gateway.external-ticket-bulk-handoff-result-receipt+json":
              {
                schema: externalTicketBulkHandoffResultReceiptSchema,
              },
            "application/vnd.ai-gateway.api-key-retry-outcome-receipt+json": {
              schema: {
                type: "object",
                additionalProperties: true,
                required: [
                  "object",
                  "action",
                  "apply_status",
                  "retry_action",
                  "retry_outcome",
                  "blocked_reasons",
                  "support_closeout_recommendation",
                  "next_heartbeat_input",
                ],
                properties: {
                  object: {
                    type: "string",
                    enum: ["billing_support_api_key_retry_outcome_receipt"],
                  },
                  action: {
                    type: "string",
                    enum: ["record_api_key_retry_outcome"],
                  },
                  apply_status: {
                    type: "string",
                    enum: ["recorded", "blocked"],
                  },
                  retry_action: {
                    type: "string",
                    enum: [
                      "check_readiness",
                      "refresh_session",
                      "retry_create_key",
                    ],
                  },
                  retry_outcome: {
                    type: "string",
                    enum: [
                      "key_created",
                      "readiness_blocked",
                      "retry_failed",
                      "session_refresh_required",
                    ],
                  },
                  blocked_reasons: {
                    type: "array",
                    items: { type: "string" },
                  },
                  support_closeout_recommendation: {
                    type: "object",
                    additionalProperties: true,
                  },
                  next_heartbeat_input: {
                    type: "object",
                    additionalProperties: true,
                  },
                },
              },
            },
          },
        },
        "4XX": {
          description:
            "Client or policy error using OpenAI-compatible error shape.",
          content: {
            "application/json": {
              schema: openAIErrorSchema,
            },
          },
        },
        "5XX": {
          description:
            "Gateway or upstream provider error using OpenAI-compatible error shape.",
          content: {
            "application/json": {
              schema: openAIErrorSchema,
            },
          },
        },
      },
    },
  },
  "/api/billing/investigation": {
    get: {
      operationId: "getBillingInvestigation",
      summary: "Get billing investigation snapshot",
      description:
        "Session or management-key authenticated account snapshot for support and admin investigations. It bundles billing guardrails, warning alerts, recent ledger entries, recent receipts, and follow-up links without mutating billing state. Markdown reports include a runtime guardrail ticket handoff with generation and Activity evidence for review_guardrail_activity queues.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "severity",
          "Optional embedded alert severity filter: info, warning, or all. Defaults to warning.",
        ),
        queryParam(
          "support_action",
          "Optional embedded alert support action filter: configure_stripe, review_billing_guardrails, review_budget, review_guardrail_activity, review_limit, setup_payment_method, top_up_credits, or all. Defaults to all.",
        ),
        queryParam(
          "receipt_support_action",
          "Optional embedded receipt queue action filter, or all.",
        ),
        queryParam(
          "receipt_evidence_status",
          "Optional embedded receipt evidence status filter, or all.",
        ),
        queryParam(
          "escalation",
          "Optional support queue filter: high, watch, normal, follow_up, or all. Defaults to all.",
        ),
        queryParam(
          "format",
          "Response format: json or markdown. Defaults to json.",
        ),
        queryParam(
          "limit",
          "Number of recent ledger and receipt rows to include from 1 to 50. Defaults to 10.",
        ),
      ],
      responses: markdownAndJsonResponses({
        type: "object",
        required: [
          "object",
          "auth_type",
          "account_user_id",
          "generated_at",
          "alert_severity_filter",
          "alert_support_action_filter",
          "receipt_evidence_status_filter",
          "receipt_support_action_filter",
          "escalation_filter",
          "escalation_level",
          "matches_escalation_filter",
          "requires_support_follow_up",
          "receipt_support_queue",
          "paid_usage_support_queue",
          "limit",
          "summary",
          "links",
          "next_actions",
          "guardrails",
          "alerts",
          "recent_ledger",
          "recent_receipts",
        ],
        properties: {
          object: { type: "string", enum: ["billing.investigation"] },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          generated_at: { type: "string", format: "date-time" },
          alert_severity_filter: {
            type: "string",
            enum: ["all", "info", "warning"],
          },
          alert_support_action_filter: { type: "string" },
          receipt_evidence_status_filter: {
            type: "string",
            enum: [
              "all",
              "ledger_only",
              "linked",
              "non_receipt_ledger",
              "pending_stripe_receipt",
            ],
          },
          receipt_support_action_filter: {
            type: "string",
            enum: [
              "all",
              "reconcile_stripe_receipt",
              "review_ledger_receipt",
              "view_stripe_receipt",
            ],
          },
          escalation_filter: {
            type: "string",
            enum: ["all", "normal", "watch", "high", "follow_up"],
          },
          escalation_level: {
            type: "string",
            enum: ["normal", "watch", "high"],
          },
          matches_escalation_filter: { type: "boolean" },
          requires_support_follow_up: { type: "boolean" },
          receipt_support_queue: {
            type: "object",
            required: [
              "object",
              "selected",
              "name",
              "receipt_evidence_status",
              "receipt_support_action",
              "requires_support_follow_up",
              "suggested_next_action",
              "queue_href",
              "csv_href",
              "resolve_href",
              "report_href",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing.investigation_receipt_support_queue"],
              },
              selected: { type: "boolean" },
              name: { type: "string" },
              receipt_evidence_status: {
                type: ["string", "null"],
                enum: [
                  "ledger_only",
                  "linked",
                  "non_receipt_ledger",
                  "pending_stripe_receipt",
                  null,
                ],
              },
              receipt_support_action: {
                type: ["string", "null"],
                enum: [
                  "reconcile_stripe_receipt",
                  "review_ledger_receipt",
                  "view_stripe_receipt",
                  null,
                ],
              },
              requires_support_follow_up: { type: "boolean" },
              suggested_next_action: { type: "string" },
              queue_href: { type: "string" },
              csv_href: { type: "string" },
              resolve_href: {
                type: "string",
                description:
                  "Direct receipt support queue target. Mirrors queue_href for generated-client clarity.",
              },
              report_href: { type: "string" },
            },
          },
          paid_usage_support_queue: {
            type: "object",
            required: [
              "object",
              "selected",
              "name",
              "support_action",
              "reason",
              "count",
              "suggested_next_action",
              "action_href",
              "resolve_href",
              "queue_href",
              "csv_href",
              "report_href",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing.investigation_paid_usage_support_queue"],
              },
              selected: { type: "boolean" },
              name: { type: "string" },
              support_action: {
                type: ["string", "null"],
                enum: [
                  "configure_stripe",
                  "setup_payment_method",
                  "top_up_credits",
                  null,
                ],
              },
              reason: {
                type: ["string", "null"],
                enum: [
                  "paid_usage_payment_method_missing",
                  "paid_usage_stripe_checkout_missing",
                  "paid_usage_stripe_customer_missing",
                  null,
                ],
              },
              count: { type: "integer" },
              suggested_next_action: { type: "string" },
              action_href: { type: "string" },
              resolve_href: {
                type: "string",
                description:
                  "Direct Dashboard or API target for resolving this paid-usage blocker. Mirrors action_href for generated-client clarity.",
              },
              queue_href: { type: "string" },
              csv_href: { type: "string" },
              report_href: { type: "string" },
            },
          },
          limit: { type: "integer" },
          summary: {
            type: "object",
            required: [
              "wallet",
              "auto_top_up",
              "usage_30d",
              "key_risk",
              "key_risk_queue",
              "key_support_queues",
              "paid_usage_readiness",
              "paid_usage_support_queues",
              "escalation",
              "warning_alerts",
              "support_follow_up_alerts",
              "recent_ledger_entries",
              "recent_receipts",
              "receipt_evidence",
              "receipt_support_queue_manifest",
            ],
            properties: {
              auto_top_up: billingAutoTopUpVisibilitySchema(),
              paid_usage_readiness: billingStatusReadinessSchema(),
              key_risk_queue: {
                type: "object",
                required: [
                  "object",
                  "key_risk",
                  "support_action",
                  "selected",
                  "count",
                  "queue_href",
                  "alerts_href",
                  "csv_href",
                  "report_href",
                  "remediation_plan",
                ],
                properties: {
                  object: { type: "string", enum: ["billing.key_risk_queue"] },
                  key_risk: {
                    type: "string",
                    enum: [
                      "all",
                      "budget_exhausted",
                      "missing_monthly_budget",
                      "rate_limit_exhausted",
                    ],
                  },
                  support_action: {
                    type: "string",
                    enum: ["all", "review_budget", "review_limit"],
                  },
                  selected: { type: "boolean" },
                  count: { type: "integer" },
                  queue_href: { type: "string" },
                  alerts_href: { type: "string" },
                  csv_href: { type: "string" },
                  report_href: { type: "string" },
                  remediation_plan: {
                    type: "object",
                    required: [
                      "object",
                      "dry_run",
                      "management_patch_href",
                      "dashboard_patch_href",
                      "patch_requests",
                      "resolution_notes",
                    ],
                    properties: {
                      object: {
                        type: "string",
                        enum: ["billing.key_risk_remediation_plan"],
                      },
                      dry_run: { type: "boolean" },
                      management_patch_href: { type: "string" },
                      dashboard_patch_href: { type: "string" },
                      patch_requests: {
                        type: "array",
                        items: {
                          type: "object",
                          required: ["id"],
                          properties: {
                            id: { type: "string" },
                            monthlyBudgetUsd: { type: "number" },
                            requestsPerMinute: { type: "integer" },
                            tokensPerMinute: { type: "integer" },
                          },
                        },
                      },
                      resolution_notes: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                  },
                },
              },
              key_support_queues: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "object",
                    "action",
                    "reason",
                    "count",
                    "action_href",
                    "resolve_href",
                    "queue_href",
                    "key_risk_href",
                    "csv_href",
                    "report_href",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: ["billing.key_support_queue"],
                    },
                    action: {
                      type: "string",
                      enum: ["review_budget", "review_limit"],
                    },
                    reason: {
                      type: "string",
                      enum: [
                        "budget_exhausted",
                        "missing_monthly_budget",
                        "rate_limit_exhausted",
                      ],
                    },
                    count: { type: "integer" },
                    action_href: { type: "string" },
                    resolve_href: {
                      type: "string",
                      description:
                        "Direct Dashboard target for resolving API-key budget or quota risk. Mirrors action_href for generated-client clarity.",
                    },
                    queue_href: { type: "string" },
                    key_risk_href: {
                      type: "string",
                      description:
                        "Filtered /api/billing/guardrails href that returns concrete key rows for this support queue.",
                    },
                    csv_href: { type: "string" },
                    report_href: { type: "string" },
                  },
                },
              },
              paid_usage_support_queues: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "object",
                    "action",
                    "reason",
                    "count",
                    "action_href",
                    "resolve_href",
                    "queue_href",
                    "csv_href",
                    "report_href",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: ["billing.paid_usage_support_queue"],
                    },
                    action: {
                      type: "string",
                      enum: [
                        "configure_stripe",
                        "setup_payment_method",
                        "top_up_credits",
                      ],
                    },
                    reason: {
                      type: "string",
                      enum: [
                        "paid_usage_payment_method_missing",
                        "paid_usage_stripe_checkout_missing",
                        "paid_usage_stripe_customer_missing",
                      ],
                    },
                    count: { type: "integer" },
                    action_href: { type: "string" },
                    resolve_href: {
                      type: "string",
                      description:
                        "Direct Dashboard or API target for resolving this paid-usage blocker. Mirrors action_href for generated-client clarity.",
                    },
                    queue_href: { type: "string" },
                    csv_href: { type: "string" },
                    report_href: { type: "string" },
                  },
                },
              },
              escalation: {
                type: "object",
                required: ["level", "reason", "href"],
                properties: {
                  level: { type: "string", enum: ["normal", "watch", "high"] },
                  reason: { type: "string" },
                  href: { type: "string" },
                },
              },
              receipt_evidence: {
                type: "object",
                required: [
                  "total",
                  "by_status",
                  "by_support_action",
                  "pending_support_action_count",
                  "links",
                ],
                properties: {
                  total: { type: "integer" },
                  by_status: {
                    type: "object",
                    additionalProperties: { type: "integer" },
                  },
                  by_support_action: {
                    type: "object",
                    additionalProperties: { type: "integer" },
                  },
                  pending_support_action_count: { type: "integer" },
                  links: {
                    type: "object",
                    required: ["all", "by_status", "by_support_action"],
                    properties: {
                      all: { type: "string" },
                      by_status: {
                        type: "object",
                        additionalProperties: { type: "string" },
                      },
                      by_support_action: {
                        type: "object",
                        additionalProperties: { type: "string" },
                      },
                    },
                  },
                },
              },
              receipt_support_queue_manifest: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "object",
                    "name",
                    "receipt_support_action",
                    "receipt_evidence_status",
                    "queue_href",
                    "csv_href",
                    "resolve_href",
                    "report_href",
                  ],
                  properties: {
                    object: {
                      type: "string",
                      enum: ["billing.receipt_support_queue_manifest_entry"],
                    },
                    name: { type: "string" },
                    receipt_support_action: {
                      type: "string",
                      enum: [
                        "all",
                        "reconcile_stripe_receipt",
                        "review_ledger_receipt",
                        "view_stripe_receipt",
                      ],
                    },
                    receipt_evidence_status: {
                      type: "string",
                      enum: [
                        "all",
                        "ledger_only",
                        "linked",
                        "pending_stripe_receipt",
                      ],
                    },
                    queue_href: { type: "string" },
                    csv_href: { type: "string" },
                    resolve_href: {
                      type: "string",
                      description:
                        "Direct receipt support queue target. Mirrors queue_href for generated-client clarity.",
                    },
                    report_href: { type: "string" },
                  },
                },
              },
            },
            additionalProperties: true,
          },
          links: {
            type: "object",
            required: [
              "self",
              "markdown_report",
              "billing_console",
              "ledger",
              "ledger_csv",
              "receipts",
              "receipts_csv",
              "receipt_all_queue",
              "receipt_reconciliation_queue",
              "receipt_ledger_review_queue",
              "receipt_linked_queue",
              "guardrails",
              "alerts",
              "alerts_csv",
              "alert_follow_up_queue",
              "alert_follow_up_csv",
              "paid_usage_all_queue",
              "paid_usage_all_queue_csv",
              "paid_usage_all_queue_report",
              "activity_guardrails",
              "follow_up_queue",
              "export_csv",
              "export_json",
            ],
            properties: {
              self: { type: "string" },
              markdown_report: { type: "string" },
              billing_console: { type: "string" },
              ledger: { type: "string" },
              ledger_csv: { type: "string" },
              receipts: { type: "string" },
              receipts_csv: { type: "string" },
              receipt_all_queue: { type: "string" },
              receipt_reconciliation_queue: { type: "string" },
              receipt_ledger_review_queue: { type: "string" },
              receipt_linked_queue: { type: "string" },
              guardrails: { type: "string" },
              alerts: { type: "string" },
              alerts_csv: { type: "string" },
              alert_follow_up_queue: { type: "string" },
              alert_follow_up_csv: { type: "string" },
              paid_usage_all_queue: { type: "string" },
              paid_usage_all_queue_csv: { type: "string" },
              paid_usage_all_queue_report: { type: "string" },
              activity_guardrails: { type: "string" },
              follow_up_queue: { type: "string" },
              export_csv: { type: "string" },
              export_json: { type: "string" },
            },
          },
          next_actions: {
            type: "array",
            items: {
              type: "object",
              required: [
                "code",
                "severity",
                "action",
                "message",
                "href",
                "alert_href",
              ],
              properties: {
                code: { type: "string" },
                severity: { type: "string", enum: ["info", "warning"] },
                action: { type: "string" },
                message: { type: "string" },
                href: { type: "string" },
                alert_href: { type: "string" },
                support_action: { type: ["string", "null"] },
                support_action_href: { type: ["string", "null"] },
                activity_href: { type: ["string", "null"] },
                api_key_name: { type: ["string", "null"] },
                created_at: { type: ["string", "null"], format: "date-time" },
                generation_href: {
                  type: ["string", "null"],
                  description:
                    "Direct generation metadata lookup when the action came from a runtime guardrail rejection.",
                },
                model: { type: ["string", "null"] },
                provider: { type: ["string", "null"] },
                status_code: { type: ["string", "null"] },
              },
            },
          },
          guardrails: { type: "object", additionalProperties: true },
          alerts: { type: "object", additionalProperties: true },
          recent_ledger: { type: "object", additionalProperties: true },
          recent_receipts: { type: "object", additionalProperties: true },
        },
      }),
    },
  },
  "/api/billing/alerts": {
    get: {
      operationId: "listBillingAlerts",
      summary: "List billing alerts",
      description:
        "Session or management-key authenticated, pollable billing alert feed derived from wallet, key budget, auto top-up, and usage guardrails. Intended for support queues, admin dashboards, and future notification jobs.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "severity",
          "Optional severity filter: info, warning, or all.",
        ),
        queryParam("code", "Optional exact billing alert code filter, or all."),
        queryParam(
          "api_key_id",
          "Optional exact API key id filter for key-scoped alerts, or all.",
        ),
        queryParam(
          "follow_up",
          "Optional support follow-up filter: true, false, or all.",
        ),
        queryParam(
          "support_action",
          "Optional exact machine-readable support action filter: configure_stripe, review_billing_guardrails, review_budget, review_guardrail_activity, review_limit, setup_payment_method, top_up_credits, or all.",
        ),
        queryParam(
          "format",
          "Response format: json, csv, or ticket. Defaults to json. Use ticket to return a normalized support-ticket draft with queue/report/evidence handoff fields.",
        ),
        queryParam("limit", "Page size from 1 to 100. Defaults to 50."),
        queryParam("offset", "Zero-based pagination offset."),
      ],
      responses: csvTicketAndJsonResponses(billingAlertsListSchema),
    },
  },
  "/api/billing/receipts": {
    get: {
      operationId: "listBillingReceipts",
      summary: "List billing receipts",
      description:
        "Session or management-key authenticated customer receipt and invoice history derived from wallet ledger entries with positive value or Stripe references.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      parameters: [
        queryParam(
          "start_date",
          "Optional inclusive receipt window start. Accepts YYYY-MM-DD or ISO date-time.",
        ),
        queryParam(
          "end_date",
          "Optional inclusive receipt window end. Accepts YYYY-MM-DD or ISO date-time.",
        ),
        queryParam(
          "ledger_id",
          "Optional exact ledger row id for opening one receipt detail.",
        ),
        queryParam(
          "receipt_evidence_status",
          "Optional receipt evidence status filter: ledger_only, linked, non_receipt_ledger, pending_stripe_receipt, or all.",
        ),
        queryParam(
          "receipt_support_action",
          "Optional receipt support action filter: reconcile_stripe_receipt, review_ledger_receipt, view_stripe_receipt, or all.",
        ),
        queryParam(
          "type",
          "Optional receipt type filter: grant, topup, debit, refund, dispute, adjustment, reservation, reservation_release, or all.",
        ),
        queryParam(
          "stripe_invoice_id",
          "Optional exact Stripe invoice id filter.",
        ),
        queryParam(
          "stripe_payment_intent_id",
          "Optional exact Stripe payment intent id filter.",
        ),
        queryParam(
          "stripe_receipt_url",
          "Optional exact Stripe receipt URL filter.",
        ),
        queryParam(
          "format",
          "Response format: json, csv, or ticket. Defaults to json. Use ticket to return a normalized receipt support-ticket draft with queue/report/evidence handoff fields.",
        ),
        queryParam("limit", "Page size from 1 to 100. Defaults to 50."),
        queryParam("offset", "Zero-based pagination offset."),
      ],
      responses: csvTicketAndJsonResponses({
        type: "object",
        required: [
          "object",
          "auth_type",
          "account_user_id",
          "data",
          "type_filter",
          "start_date",
          "end_date",
          "ledger_id",
          "receipt_evidence_status",
          "receipt_support_action",
          "support_queue",
          "stripe_invoice_id",
          "stripe_payment_intent_id",
          "stripe_receipt_url",
          "total",
          "summary",
          "has_more",
          "limit",
          "offset",
          "links",
        ],
        properties: {
          object: { type: "string", enum: ["list"] },
          auth_type: { type: "string", enum: ["session", "management_key"] },
          actor_api_key_id: { type: ["string", "null"] },
          account_user_id: { type: "string" },
          type_filter: { type: ["string", "null"] },
          start_date: { type: ["string", "null"], format: "date-time" },
          end_date: { type: ["string", "null"], format: "date-time" },
          ledger_id: { type: ["string", "null"] },
          receipt_evidence_status: {
            type: ["string", "null"],
            enum: [
              "ledger_only",
              "linked",
              "non_receipt_ledger",
              "pending_stripe_receipt",
              null,
            ],
          },
          receipt_support_action: {
            type: ["string", "null"],
            enum: [
              "reconcile_stripe_receipt",
              "review_ledger_receipt",
              "view_stripe_receipt",
              null,
            ],
          },
          support_queue: {
            type: "object",
            required: [
              "object",
              "name",
              "selected",
              "receipt_evidence_status",
              "receipt_support_action",
              "filtered_receipts",
              "returned_receipts",
              "requires_support_follow_up",
              "suggested_next_action",
              "queue_href",
              "csv_href",
              "resolve_href",
              "investigation_href",
              "report_href",
            ],
            properties: {
              object: {
                type: "string",
                enum: ["billing.receipt_support_queue"],
              },
              name: { type: "string" },
              selected: { type: "boolean" },
              receipt_evidence_status: {
                type: ["string", "null"],
                enum: [
                  "ledger_only",
                  "linked",
                  "non_receipt_ledger",
                  "pending_stripe_receipt",
                  null,
                ],
              },
              receipt_support_action: {
                type: ["string", "null"],
                enum: [
                  "reconcile_stripe_receipt",
                  "review_ledger_receipt",
                  "view_stripe_receipt",
                  null,
                ],
              },
              filtered_receipts: { type: "integer" },
              returned_receipts: { type: "integer" },
              requires_support_follow_up: { type: "boolean" },
              suggested_next_action: { type: "string" },
              queue_href: { type: "string" },
              csv_href: { type: "string" },
              resolve_href: {
                type: "string",
                description:
                  "Direct receipt support queue target. Mirrors queue_href for generated-client clarity.",
              },
              investigation_href: { type: "string" },
              report_href: { type: "string" },
            },
          },
          stripe_invoice_id: { type: ["string", "null"] },
          stripe_payment_intent_id: { type: ["string", "null"] },
          stripe_receipt_url: { type: ["string", "null"] },
          data: {
            type: "array",
            items: {
              type: "object",
              required: [
                "id",
                "ledger_id",
                "billing_environment",
                "type",
                "amount",
                "amount_micro_usd",
                "currency",
                "created_at",
                "receipt_detail_href",
                "receipt_evidence_status",
                "receipt_reconciliation_href",
                "receipt_support_action",
                "receipt_support_action_href",
                "receipt_support_report_href",
                "resolve_href",
              ],
              properties: {
                id: { type: "string" },
                ledger_id: { type: "string" },
                billing_environment: {
                  type: "string",
                  enum: ["test", "live", "legacy_unknown"],
                },
                type: { type: "string" },
                amount: { type: "number" },
                amount_micro_usd: { type: "integer" },
                balance_after: { type: "number" },
                balance_after_micro_usd: { type: "integer" },
                currency: { type: "string", enum: ["USD"] },
                description: { type: ["string", "null"] },
                external_id: { type: ["string", "null"] },
                stripe_checkout_session_id: { type: ["string", "null"] },
                stripe_invoice_id: { type: ["string", "null"] },
                stripe_payment_intent_id: { type: ["string", "null"] },
                stripe_receipt_url: { type: ["string", "null"] },
                receipt_detail_href: { type: "string" },
                receipt_evidence_status: {
                  type: "string",
                  enum: [
                    "ledger_only",
                    "linked",
                    "non_receipt_ledger",
                    "pending_stripe_receipt",
                  ],
                },
                receipt_reconciliation_href: { type: "string" },
                receipt_support_action: {
                  type: "string",
                  enum: [
                    "reconcile_stripe_receipt",
                    "review_ledger_receipt",
                    "view_stripe_receipt",
                  ],
                },
                receipt_support_action_href: { type: "string" },
                receipt_support_report_href: { type: "string" },
                resolve_href: {
                  type: "string",
                  description:
                    "Direct receipt support target. Mirrors receipt_support_action_href for generated-client clarity.",
                },
                created_at: { type: "string", format: "date-time" },
              },
            },
          },
          total: { type: "integer" },
          summary: {
            type: "object",
            required: [
              "filtered_receipts",
              "credits_micro_usd",
              "debits_micro_usd",
              "net_micro_usd",
              "invoice_reference_count",
              "payment_intent_reference_count",
              "pending_receipt_link_count",
              "receipt_link_count",
              "by_evidence_status",
              "by_support_action",
              "by_type",
            ],
            properties: {
              filtered_receipts: { type: "integer" },
              credits_micro_usd: { type: "integer" },
              debits_micro_usd: { type: "integer" },
              net_micro_usd: { type: "integer" },
              invoice_reference_count: { type: "integer" },
              payment_intent_reference_count: { type: "integer" },
              pending_receipt_link_count: { type: "integer" },
              receipt_link_count: { type: "integer" },
              by_evidence_status: {
                type: "object",
                additionalProperties: { type: "integer" },
              },
              by_support_action: {
                type: "object",
                additionalProperties: { type: "integer" },
              },
              by_type: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "type",
                    "count",
                    "credits_micro_usd",
                    "debits_micro_usd",
                    "net_micro_usd",
                  ],
                  properties: {
                    type: { type: "string" },
                    count: { type: "integer" },
                    credits_micro_usd: { type: "integer" },
                    debits_micro_usd: { type: "integer" },
                    net_micro_usd: { type: "integer" },
                  },
                },
              },
            },
          },
          has_more: { type: "boolean" },
          limit: { type: "integer" },
          offset: { type: "integer" },
          links: {
            type: "object",
            required: [
              "self",
              "alerts",
              "billing_console",
              "csv",
              "export_json",
              "guardrails",
              "investigation",
              "ledger",
              "markdown_report",
              "next",
              "previous",
              "settings",
              "support_report",
            ],
            properties: {
              self: { type: "string" },
              alerts: { type: "string" },
              billing_console: { type: "string" },
              csv: { type: "string" },
              export_json: { type: "string" },
              guardrails: { type: "string" },
              investigation: { type: "string" },
              ledger: { type: "string" },
              markdown_report: { type: "string" },
              next: { type: ["string", "null"] },
              previous: { type: ["string", "null"] },
              settings: { type: "string" },
              support_report: { type: "string" },
            },
          },
        },
      }),
    },
  },
  "/api/billing/settings": {
    get: {
      operationId: "getBillingSettings",
      summary: "Read billing settings",
      description:
        "Read wallet budget controls for the authenticated Dashboard session or management key account.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      responses: jsonResponses(billingSettingsSchema()),
    },
    patch: {
      operationId: "updateBillingSettings",
      summary: "Update billing settings",
      description:
        "Update low-balance and auto top-up controls for the authenticated Dashboard session or management key account.",
      tags: ["Billing"],
      security: [{ betterAuthSession: [] }, { bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                lowBalanceAlertUsd: {
                  type: "number",
                  minimum: 0,
                  maximum: 10000,
                },
                autoTopUpAmountUsd: {
                  type: "number",
                  minimum: 1,
                  maximum: 1000,
                },
                autoTopUpEnabled: { type: "boolean" },
              },
              additionalProperties: false,
            },
          },
        },
      },
      responses: jsonResponses(billingSettingsSchema()),
    },
  },
  "/api/status": {
    get: {
      operationId: "getPublicStatus",
      summary: "Read public provider status",
      description:
        "Machine-readable public status summary for external monitors, uptime widgets, and ecosystem dashboards. Mirrors the public Status page without requiring authentication.",
      tags: ["Operations"],
      responses: jsonResponses(publicStatusResponseSchema, 200, {
        "cache-control": {
          description:
            "Public status JSON is intentionally uncached so monitors do not read stale outage or recovery state.",
          schema: { type: "string", enum: ["no-store"] },
        },
        link: {
          description:
            "RFC 8288 links to the RSS alternate and human status page for clients that discover related status surfaces from headers.",
          schema: { type: "string" },
        },
      }),
    },
  },
  "/api/status/rss": {
    get: {
      operationId: "getPublicStatusRss",
      summary: "Read public provider status RSS",
      description:
        "Public RSS feed for status monitors and incident subscribers. Uses the same provider status and persisted incident source as /api/status.",
      tags: ["Operations"],
      responses: {
        "200": {
          description: "Successful RSS response.",
          headers: {
            "cache-control": {
              description:
                "Status RSS is intentionally uncached so readers do not retain stale outage state.",
              schema: { type: "string", enum: ["no-store"] },
            },
            link: {
              description:
                "RFC 8288 links to the JSON alternate and human status page.",
              schema: { type: "string" },
            },
          },
          content: {
            "application/rss+xml": {
              schema: { type: "string" },
            },
          },
        },
        "5XX": {
          description: "Gateway error while rendering the public status feed.",
          content: {
            "application/json": {
              schema: openAIErrorSchema,
            },
          },
        },
      },
    },
  },
  "/api/v1/status/incidents": {
    get: {
      operationId: "listProviderIncidents",
      summary: "List provider incidents",
      description:
        "Management-key endpoint for paginating provider incident history. Active incidents override passive provider telemetry on the public Status page.",
      tags: ["Operations"],
      security: bearerSecurity,
      parameters: [
        queryParam("provider", "Filter by provider id, or gateway."),
        queryParam("severity", "Filter by incident severity.", {
          type: "string",
          enum: ["healthy", "ready", "slow", "degraded"],
        }),
        queryParam("status", "Filter by active or resolved incident status.", {
          type: "string",
          enum: ["active", "resolved"],
        }),
        queryParam("limit", "Page size. Defaults to 50 and is capped at 100.", {
          type: "integer",
          minimum: 1,
          maximum: 100,
        }),
        queryParam("offset", "Zero-based pagination offset.", {
          type: "integer",
          minimum: 0,
        }),
      ],
      responses: jsonResponses(providerIncidentListResponseSchema),
    },
    post: {
      operationId: "createProviderIncident",
      summary: "Create a provider incident",
      description:
        "Create an operator-managed incident that appears in public status history and can temporarily override passive health classification.",
      tags: ["Operations"],
      security: bearerSecurity,
      requestBody: jsonRequestBody(providerIncidentCreateRequestSchema),
      responses: jsonResponses(providerIncidentSchema, 201),
    },
  },
  "/api/v1/status/incidents/{id}": {
    get: {
      operationId: "getProviderIncident",
      summary: "Read one provider incident",
      tags: ["Operations"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Provider incident id.")],
      responses: jsonResponses(providerIncidentSchema),
    },
    patch: {
      operationId: "updateProviderIncident",
      summary: "Update one provider incident",
      description:
        "Partially update an incident while preserving started/resolved timestamp validation across stored and incoming values.",
      tags: ["Operations"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Provider incident id.")],
      requestBody: jsonRequestBody(providerIncidentUpdateRequestSchema),
      responses: jsonResponses(providerIncidentSchema),
    },
    delete: {
      operationId: "deleteProviderIncident",
      summary: "Delete one provider incident",
      tags: ["Operations"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Provider incident id.")],
      responses: jsonResponses({
        type: "object",
        required: ["deleted", "id"],
        properties: {
          deleted: { type: "boolean", const: true },
          id: { type: "string" },
        },
      }),
    },
  },
  "/api/v1/status/incidents/{id}/resolve": {
    post: {
      operationId: "resolveProviderIncident",
      summary: "Resolve one provider incident",
      description:
        "Resolve an active incident with the current server time and return the updated incident row.",
      tags: ["Operations"],
      security: bearerSecurity,
      parameters: [pathParam("id", "Provider incident id.")],
      responses: jsonResponses(providerIncidentSchema),
    },
  },
  "/datasets/rankings-daily": {
    get: {
      operationId: "getRankingsDaily",
      summary: "Daily token totals for top 50 models",
      tags: ["Datasets"],
      parameters: [
        queryParam(
          "start_date",
          "Start of the date window in YYYY-MM-DD (UTC), inclusive. Dataset windows may span at most 30 days.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "end_date",
          "End of the date window in YYYY-MM-DD (UTC), inclusive. Must be on or before the latest completed UTC day.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "format",
          "Export format. Defaults to json; csv and jsonl return data rows with dataset metadata in x-dataset-* headers.",
          { enum: ["json", "jsonl", "csv"], type: "string" },
        ),
        queryParam(
          "limit",
          "Gateway extension: maximum rows per UTC day. Model rankings default to 50 and still include the synthetic `other` row.",
          { minimum: 1, maximum: 1000, type: "integer" },
        ),
      ],
      responses: datasetJsonResponses(rankingsDailyResponseSchema),
    },
  },
  "/datasets/apps-daily": {
    get: {
      operationId: "getAppsDaily",
      summary: "Daily request and token totals for public apps",
      tags: ["Datasets"],
      parameters: [
        queryParam(
          "start_date",
          "Start of the date window in YYYY-MM-DD (UTC), inclusive. Dataset windows may span at most 30 days.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "end_date",
          "End of the date window in YYYY-MM-DD (UTC), inclusive. Must be on or before the latest completed UTC day.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "format",
          "Export format. Defaults to json; csv and jsonl return data rows with dataset metadata in x-dataset-* headers.",
          { enum: ["json", "jsonl", "csv"], type: "string" },
        ),
        queryParam(
          "limit",
          "Gateway extension: maximum public app rows per UTC day.",
          { minimum: 1, maximum: 1000, type: "integer" },
        ),
      ],
      responses: datasetJsonResponses(appsDailyResponseSchema),
    },
  },
  "/datasets/app-rankings": {
    get: {
      operationId: "getAppRankings",
      summary: "Top apps by token usage",
      description:
        "Returns public apps ranked by token usage inside the requested UTC date window. This gateway uses local app attribution and public opt-in boundaries rather than OpenRouter marketplace traffic.",
      tags: ["Datasets"],
      parameters: [
        queryParam(
          "app_url",
          "Gateway extension: exact public app URL filter after host, fragment, and root-slash normalization.",
          { format: "uri", maxLength: 2048, type: "string" },
        ),
        queryParam("category", "Marketplace category group to filter by.", {
          enum: ["coding", "creative", "productivity", "entertainment"],
          type: "string",
          "x-speakeasy-unknown-values": "allow",
        }),
        queryParam("subcategory", "Marketplace subcategory to filter by.", {
          enum: [
            "cli-agent",
            "ide-extension",
            "cloud-agent",
            "programming-app",
            "native-app-builder",
            "creative-writing",
            "video-gen",
            "image-gen",
            "audio-gen",
            "roleplay",
            "game",
            "writing-assistant",
            "general-chat",
            "personal-agent",
            "legal",
          ],
          type: "string",
          "x-speakeasy-unknown-values": "allow",
        }),
        queryParam(
          "q",
          "Gateway extension: case-insensitive substring filter across public app name, URL, and categories.",
          { maxLength: 200, type: "string" },
        ),
        queryParam(
          "sort",
          "`popular` ranks by current-window token volume. `trending` ranks positive growth computed as current-window tokens minus the average tokens from the previous three equal-length windows.",
          {
            default: "popular",
            enum: ["popular", "trending"],
            type: "string",
            "x-speakeasy-unknown-values": "allow",
          },
        ),
        queryParam(
          "start_date",
          "Start of the date window in YYYY-MM-DD (UTC), inclusive.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "end_date",
          "End of the date window in YYYY-MM-DD (UTC), inclusive.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "format",
          "Gateway extension: export format. Defaults to json; csv and jsonl return ranked app rows with dataset metadata in x-dataset-* headers.",
          { enum: ["json", "jsonl", "csv"], type: "string" },
        ),
        queryParam("limit", "Maximum number of apps to return.", {
          default: 50,
          minimum: 1,
          maximum: 100,
          type: "integer",
        }),
        queryParam(
          "offset",
          "Number of ranked apps to skip before the first returned row.",
          {
            default: 0,
            minimum: 0,
            maximum: 100,
            nullable: true,
            type: "integer",
          },
        ),
      ],
      responses: datasetExportResponses(appRankingsResponseSchema),
    },
  },
  "/datasets/providers-daily": {
    get: {
      operationId: "getProvidersDaily",
      summary: "Daily request, token, error, and latency totals for providers",
      tags: ["Datasets"],
      parameters: [
        queryParam(
          "start_date",
          "Start of the date window in YYYY-MM-DD (UTC), inclusive. Dataset windows may span at most 30 days.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "end_date",
          "End of the date window in YYYY-MM-DD (UTC), inclusive. Must be on or before the latest completed UTC day.",
          { pattern: "^\\d{4}-\\d{2}-\\d{2}$", type: "string" },
        ),
        queryParam(
          "format",
          "Export format. Defaults to json; csv and jsonl return data rows with dataset metadata in x-dataset-* headers.",
          { enum: ["json", "jsonl", "csv"], type: "string" },
        ),
        queryParam(
          "limit",
          "Gateway extension: maximum provider rows per UTC day.",
          { minimum: 1, maximum: 1000, type: "integer" },
        ),
      ],
      responses: datasetJsonResponses(providersDailyResponseSchema),
    },
  },
  "/api/v1/auth/keys/code": {
    post: {
      operationId: "createApiKeyAuthCode",
      summary: "Create a short-lived API key authorization code",
      description:
        "Connected apps can request a constrained key authorization code and exchange it once for a plaintext API key.",
      tags: ["Keys"],
      security: bearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        properties: {
          name: { type: "string" },
          allowedModels: { type: "array", items: { type: "string" } },
          code_challenge: {
            description: "PKCE code challenge for enhanced security",
            example: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
            type: "string",
          },
          code_challenge_method: {
            description: "The method used to generate the code challenge",
            enum: ["S256", "plain"],
            example: "S256",
            type: "string",
            "x-speakeasy-unknown-values": "allow",
          },
          includeByokUsageInLimits: { type: "boolean" },
          monthlyBudgetUsd: { type: "number", minimum: 0 },
          requestsPerMinute: { type: "integer", minimum: 1 },
          tokensPerMinute: { type: "integer", minimum: 1 },
          workspace_id: {
            description:
              "Workspace id to associate with the API key created after code exchange.",
            example: "workspace_abc123",
            type: "string",
          },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses({ type: "object", additionalProperties: true }),
    },
  },
  "/api/v1/auth/keys": {
    post: {
      operationId: "exchangeApiKeyAuthCode",
      summary: "Exchange an API key authorization code",
      tags: ["Keys"],
      security: optionalBearerSecurity,
      requestBody: jsonRequestBody({
        type: "object",
        required: ["code"],
        properties: {
          code: {
            description:
              "The authorization code received from the OAuth redirect",
            example: "auth_code_abc123def456",
            type: "string",
          },
          code_challenge_method: {
            description:
              "The method used to generate the code challenge. When supplied, it must match the method persisted when the authorization code was issued; a mismatch returns invalid_code_verifier.",
            enum: ["S256", "plain", null],
            example: "S256",
            nullable: true,
            type: "string",
            "x-speakeasy-unknown-values": "allow",
          },
          code_verifier: {
            description:
              "The code verifier if code_challenge was used in the authorization request",
            example: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
            type: "string",
          },
        },
        additionalProperties: false,
      }),
      responses: jsonResponses({ type: "object", additionalProperties: true }),
    },
  },
};

paths["/api/providers/preflight"] = {
  get: {
    operationId: "getProviderRuntimePreflight",
    summary: "Check provider runtime readiness",
    description:
      "Server-side provider runtime preflight for Chat and support flows. It verifies whether the selected model provider has server credentials and whether the upstream model-list endpoint is reachable without exposing provider secrets.",
    tags: ["Operations"],
    security: optionalBearerSecurity,
    parameters: [
      queryParam(
        "model",
        "Gateway model id to preflight, for example openai/gpt-4.1-mini.",
      ),
      queryParam(
        "provider",
        "Provider id override. Defaults to the selected model provider.",
      ),
    ],
    responses: jsonResponses(providerRuntimePreflightResponseSchema),
  },
};

const modelCatalogDiscoveryEvidenceSchema = {
  type: "object",
  required: ["observed_at", "source"],
  properties: {
    observed_at: { type: "string", format: "date-time" },
    source: {
      type: "string",
      enum: [
        "gateway_static_registry",
        "openrouter_public_catalog",
        "openrouter_user_catalog",
        "sub2api_user_catalog",
      ],
    },
  },
  additionalProperties: false,
};
const modelCatalogEligibleEvidenceSchema = {
  type: "object",
  required: ["observed_at", "source"],
  properties: {
    observed_at: { type: "string", format: "date-time" },
    source: {
      type: "string",
      enum: [
        "gateway_static_registry",
        "openrouter_user_catalog",
        "sub2api_user_catalog",
      ],
    },
  },
  additionalProperties: false,
};
const modelCatalogLiveVerificationSchema = {
  type: "object",
  required: [
    "freshness",
    "generation_id",
    "max_age_seconds",
    "model_id",
    "provider",
    "provider_request_id",
    "source",
    "usage_event_id",
    "verified_at",
  ],
  properties: {
    freshness: { type: "string", enum: ["fresh", "stale"] },
    generation_id: { type: "string", minLength: 1 },
    max_age_seconds: { type: "integer", minimum: 1 },
    model_id: { type: "string", minLength: 1 },
    provider: { type: "string", minLength: 1 },
    provider_request_id: { type: "string", minLength: 1 },
    source: { type: "string", enum: ["successful_gateway_request"] },
    usage_event_id: { type: "string", minLength: 1 },
    verified_at: { type: "string", format: "date-time" },
  },
  additionalProperties: false,
};
const modelCatalogEvidenceSchema = {
  discriminator: { propertyName: "tier" },
  oneOf: [
    {
      type: "object",
      required: ["discovered", "eligible", "live_verified", "scope", "tier"],
      properties: {
        discovered: modelCatalogDiscoveryEvidenceSchema,
        eligible: { type: "null" },
        live_verified: { type: "null" },
        scope: {
          type: "object",
          required: ["kind"],
          properties: { kind: { type: "string", enum: ["public"] } },
          additionalProperties: false,
        },
        tier: { type: "string", enum: ["discovered"] },
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["discovered", "eligible", "live_verified", "scope", "tier"],
      properties: {
        discovered: modelCatalogDiscoveryEvidenceSchema,
        eligible: modelCatalogEligibleEvidenceSchema,
        live_verified: {
          description:
            "Null means unknown. A non-null value is bound to a successful gateway generation, usage event, provider, model, and provider request receipt.",
          anyOf: [{ type: "null" }, modelCatalogLiveVerificationSchema],
        },
        scope: {
          type: "object",
          required: ["kind", "workspace_id"],
          properties: {
            kind: { type: "string", enum: ["workspace"] },
            workspace_id: { type: "string", minLength: 1 },
          },
          additionalProperties: false,
        },
        tier: { type: "string", enum: ["eligible"] },
      },
      additionalProperties: false,
    },
  ],
};

const modelCatalogCountEvidenceSchema = {
  type: "object",
  required: [
    "basis",
    "filters_applied",
    "input_rows_basis",
    "input_rows",
    "rows_deduplicated",
    "returned",
  ],
  properties: {
    basis: {
      type: "string",
      enum: ["public_discovery_snapshot", "workspace_eligible_catalog"],
    },
    filters_applied: { type: "array", items: { type: "string" } },
    input_rows_basis: {
      type: "string",
      enum: [
        "after_source_eligibility_before_exact_model_id_deduplication",
        "unavailable_historical_source_aggregate",
      ],
    },
    input_rows: { type: ["integer", "null"], minimum: 0 },
    rows_deduplicated: { type: ["integer", "null"], minimum: 0 },
    returned: { type: "integer", minimum: 0 },
  },
  additionalProperties: false,
};

paths["/api/discovery/models"] = {
  get: {
    operationId: "listPublicDiscoveredModels",
    summary: "List public discovered models with evidence",
    description:
      "Public metadata snapshot only. Discovery does not imply account eligibility or a successful live request; unknown live verification is null rather than false or zero.",
    tags: ["Models"],
    security: [],
    responses: jsonResponses({
      type: "object",
      required: ["catalog_contract", "fetchedAt", "models", "sourceCount"],
      properties: {
        catalog_contract: {
          type: "object",
          required: ["count", "schema_version", "tier"],
          properties: {
            count: modelCatalogCountEvidenceSchema,
            schema_version: { type: "integer", enum: [1] },
            tier: { type: "string", enum: ["discovered"] },
          },
          additionalProperties: false,
        },
        fetchedAt: { type: "string", format: "date-time" },
        models: {
          type: "array",
          items: {
            type: "object",
            required: ["catalog_evidence", "id"],
            properties: {
              catalog_evidence: modelCatalogEvidenceSchema.oneOf[0],
              id: { type: "string" },
            },
            additionalProperties: true,
          },
        },
        sourceCount: { type: "integer", minimum: 0 },
      },
      additionalProperties: true,
    }),
  },
};

paths["/api/models/callable"] = {
  get: {
    operationId: "listWorkspaceEligibleModels",
    summary: "List models eligible for the current workspace",
    description:
      "Session-scoped eligibility after workspace, API-key, BYOK credential, allow-list, and upstream catalog policy. Eligibility is not live verification.",
    tags: ["Models"],
    security: [{ betterAuthSession: [] }],
    parameters: [
      queryParam(
        "workspace_id",
        "Workspace scope. Defaults to the user's default workspace.",
      ),
    ],
    responses: jsonResponses({
      type: "object",
      required: ["catalog_contract", "data", "source", "workspace_id"],
      properties: {
        catalog_contract: {
          type: "object",
          required: ["count", "observed_at", "schema_version", "tier"],
          properties: {
            count: modelCatalogCountEvidenceSchema,
            observed_at: { type: "string", format: "date-time" },
            schema_version: { type: "integer", enum: [1] },
            tier: { type: "string", enum: ["eligible"] },
          },
          additionalProperties: false,
        },
        data: {
          type: "array",
          items: {
            type: "object",
            required: ["catalog_evidence", "id"],
            properties: {
              catalog_evidence: modelCatalogEvidenceSchema.oneOf[1],
              id: { type: "string" },
            },
            additionalProperties: true,
          },
        },
        source: {
          type: "string",
          enum: ["local", "managed_account", "session_byok"],
        },
        workspace_id: { type: "string" },
      },
      additionalProperties: false,
    }),
  },
};

// Runtime routes support both OpenRouter-style `/api/v1` paths and OpenAI SDK
// friendly `/v1` aliases. Keep the alias contract generated from the canonical
// operation so schemas and response envelopes do not drift.
addPathAlias("/v1/completions", "/api/v1/completions", {
  post: "createTextCompletionOpenAiAlias",
});
addPathAlias("/v1/responses", "/api/v1/responses", {
  post: "createResponsesOpenAiAlias",
});
addPathAlias("/v1/embeddings", "/api/v1/embeddings", {
  post: "createEmbeddingsOpenAiAlias",
});
addPathAlias("/v1/models", "/api/v1/models", {
  get: "listModelsOpenAiAlias",
});
paths["/v1/models"].get.responses = jsonResponses(
  openAIModelListResponseSchema,
);
addPathAlias("/v1/providers", "/api/v1/providers", {
  get: "listProvidersOpenAiAlias",
});
addPathAlias("/v1/models/count", "/api/v1/models/count", {
  get: "countModelsOpenAiAlias",
});
addPathAlias(
  "/v1/models/{author}/{slug}/endpoints",
  "/api/v1/models/{author}/{slug}/endpoints",
  {
    get: "listModelEndpointsOpenAiAlias",
  },
);
addPathAlias("/v1/endpoints/zdr", "/api/v1/endpoints/zdr", {
  get: "listZdrEndpointsOpenAiAlias",
});
addPathAlias("/v1/key", "/api/v1/key", {
  get: "getCurrentKeyOpenAiAlias",
});
addPathAlias("/v1/keys", "/api/v1/keys", {
  delete: "revokeManagedKeyByBodyOpenAiAlias",
  get: "listManagedKeysOpenAiAlias",
  patch: "updateManagedKeyOpenAiAlias",
  post: "createManagedKeyOpenAiAlias",
});
addPathAlias("/v1/keys/{id}", "/api/v1/keys/{id}", {
  delete: "revokeManagedKeyOpenAiAlias",
  get: "getManagedKeyOpenAiAlias",
  patch: "updateManagedKeyByPathOpenAiAlias",
});
addPathAlias("/v1/activity", "/api/v1/activity", {
  get: "listKeyActivityOpenAiAlias",
});
addPathAlias("/v1/cache/analytics", "/api/v1/cache/analytics", {
  get: "getResponseCacheAnalyticsOpenAiAlias",
});
addPathAlias("/v1/generation", "/api/v1/generation", {
  get: "getGenerationOpenAiAlias",
});
addPathAlias("/v1/credits", "/api/v1/credits", {
  get: "getCreditsOpenAiAlias",
});
addPathAlias("/models", "/api/v1/models", {
  get: "getModels",
});
paths["/models"].get.parameters = openRouterModelListParameters();
addPathAlias("/providers", "/api/v1/providers", {
  get: "listProviders",
});
addPathAlias("/activity", "/api/v1/activity", {
  get: "getUserActivity",
});
paths["/activity"].get.parameters = openRouterActivityParameters();
addPathAlias("/chat/completions", "/api/v1/chat/completions", {
  post: "sendChatCompletionRequest",
});
addPathAlias("/models/count", "/api/v1/models/count", {
  get: "listModelsCount",
});
paths["/models/count"].get.parameters = [
  queryParam(
    "output_modalities",
    "Filter by output modality: text, image, audio, embeddings, or all.",
  ),
];
addPathAlias(
  "/models/{author}/{slug}/endpoints",
  "/api/v1/models/{author}/{slug}/endpoints",
  {
    get: "listEndpoints",
  },
);
paths["/models/{author}/{slug}/endpoints"].get.parameters = [
  pathParam("author", "Model namespace or provider author."),
  pathParam("slug", "Model slug."),
];
addPathAlias("/endpoints/zdr", "/api/v1/endpoints/zdr", {
  get: "listEndpointsZdr",
});
addPathAlias("/key", "/api/v1/key", {
  get: "getCurrentKey",
});
paths["/key"].get.responses = jsonResponses(
  openRouterRootCurrentKeyResponseSchema,
);
addPathAlias("/keys", "/api/v1/keys", {
  delete: "revokeManagedKeyByBodyOpenRouterRootAlias",
  get: "list",
  patch: "updateManagedKeyOpenRouterRootAlias",
  post: "createKeys",
});
paths["/keys"].get.parameters = [
  queryParam("include_disabled", "Include disabled API keys.", {
    type: "boolean",
  }),
  queryParam("offset", "Number of records to skip for pagination.", {
    type: "integer",
    nullable: true,
    minimum: 0,
  }),
  queryParam("workspace_id", "Filter keys by workspace id.", {
    type: "string",
    format: "uuid",
  }),
];
paths["/keys"].get.responses = jsonResponses(
  openRouterRootManagedKeysResponseSchema,
);
paths["/keys"].post.responses = jsonResponses(
  openRouterRootManagedKeyCreateResponseSchema,
  201,
);
addPathAlias("/keys/{id}", "/api/v1/keys/{id}", {
  delete: "revokeManagedKeyOpenRouterRootAlias",
  get: "getManagedKeyOpenRouterRootAlias",
  patch: "updateManagedKeyByPathOpenRouterRootAlias",
});
addPathAlias("/keys/{hash}", "/api/v1/keys/{id}", {
  delete: "deleteKeys",
  get: "getKey",
  patch: "updateKeys",
});
for (const operation of Object.values(paths["/keys/{hash}"] ?? {})) {
  operation.parameters = [pathParam("hash", "OpenRouter-style API key hash.")];
}
paths["/keys/{hash}"].get.responses = jsonResponses(
  openRouterRootManagedKeyResponseSchema,
);
paths["/keys"].post.requestBody = jsonRequestBody(
  openRouterKeyCreateRequestSchema,
);
paths["/keys/{hash}"].patch.requestBody = jsonRequestBody(
  openRouterKeyUpdateRequestSchema,
);
paths["/keys/{hash}"].patch.responses = jsonResponses(
  openRouterRootManagedKeyResponseSchema,
);
paths["/keys/{hash}"].delete.responses = jsonResponses(
  managedKeyRevokeResponseSchema,
);
addPathAlias("/generation", "/api/v1/generation", {
  get: "getGeneration",
});
paths["/api/v1/generation/feedback"] = {
  post: {
    operationId: "submitGatewayGenerationFeedback",
    summary: "Submit feedback for a generation",
    description:
      "Submit structured feedback on a generation the authenticated user made. Management key required.",
    tags: ["Generations"],
    security: bearerSecurity,
    requestBody: jsonRequestBody(submitGenerationFeedbackRequestSchema),
    responses: {
      "200": {
        description: "Feedback recorded successfully",
        content: {
          "application/json": {
            schema: submitGenerationFeedbackResponseSchema,
          },
        },
      },
      "400": {
        description:
          "Bad Request - Invalid request parameters or malformed input",
        content: {
          "application/json": { schema: openRouterErrorResponseSchema },
        },
      },
      "401": {
        description:
          "Unauthorized - Authentication required or invalid credentials",
        content: {
          "application/json": { schema: openRouterErrorResponseSchema },
        },
      },
      "404": {
        description: "Not Found - Resource does not exist",
        content: {
          "application/json": { schema: openRouterErrorResponseSchema },
        },
      },
      "429": {
        description: "Too Many Requests - Rate limit exceeded",
        content: {
          "application/json": { schema: openRouterErrorResponseSchema },
        },
      },
      "500": {
        description: "Internal Server Error - Unexpected server error",
        content: {
          "application/json": { schema: openRouterErrorResponseSchema },
        },
      },
    },
  },
};
addPathAlias("/generation/feedback", "/api/v1/generation/feedback", {
  post: "submitGenerationFeedback",
});
addPathAlias("/credits", "/api/v1/credits", {
  get: "getCredits",
});
addPathAlias("/auth/keys/code", "/api/v1/auth/keys/code", {
  post: "createAuthKeysCode",
});
// The OpenRouter root alias documents the public connected-app contract. The
// internal `/api/v1` route still accepts gateway conveniences such as
// `monthlyBudgetUsd`, but SDK generators should see the official callback/PKCE
// shape here.
paths["/auth/keys/code"].post.requestBody = jsonRequestBody(
  openRouterAuthKeyCodeRequestSchema,
);
paths["/auth/keys/code"].post.responses = jsonResponses(
  authKeyCodeResponseSchema,
);
addPathAlias("/auth/keys", "/api/v1/auth/keys", {
  post: "exchangeAuthCodeForAPIKey",
});
paths["/auth/keys"].post.responses = jsonResponses(
  authKeyExchangeResponseSchema,
);
paths["/models/user"].get.parameters = [];
applyOpenRouterResponseStatusContracts();
applyOpenRouterMetadataContracts();

export function createOpenApiDocument(baseUrl: string): OpenApiDocument {
  // Keep the public contract hand-authored for now. Once the route surface
  // stabilizes, this module becomes the single source for SDK generation and
  // the human API reference can render directly from it.
  return {
    openapi: "3.1.0",
    info: {
      title: "WheelRouter API",
      version: "0.12.0-alpha",
      description:
        "OpenRouter-style, OpenAI-compatible API for model discovery, chat completions, routing controls, usage, credits, and key management.",
      "x-ai-gateway-routing-presets": openApiRoutingPresets,
    },
    servers: [
      {
        url: baseUrl.replace(/\/$/, ""),
        description: "Current deployment origin",
      },
    ],
    tags: [
      {
        name: "Compatibility",
        description: "OpenAI/OpenRouter-compatible generation APIs.",
      },
      { name: "Models", description: "Model discovery and endpoint metadata." },
      {
        name: "Keys",
        description: "Current-key introspection and managed API keys.",
      },
      {
        name: "Usage",
        description: "Activity summaries and generation metadata.",
      },
      { name: "Billing", description: "Credits and billing integration APIs." },
      {
        name: "Operations",
        description:
          "Public status and management-key incident lifecycle APIs.",
      },
      {
        name: "Datasets",
        description:
          "Authenticated daily exports for rankings, providers, and app analytics.",
      },
      {
        name: "Apps",
        description:
          "Same-origin Dashboard app registration, visibility, and ownership verification.",
      },
      {
        name: "Fusion",
        description:
          "Private session-cookie persistence for the Dashboard Fusion experience; not part of the public OpenAI-compatible API.",
      },
    ],
    paths,
    components: {
      securitySchemes: {
        apiKey: {
          description: "API key as bearer token in Authorization header",
          scheme: "bearer",
          type: "http",
        },
        bearer: {
          description: "API key as bearer token in Authorization header",
          scheme: "bearer",
          type: "http",
        },
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "WheelRouter API key",
        },
        betterAuthSession: {
          type: "apiKey",
          in: "cookie",
          name: "better-auth.session_token",
          description:
            "Better Auth browser session cookie used by Dashboard-only helper endpoints.",
        },
      },
      schemas: {
        AnthropicCacheControlDirective: anthropicCacheControlDirectiveSchema,
        AnthropicCacheControlTtl: anthropicCacheControlTtlSchema,
        ApiKeyOperationFailureDiagnostic:
          apiKeyOperationFailureDiagnosticSchema,
        ApiKeyOperationFailureResponse: apiKeyOperationFailureResponseSchema,
        ChatCompletionRequest: chatCompletionRequestSchema,
        ChatCompletionResponse: chatCompletionResponseSchema,
        RouteAttemptDiagnostic: routeAttemptDiagnosticSchema,
        ChatAssistantImages: chatAssistantImagesSchema,
        ChatAssistantMessage: chatAssistantMessageSchema,
        ChatAudioOutput: chatAudioOutputSchema,
        ChatDebugOptions: chatDebugOptionsSchema,
        ChatFormatGrammarConfig: chatFormatGrammarConfigSchema,
        ChatFormatJsonObjectConfig: chatFormatJsonObjectConfigSchema,
        ChatFormatJsonSchemaConfig: chatFormatJsonSchemaConfigSchema,
        ChatFormatPythonConfig: chatFormatPythonConfigSchema,
        ChatFormatTextConfig: chatFormatTextConfigSchema,
        ChatJsonSchemaConfig: chatJsonSchemaConfigSchema,
        FormatJsonObjectConfig: chatFormatJsonObjectConfigSchema,
        ChatContentAudio: chatContentAudioSchema,
        ChatContentCacheControl: chatContentCacheControlSchema,
        ChatContentFile: chatContentFileSchema,
        ChatContentImage: chatContentImageSchema,
        ChatContentItems: chatContentItemsSchema,
        ChatContentText: chatContentTextSchema,
        ChatContentVideo: chatContentVideoSchema,
        ChatContentVideoInput: chatContentVideoInputSchema,
        ChatDeveloperMessage: chatDeveloperMessageSchema,
        ChatMessages: chatMessageSchema,
        ChatNamedToolChoice: chatNamedToolChoiceSchema,
        ChatReasoningDetails: chatReasoningDetailsSchema,
        ChatServerToolChoice: chatServerToolChoiceSchema,
        ChatStreamOptions: chatStreamOptionsSchema,
        ChatSystemMessage: chatSystemMessageSchema,
        ChatToolChoice: chatToolChoiceSchema,
        ChatToolCall: chatToolCallSchema,
        ChatToolMessage: chatToolMessageSchema,
        ChatUserMessage: chatUserMessageSchema,
        ChatModelNames: chatModelNamesSchema,
        AutoRouterPlugin: autoRouterPluginSchema,
        BigNumberUnion: bigNumberUnionSchema,
        ContextCompressionEngine: contextCompressionEngineSchema,
        ContextCompressionPlugin: contextCompressionPluginSchema,
        DeprecatedRoute: deprecatedRouteSchema,
        FileParserPlugin: fileParserPluginSchema,
        FusionPlugin: fusionPluginSchema,
        ImageConfig: imageConfigSchema,
        Legacy_ChatContentVideo: legacyChatContentVideoSchema,
        ModerationPlugin: moderationPluginSchema,
        ModelName: modelNameSchema,
        OpenAIError: openAIErrorSchema,
        ParetoRouterPlugin: paretoRouterPluginSchema,
        PercentileLatencyCutoffs: percentileLatencyCutoffsSchema,
        PercentileThroughputCutoffs: percentileThroughputCutoffsSchema,
        PromptCacheOptions: promptCacheOptionsSchema,
        ProviderIncident: providerIncidentSchema,
        ProviderIncidentCreateRequest: providerIncidentCreateRequestSchema,
        ProviderIncidentListResponse: providerIncidentListResponseSchema,
        ProviderIncidentUpdateRequest: providerIncidentUpdateRequestSchema,
        ProviderRuntimePreflightResponse:
          providerRuntimePreflightResponseSchema,
        PublicProviderStatus: publicProviderStatusSchema,
        PublicStatusResponse: publicStatusResponseSchema,
        PDFParserEngine: pdfParserEngineSchema,
        PDFParserOptions: pdfParserOptionsSchema,
        PreferredMaxLatency: preferredMaxLatencySchema,
        PreferredMinThroughput: preferredMinThroughputSchema,
        ProviderName: providerNameSchema,
        ProviderPreferences: providerPreferencesSchema,
        ProviderSort: providerSortSchema,
        ProviderSortConfig: providerSortConfigSchema,
        RouteFilterReason: routeFilterReasonSchema,
        RouteFilterReasonListResponse: routeFilterReasonListResponseSchema,
        RouterMetadataFilteredRoute: routerMetadataFilteredRouteSchema,
        RoutingSimulationFilteredRoute: routingSimulationFilteredRouteSchema,
        RoutingSimulationRequest: routingSimulationRequestSchema,
        RoutingSimulationResponse: routingSimulationResponseSchema,
        RoutingSimulationRoute: routingSimulationRouteSchema,
        Quantization: quantizationSchema,
        ReasoningDetailEncrypted: reasoningDetailEncryptedSchema,
        ReasoningFormat: reasoningFormatSchema,
        ReasoningDetailSummary: reasoningDetailSummarySchema,
        ReasoningDetailText: reasoningDetailTextSchema,
        ReasoningDetailUnion: reasoningDetailUnionSchema,
        ResponseHealingPlugin: responseHealingPluginSchema,
        StopServerToolsWhen: stopServerToolsWhenSchema,
        StopServerToolsWhenCondition: stopServerToolsWhenConditionSchema,
        StopServerToolsWhenFinishReasonIs:
          stopServerToolsWhenFinishReasonIsSchema,
        StopServerToolsWhenHasToolCall: stopServerToolsWhenHasToolCallSchema,
        StopServerToolsWhenMaxCost: stopServerToolsWhenMaxCostSchema,
        StopServerToolsWhenMaxTokensUsed:
          stopServerToolsWhenMaxTokensUsedSchema,
        StopServerToolsWhenStepCountIs: stopServerToolsWhenStepCountIsSchema,
        SubmitGenerationFeedbackRequest: submitGenerationFeedbackRequestSchema,
        SubmitGenerationFeedbackResponse:
          submitGenerationFeedbackResponseSchema,
        TraceConfig: traceConfigSchema,
        WebFetchPlugin: webFetchPluginSchema,
        WebSearchEngine: webSearchEngineSchema,
        WebSearchPlugin: webSearchPluginSchema,
        WebSearchUserLocation: webSearchUserLocationSchema,
      },
    },
  };
}

function createChatCompletionOperation(operationId: string): OpenApiOperation {
  return {
    operationId,
    summary: "Create a chat completion",
    description:
      "OpenAI-compatible chat completions with OpenRouter-style routing, fallback, attribution, and credits billing.",
    tags: ["Compatibility"],
    security: bearerSecurity,
    parameters: [experimentalMetadataHeaderParam()],
    requestBody: jsonRequestBody(chatCompletionRequestSchema),
    responses: inferenceJsonResponses(
      chatCompletionResponseSchema,
      200,
      jsonResponseHeaders,
    ),
  };
}

function createResponsesOperation(operationId: string): OpenApiOperation {
  return {
    operationId,
    summary: "Create a Responses API response",
    description:
      "OpenAI/OpenRouter-compatible Responses API pass-through with JSON or native server-sent event output, API-key auth, usage accounting, credits billing, and optional BYOK routing for certified text models. Non-streaming client function tools use the shared Chat runtime; Responses-only controls that cannot be preserved on that path fail explicitly instead of being ignored.",
    tags: ["Compatibility"],
    security: bearerSecurity,
    parameters: [experimentalMetadataHeaderParam()],
    requestBody: jsonRequestBody(responsesRequestSchema),
    responses: inferenceJsonResponses(
      responsesResponseSchema,
      200,
      jsonResponseHeaders,
    ),
  };
}

function createEmbeddingsOperation(operationId: string): OpenApiOperation {
  return {
    operationId,
    summary: "Create embeddings",
    description:
      "OpenAI/OpenRouter-compatible embeddings with API-key auth, credits billing, usage ledger entries, and optional BYOK routing for certified embedding models.",
    tags: ["Embeddings"],
    security: bearerSecurity,
    requestBody: jsonRequestBody(embeddingsRequestSchema),
    responses: inferenceJsonResponses(
      embeddingsResponseSchema,
      200,
      jsonResponseHeaders,
    ),
  };
}

function createOpenRouterEmptyListOperation(
  operationId: string,
  summary: string,
  description: string,
  tags: Array<string>,
  responseSchema: JsonSchema = listResponseSchema,
): OpenApiOperation {
  return {
    operationId,
    summary,
    description,
    tags,
    security: optionalBearerSecurity,
    responses: jsonResponses(responseSchema),
  };
}

function openRouterPricingSchema(): JsonSchema {
  const bigNumber = { oneOf: [{ type: "string" }, { type: "number" }] };

  return {
    type: "object",
    required: ["prompt", "completion"],
    properties: {
      prompt: bigNumber,
      completion: bigNumber,
      request: bigNumber,
      image: bigNumber,
      image_output: bigNumber,
      image_token: bigNumber,
      audio: bigNumber,
      audio_output: bigNumber,
      input_audio_cache: bigNumber,
      input_cache_read: bigNumber,
      input_cache_write: bigNumber,
      internal_reasoning: bigNumber,
      web_search: bigNumber,
      discount: { type: "number" },
      input_per_million_usd: { type: "number" },
      output_per_million_usd: { type: "number" },
      long_context: {
        type: ["object", "null"],
        required: [
          "prompt_token_threshold",
          "input_per_million_usd",
          "output_per_million_usd",
        ],
        properties: {
          prompt_token_threshold: { type: "integer" },
          input_per_million_usd: { type: "number" },
          output_per_million_usd: { type: "number" },
        },
        additionalProperties: false,
      },
    },
    additionalProperties: true,
  };
}

function benchmarkPricingSchema(): JsonSchema {
  return {
    type: "object",
    required: ["prompt", "completion"],
    properties: {
      prompt: { type: "string" },
      completion: { type: "string" },
    },
    additionalProperties: true,
  };
}

function openRouterDefaultParametersSchema(): JsonSchema {
  return {
    type: ["object", "null"],
    properties: {
      frequency_penalty: { type: ["number", "null"], format: "double" },
      presence_penalty: { type: ["number", "null"], format: "double" },
      repetition_penalty: { type: ["number", "null"], format: "double" },
      temperature: { type: ["number", "null"], format: "double" },
      top_k: { type: ["integer", "null"] },
      top_p: { type: ["number", "null"], format: "double" },
    },
    additionalProperties: false,
  };
}

function openRouterTopProviderSchema(): JsonSchema {
  return {
    type: "object",
    required: ["is_moderated"],
    properties: {
      context_length: { type: ["integer", "null"] },
      is_moderated: { type: "boolean" },
      max_completion_tokens: { type: ["integer", "null"] },
    },
    additionalProperties: true,
  };
}

function openRouterPerRequestLimitsSchema(): JsonSchema {
  return {
    type: ["object", "null"],
    required: ["prompt_tokens", "completion_tokens"],
    properties: {
      prompt_tokens: { type: "number" },
      completion_tokens: { type: "number" },
    },
    additionalProperties: true,
  };
}

function openRouterPercentileStatsSchema(): JsonSchema {
  return {
    type: ["object", "null"],
    required: ["p50", "p75", "p90", "p99"],
    properties: {
      p50: { type: ["number", "null"], format: "double" },
      p75: { type: ["number", "null"], format: "double" },
      p90: { type: ["number", "null"], format: "double" },
      p99: { type: ["number", "null"], format: "double" },
    },
    additionalProperties: false,
  };
}

function openRouterEndpointSummarySchema(): JsonSchema {
  return {
    type: "object",
    description:
      "WheelRouter routing preflight summary derived from the returned endpoint rows. This is an extension over the official OpenRouter shape and remains optional for compatibility.",
    properties: {
      total_endpoints: { type: "integer" },
      available_endpoints: { type: "integer" },
      unavailable_endpoints: { type: "integer" },
      observed_available_endpoints: { type: "integer" },
      observed_unavailable_endpoints: { type: "integer" },
      sample_insufficient_endpoints: { type: "integer" },
      zdr_endpoints: { type: "integer" },
      byok_endpoints: { type: "integer" },
      shared_credit_endpoints: { type: "integer" },
      best_latency_p50: { type: ["number", "null"] },
      lowest_input_price_per_million_usd: { type: ["number", "null"] },
      lowest_output_price_per_million_usd: { type: ["number", "null"] },
      data_policies: { type: "array", items: { type: "string" } },
      providers: { type: "array", items: { type: "string" } },
    },
    additionalProperties: true,
  };
}

function addPathAlias(
  aliasPath: string,
  sourcePath: string,
  operationIds: Record<string, string>,
) {
  const source = paths[sourcePath];

  if (!source) {
    return;
  }

  paths[aliasPath] = Object.fromEntries(
    Object.entries(source).map(([method, operation]) => [
      method,
      {
        ...operation,
        description: appendAliasDescription(operation.description, sourcePath),
        operationId: operationIds[method] ?? `${operation.operationId}Alias`,
      },
    ]),
  ) as Record<string, OpenApiOperation>;
}

function appendAliasDescription(
  description: string | undefined,
  sourcePath: string,
) {
  const aliasNote = `Alias of ${sourcePath}.`;

  return description ? `${description} ${aliasNote}` : aliasNote;
}

function jsonRequestBody(schema: JsonSchema) {
  return {
    required: true,
    content: {
      "application/json": {
        schema,
      },
    },
  };
}

function jsonResponses(
  schema: JsonSchema,
  successStatus = 200,
  headers: Record<string, JsonSchema> = {},
) {
  return {
    [String(successStatus)]: {
      description: "Successful response.",
      headers,
      content: {
        "application/json": {
          schema,
        },
      },
    },
    "4XX": {
      description:
        "Client or policy error using OpenAI-compatible error shape.",
      content: {
        "application/json": {
          schema: openAIErrorSchema,
        },
      },
    },
    "5XX": {
      description:
        "Gateway or upstream provider error using OpenAI-compatible error shape.",
      content: {
        "application/json": {
          schema: openAIErrorSchema,
        },
      },
    },
  };
}

function fusionWorkspaceIdQueryParam() {
  return queryParam(
    "workspace_id",
    "Accessible workspace id. Omission selects the signed-in user's default workspace.",
    fusionRunIdSchema,
  );
}

function fusionRunResponses(
  schema: JsonSchema,
  successStatus = 200,
  options: {
    includeNotFound?: boolean;
    includeOriginError?: boolean;
    includeWorkspaceNotFound?: boolean;
  } = {},
) {
  const response = (description: string, responseSchema: JsonSchema) => ({
    description,
    headers: fusionRunPrivateResponseHeaders,
    content: { "application/json": { schema: responseSchema } },
  });
  const errorSchema = {
    type: "object",
    required: ["code", "error"],
    properties: {
      code: {
        type: "string",
        enum: [
          "invalid_json",
          "invalid_origin",
          "invalid_request",
          "unauthorized",
        ],
      },
      error: { type: "string" },
    },
    additionalProperties: false,
  };

  return {
    [String(successStatus)]: response(
      "Successful private Fusion history response.",
      schema,
    ),
    "400": response(
      "Invalid workspace, run id, JSON, or Fusion result payload.",
      errorSchema,
    ),
    "401": response(
      "Better Auth browser session is missing or expired.",
      errorSchema,
    ),
    ...(options.includeOriginError
      ? {
          "403": response(
            "Mutation Origin does not match the request origin.",
            errorSchema,
          ),
        }
      : {}),
    ...(options.includeNotFound || options.includeWorkspaceNotFound
      ? {
          "404": response(
            options.includeNotFound
              ? "Fusion run or selected workspace is unavailable in the signed-in user's scope."
              : "Selected workspace is unavailable in the signed-in user's scope.",
            errorSchema,
          ),
        }
      : {}),
    "503": response("Fusion history storage is unavailable.", errorSchema),
  };
}

function providerChannelResponses(
  schema: JsonSchema,
  successStatus = 200,
  includeNotFound = false,
) {
  const errorContent = {
    "application/json": { schema: openAIErrorSchema },
  };
  return {
    [String(successStatus)]: {
      description: "Successful response.",
      content: { "application/json": { schema } },
    },
    "400": {
      description: "Validation error using the OpenAI-compatible error shape.",
      content: errorContent,
    },
    "401": {
      description: "Missing or invalid bearer key.",
      content: errorContent,
    },
    "403": {
      description: "The bearer key is not a management key.",
      content: errorContent,
    },
    ...(includeNotFound
      ? {
          "404": {
            description: "Provider channel not found.",
            content: errorContent,
          },
        }
      : {}),
    "500": {
      description: "Provider channel storage error.",
      content: errorContent,
    },
  };
}

function billingSettingsSchema(): JsonSchema {
  return {
    type: "object",
    required: [
      "id",
      "balanceMicroUsd",
      "lowBalanceAlertMicroUsd",
      "autoTopUpAmountMicroUsd",
      "autoTopUpEnabled",
      "autoTopUpConfigured",
      "autoTopUpLastAttempt",
      "autoTopUpReadiness",
      "autoTopUpRecoveryPath",
      "autoTopUpRecoveryRequired",
      "isLowBalance",
      "paymentMethodConfigured",
      "paymentMethodConfiguredAt",
      "stripeCheckoutConfigured",
      "topUpRequiredToThresholdMicroUsd",
      "topUpRequiredToThresholdUsd",
      "authType",
      "accountUserId",
      "links",
    ],
    properties: {
      id: { type: "string" },
      balanceMicroUsd: { type: "integer" },
      lowBalanceAlertMicroUsd: { type: "integer" },
      autoTopUpAmountMicroUsd: { type: "integer" },
      autoTopUpEnabled: { type: "boolean" },
      autoTopUpConfigured: { type: "boolean" },
      autoTopUpLastAttempt: billingSettingsAutoTopUpLastAttemptSchema(),
      autoTopUpReadiness: {
        type: "string",
        enum: [
          "amount_missing",
          "disabled",
          "payment_method_missing",
          "ready_for_off_session",
          "stripe_not_configured",
        ],
      },
      autoTopUpRecoveryPath: { type: "string" },
      autoTopUpRecoveryRequired: { type: "boolean" },
      isLowBalance: { type: "boolean" },
      paymentMethodConfigured: { type: "boolean" },
      paymentMethodConfiguredAt: {
        type: ["string", "null"],
        format: "date-time",
      },
      stripeCheckoutConfigured: { type: "boolean" },
      topUpRequiredToThresholdMicroUsd: { type: "integer" },
      topUpRequiredToThresholdUsd: { type: "number" },
      authType: { type: "string", enum: ["session", "management_key"] },
      actorApiKeyId: { type: ["string", "null"] },
      accountUserId: { type: "string" },
      links: {
        type: "object",
        required: [
          "self",
          "alerts",
          "auto_top_up_attempt",
          "billing_console",
          "checkout",
          "export_csv",
          "export_json",
          "guardrails",
          "investigation",
          "ledger",
          "payment_method_setup",
          "receipts",
          "support_report",
        ],
        properties: {
          self: { type: "string" },
          alerts: { type: "string" },
          auto_top_up_attempt: { type: "string" },
          billing_console: { type: "string" },
          checkout: { type: "string" },
          export_csv: { type: "string" },
          export_json: { type: "string" },
          guardrails: { type: "string" },
          investigation: { type: "string" },
          ledger: { type: "string" },
          payment_method_setup: { type: "string" },
          receipts: { type: "string" },
          support_report: { type: "string" },
        },
      },
    },
  };
}

function billingSettingsAutoTopUpLastAttemptSchema(): JsonSchema {
  return {
    type: "object",
    required: [
      "blockerReason",
      "currentStatus",
      "lastAttemptAt",
      "lastAttemptErrorCode",
      "lastAttemptReason",
      "lastAttemptStripeStatus",
      "paymentMethodConfigured",
      "requiresSupportFollowUp",
      "supportAction",
      "supportActionHref",
    ],
    properties: {
      blockerReason: {
        type: ["string", "null"],
        enum: [
          "already_topped_up_recently",
          "account_debt",
          "auto_top_up_disabled",
          "balance_above_threshold",
          "missing_payment_method",
          "stripe_not_configured",
          null,
        ],
      },
      currentStatus: {
        type: "string",
        enum: ["blocked", "not_needed", "ready_to_attempt", "recent_success"],
      },
      lastAttemptAt: { type: ["string", "null"], format: "date-time" },
      lastAttemptErrorCode: { type: ["string", "null"] },
      lastAttemptReason: {
        type: ["string", "null"],
        enum: [
          "already_topped_up_recently",
          "account_debt",
          "auto_top_up_disabled",
          "balance_above_threshold",
          "missing_payment_method",
          "payment_failed",
          "stripe_not_configured",
          "wallet_missing",
          null,
        ],
      },
      lastAttemptStripeStatus: { type: ["string", "null"] },
      paymentMethodConfigured: { type: "boolean" },
      requiresSupportFollowUp: { type: "boolean" },
      supportAction: {
        type: "string",
        enum: [
          "configure_auto_top_up",
          "configure_stripe",
          "monitor_balance",
          "retry_auto_top_up",
          "review_payment_failure",
          "review_recent_top_up",
          "review_account_debt",
          "setup_payment_method",
        ],
      },
      supportActionHref: { type: "string" },
    },
  };
}

function billingCheckoutLinksSchema(): JsonSchema {
  return {
    type: "object",
    required: [
      "alerts",
      "auto_top_up_attempt",
      "billing_console",
      "checkout",
      "export_csv",
      "export_json",
      "guardrails",
      "investigation",
      "ledger",
      "payment_method_setup",
      "receipts",
      "settings",
      "status",
      "support_report",
    ],
    properties: {
      alerts: { type: "string" },
      auto_top_up_attempt: { type: "string" },
      billing_console: { type: "string" },
      checkout: { type: "string" },
      export_csv: { type: "string" },
      export_json: { type: "string" },
      guardrails: { type: "string" },
      investigation: { type: "string" },
      ledger: { type: "string" },
      payment_method_setup: { type: "string" },
      receipts: { type: "string" },
      settings: { type: "string" },
      status: { type: "string" },
      support_report: { type: "string" },
    },
  };
}

function billingAutoTopUpVisibilitySchema(): JsonSchema {
  return {
    type: "object",
    required: [
      "amount",
      "amount_micro_usd",
      "blocker_reason",
      "current_status",
      "enabled",
      "last_attempt_at",
      "last_attempt_error_code",
      "last_attempt_external_id",
      "last_attempt_reason",
      "last_attempt_stripe_status",
      "last_top_up_amount",
      "last_top_up_amount_micro_usd",
      "last_top_up_at",
      "last_top_up_external_id",
      "last_top_up_payment_intent_id",
      "payment_method_configured",
      "payment_method_configured_at",
      "requires_support_follow_up",
      "stripe_configured",
      "support_action",
      "support_action_href",
    ],
    properties: {
      amount: { type: "number" },
      amount_micro_usd: { type: "integer" },
      blocker_reason: {
        type: ["string", "null"],
        enum: [
          "already_topped_up_recently",
          "account_debt",
          "auto_top_up_disabled",
          "balance_above_threshold",
          "missing_payment_method",
          "stripe_not_configured",
          null,
        ],
      },
      current_status: {
        type: "string",
        enum: ["blocked", "not_needed", "ready_to_attempt", "recent_success"],
      },
      enabled: { type: "boolean" },
      last_attempt_at: { type: ["string", "null"], format: "date-time" },
      last_attempt_error_code: { type: ["string", "null"] },
      last_attempt_external_id: { type: ["string", "null"] },
      last_attempt_reason: {
        type: ["string", "null"],
        enum: [
          "already_topped_up_recently",
          "account_debt",
          "auto_top_up_disabled",
          "balance_above_threshold",
          "missing_payment_method",
          "payment_failed",
          "stripe_not_configured",
          "wallet_missing",
          null,
        ],
      },
      last_attempt_stripe_status: { type: ["string", "null"] },
      last_top_up_amount: { type: ["number", "null"] },
      last_top_up_amount_micro_usd: { type: ["integer", "null"] },
      last_top_up_at: { type: ["string", "null"], format: "date-time" },
      last_top_up_external_id: { type: ["string", "null"] },
      last_top_up_payment_intent_id: { type: ["string", "null"] },
      payment_method_configured: { type: "boolean" },
      payment_method_configured_at: {
        type: ["string", "null"],
        format: "date-time",
      },
      requires_support_follow_up: { type: "boolean" },
      stripe_configured: { type: "boolean" },
      support_action: {
        type: "string",
        enum: [
          "configure_auto_top_up",
          "configure_stripe",
          "monitor_balance",
          "retry_auto_top_up",
          "review_payment_failure",
          "review_recent_top_up",
          "review_account_debt",
          "setup_payment_method",
        ],
      },
      support_action_href: { type: "string" },
    },
  };
}

function billingAutoTopUpAttemptSchema(): JsonSchema {
  return {
    type: "object",
    required: ["links", "settings", "status"],
    properties: {
      amountMicroUsd: { type: "integer" },
      links: billingCheckoutLinksSchema(),
      orderId: { type: "string" },
      paymentIntentId: { type: "string" },
      reason: {
        type: "string",
        enum: [
          "already_topped_up_recently",
          "account_debt",
          "auto_top_up_disabled",
          "balance_above_threshold",
          "missing_payment_method",
          "off_session_not_enabled",
          "payment_failed",
          "stripe_not_configured",
          "wallet_missing",
        ],
      },
      settings: billingSettingsSchema(),
      status: {
        type: "string",
        enum: ["pending_credit", "skipped", "succeeded"],
      },
    },
  };
}

function billingStatusReadinessSchema(): JsonSchema {
  return {
    type: "object",
    required: ["actionHref", "blockers", "code", "tone"],
    properties: {
      actionHref: { type: "string" },
      blockers: {
        type: "array",
        items: {
          type: "string",
          enum: [
            "payment_method_missing",
            "stripe_checkout_missing",
            "stripe_customer_missing",
          ],
        },
      },
      code: {
        type: "string",
        enum: [
          "checkout_not_configured",
          "customer_not_configured",
          "payment_method_missing",
          "ready_for_paid_usage",
        ],
      },
      tone: { type: "string", enum: ["ready", "warning"] },
    },
  };
}

function controlPlaneJsonResponses(schema: JsonSchema, successStatus = 200) {
  return {
    [String(successStatus)]: {
      description: "Successful response.",
      content: {
        "application/json": {
          schema,
        },
      },
    },
    "4XX": {
      description:
        "Client or policy error using the compact control-plane `{ code, error }` shape.",
      content: {
        "application/json": {
          schema: controlPlaneErrorSchema,
        },
      },
    },
    "5XX": {
      description:
        "Gateway error using the compact control-plane `{ code, error }` shape.",
      content: {
        "application/json": {
          schema: controlPlaneErrorSchema,
        },
      },
    },
  };
}

function datasetJsonResponses(schema: JsonSchema) {
  return {
    ...jsonResponses(schema, 200, datasetResponseHeaders),
    "400": {
      description:
        "Invalid dataset query parameter. The OpenAI-compatible error `param` is one of `format`, `limit`, `start_date`, or `end_date`.",
      content: {
        "application/json": {
          schema: openAIErrorSchema,
          examples: {
            invalidFormat: {
              summary: "Unsupported export format",
              value: {
                error: {
                  message: "format must be one of json, jsonl, or csv.",
                  type: "invalid_request_error",
                  param: "format",
                  code: "invalid_request_error",
                },
              },
            },
          },
        },
      },
    },
    "429": {
      description:
        "Dataset quota exceeded. Per-key minute and per-account daily limits are reported through x-dataset-* headers.",
      headers: datasetResponseHeaders,
      content: {
        "application/json": {
          schema: openAIErrorSchema,
          examples: {
            datasetRateLimitExceeded: {
              summary: "Per-key dataset minute quota exceeded",
              value: {
                error: {
                  message: "Dataset rate limit exceeded.",
                  type: "rate_limit_error",
                  param: null,
                  code: "dataset_rate_limit_exceeded",
                },
              },
            },
            datasetDailyQuotaExceeded: {
              summary: "Per-account dataset daily quota exceeded",
              value: {
                error: {
                  message: "Dataset daily quota exceeded.",
                  type: "rate_limit_error",
                  param: null,
                  code: "dataset_daily_quota_exceeded",
                },
              },
            },
          },
        },
      },
    },
  };
}

function datasetExportResponses(schema: JsonSchema) {
  const responses: Record<string, JsonSchema> = datasetJsonResponses(schema);
  const success = responses["200"] as {
    content: Record<string, JsonSchema>;
  };

  success.content["text/csv"] = {
    schema: { type: "string" },
  };
  success.content["application/x-ndjson"] = {
    schema: { type: "string" },
  };

  return responses;
}

function applyOpenRouterResponseStatusContracts() {
  for (const [key, statuses] of Object.entries(
    openRouterResponseStatusContracts,
  )) {
    const [method, path] = key.split(" ", 2);
    const operation = paths[path]?.[method];

    if (!operation) {
      continue;
    }

    operation.responses = explicitStatusResponses(
      operation.responses,
      statuses,
    );
  }
}

function applyOpenRouterMetadataContracts() {
  for (const path of Object.keys(openRouterResponseStatusContracts).map((key) =>
    key.split(" ", 2),
  )) {
    const [method, routePath] = path;
    const operation = paths[routePath]?.[method];

    if (!operation) {
      continue;
    }

    // OpenRouter's public spec mostly omits operation-level security and relies
    // on endpoint docs plus shared auth schemes. Keep `/api/v1` aliases explicit,
    // but make root-compatible paths match upstream for SDK generation.
    delete operation.security;
  }

  for (const [key, tags] of Object.entries(openRouterOperationTags)) {
    const [method, path] = key.split(" ", 2);
    const operation = paths[path]?.[method];

    if (operation) {
      operation.tags = [...tags];
    }
  }

  for (const [key, summary] of Object.entries(openRouterOperationSummaries)) {
    const [method, path] = key.split(" ", 2);
    const operation = paths[path]?.[method];

    if (operation) {
      operation.summary = summary;
    }
  }

  for (const [key, security] of Object.entries(openRouterOperationSecurity)) {
    const [method, path] = key.split(" ", 2);
    const operation = paths[path]?.[method];

    if (operation) {
      operation.security = security.map((entry) =>
        Object.fromEntries(
          Object.entries(entry).map(([name, scopes]) => [name, [...scopes]]),
        ),
      );
    }
  }
}

function explicitStatusResponses(
  responses: Record<string, JsonSchema>,
  statuses: ReadonlyArray<number>,
) {
  const successResponse = Object.entries(responses).find(([status]) =>
    status.startsWith("2"),
  )?.[1];

  return Object.fromEntries(
    statuses.map((statusCode) => {
      const status = String(statusCode);

      if (responses[status]) {
        return [status, responses[status]];
      }

      if (status.startsWith("2") && successResponse) {
        return [status, successResponse];
      }

      return [status, openRouterErrorResponse(statusCode)];
    }),
  );
}

function openRouterErrorResponse(statusCode: number) {
  const family =
    statusCode >= 500
      ? "Gateway or upstream provider error"
      : "Client or policy error";

  return {
    description: `${family} using OpenAI-compatible error shape.`,
    content: {
      "application/json": {
        schema: openAIErrorSchema,
      },
    },
  };
}

type OpenApiMediaContent = Record<
  string,
  {
    examples?: Record<string, { summary?: string; value: unknown }>;
    schema: JsonSchema;
  }
>;

function csvAndJsonResponses(schema: JsonSchema) {
  const responses = jsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content["text/csv"] = {
    schema: { type: "string" },
  };

  return responses;
}

function csvTicketAndJsonResponses(schema: JsonSchema) {
  const responses = csvAndJsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content["application/vnd.ai-gateway.billing-ticket+json"] = {
    schema: billingSupportTicketDraftSchema,
  };

  return responses;
}

function ticketAndJsonResponses(schema: JsonSchema) {
  const responses = jsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content["application/vnd.ai-gateway.billing-ticket+json"] = {
    schema: billingSupportTicketDraftSchema,
  };

  return responses;
}

function markdownAndJsonResponses(schema: JsonSchema) {
  const responses = jsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content["text/markdown"] = {
    schema: { type: "string" },
  };

  return responses;
}

function csvMarkdownAndJsonResponses(schema: JsonSchema) {
  const responses = markdownAndJsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content["text/csv"] = {
    schema: { type: "string" },
  };

  return responses;
}

function csvMarkdownTicketAndJsonResponses(schema: JsonSchema) {
  const responses = csvMarkdownAndJsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content["application/vnd.ai-gateway.billing-ticket+json"] = {
    schema: billingSupportTicketDraftSchema,
  };

  return responses;
}

function csvMarkdownTicketRunbookAndJsonResponses(schema: JsonSchema) {
  const responses = csvMarkdownTicketAndJsonResponses(schema);
  const successResponse = responses["200"] as {
    content: OpenApiMediaContent;
  };

  successResponse.content[
    "application/vnd.ai-gateway.automation-runbook+json"
  ] = {
    schema: billingSupportAutomationRunbookSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.automation-next-input+json"
  ] = {
    schema: billingSupportAutomationNextInputSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.automation-runtime-manifest+json"
  ] = {
    schema: automationRuntimeManifestSchema,
  };

  successResponse.content["application/vnd.ai-gateway.runtime-blockers+json"] =
    {
      schema: automationRuntimeBlockersSchema,
    };

  successResponse.content[
    "application/vnd.ai-gateway.runtime-remediation-plan+json"
  ] = {
    schema: automationRuntimeRemediationPlanSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.routing-diagnostic+json"
  ] = {
    schema: routingSupportDiagnosticPackageSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.automation-work-order+json"
  ] = {
    schema: automationWorkOrderSchema,
    examples: {
      fiftyItemWorkOrder: automationWorkOrderExample,
    },
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-checklist+json"
  ] = {
    schema: automationOperatorChecklistSchema,
  };

  successResponse.content["application/vnd.ai-gateway.operator-dispatch+json"] =
    {
      schema: automationOperatorDispatchSchema,
    };

  successResponse.content[
    "application/vnd.ai-gateway.operator-dispatch-report+json"
  ] = {
    schema: automationOperatorDispatchReportSchema,
  };

  successResponse.content["application/vnd.ai-gateway.operator-brief+json"] = {
    schema: automationOperatorBriefSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-ready-pack+json"
  ] = {
    schema: automationOperatorReadyPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-ready-pack-report+json"
  ] = {
    schema: automationOperatorReadyPackReportSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-apply-request-pack+json"
  ] = {
    schema: automationOperatorApplyRequestPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-ticket-final-handoff+json"
  ] = {
    schema: supportTicketFinalHandoffSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-ticket-final-timeline+json"
  ] = {
    schema: supportTicketFinalTimelineSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-pack+json"
  ] = {
    schema: supportTicketFinalTimelineAttachmentPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-ticket-final-audit-pack+json"
  ] = {
    schema: supportTicketFinalAuditPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-action-log+json"
  ] = {
    schema: supportActionLogSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-action-log-limit-readiness-review+json"
  ] = {
    schema: supportActionLogLimitReadinessReviewPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-action-log-production-launch-review+json"
  ] = {
    schema: supportActionLogProductionLaunchReviewPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-action-log-redaction-review+json"
  ] = {
    schema: supportActionLogRedactionReviewPackSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-action-log-redaction-review-closeout-batch+json"
  ] = {
    schema: supportActionLogRedactionReviewCloseoutBatchExportSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-closeout-log+json"
  ] = {
    schema: supportCloseoutLogSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-closeout-audit-summary+json"
  ] = {
    schema: supportCloseoutAuditSummarySchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-closeout-reconciliation+json"
  ] = {
    schema: supportCloseoutReconciliationSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.support-closeout-batch-history+json"
  ] = {
    schema: supportCloseoutBatchHistorySchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-execution-receipt+json"
  ] = {
    schema: automationOperatorExecutionReceiptSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-execution-status-overrides+json"
  ] = {
    schema: automationOperatorExecutionStatusOverridesSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-execution-status-overrides-report+json"
  ] = {
    schema: automationOperatorExecutionStatusOverridesReportSchema,
  };

  successResponse.content[
    "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json"
  ] = {
    schema: automationOperatorExecutionStatusOverridesBriefSchema,
  };

  return responses;
}

function streamableJsonResponses(
  schema: JsonSchema,
  successStatus = 200,
  headers: Record<string, JsonSchema> = {},
) {
  const responses = jsonResponses(schema, successStatus, headers);
  const successResponse = responses[String(successStatus)] as {
    content: OpenApiMediaContent;
  };

  // OpenRouter documents stream-capable inference endpoints with both JSON and
  // Server-Sent Events success media types. Runtime capability can still reject
  // unsupported streaming modes per adapter, but the public contract should
  // remain wire-compatible with upstream SDK generation.
  successResponse.content["text/event-stream"] = {
    schema: { type: "string" },
  };

  return responses;
}

function inferenceJsonResponses(
  schema: JsonSchema,
  successStatus = 200,
  headers: Record<string, JsonSchema> = {},
) {
  const responses = streamableJsonResponses(schema, successStatus, headers);

  for (const status of ["4XX", "5XX"]) {
    const response = responses[status] as JsonSchema;
    response.headers = {
      "x-gateway-route-attempts": routeAttemptsResponseHeader,
    };
  }

  return responses;
}

function binaryResponses(
  mediaType: string,
  schema: JsonSchema,
  successStatus = 200,
  headers: Record<string, JsonSchema> = {},
) {
  return {
    [String(successStatus)]: {
      description: "Successful binary response.",
      headers,
      content: {
        [mediaType]: {
          schema,
        },
      },
    },
    "4XX": {
      description:
        "Client or policy error using OpenAI-compatible error shape.",
      content: {
        "application/json": {
          schema: openAIErrorSchema,
        },
      },
    },
    "5XX": {
      description:
        "Gateway or upstream provider error using OpenAI-compatible error shape.",
      content: {
        "application/json": {
          schema: openAIErrorSchema,
        },
      },
    },
  };
}

function pathParam(
  name: string,
  description: string,
  schema: JsonSchema = { type: "string" },
) {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema,
  };
}

function uuidPathParam(name: string, description: string) {
  return pathParam(name, description, { type: "string", format: "uuid" });
}

function queryParam(
  name: string,
  description: string,
  schema: JsonSchema = { type: "string" },
  required = false,
) {
  return {
    name,
    in: "query",
    required,
    description,
    schema,
  };
}

function requiredQueryParam(
  name: string,
  description: string,
  schema: JsonSchema = { type: "string" },
) {
  return queryParam(name, description, schema, true);
}

function paginationParameters() {
  // OpenRouter uses integer offset/limit pagination across management APIs.
  // Centralizing this prevents each control-plane route from inventing a
  // slightly different SDK contract as the product surface grows.
  return [
    queryParam("offset", "Number of records to skip for pagination.", {
      type: "integer",
      nullable: true,
      minimum: 0,
    }),
    queryParam("limit", "Maximum records to return, capped at 100.", {
      type: "integer",
      minimum: 1,
    }),
  ];
}

function workspaceIdQueryParam(description = "Workspace id.") {
  return queryParam("workspace_id", description, {
    type: "string",
    format: "uuid",
  });
}

function byokProviderQueryParam() {
  return queryParam(
    "provider",
    "Optional provider filter.",
    byokProviderSlugSchema,
  );
}

function nullableNumberQuerySchema() {
  return { type: "number", nullable: true };
}

function nullableIntegerQuerySchema() {
  return { type: "integer", nullable: true };
}

function openRouterModelListParameters() {
  // Root `/models` mirrors OpenRouter's public catalog query contract so SDKs
  // can generate portable clients. Gateway-specific aliases stay on
  // `/api/v1/models` through modelCatalogFilterParameters().
  return [
    queryParam("arch", "Filter by model architecture string."),
    queryParam("category", "Filter by OpenRouter model category.", {
      type: "string",
      enum: [
        "programming",
        "roleplay",
        "marketing",
        "marketing/seo",
        "technology",
        "science",
        "translation",
        "legal",
        "finance",
        "health",
        "trivia",
        "academia",
      ],
      "x-speakeasy-unknown-values": "allow",
    }),
    queryParam("context", "Filter by context window size.", {
      type: "integer",
    }),
    queryParam(
      "distillable",
      "Filter to distillable or non-distillable models.",
      {
        type: "string",
        enum: ["true", "false"],
        "x-speakeasy-unknown-values": "allow",
      },
    ),
    queryParam(
      "input_modalities",
      "Filter by comma-separated input modalities such as text, image, or file.",
    ),
    queryParam(
      "max_price",
      "Maximum model price filter.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "min_price",
      "Minimum model price filter.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "max_age_days",
      "Maximum model age in days.",
      nullableIntegerQuerySchema(),
    ),
    queryParam(
      "max_agentic_index",
      "Maximum Artificial Analysis agentic index.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "max_coding_index",
      "Maximum Artificial Analysis coding index.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "max_intelligence_index",
      "Maximum Artificial Analysis intelligence index.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "max_output_price",
      "Maximum USD per million output tokens.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "max_tool_success_rate",
      "Maximum tool-calling success rate.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "min_age_days",
      "Minimum model age in days.",
      nullableIntegerQuerySchema(),
    ),
    queryParam(
      "min_agentic_index",
      "Minimum Artificial Analysis agentic index.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "min_coding_index",
      "Minimum Artificial Analysis coding index.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "min_intelligence_index",
      "Minimum Artificial Analysis intelligence index.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "min_output_price",
      "Minimum USD per million output tokens.",
      nullableNumberQuerySchema(),
    ),
    queryParam(
      "min_tool_success_rate",
      "Minimum tool-calling success rate.",
      nullableNumberQuerySchema(),
    ),
    queryParam("model_authors", "Filter by comma-separated model authors."),
    queryParam(
      "output_modalities",
      "Filter by output modality: text, image, audio, embeddings, or all.",
    ),
    queryParam("providers", "Filter by comma-separated provider ids."),
    queryParam("q", "Search model id, name, author, provider, or capability."),
    queryParam("region", "Filter models by OpenRouter region availability.", {
      type: "string",
      enum: ["eu"],
    }),
    queryParam("sort", "Sort the model catalog.", {
      type: "string",
      enum: [
        "most-popular",
        "newest",
        "top-weekly",
        "pricing-low-to-high",
        "pricing-high-to-low",
        "context-high-to-low",
        "throughput-high-to-low",
        "latency-low-to-high",
        "intelligence-high-to-low",
        "coding-high-to-low",
        "agentic-high-to-low",
        "design-arena-elo-high-to-low",
      ],
      "x-speakeasy-unknown-values": "allow",
    }),
    queryParam(
      "supported_parameters",
      "Filter by supported request parameter such as tools or max_completion_tokens.",
    ),
    queryParam("zdr", "Filter to zero-data-retention eligible models.", {
      type: "string",
      enum: ["true"],
    }),
  ];
}

function openRouterActivityParameters() {
  // Root `/activity` mirrors OpenRouter's analytics contract. Gateway-only
  // pagination and endpoint filters stay on `/api/v1/activity` so upstream SDK
  // clients do not learn non-portable parameters by accident.
  return [
    queryParam(
      "date",
      "Filter by a single UTC date in the last 30 days (YYYY-MM-DD format).",
    ),
    queryParam(
      "api_key_hash",
      "Filter by API key hash. This gateway currently scopes activity to the bearer key.",
    ),
    queryParam(
      "user_id",
      "Filter by organization member user id. Reserved until organization activity rollups are certified.",
    ),
  ];
}

function modelCatalogFilterParameters() {
  // The model list and count endpoints share OpenRouter-style preflight
  // filters. Keeping this definition centralized prevents docs, SDKs, and
  // the HTTP implementation from drifting apart as the catalog grows.
  return [
    queryParam(
      "input_modalities",
      "Filter by input modality: text, image, file, or all.",
    ),
    queryParam(
      "output_modalities",
      "Filter by output modality: text, image, audio, embeddings, or all.",
    ),
    queryParam(
      "category",
      "Filter by model category such as coding, fast, multimodal, reasoning, or text.",
    ),
    queryParam(
      "provider",
      "Filter by provider id such as openai or anthropic.",
    ),
    queryParam("max_input_price", "Maximum USD per million input tokens.", {
      type: "number",
      minimum: 0,
    }),
    queryParam("max_output_price", "Maximum USD per million output tokens.", {
      type: "number",
      minimum: 0,
    }),
    queryParam("min_context", "Minimum context window in tokens.", {
      type: "integer",
      minimum: 1,
    }),
    queryParam(
      "q",
      "Search model id, name, owner, provider, category, or modality.",
    ),
    queryParam("search", "Alias for q."),
    queryParam(
      "supported_parameters",
      "Filter by supported request parameter such as tools or max_completion_tokens.",
    ),
  ];
}

function experimentalMetadataHeaderParam() {
  // OpenRouter currently exposes this opt-in header without a typed schema in
  // its public OpenAPI. The runtime still accepts "enabled"/"disabled"; the
  // contract stays loose here so generated clients match upstream exactly.
  return {
    name: "X-OpenRouter-Metadata",
    in: "header",
    required: false,
    description:
      "Set to enabled to include conservative router metadata in successful JSON responses.",
  };
}
