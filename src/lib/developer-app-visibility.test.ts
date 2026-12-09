import { describe, expect, it } from 'vitest'

import {
  buildDeveloperAppVisibilityUpdate,
  parseDeveloperAppVisibility,
} from './developer-app-visibility'

describe('developer app visibility', () => {
  it('defaults new apps to private without marking visibility as provided', () => {
    expect(parseDeveloperAppVisibility(undefined)).toEqual({
      isPublic: false,
      provided: false,
      valid: true,
    })
  })

  it.each([
    [true, true],
    [false, false],
  ])('accepts an explicit %s opt-in value', (input, isPublic) => {
    expect(parseDeveloperAppVisibility(input)).toEqual({
      isPublic,
      provided: true,
      valid: true,
    })
  })

  it.each(['true', 'false', 1, 0, null])(
    'rejects non-boolean visibility %j',
    (input) => {
      expect(parseDeveloperAppVisibility(input)).toEqual({ valid: false })
    },
  )

  it('does not overwrite visibility during an omitted-field upsert', () => {
    const visibility = parseDeveloperAppVisibility(undefined)
    expect(visibility.valid).toBe(true)
    if (!visibility.valid) return

    expect(buildDeveloperAppVisibilityUpdate(visibility)).toEqual({})
  })

  it('updates visibility only when the user explicitly supplies it', () => {
    const visibility = parseDeveloperAppVisibility(true)
    const optedInAt = new Date('2026-07-17T21:06:41.205Z')
    expect(visibility.valid).toBe(true)
    if (!visibility.valid) return

    expect(buildDeveloperAppVisibilityUpdate(visibility, optedInAt)).toEqual({
      isPublic: true,
      publicOptInAt: optedInAt,
    })
  })

  it('clears the opt-in fact when the user makes an app private', () => {
    const visibility = parseDeveloperAppVisibility(false)
    expect(visibility.valid).toBe(true)
    if (!visibility.valid) return

    expect(buildDeveloperAppVisibilityUpdate(visibility)).toEqual({
      isPublic: false,
      publicOptInAt: null,
    })
  })
})
