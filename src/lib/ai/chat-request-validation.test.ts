import { describe, expect, it } from 'vitest'

import { validateChatCompletionRequest } from '#/lib/ai/chat-request-validation'

describe('chat completion request validation', () => {
  it('accepts OpenAI-compatible JSON object response format', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Return JSON', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        response_format: { type: 'json_object' },
      }).ok,
    ).toBe(true)
  })

  it('accepts OpenAI-compatible JSON Schema response format', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Return JSON', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        response_format: {
          json_schema: {
            name: 'answer',
            schema: {
              additionalProperties: false,
              properties: {
                value: { type: 'string' },
              },
              required: ['value'],
              type: 'object',
            },
            strict: true,
          },
          type: 'json_schema',
        },
      }).ok,
    ).toBe(true)
  })

  it('accepts OpenRouter JSON Schema response format with only a schema name', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Return JSON', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        response_format: {
          json_schema: {
            description: 'Small answer envelope',
            name: 'answer',
            strict: null,
          },
          type: 'json_schema',
        },
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed JSON Schema response format before provider routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Return JSON', role: 'user' }],
      response_format: {
        json_schema: {
          schema: { type: 'object' },
        },
        type: 'json_schema',
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_json_schema_name',
        param: 'response_format.json_schema.name',
      })
    }
  })

  it('requires response_format.type before provider routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Return JSON', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      response_format: {
        json_schema: {
          name: 'answer',
          schema: { type: 'object' },
        },
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_response_format',
        param: 'response_format.type',
      })
    }
  })

  it('rejects unsupported OpenRouter response grammar after validating its shape', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Answer yes or no', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      response_format: {
        grammar: 'root ::= "yes" | "no"',
        type: 'grammar',
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'response_format.type',
      })
    }
  })

  it('rejects malformed OpenRouter response grammar before capability checks', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Answer yes or no', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      response_format: {
        grammar: '',
        type: 'grammar',
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_response_format',
        param: 'response_format.grammar',
      })
    }
  })

  it('rejects unsupported OpenRouter-only controls before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search the web', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      plugins: [{ id: 'web' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'plugins.0.id',
      })
    }
  })

  it('rejects malformed OpenRouter plugin lists before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search this', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      plugins: 'web',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_plugins',
        param: 'plugins',
      })
    }
  })

  it('rejects unknown OpenRouter plugin ids before capability checks', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search this', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      plugins: [{ id: 'unknown-plugin' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'plugins.0.id',
      })
    }
  })

  it('rejects legacy transforms that are no longer in the OpenRouter ChatRequest contract', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Compress context', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      transforms: ['middle-out'],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'transforms',
      })
    }
  })

  it('accepts OpenRouter-compatible ordered model fallback arrays', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Try fallbacks', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        models: ['anthropic/claude-sonnet-4.5', 'gemini/gemini-2.5-flash'],
      }).ok,
    ).toBe(true)

    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Try no fallback', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        models: [],
      }).ok,
    ).toBe(true)
  })

  it('accepts models-only fallback requests', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Try fallbacks', role: 'user' }],
        models: ['openai/gpt-4.1-mini', 'openai/gpt-4o-mini'],
      }).ok,
    ).toBe(true)
  })

  it('rejects missing model selection before route lookup', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Pick a model', role: 'user' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_model',
        param: 'model',
      })
    }
  })

  it('rejects malformed model before route lookup', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Pick a model', role: 'user' }],
      model: 123,
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_model',
        param: 'model',
      })
    }
  })

  it('accepts OpenRouter-compatible text, multimodal, developer, assistant, and tool messages', () => {
    expect(
      validateChatCompletionRequest({
        messages: [
          { content: 'Be concise', role: 'system' },
          {
            content: [{ text: 'Use product-safe phrasing.', type: 'text' }],
            name: 'policy',
            role: 'developer',
          },
          {
            content: [
              { text: 'What is in this image?', type: 'text' },
              {
                image_url: { url: 'https://example.test/image.png' },
                type: 'image_url',
              },
              {
                file: {
                  file_data: 'https://example.test/spec.pdf',
                  filename: 'spec.pdf',
                },
                type: 'file',
              },
              {
                input_audio: { data: 'UklGRg==', format: 'wav' },
                type: 'input_audio',
              },
              {
                type: 'video_url',
                video_url: { url: 'https://example.test/demo.mp4' },
              },
            ],
            name: 'viewer',
            role: 'user',
          },
          {
            content: null,
            role: 'assistant',
            tool_calls: [{ function: { name: 'lookup' }, id: 'call_1', type: 'function' }],
          },
          {
            content: 'lookup result',
            role: 'tool',
            tool_call_id: 'call_1',
          },
        ],
        model: 'openai/gpt-4.1-mini',
      }).ok,
    ).toBe(true)
  })

  it('rejects missing messages before route selection', async () => {
    const result = validateChatCompletionRequest({
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_messages',
        param: 'messages',
      })
    }
  })

  it('rejects malformed message roles before route selection', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'hello', role: 'moderator' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_message_role',
        param: 'messages.0.role',
      })
    }
  })

  it('rejects malformed multimodal message parts before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: ['bad-part'], role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_message_content',
        param: 'messages.0.content.0',
      })
    }
  })

  it('rejects malformed OpenRouter multimodal message part payloads', async () => {
    const result = validateChatCompletionRequest({
      messages: [
        {
          content: [{ image_url: { detail: 'high' }, type: 'image_url' }],
          role: 'user',
        },
      ],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_message_content',
        param: 'messages.0.content.0.image_url.url',
      })
    }
  })

  it('rejects non-text developer content parts before adapter flattening', async () => {
    const result = validateChatCompletionRequest({
      messages: [
        {
          content: [
            {
              image_url: { url: 'https://example.test/policy.png' },
              type: 'image_url',
            },
          ],
          role: 'developer',
        },
      ],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_message_content',
        param: 'messages.0.content.0.type',
      })
    }
  })

  it('accepts OpenRouter-compatible provider routing controls', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Route carefully', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        provider: {
          allow_fallbacks: true,
          data_collection: 'future-data-mode',
          enforce_distillable_text: false,
          ignore: ['Anthropic'],
          max_price: {
            audio: '0.01',
            completion: '5',
            image: '0.5',
            prompt: '1',
            request: '0.001',
          },
          only: ['OpenAI', 'Google Vertex'],
          order: ['Groq', 'OpenAI'],
          preferred_max_latency: { p50: 0.5, p90: 1.2 },
          preferred_min_throughput: { p50: 60, p90: 40 },
          quantizations: ['fp16', 'future-quant'],
          require_parameters: true,
          sort: { by: 'future-sort', partition: 'future-partition' },
          zdr: false,
        },
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed provider routing controls before route selection', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        order: ['openai', 42],
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider',
        param: 'provider.order.1',
      })
    }
  })

  it('rejects unknown provider preference fields before route selection', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        fallback_mode: 'cheap',
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider',
        param: 'provider.fallback_mode',
      })
    }
  })

  it('rejects camelCase provider preference aliases at the public API boundary', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        allowFallbacks: true,
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider',
        param: 'provider.allowFallbacks',
      })
    }
  })

  it('rejects gateway-only provider latency aliases at the public API boundary', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        preferred_max_latency_ms: 400,
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider',
        param: 'provider.preferred_max_latency_ms',
      })
    }
  })

  it('rejects malformed OpenRouter provider price caps before route selection', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        max_price: { image: 'free' },
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider_max_price',
        param: 'provider.max_price.image',
      })
    }
  })

  it('rejects non-finite provider price cap strings before route selection', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        max_price: { prompt: 'Infinity' },
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider_max_price',
        param: 'provider.max_price.prompt',
      })
    }
  })

  it('rejects malformed provider percentile preferences before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      provider: {
        preferred_max_latency: { p95: 1 },
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_provider_preference',
        param: 'provider.preferred_max_latency.p95',
      })
    }
  })

  it('accepts bounded OpenAI-compatible generation controls', () => {
    expect(
      validateChatCompletionRequest({
        frequency_penalty: -0.2,
        logprobs: true,
        max_completion_tokens: 64,
        max_tokens: 64,
        messages: [{ content: 'Tune generation', role: 'user' }],
        min_p: 0.05,
        model: 'openai/gpt-4.1-mini',
        presence_penalty: 0.3,
        prediction: { content: 'Mostly known response prefix', type: 'content' },
        reasoning: {
          effort: 'high',
          exclude: false,
          max_tokens: 256,
          summary: 'concise',
        },
        reasoning_effort: 'medium',
        repetition_penalty: 0,
        seed: 123,
        service_tier: 'auto',
        stop: ['END'],
        structured_outputs: true,
        temperature: 0.7,
        top_a: 0.2,
        top_k: 0,
        top_logprobs: 3,
        top_p: 0.9,
        verbosity: 'xhigh',
      }).ok,
    ).toBe(true)
  })

  it('rejects OpenRouter sampling controls outside documented upper/lower bounds', async () => {
    const invalidTopK = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      top_k: -1,
    })
    const invalidRepetitionPenalty = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      repetition_penalty: 2.1,
    })

    expect(invalidTopK.ok).toBe(false)
    expect(invalidRepetitionPenalty.ok).toBe(false)

    if (!invalidTopK.ok) {
      const body = (await invalidTopK.response.json()) as {
        error: { code: string; param: string | null }
      }
      expect(body.error).toMatchObject({
        code: 'invalid_top_k',
        param: 'top_k',
      })
    }

    if (!invalidRepetitionPenalty.ok) {
      const body = (await invalidRepetitionPenalty.response.json()) as {
        error: { code: string; param: string | null }
      }
      expect(body.error).toMatchObject({
        code: 'invalid_repetition_penalty',
        param: 'repetition_penalty',
      })
    }
  })

  it('rejects malformed top-level reasoning_effort before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Think carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      reasoning_effort: 2,
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }
      expect(body.error).toMatchObject({
        code: 'invalid_reasoning_effort',
        param: 'reasoning_effort',
      })
    }
  })

  it('rejects malformed structured-output capability hints before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Return structured data', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      structured_outputs: 'yes',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_structured_outputs',
        param: 'structured_outputs',
      })
    }
  })

  it('rejects malformed static prediction objects before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Use prediction', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      prediction: {
        content: '',
        type: 'content',
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_prediction',
        param: 'prediction.content',
      })
    }
  })

  it('accepts forward-compatible OpenRouter reasoning effort strings', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Think carefully', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        reasoning: { effort: 'experimental-fast' },
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed OpenRouter reasoning controls before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Think carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      reasoning: { effort: 2 },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_reasoning',
        param: 'reasoning.effort',
      })
    }
  })

  it('rejects malformed OpenRouter reasoning summaries before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Think carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      reasoning: { summary: 'verbose' },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_reasoning',
        param: 'reasoning.summary',
      })
    }
  })

  it('accepts bounded OpenRouter trace objects and session ids', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Track this request', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        session_id: 'sess_123',
        user: 'end_user_123',
        trace: {
          custom_flag: true,
          generation_name: 'checkout answer',
          parent_span_id: 'span_parent',
          session_id: 'trace_session',
          span_name: 'gateway call',
          trace_id: 'trace_123',
          trace_name: 'checkout',
        },
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed end-user identifiers before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Track this request', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      user: { id: 'end_user_123' },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_user',
        param: 'user',
      })
    }
  })

  it('accepts OpenAI-compatible tool controls and debug objects', () => {
    expect(
      validateChatCompletionRequest({
        debug: { events: true },
        logit_bias: {
          '123': -0.4,
        },
        messages: [{ content: 'Use a tool', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        max_tool_calls: 3,
        parallel_tool_calls: true,
        stop_server_tools_when: [
          { step_count: 5, type: 'step_count_is' },
          { tool_name: 'lookup', type: 'has_tool_call' },
          { max_tokens: 1000, type: 'max_tokens_used' },
          { max_cost_in_dollars: 0.25, type: 'max_cost' },
          { reason: 'length', type: 'finish_reason_is' },
        ],
        tool_choice: {
          function: { name: 'lookup' },
          type: 'function',
        },
        tools: [{ function: { name: 'lookup' }, type: 'function' }],
        user: 'user_123',
      }).ok,
    ).toBe(true)

  })

  it('rejects logit bias values outside the OpenRouter-compatible range', async () => {
    const result = validateChatCompletionRequest({
      logit_bias: { '123': 101 },
      messages: [{ content: 'Bias a token', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_logit_bias',
        param: 'logit_bias.123',
      })
    }
  })

  it('rejects malformed OpenRouter server-tool limits before routing', async () => {
    const result = validateChatCompletionRequest({
      max_tool_calls: -1,
      messages: [{ content: 'Use tools carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_max_tool_calls',
        param: 'max_tool_calls',
      })
    }
  })

  it('rejects unknown OpenRouter server-tool stop conditions before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Use tools carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stop_server_tools_when: [{ type: 'unknown_stop' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_stop_server_tools_when',
        param: 'stop_server_tools_when.0.type',
      })
    }
  })

  it('rejects incomplete OpenRouter server-tool stop conditions before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Use tools carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stop_server_tools_when: [{ type: 'step_count_is' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_stop_server_tools_when',
        param: 'stop_server_tools_when.0.step_count',
      })
    }
  })

  it('rejects OpenRouter server tools until gateway execution is implemented', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search the web', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      tools: [{ type: 'openrouter:web_search' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'tools.0.type',
      })
    }
  })

  it('accepts the bounded Datetime server tool', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'What time is it?', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        stream: true,
        tools: [{ type: 'openrouter:datetime' }],
      }).ok,
    ).toBe(true)
  })

  it('rejects OpenAI web search shorthand tools until gateway execution is implemented', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search the web', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      tools: [{ type: 'web_search_preview' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'tools.0.type',
      })
    }
  })

  it('accepts OpenRouter-compatible stream, usage, and cache controls', () => {
    expect(
      validateChatCompletionRequest({
        cache_control: { ttl: 'future-tier', type: 'ephemeral' },
        logprobs: true,
        messages: [{ content: 'Stream this', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        prompt_cache_key: 'customer-thread-42',
        stream: true,
        stream_options: { include_usage: true },
        usage: { include: true },
        web_search_options: { search_context_size: 'medium' },
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed cache controls before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      cache_control: { ttl: 60, type: 'permanent' },
      messages: [{ content: 'Cache this', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_cache_control',
        param: 'cache_control.type',
      })
    }
  })

  it('rejects malformed prompt cache keys before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Cache this', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      prompt_cache_key: ['not-a-string'],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_prompt_cache_key',
        param: 'prompt_cache_key',
      })
    }
  })

  it('rejects malformed web-search options before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search the web', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      web_search_options: { search_context_size: 'huge' },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_web_search_options',
        param: 'web_search_options.search_context_size',
      })
    }
  })

  it('rejects malformed stream options before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Stream this', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stream_options: { include_usage: 'yes' },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_stream_options',
        param: 'stream_options.include_usage',
      })
    }
  })

  it('accepts nullable deprecated stream usage options for OpenRouter clients', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Stream this', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        stream_options: null,
      }).ok,
    ).toBe(true)

    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Stream this', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        stream_options: { include_usage: null },
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed usage controls before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Include usage', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      usage: { include: 'always' },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_usage',
        param: 'usage.include',
      })
    }
  })

  it('rejects malformed tool controls before route selection', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Use a tool', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      tool_choice: 'sometimes',
      tools: [{ function: { name: 'lookup' }, type: 'function' }],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_tool_choice',
        param: 'tool_choice',
      })
    }
  })

  it('rejects malformed tool_choice object shapes before upstream forwarding', async () => {
    const missingFunction = validateChatCompletionRequest({
      messages: [{ content: 'Use a tool', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      tool_choice: { type: 'function' },
      tools: [{ function: { name: 'lookup' }, type: 'function' }],
    })

    expect(missingFunction.ok).toBe(false)

    if (!missingFunction.ok) {
      const body = (await missingFunction.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_tool_choice',
        param: 'tool_choice.function',
      })
    }

    const unsupportedAllowedTools = validateChatCompletionRequest({
      messages: [{ content: 'Use a tool', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      tool_choice: { mode: 'auto', tools: [], type: 'allowed_tools' },
      tools: [{ function: { name: 'lookup' }, type: 'function' }],
    })

    expect(unsupportedAllowedTools.ok).toBe(false)

    if (!unsupportedAllowedTools.ok) {
      const body = (await unsupportedAllowedTools.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'tool_choice.type',
      })
    }
  })

  it('rejects OpenRouter server-tool choices until gateway execution exists', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Search the web', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      tool_choice: { type: 'web_search_preview' },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'tool_choice.type',
      })
    }
  })

  it('rejects malformed logit bias values before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      logit_bias: {
        '123': 'high',
      },
      messages: [{ content: 'Bias tokens', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_logit_bias',
        param: 'logit_bias.123',
      })
    }
  })

  it('rejects boolean debug flags now that debug is an object contract', async () => {
    const result = validateChatCompletionRequest({
      debug: true,
      messages: [{ content: 'Debug this', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_debug',
        param: 'debug',
      })
    }
  })

  it('rejects oversized OpenRouter trace values before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Track this request', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      trace: {
        trace_id: 'x'.repeat(513),
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_trace_value',
        param: 'trace.trace_id',
      })
    }
  })

  it('accepts forward-compatible service tier strings', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Tune generation', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        service_tier: 'ultra',
      }).ok,
    ).toBe(true)
  })

  it('rejects non-string service tiers before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      service_tier: 123,
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_service_tier',
        param: 'service_tier',
      })
    }
  })

  it('rejects out-of-range generation controls before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      temperature: 3,
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_temperature',
        param: 'temperature',
      })
    }
  })

  it('accepts top_p zero to match the OpenRouter nucleus sampling range', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Tune generation', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        top_p: 0,
      }).ok,
    ).toBe(true)
  })

  it('rejects negative top_p before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      top_p: -0.01,
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_top_p',
        param: 'top_p',
      })
    }
  })

  it('requires logprobs when top_logprobs is requested', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Return logprobs', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      top_logprobs: 2,
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_top_logprobs',
        param: 'top_logprobs',
      })
    }
  })

  it('accepts nullable top_logprobs without requiring logprobs', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Disable logprob details', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        top_logprobs: null,
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed OpenRouter sampling controls before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      min_p: 1.5,
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_min_p',
        param: 'min_p',
      })
    }
  })

  it('rejects malformed verbosity before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Tune generation', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      verbosity: 'loud',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_verbosity',
        param: 'verbosity',
      })
    }
  })

  it('rejects malformed stop arrays before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Stop badly', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stop: ['one', 'two', 'three', 'four', 'five'],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_stop',
        param: 'stop',
      })
    }
  })

  it('rejects legacy provider-specific stop shapes outside the OpenRouter contract', async () => {
    const objectStop = validateChatCompletionRequest({
      messages: [{ content: 'Stop with a custom token', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stop: { regex: '\\nUser:', type: 'pattern' },
    })
    const mixedArrayStop = validateChatCompletionRequest({
      messages: [{ content: 'Stop with provider ids', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stop: [123, { token: '<|end|>' }],
    })

    expect(objectStop.ok).toBe(false)
    expect(mixedArrayStop.ok).toBe(false)

    if (!objectStop.ok) {
      const body = (await objectStop.response.json()) as {
        error: { code: string; param: string | null }
      }
      expect(body.error).toMatchObject({
        code: 'invalid_stop',
        param: 'stop',
      })
    }

    if (!mixedArrayStop.ok) {
      const body = (await mixedArrayStop.response.json()) as {
        error: { code: string; param: string | null }
      }
      expect(body.error).toMatchObject({
        code: 'invalid_stop',
        param: 'stop.0',
      })
    }
  })

  it('rejects malformed model fallback arrays before routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Try fallbacks', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      models: ['anthropic/claude-sonnet-4.5', 42],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_models',
        param: 'models.1',
      })
    }
  })

  it('rejects unknown transforms before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Compress context', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      transforms: ['unknown-transform'],
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'unsupported_openrouter_parameter',
        param: 'transforms',
      })
    }
  })

  it('accepts OpenRouter-compatible string metadata', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Track this request', role: 'user' }],
        metadata: {
          generation_name: 'checkout answer',
          trace_id: 'trace_123',
        },
        model: 'openai/gpt-4.1-mini',
      }).ok,
    ).toBe(true)
  })

  it('accepts text-only output modalities', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Say hi', role: 'user' }],
        modalities: ['text'],
        model: 'openai/gpt-4.1-mini',
      }).ok,
    ).toBe(true)
  })

  it('accepts OpenRouter-compatible image_config object values while image routes are pending', () => {
    expect(
      validateChatCompletionRequest({
        image_config: {
          aspect_ratio: '16:9',
          quality: 0.8,
          seed_images: ['https://example.test/seed.png'],
        },
        messages: [{ content: 'Prepare image settings', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
      }).ok,
    ).toBe(true)
  })

  it('rejects legacy top-level image_config arrays', async () => {
    const result = validateChatCompletionRequest({
      image_config: ['square', 1024],
      messages: [{ content: 'Prepare image settings', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(body.error).toMatchObject({
        code: 'invalid_image_config',
        param: 'image_config',
      })
    }
  })

  it('rejects non-JSON-safe image_config values before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      image_config: {
        width: Number.NaN,
      },
      messages: [{ content: 'Prepare image settings', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_image_config',
        param: 'image_config.width',
      })
    }
  })

  it('accepts deprecated OpenRouter route string aliases', () => {
    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Route this carefully', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        route: 'fallback',
      }).ok,
    ).toBe(true)

    expect(
      validateChatCompletionRequest({
        messages: [{ content: 'Route this carefully', role: 'user' }],
        model: 'openai/gpt-4.1-mini',
        route: 'future-route-alias',
      }).ok,
    ).toBe(true)
  })

  it('rejects malformed route hints before provider routing', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Route this carefully', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      route: {
        weight: 'custom',
      },
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_route',
        param: 'route',
      })
    }
  })

  it('rejects image and audio output modalities until certified', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Generate audio', role: 'user' }],
      modalities: ['text', 'audio'],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'unsupported_output_modality',
        param: 'modalities',
      })
    }
  })

  it('rejects unknown output modalities before capability checks', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Generate video', role: 'user' }],
      modalities: ['video'],
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_modalities',
        param: 'modalities.0',
      })
    }
  })

  it('rejects non-string metadata values before upstream forwarding', async () => {
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Track this request', role: 'user' }],
      metadata: {
        trace_id: 123,
      },
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'invalid_metadata_value',
        param: 'metadata.trace_id',
      })
    }
  })

  it('rejects oversized metadata maps before upstream forwarding', async () => {
    const metadata = Object.fromEntries(
      Array.from({ length: 17 }, (_, index) => [`key_${index}`, 'value']),
    )
    const result = validateChatCompletionRequest({
      messages: [{ content: 'Track this request', role: 'user' }],
      metadata,
      model: 'openai/gpt-4.1-mini',
    })

    expect(result.ok).toBe(false)

    if (!result.ok) {
      const body = (await result.response.json()) as {
        error: { code: string; param: string | null }
      }

      expect(result.response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'metadata_too_large',
        param: 'metadata',
      })
    }
  })
})
