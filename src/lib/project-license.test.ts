import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('WheelRouter project license', () => {
  it.each([
    'package.json',
    'packages/typescript-sdk/package.json',
    'services/independent-candidate/web/package.json',
  ])('declares MIT without enabling publication: %s', path => {
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    expect(manifest.license).toBe('MIT')
    expect(manifest.private).toBe(true)
  })

  it('includes the standard license grant, retention condition and disclaimer', () => {
    const text = readFileSync('LICENSE', 'utf8')
    expect(text).toContain('MIT License')
    expect(text).toContain('Copyright (c) 2026 WheelRouter contributors')
    expect(text).toContain('Permission is hereby granted, free of charge')
    expect(text).toContain('copies or substantial portions of the Software.')
    expect(text).toContain('THE SOFTWARE IS PROVIDED "AS IS"')
  })

  it('preserves the third-party license and release boundaries in the README', () => {
    const text = readFileSync('README.md', 'utf8')
    expect(text).toContain('[MIT License](LICENSE)')
    expect(text).toContain('retain their own licenses')
    expect(text).toContain('third-party notices')
  })

  it('ships the same MIT text with the standalone SDK package', () => {
    expect(readFileSync('packages/typescript-sdk/LICENSE', 'utf8')).toBe(readFileSync('LICENSE', 'utf8'))
    const manifest = JSON.parse(readFileSync('packages/typescript-sdk/package.json', 'utf8'))
    expect(manifest.files).toContain('LICENSE')
  })
})
