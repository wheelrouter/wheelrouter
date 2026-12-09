import { describe, expect, it } from 'vitest'

import {
  buildReadinessSteps,
  buildFirstSuccessOperatorPacket,
  buildFirstSuccessSmoke,
  buildMultiModelReadinessContract,
  buildMultiModelReadinessSupportHandoffContract,
  buildMultiModelQuickstart,
  buildMultiModelSmokeMatrix,
  buildProviderRuntimeReadiness,
  isActiveInferenceApiKey,
  buildRecommendedModelKeyCreationContract,
  selectRecommendedModels,
  selectNextBestAction,
} from '#/lib/personal-onboarding-readiness.server'

describe('isActiveInferenceApiKey', () => {
  it('excludes management-only keys from first-success readiness', () => {
    expect(
      isActiveInferenceApiKey({
        canManageKeys: true,
        disabledAt: null,
        expiresAt: null,
      }),
    ).toBe(false)
    expect(
      isActiveInferenceApiKey({
        canManageKeys: false,
        disabledAt: null,
        expiresAt: null,
      }),
    ).toBe(true)
  })
})

describe('buildProviderRuntimeReadiness', () => {
  it('reports configured and missing shared provider runtime keys', () => {
    expect(
      buildProviderRuntimeReadiness({
        ZAI_API_KEY: 'test-provider-placeholder',
        ZAI_BASE_URL: 'https://z-ai.example.test/v1',
        HUNYUAN_API_KEY: 'test-provider-placeholder',
        HUNYUAN_BASE_URL: 'https://tencent.example.test/v1',
        DASHSCOPE_API_KEY: 'test-provider-placeholder',
        DASHSCOPE_BASE_URL: 'https://qwen.example.test/v1',
        ARK_API_KEY: 'test-provider-placeholder',
        ARK_BASE_URL: 'https://bytedance-seed.example.test/v1',
        QIANFAN_API_KEY: 'test-provider-placeholder',
        QIANFAN_BASE_URL: 'https://baidu.example.test/v1',
        ANTHROPIC_API_KEY: 'anthropic-key',
        DEEPSEEK_API_KEY: undefined,
        GEMINI_API_KEY: 'xxx',
        GROQ_API_KEY: 'groq-key',
        MISTRAL_API_KEY: undefined,
        MOONSHOT_API_KEY: 'moonshot-key',
        MOONSHOT_BASE_URL: 'https://api.moonshot.ai/v1',
        MOONSHOT_MAX_ATTEMPTS: '2',
        OPENAI_API_KEY: 'openai-key',
        TOGETHER_API_KEY: undefined,
        XAI_API_KEY: undefined,
      }),
    ).toEqual({
      configured_providers: [
        'anthropic',
        'baidu',
        'bytedance-seed',
        'groq',
        'moonshotai',
        'openai',
        'qwen',
        'tencent',
        'z-ai',
      ],
      missing_providers: [
        'deepseek',
        'gemini',
        'mistral',
        'openrouter',
        'together',
        'xai',
      ],
      recommended_provider: 'anthropic',
      total_configured: 9,
      total_supported: 15,
    })
    expect(
      JSON.stringify(
        buildProviderRuntimeReadiness({
          QIANFAN_API_KEY: 'test-provider-placeholder',
          ARK_API_KEY: 'test-provider-placeholder',
          DASHSCOPE_API_KEY: 'test-provider-placeholder',
          HUNYUAN_API_KEY: 'test-provider-placeholder',
          ZAI_API_KEY: 'test-provider-placeholder',
        }),
      ),
    ).not.toContain('test-provider-placeholder')
  })

  it('blocks first-success readiness when no provider runtime key is configured', () => {
    expect(buildProviderRuntimeReadiness({})).toMatchObject({
      configured_providers: [],
      missing_providers: [
        'anthropic',
        'baidu',
        'bytedance-seed',
        'deepseek',
        'gemini',
        'groq',
        'mistral',
        'moonshotai',
        'openai',
        'openrouter',
        'qwen',
        'tencent',
        'together',
        'xai',
        'z-ai',
      ],
      recommended_provider: null,
      total_configured: 0,
      total_supported: 15,
    })
  })

  it('returns multiple Playground-ready model choices when providers are configured', () => {
    const recommendedModels = selectRecommendedModels([
      'anthropic',
      'groq',
      'openai',
    ])

    expect(recommendedModels.length).toBeGreaterThanOrEqual(2)
    expect(new Set(recommendedModels.map((model) => model.provider)).size)
      .toBeGreaterThanOrEqual(2)
    expect(recommendedModels.map((model) => model.id)).toEqual(
      Array.from(new Set(recommendedModels.map((model) => model.id))),
    )
    expect(
      recommendedModels.map((model) => ({
        href: `/playground?model=${encodeURIComponent(model.id)}`,
        id: model.id,
      })),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          href: expect.stringContaining('/playground?model='),
        }),
      ]),
    )
  })

  it('builds a scoped multi-model first-request smoke matrix', () => {
    const recommendedModels = selectRecommendedModels([
      'anthropic',
      'groq',
      'openai',
    ])
    const matrix = buildMultiModelSmokeMatrix(recommendedModels)

    expect(matrix).toMatchObject({
      expected_object: 'chat.completion',
      key_scope_requirement: {
        allowed_models_field: 'allowed_models',
        mode: 'model_must_be_allowlisted',
      },
      object: 'personal_onboarding_multi_model_smoke_matrix',
      route_endpoint: '/v1/chat/completions',
      ui_selector:
        '[data-personal-onboarding-multi-model-smoke-matrix="ready"]',
    })
    expect(matrix.requests.length).toBe(recommendedModels.length)
    expect(matrix.requests).toEqual(
      recommendedModels.map((model) =>
        expect.objectContaining({
          curl_command: expect.stringContaining('/v1/chat/completions'),
          key_scope: { allowed_models_value: model.id },
          model_id: model.id,
          playground_href: `/playground?model=${encodeURIComponent(model.id)}`,
          request_body: expect.objectContaining({ model: model.id }),
        }),
      ),
    )
  })

  it('builds user-facing multi-model quickstart cards', () => {
    const recommendedModels = selectRecommendedModels([
      'anthropic',
      'groq',
      'openai',
    ])
    const quickstart = buildMultiModelQuickstart(recommendedModels)

    expect(quickstart).toMatchObject({
      object: 'personal_onboarding_multi_model_quickstart',
      primary_goal: 'create_scoped_key_then_run_playground',
      ui_selector:
        '[data-personal-onboarding-multi-model-quickstart="ready"]',
    })
    expect(quickstart.cards.length).toBe(recommendedModels.length)
    expect(quickstart.cards).toEqual(
      recommendedModels.map((model) =>
        expect.objectContaining({
          actions: expect.objectContaining({
            create_scoped_key: expect.objectContaining({
              allowed_models_value: model.id,
              href: '/dashboard#api-key-create',
            }),
            open_playground: expect.objectContaining({
              href: `/playground?model=${encodeURIComponent(model.id)}`,
            }),
          }),
          model_id: model.id,
          request_body: expect.objectContaining({ model: model.id }),
          steps: expect.arrayContaining([
            expect.objectContaining({ key: 'choose_model' }),
            expect.objectContaining({ key: 'create_scoped_key' }),
            expect.objectContaining({ key: 'run_playground' }),
            expect.objectContaining({ key: 'verify_usage' }),
          ]),
        }),
      ),
    )
  })

  it('publishes a server-owned multi-model readiness contract for Dashboard evidence overlay', () => {
    const recommendedModels = selectRecommendedModels([
      'anthropic',
      'groq',
      'openai',
    ])
    const readiness = buildMultiModelReadinessContract({
      hasActiveKey: true,
      hasPositiveBalance: true,
      recommendedModels,
    })

    expect(readiness).toMatchObject({
      current_state_source: 'server_contract_with_dashboard_evidence_overlay',
      dashboard_selector: '[data-dashboard-multi-model-readiness]',
      evidence_policy: {
        billing_ledger_required_for_complete: true,
        second_model_requires_source_flag:
          'evidence.source.second_model_handoff',
        usage_required_for_verified_model: true,
      },
      latest_evidence_source: 'none',
      object: 'personal_onboarding_multi_model_readiness',
      status: 'no_model_verified',
      support_handoff: {
        copy_object: 'personal_onboarding_multi_model_readiness_support_handoff',
        object:
          'personal_onboarding_multi_model_readiness_support_handoff_contract',
        support_queue: 'personal_onboarding_multi_model_readiness',
        ui_selector:
          '[data-dashboard-multi-model-readiness-copy-support-handoff]',
      },
      target_verified_models: 2,
      verified_models: 0,
    })
    expect(readiness.next_actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'run_first_model', href: '/playground' }),
        expect.objectContaining({ key: 'try_second_model', href: '/playground' }),
        expect.objectContaining({ key: 'review_usage', href: '/activity' }),
        expect.objectContaining({
          key: 'review_billing_ledger',
          href: '/billing',
        }),
      ]),
    )
  })

  it('builds the multi-model readiness support handoff contract without secrets', () => {
    const handoff = buildMultiModelReadinessSupportHandoffContract()

    expect(handoff).toMatchObject({
      copy_object: 'personal_onboarding_multi_model_readiness_support_handoff',
      object:
        'personal_onboarding_multi_model_readiness_support_handoff_contract',
      redaction: {
        api_key_included: false,
        prompt_included: false,
      },
      support_queue: 'personal_onboarding_multi_model_readiness',
      ui_selector:
        '[data-dashboard-multi-model-readiness-copy-support-handoff]',
    })
    expect(handoff.required_fields).toEqual(
      expect.arrayContaining([
        'status',
        'verified_models',
        'target_verified_models',
        'latest_evidence_source',
        'evidence_policy',
        'next_actions',
        'dashboard_selector',
      ]),
    )
    expect(handoff.status_lanes).toEqual(
      expect.arrayContaining([
        'no_model_verified',
        'single_model_pending_usage',
        'second_model_billing_pending',
        'multi_model_verified',
      ]),
    )
  })

  it('prioritizes billing when multi-model readiness has no wallet balance', () => {
    const readiness = buildMultiModelReadinessContract({
      hasActiveKey: false,
      hasPositiveBalance: false,
      recommendedModels: selectRecommendedModels(['openai', 'groq']),
    })

    expect(readiness.next_actions[0]).toMatchObject({
      href: '/billing',
      key: 'review_billing_ledger',
    })
    expect(readiness.next_actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          href: '/dashboard#api-key-create',
          key: 'create_api_key',
        }),
      ]),
    )
  })

  it('returns a first-success smoke operator packet for the personal user path', () => {
    const smoke = buildFirstSuccessSmoke('openai/gpt-4.1-mini')
    const packet = buildFirstSuccessOperatorPacket({
      blockedCodes: [],
      playgroundHref: smoke.playground_href,
      requestBody: smoke.request_body,
      routeEndpoint: smoke.route_endpoint,
    })

    expect(packet).toMatchObject({
      result_object: 'chat.completion',
      steps: expect.arrayContaining([
        expect.objectContaining({
          href: '/v1/models',
          key: 'models_probe',
          method: 'GET',
        }),
        expect.objectContaining({
          href: '/v1/chat/completions',
          key: 'chat_completion',
          method: 'POST',
        }),
      ]),
    })
    expect(packet.curl_command).toContain('/v1/chat/completions')
    expect(packet.acceptance_checks).toContain(
      'POST /v1/chat/completions with the request_body returns object=chat.completion.',
    )
    expect(packet.evidence_hrefs).toEqual(
      expect.arrayContaining([
        '/api/onboarding/readiness',
        '/v1/models',
        '/v1/chat/completions',
        '/activity?generation={generation_id}',
        '/billing?generation={generation_id}#ledger',
      ]),
    )
    expect(smoke.support_handoff_contract).toMatchObject({
      copy_object: 'playground_first_success_support_handoff',
      dashboard_hrefs: {
        api_keys: '/dashboard#api-keys',
        billing_ledger: '/billing?generation={generation_id}#ledger',
        usage_activity: '/activity?generation={generation_id}',
      },
      object: 'playground_first_success_support_handoff_contract',
      redaction: {
        api_key_included: false,
        prompt_included: false,
        required_header_policy: 'redacted_authorization_only',
      },
      ui_selector:
        '[data-playground-first-success-support-handoff="ready"]',
    })
    expect(smoke.support_handoff_contract.required_fields).toEqual(
      expect.arrayContaining([
        'evidence.generation_id',
        'evidence.source.scope_repair_retry',
        'request_body.model',
        'request_headers.authorization',
        'dashboard_hrefs.usage_activity',
        'redaction.api_key_included',
      ]),
    )
    expect(smoke.post_success_verification).toMatchObject({
      object: 'personal_onboarding_post_success_verification',
      support_copy_object: 'playground_first_success_support_handoff',
      ui_selector:
        '[data-personal-onboarding-post-success-verification="ready"]',
    })
    expect(smoke.post_success_verification.required_panels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          href: '/activity?generation={generation_id}',
          key: 'usage_activity',
        }),
        expect.objectContaining({
          href: '/billing?generation={generation_id}#ledger',
          key: 'credit_ledger',
        }),
        expect.objectContaining({
          href: '/dashboard#api-keys',
          key: 'api_key_status',
        }),
      ]),
    )
    expect(smoke.post_success_next_actions).toMatchObject({
      object: 'personal_onboarding_post_success_next_actions',
      primary_goal: 'continue_multi_model_usage_after_first_success',
      ui_selector: '[data-dashboard-playground-first-success-next-actions]',
    })
    expect(smoke.post_success_next_actions.actions).toMatchObject({
      continue_playground: {
        href_template: '/playground?model={model_id}',
        selector:
          '[data-dashboard-playground-first-success-continue-playground]',
      },
      copy_generation: {
        copies: 'generation_id',
        selector:
          '[data-dashboard-playground-first-success-copy-generation]',
      },
      copy_next_model_preflight: {
        copies: 'dashboard_playground_first_success_next_model_preflight',
        selector:
          '[data-dashboard-playground-first-success-copy-next-preflight]',
      },
      create_scoped_key: {
        href: '/dashboard#api-key-create',
        selector:
          '[data-dashboard-playground-first-success-create-next-key]',
      },
      try_next_model: {
        href_template: '/playground?model={model_id}',
        model_source: 'recommended_models[].id',
        selector: '[data-dashboard-playground-first-success-try-next-model]',
      },
    })
    expect(smoke.post_success_next_actions.required_dashboard_selectors).toEqual(
      expect.arrayContaining([
        '[data-dashboard-playground-first-success-next-actions]',
        '[data-dashboard-playground-first-success-copy-generation]',
        '[data-dashboard-playground-first-success-continue-playground]',
        '[data-dashboard-playground-first-success-try-next-model]',
        '[data-dashboard-playground-first-success-create-next-key]',
        '[data-dashboard-playground-first-success-copy-next-preflight]',
      ]),
    )
    expect(smoke.scope_repair_retry_verification).toMatchObject({
      expected_playground_return_href_template:
        '/playground?model={model_id}&scope_repair_status=saved',
      object: 'personal_onboarding_scope_repair_retry_verification',
      support_copy_object: 'playground_first_success_support_handoff',
      ui_selector:
        '[data-personal-onboarding-scope-repair-retry-verification="ready"]',
    })
    expect(smoke.scope_repair_retry_verification.required_playground_selectors).toEqual(
      expect.arrayContaining([
        '[data-playground-scope-repair-return="saved"]',
        '[data-playground-first-success-evidence="ready"]',
        '[data-playground-first-success-support-handoff="ready"]',
      ]),
    )
    expect(smoke.scope_repair_retry_verification.required_evidence_fields).toEqual(
      expect.arrayContaining([
        'evidence.source.scope_repair_retry',
        'evidence.source.scope_repair_status',
        'request_body.model',
      ]),
    )
    expect(smoke.second_model_success_verification).toMatchObject({
      expected_playground_handoff_href_template:
        '/playground?model={model_id}&handoff=second_model',
      object: 'personal_onboarding_second_model_success_verification',
      support_copy_object: 'playground_first_success_support_handoff',
      ui_selector:
        '[data-personal-onboarding-second-model-success-verification="ready"]',
    })
    expect(smoke.second_model_success_verification.required_dashboard_selectors).toEqual(
      expect.arrayContaining([
        '[data-dashboard-playground-second-model-success-record]',
        '[data-dashboard-playground-second-model-open-activity]',
        '[data-dashboard-playground-second-model-open-billing]',
      ]),
    )
    expect(smoke.second_model_success_verification.required_playground_selectors).toEqual(
      expect.arrayContaining([
        '[data-playground-dashboard-second-model="ready"]',
        '[data-playground-first-success-evidence="ready"]',
        '[data-playground-first-success-support-handoff="ready"]',
      ]),
    )
    expect(smoke.second_model_success_verification.required_evidence_fields).toEqual(
      expect.arrayContaining([
        'evidence.source.second_model_handoff',
        'evidence.generation_id',
        'dashboard_hrefs.usage_activity',
        'dashboard_hrefs.billing_ledger',
      ]),
    )
  })

  it('points api_key_missing onboarding action at the real create-key form', () => {
    const steps = buildReadinessSteps({
      hasActiveKey: false,
      hasConfiguredProvider: true,
      hasPositiveBalance: true,
      hasRecommendedModel: true,
    })
    const nextAction = selectNextBestAction(steps)

    expect(nextAction).toEqual({
      code: 'api_key_missing',
      href: '/dashboard#api-key-create',
      label: 'Create an API key',
      ui_action: {
        kind: 'focus_create_key_form',
        target_id: 'api-key-create',
      },
    })
    expect(steps).toContainEqual(
      expect.objectContaining({
        action_href: '/dashboard#api-key-create',
        blocker_code: 'api_key_missing',
        key: 'api_key',
        ready: false,
        ui_action: {
          kind: 'focus_create_key_form',
          target_id: 'api-key-create',
        },
      }),
    )
  })

  it('documents recommended model to scoped API key creation', () => {
    const contract = buildRecommendedModelKeyCreationContract()

    expect(contract).toMatchObject({
      confirmation_panel: {
        empty_allowed_models_behavior: 'all_models_allowed',
        fields: ['allowed_models', 'model_name', 'provider', 'next_step'],
        object: 'personal_onboarding_create_key_confirmation_panel',
        ui_selector: '[data-dashboard-api-key-create-confirmation]',
      },
      create_form_preflight: {
        checks: [
          'name_present',
          'model_scope_reviewed',
          'limits_reviewed',
          'expiration_reviewed',
          'workspace_selected',
        ],
        object: 'personal_onboarding_create_key_preflight',
        ui_selector: '[data-dashboard-api-key-create-preflight]',
      },
      create_key_href: '/dashboard#api-key-create',
      field_mapping: {
        allowed_models_field: 'allowed_models',
        model_source: 'recommended_models[].id',
        playground_model_target: 'router_model',
      },
      object: 'personal_onboarding_recommended_model_key_creation',
      post_create_handoff: {
        authentication: 'server_session',
        expected_button_selector:
          '[data-dashboard-api-key-first-chat-open-playground-with-key]',
        target_href_template: '/playground?model={model_id}',
      },
      ui_selector:
        '[data-personal-onboarding-recommended-model-key-creation="ready"]',
    })
    expect(contract.required_dashboard_selectors).toEqual(
      expect.arrayContaining([
        '[data-personal-onboarding-recommended-models]',
        '[data-personal-onboarding-recommended-model-create-key]',
        '[data-dashboard-api-key-create-fields]',
        '[data-dashboard-api-key-create-preflight]',
        '[data-dashboard-api-key-create-target-notice]',
        '[data-dashboard-api-key-first-chat-open-playground-with-key]',
      ]),
    )
  })
})
