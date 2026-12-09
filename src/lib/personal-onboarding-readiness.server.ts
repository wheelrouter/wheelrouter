import {
  gatewayModels,
  type GatewayModel,
  type ProviderId,
  type UpstreamProviderId,
} from "#/lib/ai/models";
import { listApiKeysForUser } from "#/lib/api-keys.server";
import { getOrCreateCreditWallet } from "#/lib/credits.server";
import { ensureDefaultWorkspaceForUser } from "#/lib/workspaces.server";
import { resolveSub2ApiProvider } from "#/lib/sub2api-config";

type ApiKeyReadinessRow = Awaited<
  ReturnType<typeof listApiKeysForUser>
>[number];

type PersonalOnboardingReadinessStatus = "blocked" | "ready";

type PersonalOnboardingReadinessStep = {
  action_href: string;
  blocker_code: string | null;
  description: string;
  key: string;
  ready: boolean;
  ui_action: {
    kind: "navigate" | "focus_create_key_form";
    target_id: string | null;
  };
};

type PersonalOnboardingApiKeyAcquisitionGuide = {
  active_key_count: number;
  create_href: "/dashboard#api-key-create";
  key_kind: "gateway_platform_key";
  next_step:
    | "create_platform_key"
    | "copy_one_time_secret"
    | "open_chat_with_gateway_key";
  object: "personal_onboarding_api_key_acquisition_guide";
  provider_token_boundary: {
    byok_href: "/dashboard#byok";
    raw_provider_tokens_accepted_here: false;
    user_facing_copy: "Create an sk-agw gateway key here; raw provider tokens belong in BYOK or server runtime configuration.";
  };
  primary_action: {
    href: "/dashboard#api-key-create" | "/chat";
    kind: "focus_create_key_form" | "open_chat";
    target_id: "api-key-create" | null;
  };
  required_dashboard_selectors: Array<
    | "[data-dashboard-api-key-acquisition-guide]"
    | "[data-dashboard-api-key-acquisition-primary-action]"
    | '[data-dashboard-api-key-create-target="true"]'
    | "[data-dashboard-api-key-copy-secret]"
    | "[data-dashboard-api-key-open-chat-with-key]"
    | '[data-dashboard-api-key-chat-handoff-confirmation="ready"]'
    | '[data-dashboard-api-key-chat-handoff-primary="true"]'
  >;
  status: "key_missing" | "key_ready";
  steps: Array<{
    key:
      | "create_platform_key"
      | "copy_one_time_secret"
      | "open_chat_with_gateway_key";
    ready: boolean;
    selector:
      | '[data-dashboard-api-key-create-target="true"]'
      | "[data-dashboard-api-key-copy-secret]"
      | "[data-dashboard-api-key-open-chat-with-key]"
      | '[data-dashboard-api-key-chat-handoff-primary="true"]';
  }>;
  support_copy_object: "personal_onboarding_api_key_acquisition_guide";
};

type ProviderRuntimeReadiness = {
  configured_providers: Array<ProviderId>;
  missing_providers: Array<ProviderId>;
  recommended_provider: ProviderId | null;
  total_configured: number;
  total_supported: number;
};

type PersonalOnboardingFirstSuccessOperatorPacket = {
  acceptance_checks: Array<string>;
  blocked_until: Array<string>;
  curl_command: string;
  evidence_hrefs: Array<string>;
  next_operator_step: string;
  result_object: "chat.completion";
  steps: Array<{
    href: string;
    key: string;
    label: string;
    method: "GET" | "POST";
  }>;
};

type PersonalOnboardingFirstSuccessSupportHandoffContract = {
  copy_object: "playground_first_success_support_handoff";
  dashboard_hrefs: {
    api_keys: "/dashboard#api-keys";
    billing_ledger: "/billing?generation={generation_id}#ledger";
    usage_activity: "/activity?generation={generation_id}";
  };
  object: "playground_first_success_support_handoff_contract";
  redaction: {
    api_key_included: false;
    prompt_included: false;
    required_header_policy: "redacted_authorization_only";
  };
  required_fields: Array<string>;
  ui_selector: '[data-playground-first-success-support-handoff="ready"]';
};

type PersonalOnboardingPostSuccessVerification = {
  object: "personal_onboarding_post_success_verification";
  required_panels: Array<{
    expected_evidence: string;
    href:
      | "/activity?generation={generation_id}"
      | "/billing?generation={generation_id}#ledger"
      | "/dashboard#api-keys";
    key: "usage_activity" | "credit_ledger" | "api_key_status";
    label: string;
  }>;
  support_copy_object: "playground_first_success_support_handoff";
  ui_selector: '[data-personal-onboarding-post-success-verification="ready"]';
};

type PersonalOnboardingPostSuccessNextActions = {
  actions: {
    continue_playground: {
      href_template: "/playground?model={model_id}";
      label: "Continue in Playground";
      selector: "[data-dashboard-playground-first-success-continue-playground]";
    };
    copy_generation: {
      copies: "generation_id";
      label: "Copy generation";
      selector: "[data-dashboard-playground-first-success-copy-generation]";
    };
    create_scoped_key: {
      field_mapping: {
        allowed_models_field: "allowed_models";
        model_source: "recommended_models[].id";
      };
      href: "/dashboard#api-key-create";
      label: "Create scoped key";
      selector: "[data-dashboard-playground-first-success-create-next-key]";
    };
    copy_next_model_preflight: {
      copies: "dashboard_playground_first_success_next_model_preflight";
      label: "Copy next-model preflight";
      selector: "[data-dashboard-playground-first-success-copy-next-preflight]";
    };
    try_next_model: {
      href_template: "/playground?model={model_id}";
      label: "Try next model";
      model_source: "recommended_models[].id";
      selector: "[data-dashboard-playground-first-success-try-next-model]";
    };
  };
  object: "personal_onboarding_post_success_next_actions";
  primary_goal: "continue_multi_model_usage_after_first_success";
  required_dashboard_selectors: Array<string>;
  ui_selector: "[data-dashboard-playground-first-success-next-actions]";
};

type PersonalOnboardingFirstSuccessRuntimeResolutionContract = {
  dashboard_entrypoints: Array<
    | "/dashboard#billing"
    | "/dashboard#byok"
    | "/dashboard#api-keys"
    | "/dashboard#usage"
  >;
  expected_blocker_codes: Array<
    | "insufficient_quota"
    | "provider_runtime_not_configured"
    | "provider_route_unavailable"
    | "provider_unavailable"
    | "upstream_error"
    | "upstream_request_failed"
    | "upstream_timeout"
  >;
  next_action: "resolve_provider_quota_or_byok_before_live_first_success";
  object: "personal_first_success_runtime_resolution_contract";
  recovery_matrix: Array<{
    blocker_code:
      | "insufficient_quota"
      | "provider_runtime_not_configured"
      | "provider_route_unavailable";
    href:
      | "/dashboard#billing"
      | "/dashboard#byok"
      | "/dashboard#api-keys"
      | "/dashboard#usage";
    key:
      | "check_shared_credits"
      | "check_byok_provider_quota"
      | "check_key_scope"
      | "check_usage_evidence";
    label: string;
    system_fact: string;
  }>;
  support_copy: Array<string>;
  support_packet_contract: {
    object: "personal_first_success_provider_recovery_support_packet_contract";
    required_fields: Array<
      | "blocker_code"
      | "blocker_status"
      | "dashboard_actions[].href"
      | "dashboard_actions[].key"
      | "support_packet.pre_provider_checks_passed"
      | "support_packet.recovery_action_count"
      | "support_packet.source"
    >;
    required_selectors: Array<
      | '[data-personal-onboarding-first-success-runtime-resolution-action="check_shared_credits"]'
      | '[data-personal-onboarding-first-success-runtime-resolution-action="check_byok_provider_quota"]'
      | '[data-personal-onboarding-first-success-runtime-resolution-action="check_key_scope"]'
      | '[data-personal-onboarding-first-success-runtime-resolution-action="check_usage_evidence"]'
      | '[data-personal-onboarding-first-success-runtime-resolution-support-packet="ready"]'
      | '[data-dashboard-first-success-provider-recovery-billing="ready"]'
      | '[data-dashboard-first-success-provider-recovery-billing-copy="true"]'
      | "[data-dashboard-first-success-provider-recovery-billing-field]"
    >;
    source: "personal_first_success_provider_recovery.support_packet";
  };
  ui_selector: '[data-personal-onboarding-first-success-runtime-resolution="ready"]';
};

type PersonalOnboardingScopeRepairRetryVerification = {
  expected_playground_return_href_template: "/playground?model={model_id}&scope_repair_status=saved";
  object: "personal_onboarding_scope_repair_retry_verification";
  required_evidence_fields: Array<
    | "evidence.model"
    | "evidence.status"
    | "evidence.source.scope_repair_retry"
    | "evidence.source.scope_repair_status"
    | "request_body.model"
  >;
  required_playground_selectors: Array<
    | '[data-playground-scope-repair-return="saved"]'
    | '[data-playground-first-success-evidence="ready"]'
    | '[data-playground-first-success-support-handoff="ready"]'
  >;
  support_copy_object: "playground_first_success_support_handoff";
  ui_selector: '[data-personal-onboarding-scope-repair-retry-verification="ready"]';
};

type PersonalOnboardingSecondModelSuccessVerification = {
  expected_playground_handoff_href_template: "/playground?model={model_id}&handoff=second_model";
  object: "personal_onboarding_second_model_success_verification";
  required_dashboard_selectors: Array<
    | "[data-dashboard-playground-second-model-success-record]"
    | "[data-dashboard-playground-second-model-open-activity]"
    | "[data-dashboard-playground-second-model-open-billing]"
  >;
  required_evidence_fields: Array<
    | "evidence.model"
    | "evidence.status"
    | "evidence.source.second_model_handoff"
    | "evidence.generation_id"
    | "dashboard_hrefs.usage_activity"
    | "dashboard_hrefs.billing_ledger"
  >;
  required_playground_selectors: Array<
    | '[data-playground-dashboard-second-model="ready"]'
    | '[data-playground-first-success-evidence="ready"]'
    | '[data-playground-first-success-support-handoff="ready"]'
  >;
  support_copy_object: "playground_first_success_support_handoff";
  ui_selector: '[data-personal-onboarding-second-model-success-verification="ready"]';
};

type PersonalOnboardingChatSuccessVerification = {
  evidence_storage_key: "ai-gateway-chat-first-success-evidence";
  object: "personal_onboarding_chat_success_verification";
  required_chat_selectors: Array<
    | '[data-chat-first-success-evidence="true"]'
    | '[data-chat-dashboard-key-handoff="true"]'
    | '[data-chat-send="true"]'
  >;
  required_dashboard_selectors: Array<
    | "[data-dashboard-chat-first-success-record]"
    | "[data-dashboard-chat-first-success-open-activity]"
    | "[data-dashboard-chat-first-success-open-billing]"
  >;
  required_evidence_fields: Array<
    "object" | "response_id" | "model" | "endpoint" | "has_usage" | "room_id"
  >;
  support_copy_object: "chat_first_success_evidence";
  ui_selector: "[data-dashboard-chat-first-success-record]";
};

type PersonalOnboardingRecommendedModelKeyCreation = {
  confirmation_panel: {
    empty_allowed_models_behavior: "all_models_allowed";
    fields: Array<"allowed_models" | "model_name" | "provider" | "next_step">;
    object: "personal_onboarding_create_key_confirmation_panel";
    ui_selector: "[data-dashboard-api-key-create-confirmation]";
  };
  create_form_preflight: {
    checks: Array<
      | "name_present"
      | "model_scope_reviewed"
      | "limits_reviewed"
      | "expiration_reviewed"
      | "workspace_selected"
    >;
    object: "personal_onboarding_create_key_preflight";
    ui_selector: "[data-dashboard-api-key-create-preflight]";
  };
  create_key_href: "/dashboard#api-key-create";
  field_mapping: {
    allowed_models_field: "allowed_models";
    model_source: "recommended_models[].id";
    playground_model_target: "router_model";
  };
  object: "personal_onboarding_recommended_model_key_creation";
  post_create_handoff: {
    authentication: "server_session";
    expected_button_selector: "[data-dashboard-api-key-first-chat-open-playground-with-key]";
    target_href_template: "/playground?model={model_id}";
  };
  required_dashboard_selectors: Array<string>;
  ui_selector: '[data-personal-onboarding-recommended-model-key-creation="ready"]';
};

type PersonalOnboardingMultiModelSmokeMatrix = {
  expected_object: "chat.completion";
  key_scope_requirement: {
    allowed_models_field: "allowed_models";
    mode: "model_must_be_allowlisted";
  };
  object: "personal_onboarding_multi_model_smoke_matrix";
  requests: Array<{
    curl_command: string;
    key_scope: {
      allowed_models_value: string;
    };
    model_id: string;
    name: string;
    playground_href: string;
    provider: ProviderId;
    reason: "fast_text" | "low_cost" | "large_context";
    request_body: {
      max_tokens: number;
      messages: Array<{ content: string; role: "user" }>;
      model: string;
    };
  }>;
  route_endpoint: "/v1/chat/completions";
  ui_selector: '[data-personal-onboarding-multi-model-smoke-matrix="ready"]';
};

type PersonalOnboardingMultiModelQuickstart = {
  object: "personal_onboarding_multi_model_quickstart";
  primary_goal: "create_scoped_key_then_run_playground";
  cards: Array<{
    actions: {
      copy_request_body: {
        label: "Copy request body";
        selector: "[data-personal-onboarding-multi-model-copy-request]";
      };
      create_scoped_key: {
        allowed_models_value: string;
        href: "/dashboard#api-key-create";
        label: "Create key for this model";
        selector: "[data-personal-onboarding-multi-model-create-key]";
      };
      open_playground: {
        href: string;
        label: "Open Playground";
      };
    };
    model_id: string;
    name: string;
    provider: ProviderId;
    reason: "fast_text" | "low_cost" | "large_context";
    request_body: PersonalOnboardingMultiModelSmokeMatrix["requests"][number]["request_body"];
    steps: Array<{
      key:
        | "choose_model"
        | "create_scoped_key"
        | "run_playground"
        | "verify_usage";
      label: string;
    }>;
  }>;
  ui_selector: '[data-personal-onboarding-multi-model-quickstart="ready"]';
};

type PersonalOnboardingMultiModelReadinessStatus =
  | "no_model_verified"
  | "single_model_pending_usage"
  | "single_model_billing_pending"
  | "single_model_verified"
  | "second_model_pending_usage"
  | "second_model_billing_pending"
  | "multi_model_verified";

type PersonalOnboardingMultiModelReadiness = {
  current_state_source: "server_contract_with_dashboard_evidence_overlay";
  dashboard_selector: "[data-dashboard-multi-model-readiness]";
  evidence_policy: {
    billing_ledger_required_for_complete: true;
    second_model_requires_source_flag: "evidence.source.second_model_handoff";
    usage_required_for_verified_model: true;
  };
  latest_evidence_source:
    | "none"
    | "first_model"
    | "scope_repair_retry"
    | "second_model_handoff";
  next_actions: Array<{
    href:
      | "/playground"
      | "/billing"
      | "/activity"
      | "/dashboard#api-key-create";
    key:
      | "create_api_key"
      | "run_first_model"
      | "try_second_model"
      | "review_usage"
      | "review_billing_ledger";
    label: string;
  }>;
  object: "personal_onboarding_multi_model_readiness";
  status: PersonalOnboardingMultiModelReadinessStatus;
  support_handoff: {
    copy_object: "personal_onboarding_multi_model_readiness_support_handoff";
    next_operator_step: string;
    object: "personal_onboarding_multi_model_readiness_support_handoff_contract";
    redaction: {
      api_key_included: false;
      prompt_included: false;
    };
    required_fields: Array<
      | "status"
      | "verified_models"
      | "target_verified_models"
      | "latest_evidence_source"
      | "evidence_policy"
      | "next_actions"
      | "dashboard_selector"
    >;
    status_lanes: Array<PersonalOnboardingMultiModelReadinessStatus>;
    support_queue: "personal_onboarding_multi_model_readiness";
    ui_selector: "[data-dashboard-multi-model-readiness-copy-support-handoff]";
  };
  target_verified_models: 2;
  verified_models: 0 | 1 | 2;
};

export type PersonalOnboardingReadiness = {
  object: "personal_user_onboarding_readiness";
  api_keys: {
    active_count: number;
    create_href: string;
    has_active_key: boolean;
    latest_key_id: string | null;
  };
  api_key_acquisition: PersonalOnboardingApiKeyAcquisitionGuide;
  credits: {
    balance_micro_usd: number;
    has_positive_balance: boolean;
    top_up_href: string;
  };
  default_workspace: {
    id: string;
    name: string;
    ready: true;
    slug: string;
  };
  first_success_smoke: {
    expected_usage_visible_at: string;
    models_endpoint: string;
    operator_packet: PersonalOnboardingFirstSuccessOperatorPacket;
    playground_href: string;
    request_body: {
      max_tokens: number;
      messages: Array<{ content: string; role: "user" }>;
      model: string;
    };
    request_headers: {
      authorization: string;
      content_type: "application/json";
    };
    post_success_verification: PersonalOnboardingPostSuccessVerification;
    post_success_next_actions: PersonalOnboardingPostSuccessNextActions;
    runtime_resolution_contract: PersonalOnboardingFirstSuccessRuntimeResolutionContract;
    route_endpoint: string;
    scope_repair_retry_verification: PersonalOnboardingScopeRepairRetryVerification;
    second_model_success_verification: PersonalOnboardingSecondModelSuccessVerification;
    chat_success_verification: PersonalOnboardingChatSuccessVerification;
    support_handoff_contract: PersonalOnboardingFirstSuccessSupportHandoffContract;
  };
  next_best_action: {
    code: string;
    href: string;
    label: string;
    ui_action: {
      kind: "navigate" | "focus_create_key_form";
      target_id: string | null;
    };
  };
  provider_runtime: ProviderRuntimeReadiness;
  recommended_model: {
    id: string;
    name: string;
    provider: ProviderId;
  } | null;
  recommended_models: Array<{
    context_window: number;
    id: string;
    name: string;
    playground_href: string;
    provider: ProviderId;
    reason: "fast_text" | "low_cost" | "large_context";
  }>;
  recommended_model_key_creation: PersonalOnboardingRecommendedModelKeyCreation;
  multi_model_readiness: PersonalOnboardingMultiModelReadiness;
  multi_model_smoke_matrix: PersonalOnboardingMultiModelSmokeMatrix;
  multi_model_quickstart: PersonalOnboardingMultiModelQuickstart;
  status: PersonalOnboardingReadinessStatus;
  steps: Array<PersonalOnboardingReadinessStep>;
  user: {
    email: string;
    id: string;
    name: string;
  };
};

const providerRuntimeEnv: Record<
  UpstreamProviderId,
  {
    baseUrlEnv?: string;
    keyEnv: string;
    platformKeySupported?: boolean;
  }
> = {
  anthropic: { keyEnv: "ANTHROPIC_API_KEY" },
  baidu: {
    baseUrlEnv: "QIANFAN_BASE_URL",
    keyEnv: "QIANFAN_API_KEY",
  },
  "bytedance-seed": {
    baseUrlEnv: "ARK_BASE_URL",
    keyEnv: "ARK_API_KEY",
  },
  deepseek: { keyEnv: "DEEPSEEK_API_KEY" },
  gemini: { keyEnv: "GEMINI_API_KEY" },
  groq: { keyEnv: "GROQ_API_KEY" },
  mistral: { keyEnv: "MISTRAL_API_KEY" },
  moonshotai: {
    baseUrlEnv: "MOONSHOT_BASE_URL",
    keyEnv: "MOONSHOT_API_KEY",
  },
  openai: { keyEnv: "OPENAI_API_KEY" },
  openrouter: {
    keyEnv: "OPENROUTER_API_KEY",
    platformKeySupported: false,
  },
  qwen: {
    baseUrlEnv: "DASHSCOPE_BASE_URL",
    keyEnv: "DASHSCOPE_API_KEY",
  },
  tencent: {
    baseUrlEnv: "HUNYUAN_BASE_URL",
    keyEnv: "HUNYUAN_API_KEY",
  },
  together: { keyEnv: "TOGETHER_API_KEY" },
  xai: { keyEnv: "XAI_API_KEY" },
  "z-ai": {
    baseUrlEnv: "ZAI_BASE_URL",
    keyEnv: "ZAI_API_KEY",
  },
};

export async function getPersonalOnboardingReadinessForUser(user: {
  email: string;
  id: string;
  name: string;
}): Promise<PersonalOnboardingReadiness> {
  const [workspace, wallet, keys] = await Promise.all([
    ensureDefaultWorkspaceForUser(user.id),
    getOrCreateCreditWallet(user.id),
    listApiKeysForUser(user.id),
  ]);
  const activeKeys = keys.filter(isActiveInferenceApiKey);
  const providerRuntime = buildProviderRuntimeReadiness();
  const recommendedModels = selectRecommendedModels(
    providerRuntime.configured_providers,
  );
  const recommendedModel = recommendedModels[0] ?? null;
  const firstSuccessSmoke = buildFirstSuccessSmoke(recommendedModel?.id);
  const steps = buildReadinessSteps({
    hasActiveKey: activeKeys.length > 0,
    hasConfiguredProvider: providerRuntime.total_configured > 0,
    hasPositiveBalance: wallet.balanceMicroUsd > 0,
    hasRecommendedModel: Boolean(recommendedModel),
  });
  const nextBestAction = selectNextBestAction(steps);
  const blockedCodes = steps.flatMap((step) =>
    step.blocker_code ? [step.blocker_code] : [],
  );

  return {
    object: "personal_user_onboarding_readiness",
    api_keys: {
      active_count: activeKeys.length,
      create_href: "/dashboard#api-key-create",
      has_active_key: activeKeys.length > 0,
      latest_key_id: activeKeys[0]?.id ?? null,
    },
    api_key_acquisition: buildApiKeyAcquisitionGuide(activeKeys.length),
    credits: {
      balance_micro_usd: wallet.balanceMicroUsd,
      has_positive_balance: wallet.balanceMicroUsd > 0,
      top_up_href: "/billing",
    },
    default_workspace: {
      id: workspace.id,
      name: workspace.name,
      ready: true,
      slug: workspace.slug,
    },
    first_success_smoke: {
      ...firstSuccessSmoke,
      operator_packet: buildFirstSuccessOperatorPacket({
        blockedCodes,
        playgroundHref: firstSuccessSmoke.playground_href,
        requestBody: firstSuccessSmoke.request_body,
        routeEndpoint: firstSuccessSmoke.route_endpoint,
      }),
    },
    next_best_action: nextBestAction,
    provider_runtime: providerRuntime,
    recommended_model: recommendedModel
      ? {
          id: recommendedModel.id,
          name: recommendedModel.name,
          provider: recommendedModel.provider,
        }
      : null,
    recommended_models: recommendedModels.map((model) =>
      formatRecommendedModel(model),
    ),
    recommended_model_key_creation: buildRecommendedModelKeyCreationContract(),
    multi_model_readiness: buildMultiModelReadinessContract({
      hasActiveKey: activeKeys.length > 0,
      hasPositiveBalance: wallet.balanceMicroUsd > 0,
      recommendedModels,
    }),
    multi_model_smoke_matrix: buildMultiModelSmokeMatrix(recommendedModels),
    multi_model_quickstart: buildMultiModelQuickstart(recommendedModels),
    status: steps.every((step) => step.ready) ? "ready" : "blocked",
    steps,
    user,
  };
}

function buildApiKeyAcquisitionGuide(
  activeKeyCount: number,
): PersonalOnboardingApiKeyAcquisitionGuide {
  const hasActiveKey = activeKeyCount > 0;

  return {
    active_key_count: activeKeyCount,
    create_href: "/dashboard#api-key-create",
    key_kind: "gateway_platform_key",
    next_step: hasActiveKey
      ? "open_chat_with_gateway_key"
      : "create_platform_key",
    object: "personal_onboarding_api_key_acquisition_guide",
    provider_token_boundary: {
      byok_href: "/dashboard#byok",
      raw_provider_tokens_accepted_here: false,
      user_facing_copy:
        "Create an sk-agw gateway key here; raw provider tokens belong in BYOK or server runtime configuration.",
    },
    primary_action: hasActiveKey
      ? {
          href: "/chat",
          kind: "open_chat",
          target_id: null,
        }
      : {
          href: "/dashboard#api-key-create",
          kind: "focus_create_key_form",
          target_id: "api-key-create",
        },
    required_dashboard_selectors: [
      "[data-dashboard-api-key-acquisition-guide]",
      "[data-dashboard-api-key-acquisition-primary-action]",
      '[data-dashboard-api-key-create-target="true"]',
      "[data-dashboard-api-key-copy-secret]",
      "[data-dashboard-api-key-open-chat-with-key]",
      '[data-dashboard-api-key-chat-handoff-confirmation="ready"]',
      '[data-dashboard-api-key-chat-handoff-primary="true"]',
    ],
    status: hasActiveKey ? "key_ready" : "key_missing",
    steps: [
      {
        key: "create_platform_key",
        ready: hasActiveKey,
        selector: '[data-dashboard-api-key-create-target="true"]',
      },
      {
        key: "copy_one_time_secret",
        ready: false,
        selector: "[data-dashboard-api-key-copy-secret]",
      },
      {
        key: "open_chat_with_gateway_key",
        ready: false,
        selector: '[data-dashboard-api-key-chat-handoff-primary="true"]',
      },
    ],
    support_copy_object: "personal_onboarding_api_key_acquisition_guide",
  };
}

export function buildMultiModelReadinessContract(input: {
  hasActiveKey: boolean;
  hasPositiveBalance: boolean;
  recommendedModels: Array<GatewayModel>;
}): PersonalOnboardingMultiModelReadiness {
  const firstRecommendedModel = input.recommendedModels[0];
  const secondRecommendedModel = input.recommendedModels[1];
  const nextActions: PersonalOnboardingMultiModelReadiness["next_actions"] = [];

  if (!input.hasActiveKey) {
    nextActions.push({
      href: "/dashboard#api-key-create",
      key: "create_api_key",
      label: "Create an API key for the first recommended model.",
    });
  }

  if (firstRecommendedModel) {
    nextActions.push({
      href: "/playground",
      key: "run_first_model",
      label: `Run ${firstRecommendedModel.id} in Playground and save first-success evidence.`,
    });
  }

  if (secondRecommendedModel) {
    nextActions.push({
      href: "/playground",
      key: "try_second_model",
      label: `Try ${secondRecommendedModel.id} after the first model succeeds.`,
    });
  }

  nextActions.push({
    href: "/activity",
    key: "review_usage",
    label: "Confirm usage activity for the latest generation.",
  });

  nextActions.push({
    href: "/billing",
    key: "review_billing_ledger",
    label:
      "Confirm the wallet ledger or billing evidence for the same generation.",
  });

  return {
    current_state_source: "server_contract_with_dashboard_evidence_overlay",
    dashboard_selector: "[data-dashboard-multi-model-readiness]",
    evidence_policy: {
      billing_ledger_required_for_complete: true,
      second_model_requires_source_flag: "evidence.source.second_model_handoff",
      usage_required_for_verified_model: true,
    },
    latest_evidence_source: "none",
    next_actions: input.hasPositiveBalance
      ? nextActions
      : [
          {
            href: "/billing",
            key: "review_billing_ledger",
            label: "Add credits before running the next model smoke request.",
          },
          ...nextActions,
        ],
    object: "personal_onboarding_multi_model_readiness",
    status: "no_model_verified",
    support_handoff: buildMultiModelReadinessSupportHandoffContract(),
    target_verified_models: 2,
    verified_models: 0,
  };
}

export function buildMultiModelReadinessSupportHandoffContract(): PersonalOnboardingMultiModelReadiness["support_handoff"] {
  return {
    copy_object: "personal_onboarding_multi_model_readiness_support_handoff",
    next_operator_step:
      "Inspect status and verified_models, then route the user to create a key, run Playground, review usage activity, or review billing ledger evidence.",
    object:
      "personal_onboarding_multi_model_readiness_support_handoff_contract",
    redaction: {
      api_key_included: false,
      prompt_included: false,
    },
    required_fields: [
      "status",
      "verified_models",
      "target_verified_models",
      "latest_evidence_source",
      "evidence_policy",
      "next_actions",
      "dashboard_selector",
    ],
    status_lanes: [
      "no_model_verified",
      "single_model_pending_usage",
      "single_model_billing_pending",
      "single_model_verified",
      "second_model_pending_usage",
      "second_model_billing_pending",
      "multi_model_verified",
    ],
    support_queue: "personal_onboarding_multi_model_readiness",
    ui_selector: "[data-dashboard-multi-model-readiness-copy-support-handoff]",
  };
}

export function buildMultiModelSmokeMatrix(
  models: Array<GatewayModel>,
): PersonalOnboardingMultiModelSmokeMatrix {
  return {
    expected_object: "chat.completion" as const,
    key_scope_requirement: {
      allowed_models_field: "allowed_models" as const,
      mode: "model_must_be_allowlisted" as const,
    },
    object: "personal_onboarding_multi_model_smoke_matrix" as const,
    requests: models.map((model) => {
      const requestBody = buildFirstSuccessRequestBody(model.id);

      return {
        curl_command: buildFirstSuccessCurlCommand(
          "/v1/chat/completions",
          requestBody,
        ),
        key_scope: {
          allowed_models_value: model.id,
        },
        model_id: model.id,
        name: model.name,
        playground_href: `/playground?model=${encodeURIComponent(model.id)}`,
        provider: model.provider,
        reason: reasonForRecommendedModel(model),
        request_body: requestBody,
      };
    }),
    route_endpoint: "/v1/chat/completions" as const,
    ui_selector:
      '[data-personal-onboarding-multi-model-smoke-matrix="ready"]' as const,
  };
}

export function buildMultiModelQuickstart(
  models: Array<GatewayModel>,
): PersonalOnboardingMultiModelQuickstart {
  return {
    object: "personal_onboarding_multi_model_quickstart" as const,
    primary_goal: "create_scoped_key_then_run_playground" as const,
    cards: models.map((model) => ({
      actions: {
        copy_request_body: {
          label: "Copy request body" as const,
          selector:
            "[data-personal-onboarding-multi-model-copy-request]" as const,
        },
        create_scoped_key: {
          allowed_models_value: model.id,
          href: "/dashboard#api-key-create" as const,
          label: "Create key for this model" as const,
          selector:
            "[data-personal-onboarding-multi-model-create-key]" as const,
        },
        open_playground: {
          href: `/playground?model=${encodeURIComponent(model.id)}`,
          label: "Open Playground" as const,
        },
      },
      model_id: model.id,
      name: model.name,
      provider: model.provider,
      reason: reasonForRecommendedModel(model),
      request_body: buildFirstSuccessRequestBody(model.id),
      steps: [
        {
          key: "choose_model" as const,
          label: "Choose the model you want to try.",
        },
        {
          key: "create_scoped_key" as const,
          label: "Create an API key allowlisted to this model.",
        },
        {
          key: "run_playground" as const,
          label: "Open Playground with the saved key and run the request.",
        },
        {
          key: "verify_usage" as const,
          label: "Confirm usage and credits after the response.",
        },
      ],
    })),
    ui_selector:
      '[data-personal-onboarding-multi-model-quickstart="ready"]' as const,
  };
}

export function buildRecommendedModelKeyCreationContract(): PersonalOnboardingRecommendedModelKeyCreation {
  return {
    confirmation_panel: {
      empty_allowed_models_behavior: "all_models_allowed" as const,
      fields: ["allowed_models", "model_name", "provider", "next_step"],
      object: "personal_onboarding_create_key_confirmation_panel" as const,
      ui_selector: "[data-dashboard-api-key-create-confirmation]" as const,
    },
    create_form_preflight: {
      checks: [
        "name_present",
        "model_scope_reviewed",
        "limits_reviewed",
        "expiration_reviewed",
        "workspace_selected",
      ],
      object: "personal_onboarding_create_key_preflight" as const,
      ui_selector: "[data-dashboard-api-key-create-preflight]" as const,
    },
    create_key_href: "/dashboard#api-key-create" as const,
    field_mapping: {
      allowed_models_field: "allowed_models" as const,
      model_source: "recommended_models[].id" as const,
      playground_model_target: "router_model" as const,
    },
    object: "personal_onboarding_recommended_model_key_creation" as const,
    post_create_handoff: {
      authentication: "server_session" as const,
      expected_button_selector:
        "[data-dashboard-api-key-first-chat-open-playground-with-key]" as const,
      target_href_template: "/playground?model={model_id}" as const,
    },
    required_dashboard_selectors: [
      "[data-personal-onboarding-recommended-models]",
      "[data-personal-onboarding-recommended-model-create-key]",
      "[data-dashboard-api-key-create-fields]",
      "[data-dashboard-api-key-create-preflight]",
      "[data-dashboard-api-key-create-target-notice]",
      "[data-dashboard-api-key-first-chat-open-playground-with-key]",
    ],
    ui_selector:
      '[data-personal-onboarding-recommended-model-key-creation="ready"]' as const,
  };
}

export function buildFirstSuccessSmoke(modelId?: string) {
  const model = modelId ?? "openai/gpt-4.1-mini";

  return {
    expected_usage_visible_at: "/activity?generation={generation_id}",
    models_endpoint: "/v1/models",
    playground_href: `/playground?model=${encodeURIComponent(model)}`,
    request_body: buildFirstSuccessRequestBody(model),
    request_headers: {
      authorization: "Bearer <one-time plaintext API key>",
      content_type: "application/json" as const,
    },
    post_success_verification: {
      object: "personal_onboarding_post_success_verification" as const,
      required_panels: [
        {
          expected_evidence:
            "The first chat completion appears with model, provider, usage, and generation id.",
          href: "/activity?generation={generation_id}" as const,
          key: "usage_activity" as const,
          label: "Dashboard activity",
        },
        {
          expected_evidence:
            "The credits ledger shows the wallet movement or first debit evidence for the same generation.",
          href: "/billing?generation={generation_id}#ledger" as const,
          key: "credit_ledger" as const,
          label: "Credits ledger",
        },
        {
          expected_evidence:
            "The API key remains active and attributable after the first model request.",
          href: "/dashboard#api-keys" as const,
          key: "api_key_status" as const,
          label: "API key status",
        },
      ],
      support_copy_object: "playground_first_success_support_handoff" as const,
      ui_selector:
        '[data-personal-onboarding-post-success-verification="ready"]' as const,
    },
    post_success_next_actions: {
      actions: {
        continue_playground: {
          href_template: "/playground?model={model_id}" as const,
          label: "Continue in Playground" as const,
          selector:
            "[data-dashboard-playground-first-success-continue-playground]" as const,
        },
        copy_generation: {
          copies: "generation_id" as const,
          label: "Copy generation" as const,
          selector:
            "[data-dashboard-playground-first-success-copy-generation]" as const,
        },
        create_scoped_key: {
          field_mapping: {
            allowed_models_field: "allowed_models" as const,
            model_source: "recommended_models[].id" as const,
          },
          href: "/dashboard#api-key-create" as const,
          label: "Create scoped key" as const,
          selector:
            "[data-dashboard-playground-first-success-create-next-key]" as const,
        },
        copy_next_model_preflight: {
          copies:
            "dashboard_playground_first_success_next_model_preflight" as const,
          label: "Copy next-model preflight" as const,
          selector:
            "[data-dashboard-playground-first-success-copy-next-preflight]" as const,
        },
        try_next_model: {
          href_template: "/playground?model={model_id}" as const,
          label: "Try next model" as const,
          model_source: "recommended_models[].id" as const,
          selector:
            "[data-dashboard-playground-first-success-try-next-model]" as const,
        },
      },
      object: "personal_onboarding_post_success_next_actions" as const,
      primary_goal: "continue_multi_model_usage_after_first_success" as const,
      required_dashboard_selectors: [
        "[data-dashboard-playground-first-success-next-actions]",
        "[data-dashboard-playground-first-success-copy-generation]",
        "[data-dashboard-playground-first-success-continue-playground]",
        "[data-dashboard-playground-first-success-try-next-model]",
        "[data-dashboard-playground-first-success-create-next-key]",
        "[data-dashboard-playground-first-success-copy-next-preflight]",
      ],
      ui_selector:
        "[data-dashboard-playground-first-success-next-actions]" as const,
    },
    runtime_resolution_contract: {
      dashboard_entrypoints: [
        "/dashboard#billing" as const,
        "/dashboard#byok" as const,
        "/dashboard#api-keys" as const,
        "/dashboard#usage" as const,
      ],
      expected_blocker_codes: [
        "insufficient_quota" as const,
        "provider_runtime_not_configured" as const,
        "provider_route_unavailable" as const,
        "provider_unavailable" as const,
        "upstream_error" as const,
        "upstream_request_failed" as const,
        "upstream_timeout" as const,
      ],
      next_action:
        "resolve_provider_quota_or_byok_before_live_first_success" as const,
      object: "personal_first_success_runtime_resolution_contract" as const,
      recovery_matrix: [
        {
          blocker_code: "insufficient_quota" as const,
          href: "/dashboard#billing" as const,
          key: "check_shared_credits" as const,
          label:
            "Check shared-credit balance and ledger debits before changing the prompt.",
          system_fact:
            "Credit wallet balance and ledger rows prove whether shared credits can cover the request.",
        },
        {
          blocker_code: "insufficient_quota" as const,
          href: "/dashboard#byok" as const,
          key: "check_byok_provider_quota" as const,
          label:
            "Check BYOK provider quota or switch from shared credits to a configured provider key.",
          system_fact:
            "BYOK vault rows and provider runtime preflight prove whether upstream quota is the blocker.",
        },
        {
          blocker_code: "provider_runtime_not_configured" as const,
          href: "/dashboard#api-keys" as const,
          key: "check_key_scope" as const,
          label:
            "Confirm the gateway key still exists and is scoped to the selected model.",
          system_fact:
            "API key status, allowed_models, RPM, and workspace scope prove the gateway key is usable.",
        },
        {
          blocker_code: "provider_route_unavailable" as const,
          href: "/dashboard#usage" as const,
          key: "check_usage_evidence" as const,
          label:
            "Open Usage to compare the failed attempt with the latest successful generation evidence.",
          system_fact:
            "Usage activity rows and generation metadata prove whether the request reached provider execution.",
        },
      ],
      support_copy: [
        "The gateway platform key, Dashboard readiness, and /v1/models probe passed.",
        "The first Chat request reached provider execution but the provider returned a runtime blocker.",
        "Check Billing credits, BYOK credentials, API key scope, and Usage evidence before rerunning first-success smoke.",
      ],
      support_packet_contract: {
        object:
          "personal_first_success_provider_recovery_support_packet_contract" as const,
        required_fields: [
          "blocker_code" as const,
          "blocker_status" as const,
          "dashboard_actions[].href" as const,
          "dashboard_actions[].key" as const,
          "support_packet.pre_provider_checks_passed" as const,
          "support_packet.recovery_action_count" as const,
          "support_packet.source" as const,
        ],
        required_selectors: [
          '[data-personal-onboarding-first-success-runtime-resolution-action="check_shared_credits"]' as const,
          '[data-personal-onboarding-first-success-runtime-resolution-action="check_byok_provider_quota"]' as const,
          '[data-personal-onboarding-first-success-runtime-resolution-action="check_key_scope"]' as const,
          '[data-personal-onboarding-first-success-runtime-resolution-action="check_usage_evidence"]' as const,
          '[data-personal-onboarding-first-success-runtime-resolution-support-packet="ready"]' as const,
          '[data-dashboard-first-success-provider-recovery-billing="ready"]' as const,
          '[data-dashboard-first-success-provider-recovery-billing-copy="true"]' as const,
          "[data-dashboard-first-success-provider-recovery-billing-field]" as const,
        ],
        source:
          "personal_first_success_provider_recovery.support_packet" as const,
      },
      ui_selector:
        '[data-personal-onboarding-first-success-runtime-resolution="ready"]' as const,
    },
    route_endpoint: "/v1/chat/completions",
    scope_repair_retry_verification: {
      expected_playground_return_href_template:
        "/playground?model={model_id}&scope_repair_status=saved" as const,
      object: "personal_onboarding_scope_repair_retry_verification" as const,
      required_evidence_fields: [
        "evidence.model" as const,
        "evidence.status" as const,
        "evidence.source.scope_repair_retry" as const,
        "evidence.source.scope_repair_status" as const,
        "request_body.model" as const,
      ],
      required_playground_selectors: [
        '[data-playground-scope-repair-return="saved"]' as const,
        '[data-playground-first-success-evidence="ready"]' as const,
        '[data-playground-first-success-support-handoff="ready"]' as const,
      ],
      support_copy_object: "playground_first_success_support_handoff" as const,
      ui_selector:
        '[data-personal-onboarding-scope-repair-retry-verification="ready"]' as const,
    },
    second_model_success_verification: {
      expected_playground_handoff_href_template:
        "/playground?model={model_id}&handoff=second_model" as const,
      object: "personal_onboarding_second_model_success_verification" as const,
      required_dashboard_selectors: [
        "[data-dashboard-playground-second-model-success-record]" as const,
        "[data-dashboard-playground-second-model-open-activity]" as const,
        "[data-dashboard-playground-second-model-open-billing]" as const,
      ],
      required_evidence_fields: [
        "evidence.model" as const,
        "evidence.status" as const,
        "evidence.source.second_model_handoff" as const,
        "evidence.generation_id" as const,
        "dashboard_hrefs.usage_activity" as const,
        "dashboard_hrefs.billing_ledger" as const,
      ],
      required_playground_selectors: [
        '[data-playground-dashboard-second-model="ready"]' as const,
        '[data-playground-first-success-evidence="ready"]' as const,
        '[data-playground-first-success-support-handoff="ready"]' as const,
      ],
      support_copy_object: "playground_first_success_support_handoff" as const,
      ui_selector:
        '[data-personal-onboarding-second-model-success-verification="ready"]' as const,
    },
    chat_success_verification: {
      evidence_storage_key: "ai-gateway-chat-first-success-evidence" as const,
      object: "personal_onboarding_chat_success_verification" as const,
      required_chat_selectors: [
        '[data-chat-first-success-evidence="true"]' as const,
        '[data-chat-dashboard-key-handoff="true"]' as const,
        '[data-chat-send="true"]' as const,
      ],
      required_dashboard_selectors: [
        "[data-dashboard-chat-first-success-record]" as const,
        "[data-dashboard-chat-first-success-open-activity]" as const,
        "[data-dashboard-chat-first-success-open-billing]" as const,
      ],
      required_evidence_fields: [
        "object" as const,
        "response_id" as const,
        "model" as const,
        "endpoint" as const,
        "has_usage" as const,
        "room_id" as const,
      ],
      support_copy_object: "chat_first_success_evidence" as const,
      ui_selector: "[data-dashboard-chat-first-success-record]" as const,
    },
    support_handoff_contract: {
      copy_object: "playground_first_success_support_handoff" as const,
      dashboard_hrefs: {
        api_keys: "/dashboard#api-keys" as const,
        billing_ledger: "/billing?generation={generation_id}#ledger" as const,
        usage_activity: "/activity?generation={generation_id}" as const,
      },
      object: "playground_first_success_support_handoff_contract" as const,
      redaction: {
        api_key_included: false as const,
        prompt_included: false as const,
        required_header_policy: "redacted_authorization_only" as const,
      },
      required_fields: [
        "object",
        "evidence.generation_id",
        "evidence.provider",
        "evidence.route_summary",
        "evidence.estimated_cost_usd",
        "evidence.source.scope_repair_retry",
        "evidence.source.scope_repair_status",
        "request_body.model",
        "request_body.messages",
        "request_headers.authorization",
        "dashboard_hrefs.usage_activity",
        "dashboard_hrefs.billing_ledger",
        "dashboard_hrefs.api_keys",
        "redaction.api_key_included",
        "redaction.prompt_included",
      ],
      ui_selector:
        '[data-playground-first-success-support-handoff="ready"]' as const,
    },
  };
}

function buildFirstSuccessRequestBody(model: string) {
  return {
    max_tokens: 128,
    messages: [
      {
        content: "Say hi in one short sentence.",
        role: "user" as const,
      },
    ],
    model,
  };
}

export function buildFirstSuccessOperatorPacket(input: {
  blockedCodes: Array<string>;
  playgroundHref: string;
  requestBody: PersonalOnboardingReadiness["first_success_smoke"]["request_body"];
  routeEndpoint: string;
}): PersonalOnboardingFirstSuccessOperatorPacket {
  return {
    acceptance_checks: [
      "GET /api/onboarding/readiness returns status=ready before the model call.",
      "GET /v1/models with the copied API key returns object=list and at least one model.",
      "POST /v1/chat/completions with the request_body returns object=chat.completion.",
      "Playground renders data-playground-first-success-evidence after the successful request.",
      "Playground renders data-playground-first-success-support-handoff with redacted operator evidence.",
      "Dashboard activity shows usage and credit movement after the successful request.",
    ],
    blocked_until: input.blockedCodes,
    curl_command: buildFirstSuccessCurlCommand(
      input.routeEndpoint,
      input.requestBody,
    ),
    evidence_hrefs: [
      "/api/onboarding/readiness",
      "/v1/models",
      input.routeEndpoint,
      `${input.playgroundHref}#first-success-evidence`,
      "/activity?generation={generation_id}",
      "/billing?generation={generation_id}#ledger",
    ],
    next_operator_step:
      input.blockedCodes.length > 0
        ? `Resolve ${input.blockedCodes[0]} before running the first model request.`
        : "Run the Playground or curl smoke, then verify the generation in Activity and Billing.",
    result_object: "chat.completion",
    steps: [
      {
        href: "/api/onboarding/readiness",
        key: "readiness",
        label: "Confirm all personal onboarding checks are ready",
        method: "GET",
      },
      {
        href: "/v1/models",
        key: "models_probe",
        label: "Verify the copied API key can list models",
        method: "GET",
      },
      {
        href: input.playgroundHref,
        key: "playground",
        label: "Open Playground with the recommended model preselected",
        method: "GET",
      },
      {
        href: input.routeEndpoint,
        key: "chat_completion",
        label: "Run the first OpenAI-compatible chat completion",
        method: "POST",
      },
      {
        href: input.playgroundHref,
        key: "playground_support_handoff",
        label: "Copy the redacted Playground first-success support handoff",
        method: "GET",
      },
      {
        href: "/activity?generation={generation_id}",
        key: "usage_receipt",
        label: "Confirm the request appears in usage and credit activity",
        method: "GET",
      },
    ],
  };
}

function buildFirstSuccessCurlCommand(
  routeEndpoint: string,
  requestBody: PersonalOnboardingReadiness["first_success_smoke"]["request_body"],
) {
  const body = JSON.stringify(requestBody)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "'\\''");

  return [
    `curl -sS ${routeEndpoint}`,
    `-H 'Authorization: Bearer <one-time plaintext API key>'`,
    `-H 'Content-Type: application/json'`,
    `-d '${body}'`,
  ].join(" \\\n  ");
}

export function buildProviderRuntimeReadiness(
  env: Record<string, string | undefined> = process.env,
): ProviderRuntimeReadiness {
  const providers = Object.keys(providerRuntimeEnv).sort() as Array<
    UpstreamProviderId
  >;
  const configuredProviders = providers.filter((provider) => {
    const core = resolveSub2ApiProvider(provider, env);
    if (core.enabled) return core.configured;
    if (providerRuntimeEnv[provider].platformKeySupported === false) {
      return false;
    }
    const value = env[providerRuntimeEnv[provider].keyEnv];
    return Boolean(value && value !== "xxx");
  });

  return {
    configured_providers: configuredProviders,
    missing_providers: providers.filter(
      (provider) => !configuredProviders.includes(provider),
    ),
    recommended_provider: configuredProviders[0] ?? null,
    total_configured: configuredProviders.length,
    total_supported: providers.length,
  };
}

export function selectRecommendedModels(
  configuredProviders: Array<ProviderId>,
): Array<GatewayModel> {
  const textModels = gatewayModels.filter(
    (model) =>
      configuredProviders.includes(model.provider) &&
      hasStringValue(model.capabilities.output, "text"),
  ) as Array<GatewayModel>;
  const picks: Array<GatewayModel> = [];
  const fastModel = textModels.find((model) =>
    hasStringValue(model.categories, "fast"),
  );
  const lowestCostModel = [...textModels].sort(
    (left, right) =>
      left.pricing.outputPerMillionUsd - right.pricing.outputPerMillionUsd,
  )[0];
  const largestContextModel = [...textModels].sort(
    (left, right) =>
      right.capabilities.contextWindow - left.capabilities.contextWindow,
  )[0];

  if (fastModel) {
    picks.push(fastModel);
  }

  if (lowestCostModel) {
    picks.push(lowestCostModel);
  }

  if (largestContextModel) {
    picks.push(largestContextModel);
  }

  const pickedProviderIds = new Set(picks.map((model) => model.provider));
  const providerDiversityPicks = textModels.filter((model) => {
    if (pickedProviderIds.has(model.provider)) {
      return false;
    }

    pickedProviderIds.add(model.provider);
    return true;
  });

  const scoredPicks = Array.from(
    new Map(picks.map((model) => [model.id, model])).values(),
  );
  const diversePicks: Array<GatewayModel> = [];
  const diverseProviders = new Set<ProviderId>();

  for (const model of [...scoredPicks, ...providerDiversityPicks]) {
    if (diverseProviders.has(model.provider)) continue;
    diverseProviders.add(model.provider);
    diversePicks.push(model);
  }

  return Array.from(
    new Map(
      [...diversePicks, ...scoredPicks].map((model) => [model.id, model]),
    ).values(),
  ).slice(0, 3);
}

function formatRecommendedModel(model: GatewayModel) {
  return {
    context_window: model.capabilities.contextWindow,
    id: model.id,
    name: model.name,
    playground_href: `/playground?model=${encodeURIComponent(model.id)}`,
    provider: model.provider,
    reason: reasonForRecommendedModel(model),
  };
}

function reasonForRecommendedModel(
  model: GatewayModel,
): "fast_text" | "low_cost" | "large_context" {
  if (hasStringValue(model.categories, "fast")) {
    return "fast_text";
  }

  if (model.capabilities.contextWindow >= 200_000) {
    return "large_context";
  }

  return "low_cost";
}

function hasStringValue(values: ReadonlyArray<string>, value: string) {
  return values.includes(value);
}

export function isActiveInferenceApiKey(
  key: Pick<ApiKeyReadinessRow, "canManageKeys" | "disabledAt" | "expiresAt">,
) {
  if (key.canManageKeys || key.disabledAt) {
    return false;
  }

  if (!key.expiresAt) {
    return true;
  }

  return new Date(key.expiresAt).getTime() > Date.now();
}

export function buildReadinessSteps(input: {
  hasActiveKey: boolean;
  hasConfiguredProvider: boolean;
  hasPositiveBalance: boolean;
  hasRecommendedModel: boolean;
}): Array<PersonalOnboardingReadinessStep> {
  return [
    {
      action_href: "/dashboard",
      blocker_code: null,
      description:
        "Session is authenticated and a default workspace has been provisioned.",
      key: "account_workspace",
      ready: true,
      ui_action: {
        kind: "navigate",
        target_id: null,
      },
    },
    {
      action_href: "/billing",
      blocker_code: input.hasPositiveBalance ? null : "credits_empty",
      description:
        "Credits wallet has a positive balance for the first model request.",
      key: "credits",
      ready: input.hasPositiveBalance,
      ui_action: {
        kind: "navigate",
        target_id: null,
      },
    },
    {
      action_href: "/dashboard#api-key-create",
      blocker_code: input.hasActiveKey ? null : "api_key_missing",
      description:
        "At least one active API key is available for Playground and SDK calls.",
      key: "api_key",
      ready: input.hasActiveKey,
      ui_action: {
        kind: "focus_create_key_form",
        target_id: "api-key-create",
      },
    },
    {
      action_href: "/providers",
      blocker_code: input.hasConfiguredProvider
        ? null
        : "provider_runtime_not_configured",
      description:
        "At least one shared provider runtime key is configured for model calls.",
      key: "provider_runtime",
      ready: input.hasConfiguredProvider,
      ui_action: {
        kind: "navigate",
        target_id: null,
      },
    },
    {
      action_href: "/models",
      blocker_code: input.hasRecommendedModel
        ? null
        : "recommended_model_unavailable",
      description:
        "A recommended text model is available for the first Playground run.",
      key: "recommended_model",
      ready: input.hasRecommendedModel,
      ui_action: {
        kind: "navigate",
        target_id: null,
      },
    },
  ];
}

export function selectNextBestAction(
  steps: Array<PersonalOnboardingReadinessStep>,
) {
  const blockedStep = steps.find((step) => !step.ready);

  if (!blockedStep) {
    return {
      code: "run_playground",
      href: "/playground",
      label: "Run the first model request in Playground",
      ui_action: {
        kind: "navigate" as const,
        target_id: null,
      },
    };
  }

  return {
    code: blockedStep.blocker_code ?? blockedStep.key,
    href: blockedStep.action_href,
    label: actionLabelForStep(blockedStep.key),
    ui_action: blockedStep.ui_action,
  };
}

function actionLabelForStep(stepKey: string) {
  switch (stepKey) {
    case "credits":
      return "Add credits or review the starting credits wallet";
    case "api_key":
      return "Create an API key";
    case "provider_runtime":
      return "Configure at least one provider runtime key";
    case "recommended_model":
      return "Review model availability";
    default:
      return "Continue onboarding";
  }
}
