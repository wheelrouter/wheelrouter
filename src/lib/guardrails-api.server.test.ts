import { describe, expect, it } from 'vitest'

import { readGuardrailAssignmentBody } from '#/lib/guardrails-api.server'

type AssignmentKey = 'key_hashes' | 'member_user_ids'

function assignmentRequest(body: unknown) {
  return new Request('https://gateway.example/guardrails/assignments', {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

async function expectValidationError(
  result: Response | object,
  message: string,
) {
  expect(result).toBeInstanceOf(Response)
  const response = result as Response
  expect(response.status).toBe(400)
  const body = await response.json()
  expect(body).toEqual({
    error: {
      code: 'guardrail_invalid',
      message,
      param: null,
      type: 'invalid_request_error',
    },
  })
  return body
}

describe.each<AssignmentKey>(['key_hashes', 'member_user_ids'])(
  'readGuardrailAssignmentBody(%s)',
  (key) => {
    it('trims and deduplicates identifiers while preserving order', async () => {
      const result = await readGuardrailAssignmentBody(
        assignmentRequest({ [key]: [' first ', 'second', 'first', ' second '] }),
        key,
      )

      expect(result).not.toBeInstanceOf(Response)
      expect(result).toEqual({ [key]: ['first', 'second'] })
    })

    it('requires exactly the expected property', async () => {
      const wrongKey = key === 'key_hashes' ? 'member_user_ids' : 'key_hashes'
      const invalidBodies = [
        {},
        { [wrongKey]: ['id-1'] },
        { [key]: ['id-1'], extra: true },
      ]

      for (const body of invalidBodies) {
        await expectValidationError(
          await readGuardrailAssignmentBody(assignmentRequest(body), key),
          `${key} must be an array of strings.`,
        )
      }
    })

    it('requires an array containing only strings', async () => {
      for (const value of ['id-1', null, [1], ['id-1', 2]]) {
        await expectValidationError(
          await readGuardrailAssignmentBody(
            assignmentRequest({ [key]: value }),
            key,
          ),
          `${key} must be an array of strings.`,
        )
      }
    })

    it('requires between 1 and 100 submitted entries', async () => {
      for (const value of [[], Array.from({ length: 101 }, (_, index) => `id-${index}`)]) {
        await expectValidationError(
          await readGuardrailAssignmentBody(
            assignmentRequest({ [key]: value }),
            key,
          ),
          `${key} must contain between 1 and 100 strings.`,
        )
      }
    })

    it('rejects blank and overlong normalized identifiers without echoing them', async () => {
      const submittedIds = ['private-submitted-id', 'x'.repeat(161)]

      for (const value of [['   '], submittedIds]) {
        const result = await readGuardrailAssignmentBody(
          assignmentRequest({ [key]: value }),
          key,
        )

        const responseBody = await expectValidationError(
          result,
          `${key} entries must be non-empty strings up to 160 characters.`,
        )
        expect(JSON.stringify(responseBody)).not.toContain('private-submitted-id')
      }
    })

    it('accepts the 100-entry and 160-character boundaries', async () => {
      const values = Array.from({ length: 100 }, (_, index) =>
        index === 0 ? 'x'.repeat(160) : `id-${index}`,
      )
      const result = await readGuardrailAssignmentBody(
        assignmentRequest({ [key]: values }),
        key,
      )

      expect(result).not.toBeInstanceOf(Response)
      expect(result).toEqual({ [key]: values })
    })
  },
)
