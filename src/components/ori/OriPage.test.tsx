// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CopyCommand, OriPage } from './OriPage'
import { oriCopy } from './ori-copy'

const language = vi.hoisted(() => ({ locale: 'en' }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => language }))
beforeEach(() => {
  language.locale = 'en'
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Ori discovery page', () => {
  it('keeps three hero choices as real section anchors and does not collect waitlist data', () => {
    render(<OriPage />)
    for (const [name, id] of [['Terminal', 'harness'], ['Slack', 'intern'], ['Desktop', 'desktop']]) {
      expect(screen.getAllByRole('link', { name })[0].getAttribute('href')).toBe(`#${id}`)
      expect(document.getElementById(id)).not.toBeNull()
    }
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('link', { name: 'Visit official Ori' }).getAttribute('href')).toBe('https://openrouter.ai/ori#waitlist')
  })
  it('supports roving keyboard selection and updates the matching terminal preview', () => {
    render(<OriPage />)
    const claude = screen.getByRole('tab', { name: 'claude' })
    fireEvent.keyDown(claude, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'codex' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').textContent).toContain('$ ori codex')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'codex' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'prime-agent' }).getAttribute('aria-selected')).toBe('true')
  })
  it('copies the real compatible API command with continuations and no injected patch markers', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    render(<OriPage />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy command' })[1])
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const command = writeText.mock.calls[0][0]
    expect(command).toContain('/v1/chat/completions')
    expect(command).toContain('Bearer $AI_GATEWAY_API_KEY')
    expect(command).toContain(' \\\n  -H')
    expect(command).not.toContain('\n+')
  })
  it('reports clipboard failure without claiming a copy succeeded', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    render(<CopyCommand text="ori codex" copy={oriCopy.en} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy command' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(oriCopy.en.copyFailed))
  })
  it('renders Chinese copy and preserves locale on real local destinations', () => {
    language.locale = 'zh-CN'
    render(<OriPage />)
    expect(screen.getByRole('heading', { name: /让每一个模型/ })).not.toBeNull()
    expect(screen.getByRole('link', { name: 'API 快速开始' }).getAttribute('href')).toBe('/docs?locale=zh-CN')
    expect(screen.getAllByText('本站尚未接入').length).toBeGreaterThan(0)
  })
})
