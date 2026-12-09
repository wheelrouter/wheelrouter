// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAliasSnippets, ModelAliasDetail, type ModelAliasDetailProps } from './ModelAliasDetail'

const props: ModelAliasDetailProps = {
  id: '~deepseek/deepseek-pro-latest', name: 'DeepSeek: DeepSeek Pro Latest', description: 'This model redirects to the latest model in the DeepSeek Pro family.', locale: 'en', isCallable: false,
  alias: { kind: 'alias', id: '~deepseek/deepseek-pro-latest', target: { id: 'deepseek/deepseek-v4-pro-0813', name: 'DeepSeek: DeepSeek V4 Pro 0813' }, source: 'https://openrouter.ai/api/frontend/models/~deepseek/deepseek-pro-latest' },
}
beforeEach(() => { const values = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } }) })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('alias model detail', () => {
  it('renders verified target, exact alias links, and explicit missing usage without fixed-model metrics', () => {
    render(<ModelAliasDetail {...props} />)
    expect(screen.getByRole('link', { name: 'DeepSeek V4 Pro 0813' }).getAttribute('href')).toBe('/models/deepseek/deepseek-v4-pro-0813?locale=en')
    expect(screen.getByRole('link', { name: 'Compare' }).getAttribute('href')).toContain('models=~deepseek%2Fdeepseek-pro-latest')
    expect(screen.getByText('Verified usage statistics are not available.')).toBeTruthy()
    expect(screen.queryByText(/3\.6B|100\.0%|Providers/)).toBeNull()
  })
  it('renders routers without an alias badge, current target, or alias FAQ', () => {
    render(<ModelAliasDetail {...props} kind="router" id="openrouter/auto" name="Auto Router" />)
    expect(screen.getByRole('main').getAttribute('data-model-detail-type')).toBe('router')
    expect(screen.queryByRole('button', { name: 'LATEST' })).toBeNull()
    expect(screen.queryByText('DeepSeek V4 Pro 0813')).toBeNull()
    expect(screen.queryByText('What is a Latest alias?')).toBeNull()
    expect(screen.getByText('What is this router?')).toBeTruthy()
    expect(screen.getByRole('tabpanel').textContent).toContain('openrouter/auto')
  })
  it('does not display a target from mismatched or unavailable alias facts', () => {
    render(<ModelAliasDetail {...props} alias={{ kind: 'alias', id: '~wrong/model-latest', target: { id: 'wrong/model', name: 'Wrong target' }, source: 'https://openrouter.ai' }} />)
    expect(screen.getByText('Current target unavailable')).toBeTruthy()
    expect(screen.queryByText('Wrong target')).toBeNull()
  })
  it('copies the exact alias through LATEST and persists pin state using the catalog key', async () => {
    render(<ModelAliasDetail {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'LATEST' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(props.id))
    fireEvent.click(screen.getByRole('button', { name: 'Pin model' }))
    expect(JSON.parse(window.localStorage.getItem('agw.pinned-models')!)).toEqual([props.id])
    expect(screen.getByRole('button', { name: 'Unpin model' }).getAttribute('aria-pressed')).toBe('true')
  })
  it('switches request code with roving keyboard focus and keeps the alias in every SDK', () => {
    render(<ModelAliasDetail {...props} />)
    fireEvent.keyDown(screen.getByRole('tab', { name: 'TypeScript (OpenAI)' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'cURL' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').textContent).toContain('curl ')
    const snippets = buildAliasSnippets(props.id, 'https://gateway.example')
    for (const code of Object.values(snippets)) expect(code).toContain(props.id)
    expect(snippets.curl).toContain('https://gateway.example/api/v1/chat/completions')
    expect(snippets.curl).not.toContain('openrouter.ai')
    expect(snippets.stream).toContain('"stream": true')
  })
  it('opens a real-runtime handoff panel and restores trigger focus on Escape without a fake message form', () => {
    render(<ModelAliasDetail {...props} />)
    const trigger = screen.getByRole('button', { name: 'Playground' })
    fireEvent.click(trigger)
    expect(screen.getByRole('link', { name: 'Open Playground' }).getAttribute('href')).toContain('/playground?model=~deepseek%2Fdeepseek-pro-latest')
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('button', { name: 'Close playground' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
  it('reports clipboard failure and renders Chinese navigation destinations', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    render(<ModelAliasDetail {...props} locale="zh-CN" alias={null} />)
    fireEvent.click(screen.getByRole('button', { name: '复制模型 ID' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('复制失败'))
    expect(screen.getByRole('link', { name: '创建 API Key' }).getAttribute('href')).toBe('/dashboard?locale=zh-CN#api-keys')
    expect(screen.getByText('当前目标暂不可用')).toBeTruthy()
  })
})
