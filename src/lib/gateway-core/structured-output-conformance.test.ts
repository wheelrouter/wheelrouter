import { describe, expect, it } from 'vitest'

import {
  checkStructuredOutputContent,
  enforceStructuredOutputConformance,
  readStructuredOutputSpec,
  type StructuredOutputSpec,
} from '#/lib/gateway-core/structured-output-conformance'

function chatResponse(content: unknown, extra: Record<string, unknown> = {}) {
  return {
    choices: [
      {
        finish_reason: 'stop',
        index: 0,
        message: { content, role: 'assistant' },
      },
    ],
    ...extra,
  }
}

describe('readStructuredOutputSpec', () => {
  it('returns null when no response_format is requested', () => {
    expect(readStructuredOutputSpec({})).toBeNull()
    expect(readStructuredOutputSpec({ response_format: { type: 'text' } })).toBeNull()
  })

  it('reads json_object and json_schema specs', () => {
    expect(readStructuredOutputSpec({ response_format: { type: 'json_object' } })).toEqual({
      kind: 'json_object',
    })

    expect(
      readStructuredOutputSpec({
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'weather',
            schema: { type: 'object', required: ['city'] },
          },
        },
      }),
    ).toEqual({
      kind: 'json_schema',
      name: 'weather',
      schema: { type: 'object', required: ['city'] },
    })
  })
})

describe('checkStructuredOutputContent — json_object', () => {
  const spec: StructuredOutputSpec = { kind: 'json_object' }

  it('passes a conformant JSON object', () => {
    expect(checkStructuredOutputContent('{"answer": 42}', spec).ok).toBe(true)
  })

  it('flags non-JSON content', () => {
    const result = checkStructuredOutputContent('not json at all', spec)
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.code).toBe('structured_output_not_json')
  })

  it('flags JSON that is not an object (array / scalar)', () => {
    expect(checkStructuredOutputContent('[1, 2, 3]', spec).ok).toBe(false)
    expect(checkStructuredOutputContent('"a string"', spec).ok).toBe(false)
  })
})

describe('checkStructuredOutputContent — json_schema', () => {
  const spec: StructuredOutputSpec = {
    kind: 'json_schema',
    name: 'weather',
    schema: {
      type: 'object',
      required: ['city', 'temp_c'],
      properties: {
        city: { type: 'string' },
        temp_c: { type: 'number' },
        conditions: { type: 'string', enum: ['sunny', 'cloudy', 'rainy'] },
      },
    },
  }

  it('passes content that satisfies the schema', () => {
    expect(
      checkStructuredOutputContent(
        '{"city": "Tokyo", "temp_c": 21.5, "conditions": "sunny"}',
        spec,
      ).ok,
    ).toBe(true)
  })

  it('flags a missing required property', () => {
    const result = checkStructuredOutputContent('{"city": "Tokyo"}', spec)
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.code).toBe('structured_output_schema_mismatch')
  })

  it('flags a wrong property type', () => {
    const result = checkStructuredOutputContent(
      '{"city": "Tokyo", "temp_c": "warm"}',
      spec,
    )
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.code).toBe('structured_output_schema_mismatch')
  })

  it('flags an out-of-enum value', () => {
    const result = checkStructuredOutputContent(
      '{"city": "Tokyo", "temp_c": 21, "conditions": "snowy"}',
      spec,
    )
    expect(result.ok).toBe(false)
  })

  it('still flags malformed JSON before schema checks', () => {
    const result = checkStructuredOutputContent('{"city": "Tokyo", ', spec)
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.code).toBe('structured_output_not_json')
  })

  it('validates nested objects and arrays', () => {
    const nestedSpec: StructuredOutputSpec = {
      kind: 'json_schema',
      name: 'order',
      schema: {
        type: 'object',
        required: ['items'],
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              required: ['sku', 'qty'],
              properties: { sku: { type: 'string' }, qty: { type: 'integer' } },
            },
          },
        },
      },
    }

    expect(
      checkStructuredOutputContent(
        '{"items": [{"sku": "A1", "qty": 2}, {"sku": "B2", "qty": 1}]}',
        nestedSpec,
      ).ok,
    ).toBe(true)

    expect(
      checkStructuredOutputContent(
        '{"items": [{"sku": "A1", "qty": 2.5}]}',
        nestedSpec,
      ).ok,
    ).toBe(false)
  })
})

describe('enforceStructuredOutputConformance — provider response fixtures', () => {
  it('is a no-op when no response_format was requested', () => {
    expect(
      enforceStructuredOutputConformance({}, chatResponse('plain text reply')).ok,
    ).toBe(true)
  })

  it('passes a conformant json_object response', () => {
    expect(
      enforceStructuredOutputConformance(
        { response_format: { type: 'json_object' } },
        chatResponse('{"ok": true}'),
      ).ok,
    ).toBe(true)
  })

  it('flags a malformed json_object response', () => {
    const result = enforceStructuredOutputConformance(
      { response_format: { type: 'json_object' } },
      chatResponse('Sure! Here is your answer.'),
    )
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.code).toBe('structured_output_not_json')
  })

  it('flags a schema-mismatch json_schema response', () => {
    const result = enforceStructuredOutputConformance(
      {
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'person',
            schema: {
              type: 'object',
              required: ['name', 'age'],
              properties: { name: { type: 'string' }, age: { type: 'integer' } },
            },
          },
        },
      },
      chatResponse('{"name": "Ada"}'),
    )
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.code).toBe('structured_output_schema_mismatch')
  })

  it('does not enforce on upstream error envelopes', () => {
    expect(
      enforceStructuredOutputConformance(
        { response_format: { type: 'json_object' } },
        { error: { message: 'upstream down', type: 'api_error' } },
      ).ok,
    ).toBe(true)
  })

  it('does not enforce on tool-call-only responses', () => {
    expect(
      enforceStructuredOutputConformance(
        { response_format: { type: 'json_object' } },
        chatResponse(null, {
          choices: [
            {
              finish_reason: 'tool_calls',
              index: 0,
              message: {
                content: null,
                role: 'assistant',
                tool_calls: [{ id: 't1', type: 'function' }],
              },
            },
          ],
        }),
      ).ok,
    ).toBe(true)
  })

  it('validates text content-part arrays', () => {
    const result = enforceStructuredOutputConformance(
      { response_format: { type: 'json_object' } },
      chatResponse([{ type: 'text', text: '{"ok": true}' }]),
    )
    expect(result.ok).toBe(true)
  })
})
