import { describe, expect, it } from 'vitest'

import {
  buildDeveloperQuickstart,
  DeveloperQuickstartValidationError,
  developerApiBaseUrl,
  validateDeveloperModelId,
} from './developer-quickstart'

describe('developerApiBaseUrl', () => {
  it('uses the local development origin by default', () => {
    expect(developerApiBaseUrl()).toBe('http://localhost:3000/v1')
  })

  it.each([
    ['https://gateway.example', 'https://gateway.example/v1'],
    ['https://gateway.example/', 'https://gateway.example/v1'],
    ['https://gateway.example/v1', 'https://gateway.example/v1'],
    ['https://gateway.example/v1/', 'https://gateway.example/v1'],
    ['http://127.0.0.1:8787', 'http://127.0.0.1:8787/v1'],
  ])('normalizes %s', (origin, expected) => {
    expect(developerApiBaseUrl(origin)).toBe(expected)
  })

  it.each([
    'gateway.example',
    'ftp://gateway.example',
    'https://user:password@gateway.example',
    'https://gateway.example?token=secret',
    'https://gateway.example?',
    'https://gateway.example#fragment',
    'https://gateway.example/api',
    ' https://gateway.example',
  ])('rejects unsafe or non-origin input %s', (origin) => {
    expect(() => developerApiBaseUrl(origin)).toThrowError(
      expect.objectContaining({ code: 'invalid_api_origin' }),
    )
  })
})

describe('validateDeveloperModelId', () => {
  it.each([
    'openai/gpt-4.1-mini',
    'anthropic/claude-3.5-sonnet',
    'model:v2',
  ])('accepts a bounded model identifier %s', (model) => {
    expect(validateDeveloperModelId(model)).toBe(model)
  })

  it.each([
    '',
    '/openai/gpt-4.1',
    'openai//gpt-4.1',
    'openai/gpt 4.1',
    'openai/gpt-4.1\nmalicious',
    'a'.repeat(201),
  ])('rejects malformed model identifier %s', (model) => {
    expect(() => validateDeveloperModelId(model)).toThrowError(
      expect.objectContaining({ code: 'invalid_model_id' }),
    )
  })
})

describe('buildDeveloperQuickstart', () => {
  it('builds copyable curl and OpenAI SDK snippets without literal keys', () => {
    const result = buildDeveloperQuickstart({
      apiOrigin: 'https://gateway.example/v1/',
      model: 'anthropic/claude-3.5-sonnet',
    })

    expect(result).toMatchObject({
      apiBaseUrl: 'https://gateway.example/v1',
      model: 'anthropic/claude-3.5-sonnet',
    })
    expect(result.snippets.curl).toContain(
      '${AI_GATEWAY_BASE_URL:-https://gateway.example/v1}/chat/completions',
    )
    expect(result.snippets.curl).toContain('--fail-with-body')
    expect(result.snippets.curl).toContain('$AI_GATEWAY_API_KEY')
    expect(result.snippets.python).toContain('os.environ["AI_GATEWAY_API_KEY"]')
    expect(result.snippets.python).toContain(
      'os.getenv("AI_GATEWAY_BASE_URL", "https://gateway.example/v1")',
    )
    expect(result.snippets.typescript).toContain('process.env.AI_GATEWAY_API_KEY')
    expect(result.snippets.typescript).toContain(
      'process.env.AI_GATEWAY_BASE_URL ?? "https://gateway.example/v1"',
    )
    expect(Object.values(result.snippets).join('\n')).not.toContain('sk-agw_')
  })

  it('uses fixed validation errors that do not echo rejected input', () => {
    const secret = 'https://user:super-secret@gateway.example'

    try {
      buildDeveloperQuickstart({ apiOrigin: secret })
      throw new Error('expected validation to fail')
    } catch (error) {
      expect(error).toBeInstanceOf(DeveloperQuickstartValidationError)
      expect(String(error)).not.toContain('super-secret')
    }
  })
})
