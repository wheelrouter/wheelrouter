// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SpawnPage } from './SpawnPage'
import { buildSpawnCommand, isSpawnPairSupported, parseSpawnSearch, spawnAgents, spawnClouds, type SpawnAgentId, type SpawnCloudId } from './spawn-data'

const language = vi.hoisted(() => ({ locale: 'en' }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => language }))
const writeText = vi.fn().mockResolvedValue(undefined)
beforeEach(() => { language.locale = 'en'; writeText.mockReset().mockResolvedValue(undefined); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } }); vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
function Harness({ initial = {} }: { initial?: { agent?: SpawnAgentId; cloud?: SpawnCloudId } }) {
  const [selection, setSelection] = useState(initial)
  return <SpawnPage agentId={selection.agent} cloudId={selection.cloud} onSelect={(agent, cloud) => setSelection({ agent, cloud })} />
}
describe('Spawn selection and official command guide', () => {
  it('shows all ten agents, filters without changing selection, and recovers from an empty search', () => {
    render(<Harness />)
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(10)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'OpenAI' } })
    expect(screen.getByRole('button', { name: /Codex CLI/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Claude Code/ })).toBeNull()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing-agent-123' } })
    expect(screen.getByRole('status').textContent).toContain('No agents')
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(10)
  })
  it('moves through agent/cloud/command and back without starting a deployment', async () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /Claude Code/ }))
    expect(screen.getByRole('heading', { name: 'Pick a Cloud' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pick a Cloud: DigitalOcean' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy spawn command' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(buildSpawnCommand('claude', 'digitalocean')))
    expect(screen.getByRole('link', { name: 'View official setup' }).getAttribute('href')).toBe('https://openrouter.ai/spawn/claude/digitalocean')
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Change cloud: DigitalOcean' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Local Machine' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pick a Cloud: Local Machine' }))
    expect(screen.getByRole('button', { name: 'Copy spawn command' }).textContent).toBe('Copy')
    fireEvent.click(screen.getByRole('button', { name: 'Change agent: Claude Code' }))
    expect(screen.getByRole('button', { name: /Claude Code/, pressed: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Codex CLI/ }))
    expect(screen.getByRole('searchbox').getAttribute('value')).toBe('')
    expect(screen.queryByRole('button', { name: 'Copy spawn command' })).toBeNull()
  })
  it('honors the official 79-supported/one-missing matrix and refuses the missing pair', () => {
    const supported = spawnAgents.flatMap(agent => spawnClouds.filter(cloud => isSpawnPairSupported(agent.id, cloud.id)))
    expect(supported).toHaveLength(79)
    expect(() => buildSpawnCommand('t3code', 'sandbox')).toThrow('Unsupported Spawn combination')
    render(<Harness initial={{ agent: 't3code' }} />)
    expect(screen.getByRole('button', { name: 'Pick a Cloud: Local Sandbox' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Pick a Cloud: Local Machine' }).hasAttribute('disabled')).toBe(false)
  })
  it('validates query choices before generating any shell command', () => {
    expect(parseSpawnSearch({ agent: 'codex', cloud: 'local' })).toEqual({ agent: 'codex', cloud: 'local' })
    expect(parseSpawnSearch({ agent: 'codex;echo unsafe', cloud: 'local' })).toEqual({ agent: undefined, cloud: undefined })
    expect(parseSpawnSearch({ agent: 't3code', cloud: 'sandbox' })).toEqual({ agent: 't3code', cloud: undefined })
    expect(parseSpawnSearch({ cloud: 'digitalocean' })).toEqual({ agent: undefined, cloud: undefined })
  })
  it('shows Chinese steps and real local documentation links', () => {
    language.locale = 'zh-CN'
    render(<Harness initial={{ agent: 'codex', cloud: 'local' }} />)
    expect(screen.getByRole('button', { name: '复制 Spawn 命令' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'WheelRouter API 文档' }).getAttribute('href')).toBe('/docs/client-sdks/overview?locale=zh-CN')
    expect(screen.getByText(/使用 OpenRouter 官方 Spawn CLI/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: '工作原理' })).toBeTruthy()
  })
  it('reports clipboard rejection without a success state', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    render(<Harness initial={{ agent: 'codex', cloud: 'local' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy spawn command' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Could not copy'))
    expect(screen.getByRole('button', { name: 'Copy spawn command' }).textContent).toBe('Copy')
  })
})
