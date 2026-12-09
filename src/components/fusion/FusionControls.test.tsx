// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { FusionSidebar } from './FusionSidebar'
import { FusionModelPicker } from './FusionModelPicker'
import { gatewayModels } from '#/lib/ai/models'

afterEach(() => cleanup())
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
function SidebarHarness({ running = false }: { running?: boolean }) {
  const [collapsed, setCollapsed] = useState(false)
  return <FusionSidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} onNew={vi.fn()} onSelect={vi.fn()} activeId={null} runs={[]} running={running} zh={false} />
}
describe('Fusion context controls', () => {
  it('has a real empty run state and independently collapses the sidebar', () => {
    render(<SidebarHarness />)
    expect(screen.getByText('No runs yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByRole('button', { name: 'New fusion' })).toBeTruthy()
  })
  it('filters only supplied run records and selects a real run identifier', () => {
    const select = vi.fn()
    render(<FusionSidebar collapsed={false} onToggle={vi.fn()} onNew={vi.fn()} onSelect={select} activeId="b" runs={[{ id: 'a', prompt: 'Summarize code' }, { id: 'b', prompt: 'Plan a trip' }]} running={false} zh />)
    fireEvent.change(screen.getByRole('textbox', { name: '搜索运行记录' }), { target: { value: 'trip' } })
    expect(screen.queryByRole('button', { name: 'Summarize code' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Plan a trip' }))
    expect(select).toHaveBeenCalledWith('b')
  })
  it('prevents switching/new runs while a run is in flight', () => {
    render(<SidebarHarness running />)
    expect(screen.getByRole('button', { name: 'New fusion' }).hasAttribute('disabled')).toBe(true)
  })
  it('searches the actual catalog and passes exact model IDs to selection', () => {
    const choose = vi.fn(), close = vi.fn()
    render(<FusionModelPicker models={gatewayModels} onChoose={choose} onClose={close} zh={false} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Search models' }), { target: { value: 'openai/gpt-4.1-mini' } })
    fireEvent.click(screen.getByRole('button', { name: /GPT-4.1 Mini.*openai\/gpt-4.1-mini/i }))
    expect(choose).toHaveBeenCalledWith('openai/gpt-4.1-mini')
    expect(close).toHaveBeenCalledOnce()
  })
  it('reports a missing match instead of inventing a model', () => {
    render(<FusionModelPicker models={[]} onChoose={vi.fn()} onClose={vi.fn()} zh />)
    expect(screen.getByText('没有匹配的模型。')).toBeTruthy()
    expect(screen.getByRole('button', { name: '关闭模型选择器' })).toBeTruthy()
  })
})
