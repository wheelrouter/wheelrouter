// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiReferenceDocument } from './ApiReferenceDocument'
import { ClientSdkDocument } from './ClientSdkDocument'
const state = vi.hoisted(() => ({ locale: 'en' as 'en' | 'zh-CN' }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: state.locale, setLocale: vi.fn(), t: (key: string) => key === "common.status" ? "Status" : key }) }))
afterEach(() => { cleanup(); state.locale = 'en' })

it('renders the API overview in one article with specification links and working code tabs', () => {
  render(<ApiReferenceDocument />)
  expect(screen.getByRole('link', { name: 'Status' }).getAttribute('href')).toBe('/status?locale=en')
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('API Reference')
  expect(screen.getByRole('link', { name: '/openapi.yaml' }).getAttribute('href')).toBe('/openapi.yaml')
  expect(screen.getByRole('link', { name: '/openapi.json' }).getAttribute('href')).toBe('/openapi.json')
  const block = screen.getByLabelText('Requests', { selector: '.dq-code' })
  fireEvent.click(within(block).getByRole('tab', { name: 'curl' }))
  expect(within(block).getByRole('tabpanel').textContent).toContain('${AI_GATEWAY_BASE_URL:-http://localhost:3000/v1}/chat/completions')
  expect(within(block).getByRole('tabpanel').textContent).toContain('$AI_GATEWAY_API_KEY')
  expect(document.querySelector('.docs-hero')).toBeNull()
})

it('shows real client package rows and changes install tabs independently from language examples', () => {
  render(<ClientSdkDocument />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Client SDKs')
  expect(screen.getAllByRole('table')).toHaveLength(2)
  const installation = screen.getByLabelText('Installation', { selector: '.dq-code' })
  const example = screen.getByLabelText('Quick example', { selector: '.dq-code' })
  fireEvent.click(within(installation).getByRole('tab', { name: 'pnpm' }))
  expect(within(installation).getByRole('tabpanel').textContent).toContain('pnpm add openai')
  fireEvent.click(within(example).getByRole('tab', { name: 'Python' }))
  expect(within(example).getByRole('tabpanel').textContent).toContain('from openai import OpenAI')
  expect(within(installation).getByRole('tab', { name: 'pnpm' }).getAttribute('aria-selected')).toBe('true')
  expect(document.body.textContent).not.toContain('@ai-gateway/sdk')
  expect(document.body.textContent).not.toContain('@openrouter/sdk')
  expect(document.querySelector('#agent-runtime')).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Python' }))
  expect(screen.getByLabelText('Quick example', { selector: '.dq-code' }).textContent).toContain('from openai import OpenAI')
  fireEvent.click(screen.getByRole('link', { name: 'TypeScript' }))
  expect(screen.getByLabelText('Quick example', { selector: '.dq-code' }).textContent).toContain('import OpenAI from "openai"')
})

it('renders Chinese document text and the same API endpoint examples', () => {
  state.locale = 'zh-CN'
  render(<ClientSdkDocument />)
  expect(screen.getByRole('heading', { name: '安装' })).toBeTruthy()
  expect(screen.getByRole('columnheader', { name: '软件包' })).toBeTruthy()
  expect(screen.getByLabelText('快速示例', { selector: '.dq-code' }).textContent).toContain('openai/gpt-4.1-mini')
})
