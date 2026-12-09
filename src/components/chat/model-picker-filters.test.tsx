// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gatewayModels, type GatewayModel } from '#/lib/ai/models'
import { chatModelPickerMessages } from './model-picker-messages'
import { ModelPickerModal } from './ModelPickerModal'
import { emptyModelPickerFilters, filterPickerModels, groupPickerModels } from './model-picker-filters'

vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => ({ ...chatModelPickerMessages.en, 'chat.addModel': 'Add Model', 'chat.modelPickerSearch': 'Search models', 'chat.modelPickerSearchPlaceholder': 'Search models', 'chat.modelPickerModelsCount': 'models', 'chat.modelPickerNoResults': 'No models found' }[key] ?? key) }) }))
beforeEach(() => {
  const values = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
    clear: () => values.clear(), key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size },
  } })
})
afterEach(cleanup)
const paid: GatewayModel = { ...gatewayModels[0], id: 'openai/paid', name: 'Paid model' }
const free: GatewayModel = { ...paid, id: 'openai/free', name: 'Free model', pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0 } }
const image: GatewayModel = { ...free, id: 'gemini/vision', name: 'Vision model', ownedBy: 'google', provider: 'gemini', capabilities: { ...free.capabilities, input: ['image'], output: ['text'] } }
const auto: GatewayModel = { ...free, id: 'gateway/auto', name: 'Auto', provider: 'gateway' }
const upstreamAuto: GatewayModel = { ...free, id: 'openrouter/auto', name: 'Upstream auto', provider: 'openrouter', upstreamModel: 'openrouter/auto' }

function FocusBoundaryHarness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(true)
  return <><button data-chat-add-model-tab="true" type="button">Before picker</button><ModelPickerModal open={open} query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={() => { onClose(); setOpen(false) }} results={[paid]} selectedModelIds={new Set()} /><button type="button">After picker</button></>
}

function OpenPickerHarness() {
  const [open, setOpen] = useState(false)
  return <><button aria-expanded={open} data-chat-add-model-tab="true" onClick={() => setOpen((current) => !current)} type="button">Open picker</button><ModelPickerModal open={open} query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={() => setOpen(false)} results={[paid]} selectedModelIds={new Set()} /></>
}

describe('Chat model picker filters', () => {
  it('stays open when its trigger transfers focus to the auto-focused search field', () => {
    render(<OpenPickerHarness />)
    const trigger = screen.getByRole('button', { name: 'Open picker' })

    trigger.focus()
    fireEvent.click(trigger)

    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('dialog', { name: 'Add Model' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Search models' }))
  })

  it('combines actual input/output/provider filters and excludes virtual zero-price routers from Free', () => {
    const filters = { ...emptyModelPickerFilters(), free: true }
    expect(filterPickerModels([paid, free, image, auto, upstreamAuto], filters, {}).map((model) => model.id)).toEqual([free.id, image.id])
    expect(filterPickerModels([free, image], { ...filters, input: 'image', output: 'text', provider: 'google' }, {}).map((model) => model.id)).toEqual([image.id])
    expect(filterPickerModels([free, image], { ...filters, output: 'audio' }, {})).toEqual([])
  })
  it('hides only explicitly unavailable models while retaining unknown availability', () => {
    expect(filterPickerModels([paid, free, image], emptyModelPickerFilters(), { [paid.id]: { available: false }, [free.id]: { available: true } }).map((model) => model.id)).toEqual([free.id, image.id])
    expect(filterPickerModels([paid, free], { ...emptyModelPickerFilters(), hideUnavailable: false }, { [paid.id]: { available: false } })).toHaveLength(2)
  })
  it('groups real dates newest first without inventing dates for static models', () => {
    const groups = groupPickerModels([paid, free, image], { [paid.id]: { createdAt: '2026-08-15T00:00:00Z' }, [free.id]: { createdAt: Date.UTC(2026, 8, 2) } }, 'en-US', 'Other models')
    expect(groups.map((group) => group.label)).toEqual(['September 2026', 'August 2026', 'Other models'])
  })
  it('exposes an accessible, keyboard-navigable picker structure', () => {
    const { container } = render(<ModelPickerModal open query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={vi.fn()} results={[paid, free]} selectedModelIds={new Set([free.id])} />)
    expect(screen.getByRole('dialog', { name: 'Add Model' }).id).toBe('chat-model-picker')
    expect(screen.getByRole('searchbox', { name: 'Search models' })).toBeTruthy()
    expect(screen.getByText('2 models').getAttribute('aria-live')).toBe('polite')

    const filterToggle = screen.getByRole('button', { name: 'Filter models' })
    expect(filterToggle.getAttribute('aria-controls')).toBe('chat-model-picker-filters')
    fireEvent.click(filterToggle)
    expect(screen.getByRole('combobox', { name: 'Input' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Output' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Provider' })).toBeTruthy()

    const paidButton = screen.getByRole('button', { name: 'Paid model' })
    const freeButton = screen.getByRole('button', { name: 'Free model' })
    expect(freeButton.getAttribute('data-chat-model-picker-selected')).toBe('true')
    paidButton.focus()
    fireEvent.keyDown(container.querySelector('.chat-model-picker-list')!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(freeButton)
  })
  it('shows discovery inventory but prevents selecting discovery-only models', () => {
    const discovery = { ...paid, id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', discoveryOnly: true as const }
    const onPick = vi.fn()
    render(<ModelPickerModal
      open query="" onQuery={vi.fn()} onPick={onPick} onClose={vi.fn()}
      results={[paid, discovery]} allModels={[paid, discovery]}
      metadata={{ [discovery.id]: { discoveryOnly: true } }}
      selectedModelIds={new Set()}
    />)
    const button = screen.getByRole('button', { name: /Claude Sonnet 4.*Catalog only/ })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.click(button)
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.getByText('2 models')).toBeTruthy()
  })
  it('does not report zero models when account access is unavailable', () => {
    render(<ModelPickerModal open query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={vi.fn()} results={[]} selectedModelIds={new Set()} emptyLabel="Sign in to select models." countLabel="Sign in" />)

    expect(screen.getByText('Sign in').getAttribute('aria-live')).toBe('polite')
    expect(screen.getByText('Sign in to select models.')).toBeTruthy()
    expect(screen.queryByText('0 models')).toBeNull()
  })
  it('closes on Escape and returns focus to the Add Model trigger', () => {
    const onClose = vi.fn()
    render(<><button data-chat-add-model-tab="true" type="button">Open picker</button><ModelPickerModal open query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={onClose} results={[paid]} selectedModelIds={new Set()} /></>)
    const trigger = screen.getByRole('button', { name: 'Open picker' })
    expect(screen.getByRole('searchbox', { name: 'Search models' })).toBe(document.activeElement)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(trigger)
  })
  it('offers a visible Close control that closes and restores trigger focus', () => {
    const onClose = vi.fn()
    render(<><button data-chat-add-model-tab="true" type="button">Open picker</button><ModelPickerModal open query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={onClose} results={[paid]} selectedModelIds={new Set()} /></>)
    const trigger = screen.getByRole('button', { name: 'Open picker' })

    fireEvent.click(screen.getByRole('button', { name: 'Close model picker' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(trigger)
  })
  it('returns focus to the trigger after selecting a model closes the picker', () => {
    const pick = vi.fn()
    function PickerHarness() {
      const [open, setOpen] = useState(true)
      return <><button data-chat-add-model-tab="true" type="button">Open picker</button><ModelPickerModal open={open} query="" onQuery={vi.fn()} onPick={(modelId) => { pick(modelId); setOpen(false) }} onClose={() => setOpen(false)} results={[paid]} selectedModelIds={new Set()} /></>
    }
    render(<PickerHarness />)
    const trigger = screen.getByRole('button', { name: 'Open picker' })
    const option = screen.getByRole('button', { name: 'Paid model' })
    option.focus()

    fireEvent.click(option)

    expect(pick).toHaveBeenCalledWith(paid.id)
    expect(screen.queryByRole('dialog', { name: 'Add Model' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
  it('keeps the picker open while focus moves between controls inside it', () => {
    const onClose = vi.fn()
    render(<ModelPickerModal open query="" onQuery={vi.fn()} onPick={vi.fn()} onClose={onClose} results={[paid]} selectedModelIds={new Set()} />)

    act(() => screen.getByRole('button', { name: 'Filter models' }).focus())

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Add Model' })).toBeTruthy()
  })
  it('dismisses without stealing focus when Tab moves past the picker', () => {
    const onClose = vi.fn()
    render(<FocusBoundaryHarness onClose={onClose} />)
    const after = screen.getByRole('button', { name: 'After picker' })

    act(() => after.focus())

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Add Model' })).toBeNull()
    expect(document.activeElement).toBe(after)
  })
  it('dismisses without stealing focus when Shift+Tab returns to the trigger', () => {
    const onClose = vi.fn()
    render(<FocusBoundaryHarness onClose={onClose} />)
    const trigger = screen.getByRole('button', { name: 'Before picker' })

    act(() => trigger.focus())

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Add Model' })).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
  it('expands filters, retains them while collapsed, selects real models and clears empty filters', () => {
    const pick = vi.fn()
    render(<ModelPickerModal open query="" onQuery={vi.fn()} onPick={pick} onClose={vi.fn()} results={[paid, free, image, auto]} selectedModelIds={new Set()} />)
    expect(screen.queryByRole('button', { name: 'Free' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filter models' }))
    expect(screen.getByRole('button', { name: 'Hide Unavailable' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Free' }))
    expect(screen.queryByRole('button', { name: 'Paid model' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filter models' }))
    expect(screen.queryByRole('combobox', { name: 'Input' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Free model' }))
    expect(pick).toHaveBeenCalledWith(free.id)
    fireEvent.click(screen.getByRole('button', { name: 'Filter models' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Provider' }), { target: { value: 'google' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Input' }), { target: { value: 'text' } })
    expect(screen.getByText('No models found')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('button', { name: 'Paid model' })).toBeTruthy()
  })
  it('pins without selecting, persists per scope and keeps active filters applied', () => {
    const pick = vi.fn()
    const props = { open: true, query: '', onQuery: vi.fn(), onPick: pick, onClose: vi.fn(), results: [paid, free], selectedModelIds: new Set<string>() }
    const { rerender } = render(<ModelPickerModal {...props} storageKey="pins:user-one:workspace-one" />)
    fireEvent.click(screen.getByRole('button', { name: 'Pin model Paid model' }))
    expect(pick).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Pinned (1)' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Paid model' })).toHaveLength(2)
    expect(screen.getByText('2 models')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pinned (1)' }))
    expect(screen.getAllByRole('button', { name: 'Paid model' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Pinned (1)' }))
    expect(screen.getAllByRole('button', { name: 'Paid model' })).toHaveLength(2)
    expect(JSON.parse(window.localStorage.getItem('pins:user-one:workspace-one')!)).toEqual([paid.id])
    fireEvent.click(screen.getByRole('button', { name: 'Filter models' }))
    fireEvent.click(screen.getByRole('button', { name: 'Free' }))
    expect(screen.queryByRole('heading', { name: 'Pinned (1)' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Paid model' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Free' }))
    expect(screen.getByRole('heading', { name: 'Pinned (1)' })).toBeTruthy()
    rerender(<ModelPickerModal {...props} storageKey="pins:user-two:workspace-two" />)
    expect(screen.queryByRole('heading', { name: 'Pinned (1)' })).toBeNull()
    rerender(<ModelPickerModal {...props} storageKey="pins:user-one:workspace-one" />)
    expect(screen.getByRole('heading', { name: 'Pinned (1)' })).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Unpin model Paid model' }).at(-1)!)
    expect(screen.queryByRole('heading', { name: 'Pinned (1)' })).toBeNull()
    expect(pick).not.toHaveBeenCalled()
  })

})
