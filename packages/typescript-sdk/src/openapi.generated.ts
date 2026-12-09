// This file is generated from src/lib/openapi-contract.server.ts.
// Run `pnpm sdk:typescript:generate` to update it.

export type OpenApiSchemas = {
  AnthropicCacheControlDirective: {
    ttl?: OpenApiSchemas["AnthropicCacheControlTtl"];
    type: "ephemeral";
  };
  AnthropicCacheControlTtl: "5m" | "1h";
  AutoRouterPlugin: {
    allowed_models?: string[];
    enabled?: boolean;
    id: "auto-router";
  };
  BigNumberUnion: string;
  ChatAssistantImages: { image_url: { url: string } }[];
  ChatAssistantMessage: {
    audio?: OpenApiSchemas["ChatAudioOutput"];
    content?: unknown;
    images?: OpenApiSchemas["ChatAssistantImages"];
    name?: string;
    reasoning?: string | null;
    reasoning_details?: OpenApiSchemas["ChatReasoningDetails"];
    refusal?: string | null;
    role: "assistant";
    tool_calls?: OpenApiSchemas["ChatToolCall"][];
  };
  ChatAudioOutput: {
    data?: string;
    expires_at?: number;
    id?: string;
    transcript?: string;
  };
  ChatContentAudio: {
    input_audio: { data: string; format: string };
    type: "input_audio";
  };
  ChatContentCacheControl: OpenApiSchemas["AnthropicCacheControlDirective"] &
    Record<string, unknown>;
  ChatContentFile: {
    file: { file_data?: string; file_id?: string; filename?: string };
    type: "file";
  };
  ChatContentImage: {
    image_url: { detail?: "auto" | "low" | "high"; url: string };
    type: "image_url";
  };
  ChatContentItems:
    | OpenApiSchemas["ChatContentText"]
    | OpenApiSchemas["ChatContentImage"]
    | OpenApiSchemas["ChatContentAudio"]
    | OpenApiSchemas["Legacy_ChatContentVideo"]
    | OpenApiSchemas["ChatContentVideo"]
    | OpenApiSchemas["ChatContentFile"];
  ChatContentText: {
    cache_control?: OpenApiSchemas["ChatContentCacheControl"];
    text: string;
    type: "text";
  };
  ChatContentVideo: {
    type: "video_url";
    video_url: OpenApiSchemas["ChatContentVideoInput"];
  };
  ChatContentVideoInput: { url: string };
  ChatDebugOptions: { echo_upstream_body?: boolean };
  ChatDeveloperMessage: {
    content: string | OpenApiSchemas["ChatContentText"][];
    name?: string;
    role: "developer";
  };
  ChatFormatGrammarConfig: { grammar: string; type: "grammar" };
  ChatFormatJsonSchemaConfig: {
    json_schema: OpenApiSchemas["ChatJsonSchemaConfig"];
    type: "json_schema";
  };
  ChatFormatPythonConfig: { type: "python" };
  ChatFormatTextConfig: { type: "text" };
  ChatJsonSchemaConfig: {
    description?: string;
    name: string;
    schema?: Record<string, unknown>;
    strict?: boolean | null;
  };
  ChatMessages:
    | OpenApiSchemas["ChatSystemMessage"]
    | OpenApiSchemas["ChatUserMessage"]
    | OpenApiSchemas["ChatDeveloperMessage"]
    | OpenApiSchemas["ChatAssistantMessage"]
    | OpenApiSchemas["ChatToolMessage"];
  ChatModelNames: OpenApiSchemas["ModelName"][];
  ChatNamedToolChoice: { function: { name: string }; type: "function" };
  ChatReasoningDetails: OpenApiSchemas["ReasoningDetailUnion"][];
  ChatServerToolChoice: { type: string };
  ChatStreamOptions: { include_usage?: boolean } | null;
  ChatSystemMessage: {
    content: string | OpenApiSchemas["ChatContentText"][];
    name?: string;
    role: "system";
  };
  ChatToolCall: {
    function: { arguments: string; name: string };
    id: string;
    type: "function";
  };
  ChatToolChoice:
    | "none"
    | "auto"
    | "required"
    | OpenApiSchemas["ChatNamedToolChoice"]
    | OpenApiSchemas["ChatServerToolChoice"];
  ChatToolMessage: {
    content: string | OpenApiSchemas["ChatContentItems"][];
    role: "tool";
    tool_call_id: string;
  };
  ChatUserMessage: {
    content: string | OpenApiSchemas["ChatContentItems"][];
    name?: string;
    role: "user";
  };
  ContextCompressionEngine: "middle-out";
  ContextCompressionPlugin: {
    enabled?: boolean;
    engine?: OpenApiSchemas["ContextCompressionEngine"];
    id: "context-compression";
  };
  DeprecatedRoute: "fallback" | "sort" | null | null;
  FileParserPlugin: {
    enabled?: boolean;
    id: "file-parser";
    pdf?: OpenApiSchemas["PDFParserOptions"];
  };
  FormatJsonObjectConfig: { type: "json_object" };
  FusionPlugin: {
    analysis_models?: string[];
    enabled?: boolean;
    id: "fusion";
    max_tool_calls?: number;
    model?: string;
    preset?: "general-budget" | "general-fast" | "general-high";
  };
  ImageConfig: Record<string, string | number | unknown[]>;
  Legacy_ChatContentVideo: {
    type: "input_video";
    video_url: OpenApiSchemas["ChatContentVideoInput"];
  };
  ModelName: string;
  ModerationPlugin: { id: "moderation" };
  PDFParserEngine: "mistral-ocr" | "native" | "cloudflare-ai" | "pdf-text";
  PDFParserOptions: { engine?: OpenApiSchemas["PDFParserEngine"] };
  ParetoRouterPlugin: {
    enabled?: boolean;
    id: "pareto-router";
    min_coding_score?: number;
    price_source?: "prompt" | "weighted_avg";
  };
  PercentileLatencyCutoffs: {
    p50?: number | null;
    p75?: number | null;
    p90?: number | null;
    p99?: number | null;
  };
  PercentileThroughputCutoffs: {
    p50?: number | null;
    p75?: number | null;
    p90?: number | null;
    p99?: number | null;
  };
  PreferredMaxLatency: unknown;
  PreferredMinThroughput: unknown;
  PromptCacheOptions: { mode: "explicit"; ttl?: string | null } | null;
  ProviderName:
    | "AkashML"
    | "AI21"
    | "AionLabs"
    | "Alibaba"
    | "Ambient"
    | "Baidu"
    | "Amazon Bedrock"
    | "Amazon Nova"
    | "Anthropic"
    | "Arcee AI"
    | "AtlasCloud"
    | "Avian"
    | "Azure"
    | "BaseTen"
    | "BytePlus"
    | "Black Forest Labs"
    | "Cerebras"
    | "Chutes"
    | "Cirrascale"
    | "Clarifai"
    | "Cloudflare"
    | "Cohere"
    | "Crucible"
    | "Crusoe"
    | "Darkbloom"
    | "Decart"
    | "DeepInfra"
    | "DeepSeek"
    | "Deepgram"
    | "DekaLLM"
    | "DigitalOcean"
    | "Featherless"
    | "Fireworks"
    | "Friendli"
    | "GMICloud"
    | "Google"
    | "Google AI Studio"
    | "Groq"
    | "HeyGen"
    | "Inception"
    | "Inceptron"
    | "Inferact vLLM"
    | "InferenceNet"
    | "Ionstream"
    | "Infermatic"
    | "Io Net"
    | "Inflection"
    | "Liquid"
    | "Mara"
    | "Mancer 2"
    | "Meta"
    | "Minimax"
    | "ModelRun"
    | "Mistral"
    | "Modular"
    | "Moonshot AI"
    | "Morph"
    | "NCompass"
    | "Nebius"
    | "Nex AGI"
    | "NextBit"
    | "Novita"
    | "Nvidia"
    | "OpenAI"
    | "OpenInference"
    | "Parasail"
    | "Poolside"
    | "Perceptron"
    | "Perplexity"
    | "Phala"
    | "Quiver"
    | "Recraft"
    | "Reka"
    | "Relace"
    | "Sakana AI"
    | "SambaNova"
    | "Seed"
    | "SiliconFlow"
    | "Sourceful"
    | "StepFun"
    | "Stealth"
    | "StreamLake"
    | "Switchpoint"
    | "Tenstorrent"
    | "Together"
    | "Upstage"
    | "Venice"
    | "Wafer"
    | "WandB"
    | "Xiaomi"
    | "xAI"
    | "Z.AI"
    | "FakeProvider";
  ProviderPreferences: {
    allow_fallbacks?: boolean | null;
    data_collection?: "deny" | "allow" | null | null;
    enforce_distillable_text?: boolean | null;
    ignore?: (OpenApiSchemas["ProviderName"] | string)[] | null;
    max_price?: {
      audio?: OpenApiSchemas["BigNumberUnion"];
      completion?: OpenApiSchemas["BigNumberUnion"];
      image?: OpenApiSchemas["BigNumberUnion"];
      prompt?: OpenApiSchemas["BigNumberUnion"];
      request?: OpenApiSchemas["BigNumberUnion"];
    };
    only?: (OpenApiSchemas["ProviderName"] | string)[] | null;
    order?: (OpenApiSchemas["ProviderName"] | string)[] | null;
    preferred_max_latency?: OpenApiSchemas["PreferredMaxLatency"];
    preferred_min_throughput?: OpenApiSchemas["PreferredMinThroughput"];
    quantizations?: OpenApiSchemas["Quantization"][] | null;
    require_parameters?: boolean | null;
    sort?: unknown;
    zdr?: boolean | null;
  } | null;
  ProviderSort: "price" | "throughput" | "latency" | "exacto";
  ProviderSortConfig: {
    by?: "price" | "throughput" | "latency" | "exacto" | null | null;
    partition?: "model" | "none" | null | null;
  };
  Quantization:
    | "int4"
    | "int8"
    | "fp4"
    | "fp6"
    | "fp8"
    | "fp16"
    | "bf16"
    | "fp32"
    | "unknown";
  ReasoningDetailEncrypted: {
    data: string;
    format?: OpenApiSchemas["ReasoningFormat"];
    id?: string | null;
    index?: number;
    type: "reasoning.encrypted";
  };
  ReasoningDetailSummary: {
    format?: OpenApiSchemas["ReasoningFormat"];
    id?: string | null;
    index?: number;
    summary: string;
    type: "reasoning.summary";
  };
  ReasoningDetailText: {
    format?: OpenApiSchemas["ReasoningFormat"];
    id?: string | null;
    index?: number;
    signature?: string | null;
    text?: string | null;
    type: "reasoning.text";
  };
  ReasoningDetailUnion:
    | OpenApiSchemas["ReasoningDetailSummary"]
    | OpenApiSchemas["ReasoningDetailEncrypted"]
    | OpenApiSchemas["ReasoningDetailText"];
  ReasoningFormat:
    | "unknown"
    | "openai-responses-v1"
    | "azure-openai-responses-v1"
    | "anthropic-claude-v1"
    | "google-gemini-v1"
    | "xai-responses-v1"
    | null;
  ResponseHealingPlugin: { enabled?: boolean; id: "response-healing" };
  StopServerToolsWhen: OpenApiSchemas["StopServerToolsWhenCondition"][];
  StopServerToolsWhenCondition:
    | OpenApiSchemas["StopServerToolsWhenStepCountIs"]
    | OpenApiSchemas["StopServerToolsWhenHasToolCall"]
    | OpenApiSchemas["StopServerToolsWhenMaxTokensUsed"]
    | OpenApiSchemas["StopServerToolsWhenMaxCost"]
    | OpenApiSchemas["StopServerToolsWhenFinishReasonIs"];
  StopServerToolsWhenFinishReasonIs: {
    reason: string;
    type: "finish_reason_is";
  };
  StopServerToolsWhenHasToolCall: { tool_name: string; type: "has_tool_call" };
  StopServerToolsWhenMaxCost: { max_cost_in_dollars: number; type: "max_cost" };
  StopServerToolsWhenMaxTokensUsed: {
    max_tokens: number;
    type: "max_tokens_used";
  };
  StopServerToolsWhenStepCountIs: { step_count: number; type: "step_count_is" };
  TraceConfig: {
    generation_name?: string;
    parent_span_id?: string;
    span_name?: string;
    trace_id?: string;
    trace_name?: string;
    [key: string]: unknown | unknown;
  };
  WebFetchPlugin: {
    allowed_domains?: string[];
    blocked_domains?: string[];
    id: "web-fetch";
    max_content_tokens?: number;
    max_uses?: number;
  };
  WebSearchEngine: "native" | "exa" | "firecrawl" | "parallel" | "perplexity";
  WebSearchPlugin: {
    enabled?: boolean;
    engine?: OpenApiSchemas["WebSearchEngine"];
    exclude_domains?: string[];
    id: "web";
    include_domains?: string[];
    max_results?: number;
    max_uses?: number;
    search_prompt?: string;
    user_location?: OpenApiSchemas["WebSearchUserLocation"] & { type: unknown };
  };
  WebSearchUserLocation: {
    city?: string | null;
    country?: string | null;
    region?: string | null;
    timezone?: string | null;
    type?: "approximate";
  } | null;
};

export type OpenApiOperations = {
  countModelsOpenAiAlias: {
    method: "GET";
    path: "/v1/models/count";
    pathParameters: Record<string, never>;
    queryParameters: {
      category?: string;
      input_modalities?: string;
      max_input_price?: number;
      max_output_price?: number;
      min_context?: number;
      output_modalities?: string;
      provider?: string;
      q?: string;
      search?: string;
      supported_parameters?: string;
    };
    requestBody: never;
    response: { data: { count: number }; [key: string]: unknown };
  };
  createChatCompletionOpenAiAlias: {
    method: "POST";
    path: "/v1/chat/completions";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: {
      best_of?: 1;
      cache_control?: OpenApiSchemas["AnthropicCacheControlDirective"];
      debug?: OpenApiSchemas["ChatDebugOptions"];
      frequency_penalty?: number | null;
      image_config?: OpenApiSchemas["ImageConfig"];
      logit_bias?: Record<string, number> | null;
      logprobs?: boolean | null;
      max_completion_tokens?: number | null;
      max_tokens?: number | null;
      messages: OpenApiSchemas["ChatMessages"][];
      metadata?: Record<string, string>;
      min_p?: number | null;
      modalities?: ("text" | "image" | "audio")[];
      model?: OpenApiSchemas["ModelName"];
      models?: OpenApiSchemas["ChatModelNames"];
      n?: 1;
      parallel_tool_calls?: boolean | null;
      plugins?: (
        | OpenApiSchemas["AutoRouterPlugin"]
        | OpenApiSchemas["ModerationPlugin"]
        | OpenApiSchemas["WebSearchPlugin"]
        | OpenApiSchemas["WebFetchPlugin"]
        | OpenApiSchemas["FileParserPlugin"]
        | OpenApiSchemas["ResponseHealingPlugin"]
        | OpenApiSchemas["ContextCompressionPlugin"]
        | OpenApiSchemas["ParetoRouterPlugin"]
        | OpenApiSchemas["FusionPlugin"]
      )[];
      presence_penalty?: number | null;
      provider?: OpenApiSchemas["ProviderPreferences"];
      reasoning?: {
        effort?:
          | "xhigh"
          | "high"
          | "max"
          | "medium"
          | "low"
          | "minimal"
          | "none"
          | null
          | null;
        summary?: "auto" | "concise" | "detailed" | null | null;
        [key: string]: unknown;
      };
      reasoning_effort?:
        | "xhigh"
        | "high"
        | "max"
        | "medium"
        | "low"
        | "minimal"
        | "none"
        | null
        | null;
      repetition_penalty?: number | null;
      response_format?:
        | OpenApiSchemas["ChatFormatTextConfig"]
        | OpenApiSchemas["FormatJsonObjectConfig"]
        | OpenApiSchemas["ChatFormatJsonSchemaConfig"]
        | OpenApiSchemas["ChatFormatGrammarConfig"]
        | OpenApiSchemas["ChatFormatPythonConfig"];
      route?: OpenApiSchemas["DeprecatedRoute"];
      seed?: number | null;
      service_tier?: "auto" | "default" | "flex" | "priority" | "scale" | null;
      session_id?: string;
      stop?: unknown;
      stop_server_tools_when?: OpenApiSchemas["StopServerToolsWhen"];
      stream?: boolean;
      stream_options?: OpenApiSchemas["ChatStreamOptions"];
      temperature?: number | null;
      tool_choice?: OpenApiSchemas["ChatToolChoice"];
      tools?: (
        | {
            cache_control?: Record<string, unknown>;
            function: {
              description?: string;
              name: string;
              parameters?: Record<string, unknown>;
              strict?: boolean | null;
            };
            type: "function";
          }
        | {
            parameters?: Record<string, unknown>;
            type:
              | "openrouter:datetime"
              | "openrouter:experimental__search_models"
              | "openrouter:image_generation"
              | "openrouter:web_fetch"
              | "openrouter:web_search"
              | "web_search"
              | "web_search_2025_08_26"
              | "web_search_preview"
              | "web_search_preview_2025_03_11";
          }
      )[];
      top_a?: number | null;
      top_k?: number | null;
      top_logprobs?: number | null;
      top_p?: number | null;
      trace?: OpenApiSchemas["TraceConfig"];
      user?: string;
      [key: string]: unknown;
    };
    response: {
      choices: {
        finish_reason: string | null;
        index: number;
        message: {
          content: string | null;
          role: "assistant";
          [key: string]: unknown;
        };
        [key: string]: unknown;
      }[];
      created: number;
      id: string;
      model: string;
      object: string;
      openrouter_metadata?: {
        attempt: number;
        attempts: {
          model: string;
          provider: string;
          reason:
            | "selected"
            | "rate_limited"
            | "upstream_error"
            | "terminal_error";
          status: number;
          [key: string]: unknown;
        }[];
        byok_credential_id?: string | null;
        endpoints: {
          available: {
            latency_ms?: number | null;
            model: string;
            provider: string;
            route_index: number;
            selected: boolean;
            throughput_tokens_per_second?: number | null;
            uptime_last_30m?: number | null;
            [key: string]: unknown;
          }[];
          total: number;
          [key: string]: unknown;
        };
        filtered_routes: {
          model: string;
          provider: string;
          reasons: string[];
          [key: string]: unknown;
        }[];
        generation_id: string;
        is_byok: boolean;
        region?: null;
        requested: string;
        routing_policy: {
          allow_fallbacks: boolean | null;
          data_collection: string | null;
          ignore: string[];
          max_price: Record<string, string | number> | null;
          only: string[];
          order: string[];
          quantizations: string[];
          require_parameters: boolean;
          sort: string | null;
          zdr: boolean;
          [key: string]: unknown;
        };
        strategy: "auto" | "direct" | "fallback";
        summary: string;
        transforms?: string[];
        [key: string]: unknown;
      } | null;
      service_tier?: string | null;
      system_fingerprint: string | null;
      usage?: {
        completion_tokens: number;
        completion_tokens_details?: {
          accepted_prediction_tokens?: number;
          audio_tokens?: number;
          reasoning_tokens?: number;
          rejected_prediction_tokens?: number;
          [key: string]: unknown;
        } | null;
        cost?: number;
        cost_details?: {
          gateway_cost?: number;
          gateway_cost_micro_usd?: number;
          upstream_inference_completions_cost: number;
          upstream_inference_cost?: number | null;
          upstream_inference_prompt_cost: number;
          [key: string]: unknown;
        } | null;
        cost_micro_usd?: number | null;
        is_byok?: boolean;
        prompt_tokens: number;
        prompt_tokens_details?: {
          audio_tokens?: number;
          cache_write_tokens?: number;
          cached_tokens?: number;
          video_tokens?: number;
          [key: string]: unknown;
        } | null;
        server_tool_use_details?: Record<string, unknown> | null;
        total_tokens: number;
      };
      [key: string]: unknown;
    };
  };
  createEmbeddingsOpenAiAlias: {
    method: "POST";
    path: "/v1/embeddings";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: {
      dimensions?: number;
      encoding_format?: "float" | "base64";
      input: string | string[];
      input_type?: string;
      model: string;
      provider?: OpenApiSchemas["ProviderPreferences"];
      user?: string;
      [key: string]: unknown;
    };
    response: {
      data: {
        embedding: number[] | string;
        index?: number;
        object: string;
        [key: string]: unknown;
      }[];
      id?: string;
      model: string;
      object: string;
      usage?: {
        cost?: number;
        cost_details?: {
          estimated_upstream_cost_micro_usd?: number | null;
          gateway_cost_micro_usd?: number;
          [key: string]: unknown;
        };
        cost_micro_usd?: number;
        prompt_tokens?: number;
        total_tokens?: number;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
  createManagedKeyOpenAiAlias: {
    method: "POST";
    path: "/v1/keys";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: {
      allowedModels?: string | string[];
      canManageKeys?: boolean;
      creator_user_id?: string | null;
      expires_at?: string | null;
      include_byok_in_limit?: boolean;
      include_byok_usage_in_limits?: boolean;
      limit?: number;
      limit_reset?: "daily" | "weekly" | "monthly";
      monthlyBudgetUsd?: number;
      name: string;
      requestsPerMinute?: number;
      tokensPerMinute?: number;
      workspace_id?: string;
    };
    response: {
      data: {
        byok_usage: number | null;
        byok_usage_daily: number | null;
        byok_usage_monthly: number | null;
        byok_usage_weekly: number | null;
        created_at: string | null;
        creator_user_id: string | null;
        disabled: boolean;
        expires_at?: string | null;
        hash: string;
        include_byok_in_limit: boolean;
        io_logging_id?: number | null;
        label: string;
        limit: number | null;
        limit_exhausted?: boolean;
        limit_micro_usd?: number | null;
        limit_remaining: number | null;
        limit_remaining_micro_usd?: number | null;
        limit_reset: "daily" | "weekly" | "monthly" | null;
        name: string;
        status: "active" | "disabled" | "expired";
        updated_at: string | null;
        usage: number | null;
        usage_daily: number | null;
        usage_monthly: number | null;
        usage_weekly: number | null;
        workspace_id: string | null;
        [key: string]: unknown;
      };
      key: string;
      [key: string]: unknown;
    };
  };
  createResponsesOpenAiAlias: {
    method: "POST";
    path: "/v1/responses";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: {
      background?: false | null;
      cache_control?: Record<string, unknown>;
      conversation?: null;
      debug?: OpenApiSchemas["ChatDebugOptions"];
      frequency_penalty?: number;
      image_config?: Record<string, string | number | unknown[]>;
      include?: string[];
      input?:
        | string
        | (
            | {
                content:
                  | string
                  | (
                      | { text: string; type: "input_text" | "output_text" }
                      | {
                          detail?: "auto" | "low" | "high";
                          image_url: string;
                          type: "input_image";
                        }
                    )[];
                role: "user" | "assistant" | "system" | "developer";
                type?: "message";
              }
            | {
                arguments: string;
                call_id: string;
                name: string;
                status?: "in_progress" | "completed" | "incomplete";
                type: "function_call";
              }
            | {
                call_id: string;
                output: string | { text: string; type: "input_text" }[];
                status?: "in_progress" | "completed" | "incomplete";
                type: "function_call_output";
              }
          )[]
        | Record<string, unknown>;
      instructions?: string | null;
      max_output_tokens?: number;
      max_tool_calls?: number;
      metadata?: Record<string, unknown>;
      modalities?: ("text" | "image" | "audio")[];
      model?: string;
      models?: string[];
      parallel_tool_calls?: boolean;
      plugins?: (
        | OpenApiSchemas["AutoRouterPlugin"]
        | OpenApiSchemas["ModerationPlugin"]
        | OpenApiSchemas["WebSearchPlugin"]
        | OpenApiSchemas["WebFetchPlugin"]
        | OpenApiSchemas["FileParserPlugin"]
        | OpenApiSchemas["ResponseHealingPlugin"]
        | OpenApiSchemas["ContextCompressionPlugin"]
        | OpenApiSchemas["ParetoRouterPlugin"]
        | OpenApiSchemas["FusionPlugin"]
      )[];
      presence_penalty?: number;
      previous_response_id?: null;
      prompt?: null;
      prompt_cache_key?: string;
      prompt_cache_options?: OpenApiSchemas["PromptCacheOptions"];
      provider?: OpenApiSchemas["ProviderPreferences"];
      reasoning?: Record<string, unknown>;
      route?: "fallback" | "sort" | null | null;
      safety_identifier?: string;
      service_tier?: string;
      session_id?: string;
      stop_server_tools_when?: OpenApiSchemas["StopServerToolsWhenCondition"][];
      store?: false;
      stream?: boolean;
      temperature?: number;
      text?: Record<string, unknown>;
      tool_choice?:
        | "none"
        | "auto"
        | "required"
        | { name: string; type: "function" };
      tools?: {
        description?: string;
        name: string;
        parameters?: Record<string, unknown>;
        strict?: boolean;
        type: "function";
      }[];
      top_k?: number;
      top_logprobs?: number;
      top_p?: number;
      trace?: {
        generation_name?: string;
        parent_span_id?: string;
        span_name?: string;
        trace_id?: string;
        trace_name?: string;
        [key: string]: unknown | unknown;
      };
      truncation?: string | null;
      user?: string;
      [key: string]: unknown;
    };
    response: {
      created_at: number;
      gateway_accounting_status?: "pending_reconciliation";
      gateway_generation_id?: string;
      id: string;
      model: string | null;
      object: string;
      output: (
        | {
            content: Record<string, unknown>[];
            id?: string;
            role: "assistant";
            status: "completed" | "incomplete";
            type: "message";
            [key: string]: unknown;
          }
        | {
            arguments: string;
            call_id: string;
            id?: string;
            name: string;
            status: "completed" | "incomplete";
            type: "function_call";
            [key: string]: unknown;
          }
      )[];
      output_text: string;
      status: string;
      upstream_model?: string;
      usage?: {
        cost?: number;
        cost_details?: Record<string, unknown>;
        cost_micro_usd?: number;
        input_tokens?: number;
        output_tokens?: number;
        total_tokens?: number;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
  createTextCompletionOpenAiAlias: {
    method: "POST";
    path: "/v1/completions";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: {
      max_tokens?: number;
      model: string;
      prompt: string | string[];
      stream?: boolean;
      [key: string]: unknown;
    };
    response: {
      choices: {
        finish_reason: string | null;
        index: number;
        logprobs: Record<string, unknown> | null;
        text: string;
        [key: string]: unknown;
      }[];
      created: number;
      id: string;
      model: string;
      object: "text_completion";
      usage?: {
        completion_tokens: number;
        completion_tokens_details?: {
          accepted_prediction_tokens?: number;
          audio_tokens?: number;
          reasoning_tokens?: number;
          rejected_prediction_tokens?: number;
          [key: string]: unknown;
        } | null;
        cost?: number;
        cost_details?: {
          gateway_cost?: number;
          gateway_cost_micro_usd?: number;
          upstream_inference_completions_cost: number;
          upstream_inference_cost?: number | null;
          upstream_inference_prompt_cost: number;
          [key: string]: unknown;
        } | null;
        cost_micro_usd?: number | null;
        is_byok?: boolean;
        prompt_tokens: number;
        prompt_tokens_details?: {
          audio_tokens?: number;
          cache_write_tokens?: number;
          cached_tokens?: number;
          video_tokens?: number;
          [key: string]: unknown;
        } | null;
        server_tool_use_details?: Record<string, unknown> | null;
        total_tokens: number;
      };
      [key: string]: unknown;
    };
  };
  getCreditsOpenAiAlias: {
    method: "GET";
    path: "/v1/credits";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: never;
    response: {
      data: {
        auto_top_up_amount?: number;
        auto_top_up_amount_micro_usd?: number;
        auto_top_up_enabled?: boolean;
        balance?: number;
        balance_micro_usd?: number;
        currency?: "USD";
        is_low_balance?: boolean;
        low_balance_alert?: number;
        low_balance_alert_micro_usd?: number;
        top_up_required_to_threshold?: number;
        top_up_required_to_threshold_micro_usd?: number;
        total_credits: number;
        total_credits_micro_usd?: number;
        total_usage: number;
        total_usage_micro_usd?: number;
      };
      [key: string]: unknown;
    };
  };
  getCurrentKeyOpenAiAlias: {
    method: "GET";
    path: "/v1/key";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: never;
    response: {
      byok_usage: number | null;
      byok_usage_daily: number | null;
      byok_usage_monthly: number | null;
      byok_usage_weekly: number | null;
      data: {
        byok_usage: number | null;
        byok_usage_daily: number | null;
        byok_usage_monthly: number | null;
        byok_usage_weekly: number | null;
        creator_user_id: string | null;
        disabled: boolean;
        expires_at?: string | null;
        include_byok_in_limit: boolean;
        is_free_tier: boolean;
        is_management_key: boolean;
        is_provisioning_key: boolean;
        label: string;
        limit: number | null;
        limit_exhausted?: boolean;
        limit_micro_usd?: number | null;
        limit_remaining: number | null;
        limit_remaining_micro_usd?: number | null;
        limit_reset: "daily" | "weekly" | "monthly" | null;
        rate_limit: {
          interval?: string;
          note?: string;
          requests?: number;
          [key: string]: unknown;
        };
        usage: number | null;
        usage_daily: number | null;
        usage_monthly: number | null;
        usage_weekly: number | null;
        [key: string]: unknown;
      };
      disabled: boolean;
      expires_at: string | null;
      include_byok_in_limit: boolean;
      is_free_tier?: boolean;
      is_management_key?: boolean;
      is_provisioning_key?: boolean;
      limit: number | null;
      limit_exhausted?: boolean;
      limit_micro_usd?: number | null;
      limit_remaining: number | null;
      limit_remaining_micro_usd?: number | null;
      limit_reset: "daily" | "weekly" | "monthly" | null;
      [key: string]: unknown;
    };
  };
  getGenerationOpenAiAlias: {
    method: "GET";
    path: "/v1/generation";
    pathParameters: Record<string, never>;
    queryParameters: { id: string };
    requestBody: never;
    response: {
      data: {
        api_key_id?: string | null;
        api_type:
          | "completions"
          | "embeddings"
          | "rerank"
          | "tts"
          | "stt"
          | "video"
          | null;
        app_id: number | null;
        cache_discount: number | null;
        cancelled: boolean | null;
        created_at: string;
        data_region: string | null;
        external_user: string | null;
        finish_reason: string | null;
        generation_time: number | null;
        http_referer: string | null;
        id: string;
        is_byok: boolean;
        latency: number | null;
        model: string;
        moderation_latency: number | null;
        native_finish_reason: string | null;
        native_tokens_cached: number | null;
        native_tokens_completion: number | null;
        native_tokens_completion_images: number | null;
        native_tokens_prompt: number | null;
        native_tokens_reasoning: number | null;
        num_fetches: number | null;
        num_input_audio_prompt: number | null;
        num_media_completion: number | null;
        num_media_prompt: number | null;
        num_search_results: number | null;
        origin: string | null;
        preset_id: string | null;
        provider_name: string | null;
        provider_request_id?: string | null;
        provider_responses: Record<string, unknown>[] | null;
        request_id?: string | null;
        response_cache_source_id?: string | null;
        router: string | null;
        service_tier: string | null;
        session_id?: string | null;
        stream_accounting_state?:
          | "pending"
          | "finalized"
          | "quarantined"
          | null;
        streamed: boolean | null;
        tokens_completion: number | null;
        tokens_prompt: number | null;
        total_cost: number | null;
        total_cost_micro_usd?: number | null;
        upstream_id: string | null;
        upstream_inference_cost: number | null;
        usage: number | null;
        user_agent: string | null;
        web_search_engine: string | null;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
  getManagedKeyOpenAiAlias: {
    method: "GET";
    path: "/v1/keys/{id}";
    pathParameters: { id: string };
    queryParameters: Record<string, never>;
    requestBody: never;
    response: {
      data: {
        byok_usage: number | null;
        byok_usage_daily: number | null;
        byok_usage_monthly: number | null;
        byok_usage_weekly: number | null;
        created_at: string | null;
        creator_user_id: string | null;
        disabled: boolean;
        expires_at?: string | null;
        hash: string;
        include_byok_in_limit: boolean;
        io_logging_id?: number | null;
        label: string;
        limit: number | null;
        limit_exhausted?: boolean;
        limit_micro_usd?: number | null;
        limit_remaining: number | null;
        limit_remaining_micro_usd?: number | null;
        limit_reset: "daily" | "weekly" | "monthly" | null;
        name: string;
        status: "active" | "disabled" | "expired";
        updated_at: string | null;
        usage: number | null;
        usage_daily: number | null;
        usage_monthly: number | null;
        usage_weekly: number | null;
        workspace_id: string | null;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
  getResponseCacheAnalyticsOpenAiAlias: {
    method: "GET";
    path: "/v1/cache/analytics";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: never;
    response: {
      active_entries: number;
      cache_hit_rate_30d: number;
      cache_hits_30d: number;
      cache_write_tokens_30d: number;
      cached_tokens_30d: number;
      object: "response_cache.analytics";
      requests_30d?: number;
      savings_30d?: number;
      savings_micro_usd_30d: number;
      stored_entries?: number;
      total_stored_hits?: number;
      [key: string]: unknown;
    };
  };
  listKeyActivityOpenAiAlias: {
    method: "GET";
    path: "/v1/activity";
    pathParameters: Record<string, never>;
    queryParameters: {
      api_key_hash?: string;
      date?: string;
      endpoint?: string;
      limit?: string;
      page?: string;
      user_id?: string;
    };
    requestBody: never;
    response: {
      data: {
        byok_usage_inference: number | null;
        completion_tokens: number;
        date: string;
        endpoint_id: string;
        model: string;
        model_permaslug: string;
        prompt_tokens: number;
        provider_name: string;
        reasoning_tokens: number;
        requests: number;
        unknown_byok_cost_requests?: number;
        unknown_cost_requests?: number;
        usage: number | null;
        [key: string]: unknown;
      }[];
      [key: string]: unknown;
    };
  };
  listManagedKeysOpenAiAlias: {
    method: "GET";
    path: "/v1/keys";
    pathParameters: Record<string, never>;
    queryParameters: {
      include_disabled?: boolean;
      limit?: number;
      offset?: number;
      status?: "active" | "disabled" | "expired" | "all";
      workspace_id?: string;
    };
    requestBody: never;
    response: {
      data: {
        byok_usage: number | null;
        byok_usage_daily: number | null;
        byok_usage_monthly: number | null;
        byok_usage_weekly: number | null;
        created_at: string | null;
        creator_user_id: string | null;
        disabled: boolean;
        expires_at?: string | null;
        hash: string;
        include_byok_in_limit: boolean;
        io_logging_id?: number | null;
        label: string;
        limit: number | null;
        limit_exhausted?: boolean;
        limit_micro_usd?: number | null;
        limit_remaining: number | null;
        limit_remaining_micro_usd?: number | null;
        limit_reset: "daily" | "weekly" | "monthly" | null;
        name: string;
        status: "active" | "disabled" | "expired";
        updated_at: string | null;
        usage: number | null;
        usage_daily: number | null;
        usage_monthly: number | null;
        usage_weekly: number | null;
        workspace_id: string | null;
        [key: string]: unknown;
      }[];
      has_more: boolean;
      limit: number;
      object: "list";
      offset: number;
      status_filter: "active" | "disabled" | "expired" | "all" | "non_disabled";
      total: number;
      [key: string]: unknown;
    };
  };
  listModelEndpointsOpenAiAlias: {
    method: "GET";
    path: "/v1/models/{author}/{slug}/endpoints";
    pathParameters: { author: string; slug: string };
    queryParameters: {
      byok?: boolean;
      data_policy?: "standard" | "configurable" | "zero-data-retention";
      provider?: string;
      shared_credits?: boolean;
      status?: "available" | "unavailable" | 0 | -1;
      zdr?: boolean;
    };
    requestBody: never;
    response: {
      data: {
        architecture: {
          input_modalities: unknown;
          instruct_type: unknown;
          modality: unknown;
          output_modalities: unknown;
          tokenizer: unknown;
          [key: string]: unknown;
        };
        created: number;
        description: string;
        endpoints: {
          byok?: boolean;
          context_length: number;
          data_policy?: "standard" | "configurable" | "zero-data-retention";
          id?: string;
          latency_last_30m: {
            p50: number | null;
            p75: number | null;
            p90: number | null;
            p99: number | null;
          } | null;
          max_completion_tokens: number | null;
          max_prompt_tokens: number | null;
          modalities?: {
            input?: string[];
            output?: string[];
            [key: string]: unknown;
          };
          model_id: string;
          model_name: string;
          name: string;
          pricing: {
            audio?: string | number;
            audio_output?: string | number;
            completion: string | number;
            discount?: number;
            image?: string | number;
            image_output?: string | number;
            image_token?: string | number;
            input_audio_cache?: string | number;
            input_cache_read?: string | number;
            input_cache_write?: string | number;
            input_per_million_usd?: number;
            internal_reasoning?: string | number;
            long_context?: {
              input_per_million_usd: number;
              output_per_million_usd: number;
              prompt_token_threshold: number;
            } | null;
            output_per_million_usd?: number;
            prompt: string | number;
            request?: string | number;
            web_search?: string | number;
            [key: string]: unknown;
          };
          provider_id?: string;
          provider_name: string;
          quantization: string | null;
          regions?: string[];
          sample_count?: number;
          shared_credits?: boolean;
          status?: 0 | -1 | -2 | -3 | -5 | -10;
          supported_parameters: string[];
          supports_implicit_caching: boolean;
          tag: string;
          telemetry_status?: "observed" | "sample_insufficient";
          throughput_last_30m: {
            p50: number | null;
            p75: number | null;
            p90: number | null;
            p99: number | null;
          } | null;
          upstream_model?: string;
          uptime_last_1d: number | null;
          uptime_last_30m: number | null;
          uptime_last_5m: number | null;
          zero_data_retention?: boolean;
          [key: string]: unknown;
        }[];
        id: string;
        name: string;
        summary?: {
          available_endpoints?: number;
          best_latency_p50?: number | null;
          byok_endpoints?: number;
          data_policies?: string[];
          lowest_input_price_per_million_usd?: number | null;
          lowest_output_price_per_million_usd?: number | null;
          observed_available_endpoints?: number;
          observed_unavailable_endpoints?: number;
          providers?: string[];
          sample_insufficient_endpoints?: number;
          shared_credit_endpoints?: number;
          total_endpoints?: number;
          unavailable_endpoints?: number;
          zdr_endpoints?: number;
          [key: string]: unknown;
        };
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
  listModelsOpenAiAlias: {
    method: "GET";
    path: "/v1/models";
    pathParameters: Record<string, never>;
    queryParameters: {
      category?: string;
      input_modalities?: string;
      max_input_price?: number;
      max_output_price?: number;
      min_context?: number;
      output_modalities?: string;
      provider?: string;
      q?: string;
      search?: string;
      supported_parameters?: string;
      use_rss?: string;
      use_rss_chat_links?: string;
    };
    requestBody: never;
    response: {
      data: {
        architecture: {
          input_modalities: unknown;
          modality: unknown;
          output_modalities: unknown;
          [key: string]: unknown;
        };
        canonical_slug: string;
        context_length: number | null;
        created: number;
        default_parameters: {
          frequency_penalty?: number | null;
          presence_penalty?: number | null;
          repetition_penalty?: number | null;
          temperature?: number | null;
          top_k?: number | null;
          top_p?: number | null;
        } | null;
        description?: string;
        expiration_date?: string | null;
        hugging_face_id?: string | null;
        id: string;
        knowledge_cutoff?: string | null;
        links: Record<string, unknown>;
        name: string;
        per_request_limits: {
          completion_tokens: number;
          prompt_tokens: number;
          [key: string]: unknown;
        } | null;
        pricing: {
          audio?: string | number;
          audio_output?: string | number;
          completion: string | number;
          discount?: number;
          image?: string | number;
          image_output?: string | number;
          image_token?: string | number;
          input_audio_cache?: string | number;
          input_cache_read?: string | number;
          input_cache_write?: string | number;
          input_per_million_usd?: number;
          internal_reasoning?: string | number;
          long_context?: {
            input_per_million_usd: number;
            output_per_million_usd: number;
            prompt_token_threshold: number;
          } | null;
          output_per_million_usd?: number;
          prompt: string | number;
          request?: string | number;
          web_search?: string | number;
          [key: string]: unknown;
        };
        supported_parameters: string[];
        supported_voices: string[] | null;
        top_provider: {
          context_length?: number | null;
          is_moderated: boolean;
          max_completion_tokens?: number | null;
          [key: string]: unknown;
        };
        [key: string]: unknown;
      }[];
      object: "list";
      [key: string]: unknown;
    };
  };
  listProvidersOpenAiAlias: {
    method: "GET";
    path: "/v1/providers";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: never;
    response: {
      data: {
        datacenters?: string[];
        headquarters?: string;
        name: string;
        privacy_policy_url: string | null;
        slug: string;
        status_page_url?: string | null;
        terms_of_service_url?: string | null;
        [key: string]: unknown;
      }[];
      [key: string]: unknown;
    };
  };
  listZdrEndpointsOpenAiAlias: {
    method: "GET";
    path: "/v1/endpoints/zdr";
    pathParameters: Record<string, never>;
    queryParameters: Record<string, never>;
    requestBody: never;
    response: {
      data: {
        byok?: boolean;
        context_length: number;
        data_policy?: "standard" | "configurable" | "zero-data-retention";
        id?: string;
        latency_last_30m: {
          p50: number | null;
          p75: number | null;
          p90: number | null;
          p99: number | null;
        } | null;
        max_completion_tokens: number | null;
        max_prompt_tokens: number | null;
        model_id: string;
        model_name: string;
        name: string;
        pricing: {
          audio?: string | number;
          audio_output?: string | number;
          completion: string | number;
          discount?: number;
          image?: string | number;
          image_output?: string | number;
          image_token?: string | number;
          input_audio_cache?: string | number;
          input_cache_read?: string | number;
          input_cache_write?: string | number;
          input_per_million_usd?: number;
          internal_reasoning?: string | number;
          long_context?: {
            input_per_million_usd: number;
            output_per_million_usd: number;
            prompt_token_threshold: number;
          } | null;
          output_per_million_usd?: number;
          prompt: string | number;
          request?: string | number;
          web_search?: string | number;
          [key: string]: unknown;
        };
        provider_id?: string;
        provider_name: string;
        quantization:
          | "int4"
          | "int8"
          | "fp4"
          | "fp6"
          | "fp8"
          | "fp16"
          | "bf16"
          | "fp32"
          | "unknown"
          | null;
        regions?: string[];
        sample_count?: number;
        shared_credits?: boolean;
        status?: 0 | -1 | -2 | -3 | -5 | -10;
        supported_parameters: string[];
        supports_implicit_caching: boolean;
        tag: string;
        telemetry_status?: "observed" | "sample_insufficient";
        throughput_last_30m: {
          p50: number | null;
          p75: number | null;
          p90: number | null;
          p99: number | null;
        } | null;
        upstream_model?: string;
        uptime_last_1d: number | null;
        uptime_last_30m: number | null;
        uptime_last_5m: number | null;
        zero_data_retention?: boolean;
        [key: string]: unknown;
      }[];
      [key: string]: unknown;
    };
  };
  revokeManagedKeyOpenAiAlias: {
    method: "DELETE";
    path: "/v1/keys/{id}";
    pathParameters: { id: string };
    queryParameters: Record<string, never>;
    requestBody: never;
    response: { deleted: true; [key: string]: unknown };
  };
  updateManagedKeyByPathOpenAiAlias: {
    method: "PATCH";
    path: "/v1/keys/{id}";
    pathParameters: { id: string };
    queryParameters: Record<string, never>;
    requestBody: {
      allowedModels?: string[];
      canManageKeys?: boolean;
      disabled?: boolean;
      expiresAt?: string | null;
      expires_at?: string | null;
      includeByokUsageInLimits?: boolean;
      include_byok_in_limit?: boolean;
      limit?: number;
      limit_reset?: "daily" | "weekly" | "monthly";
      monthlyBudgetUsd?: number;
      name?: string;
      requestsPerMinute?: number;
      tokensPerMinute?: number;
      workspace_id?: string | null;
    };
    response: {
      data: {
        byok_usage: number | null;
        byok_usage_daily: number | null;
        byok_usage_monthly: number | null;
        byok_usage_weekly: number | null;
        created_at: string | null;
        creator_user_id: string | null;
        disabled: boolean;
        expires_at?: string | null;
        hash: string;
        include_byok_in_limit: boolean;
        io_logging_id?: number | null;
        label: string;
        limit: number | null;
        limit_exhausted?: boolean;
        limit_micro_usd?: number | null;
        limit_remaining: number | null;
        limit_remaining_micro_usd?: number | null;
        limit_reset: "daily" | "weekly" | "monthly" | null;
        name: string;
        status: "active" | "disabled" | "expired";
        updated_at: string | null;
        usage: number | null;
        usage_daily: number | null;
        usage_monthly: number | null;
        usage_weekly: number | null;
        workspace_id: string | null;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
};

export type OpenApiOperationId = keyof OpenApiOperations;
