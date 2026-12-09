import { describe, expect, it } from 'vitest'
import { createOpenApiDocument } from './openapi-contract.server'

describe('implemented OpenRouter operation metadata', () => {
  const document = createOpenApiDocument('http://localhost:3000')
  it.each([
    ['/analytics/meta', 'get', ['Analytics']],
    ['/analytics/query', 'post', ['Analytics']],
    ['/responses', 'post', ['Responses', 'beta.responses']],
  ] as const)('keeps %s tags aligned for generated SDK organization', (path, method, tags) => {
    expect(document.paths[path][method].tags).toEqual(tags)
  })
})
