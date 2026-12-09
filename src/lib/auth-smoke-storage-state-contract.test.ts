import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8')

describe('saved auth storage-state smoke contract', () => {
  it('keeps auth artifacts ignored and exposes capture and verification commands', () => {
    expect(read('.gitignore')).toContain('.artifacts/auth/')
    const packageJson = JSON.parse(read('package.json')) as { scripts?: Record<string, unknown> }
    expect(packageJson.scripts).toMatchObject({
      'smoke:auth-storage-state:capture': 'node scripts/smoke/capture-auth-storage-state.mjs',
      'smoke:authenticated-session-browser': 'node scripts/smoke/authenticated-session-browser.mjs',
    })
  })

  it('captures a minimal cookie-only state and never submits chat', () => {
    const capture = read('scripts/smoke/capture-auth-storage-state.mjs')
    const browser = read('scripts/smoke/authenticated-session-browser.mjs')
    expect(capture).toContain('return { cookies, origins: [] }')
    expect(capture).toContain('better-auth.session_token')
    expect(browser).toContain('SMOKE_AUTH_STORAGE_STATE')
    expect(browser).toContain('serviceWorkers: "block"')
    expect(browser).not.toMatch(/data-chat-send|chat\/completions|responses/)
  })

  it('documents the absolute private state path without credential examples', () => {
    const checklist = read('docs/deployment-checklist.md')
    expect(checklist).toContain('SMOKE_AUTH_STORAGE_STATE="$PWD/.artifacts/auth/storage-state.json"')
    expect(checklist).toMatch(/without\s+submitting a chat request/)
  })
})
