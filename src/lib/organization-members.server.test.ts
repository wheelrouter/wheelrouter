import { describe, expect, it } from 'vitest'

import { splitDisplayNameForTest } from '#/lib/organization-members.server'

describe('OpenRouter organization member formatting', () => {
  it('splits display names into the nullable first/last fields required by OpenRouter', () => {
    expect(splitDisplayNameForTest('Jane Doe')).toEqual({
      firstName: 'Jane',
      lastName: 'Doe',
    })
    expect(splitDisplayNameForTest('Cher')).toEqual({
      firstName: 'Cher',
      lastName: null,
    })
    expect(splitDisplayNameForTest('')).toEqual({
      firstName: null,
      lastName: null,
    })
  })
})
