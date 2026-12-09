import { describe, expect, it } from 'vitest'

import { createOpenApiDocument } from '#/lib/openapi-contract.server'
import { serializeOpenApiYaml } from '#/lib/openapi-yaml.server'

describe('serializeOpenApiYaml', () => {
  it('publishes the OpenAPI contract in a YAML-compatible shape', () => {
    const yaml = serializeOpenApiYaml(
      createOpenApiDocument('https://gateway.example'),
    )

    expect(yaml).toContain('openapi: 3.1.0')
    expect(yaml).toContain('title: "WheelRouter API"')
    expect(yaml).toContain('url: https://gateway.example')
    expect(yaml).toContain('/v1/chat/completions:')
    expect(yaml).toContain('/datasets/apps-daily:')
    expect(yaml).toContain('/datasets/providers-daily:')
    expect(yaml).toContain('operationId: createChatCompletionOpenAiAlias')
    expect(yaml).toContain('operationId: getAppsDaily')
    expect(yaml).toContain('operationId: getProvidersDaily')
    expect(yaml).toContain('x-ai-gateway-routing-presets:')
    expect(yaml).toContain('id: privacy')
  })

  it('quotes keys and scalar values that are unsafe as plain YAML', () => {
    const yaml = serializeOpenApiYaml({
      'application/json': {
        description: 'OpenRouter-style, OpenAI-compatible API',
        empty: '',
        list: ['text', 'image'],
      },
    })

    expect(yaml).toContain('application/json:')
    expect(yaml).toContain(
      'description: "OpenRouter-style, OpenAI-compatible API"',
    )
    expect(yaml).toContain('empty: ""')
    expect(yaml).toContain('- text')
    expect(yaml).toContain('- image')
  })
})
