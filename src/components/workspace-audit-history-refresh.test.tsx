// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const listWorkspaceDestinations = vi.fn()
const listWorkspaceDestinationDeliveries = vi.fn()
const listWorkspaceDestinationAuditEvents = vi.fn()
const saveWorkspaceDatadogHttp = vi.fn()
const saveWorkspaceOtlpHttp = vi.fn()
const saveWorkspaceWebhook = vi.fn()
const setWorkspaceDestinationEnabled = vi.fn()
const deleteWorkspaceDestination = vi.fn()
const t = (key: string) => key

vi.mock('#/lib/workspace-observability', () => ({
  listWorkspaceDestinations,
  listWorkspaceDestinationDeliveries,
  listWorkspaceDestinationAuditEvents,
  saveWorkspaceDatadogHttp,
  saveWorkspaceOtlpHttp,
  saveWorkspaceWebhook,
  setWorkspaceDestinationEnabled,
  deleteWorkspaceDestination,
}))
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en', t }) }))

const { WorkspaceDestinations } = await import('./workspace-destinations')
const rawError = 'synthetic private endpoint https://private.invalid token=hidden database error'
const mutations = [saveWorkspaceDatadogHttp, saveWorkspaceOtlpHttp, saveWorkspaceWebhook,
  setWorkspaceDestinationEnabled, deleteWorkspaceDestination]
const network = vi.fn(() => { throw new Error('Unexpected network request') })

function event(actorUserId: string) {
  return { action: 'disabled', actorUserId, destinationId: 'destination_1', occurredAt: '2026-09-24T10:00:00.000Z' }
}

function page(actors: string[], offset = 0, hasMore = false) {
  return { data: actors.map(event), offset, hasMore, limit: 25, totalCount: hasMore ? 100 : offset + actors.length }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function refreshButton() {
  return screen.getByRole('button', { name: 'workspaceUi.refreshDestinationChanges' })
}

function actorText(actor: string) {
  return `workspaceUi.destinationChangesActor: ${actor}`
}

async function openHistory() {
  await screen.findByText('First destination')
  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.destinationChanges' }))
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', network)
  listWorkspaceDestinations.mockResolvedValue({ data: [{
    enabled: true, id: 'destination_1', name: 'First destination', type: 'webhook',
    lastDeliveryAt: null, lastDeliveryErrorCode: null, lastDeliveryStatus: null,
  }] })
  listWorkspaceDestinationAuditEvents.mockResolvedValue(page([]))
})

afterEach(() => {
  try {
    for (const mutation of mutations) expect(mutation).not.toHaveBeenCalled()
    expect(listWorkspaceDestinationDeliveries).not.toHaveBeenCalled()
    expect(network).not.toHaveBeenCalled()
    expect(document.body.innerHTML).not.toContain(rawError)
  } finally {
    cleanup()
    vi.unstubAllGlobals()
  }
})

it('retries a first-load failure at offset zero through the explicit safe retry control', async () => {
  listWorkspaceDestinationAuditEvents.mockRejectedValueOnce(new Error(rawError))
    .mockResolvedValueOnce(page(['recovered_actor']))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  expect(screen.queryByRole('button', { name: 'workspaceUi.retryHistory' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'workspaceUi.refreshDestinationChanges' })).toBeNull()
  await openHistory()
  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.destinationChangesError')
  expect(document.body.innerHTML).not.toContain(rawError)

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryHistory' }))
  await screen.findByText(actorText('recovered_actor'))
  expect(listWorkspaceDestinationAuditEvents.mock.calls).toEqual([
    [{ data: { workspaceId: 'workspace_123', limit: 25, offset: 0 } }],
    [{ data: { workspaceId: 'workspace_123', limit: 25, offset: 0 } }],
  ])
  expect(screen.queryByRole('alert')).toBeNull()
  expect(refreshButton().hasAttribute('disabled')).toBe(false)
})

it.each([{ actors: [] }, { actors: ['previous_actor'] }])('refreshes a successful audit result ($actors) and preserves private-field projection', async ({ actors }) => {
  listWorkspaceDestinationAuditEvents.mockResolvedValueOnce(page(actors))
    .mockResolvedValueOnce({ ...page([]), data: [{
      ...event('fresh_actor'), action: 'private-unknown-action',
      config: { secret: 'private-config-secret' }, url: 'https://private.invalid/audit',
      payload: 'private-payload', model: 'private-model', generation: 'private-generation',
      rawError, secret: 'private-secret',
    }] })
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await openHistory()
  await screen.findByText(actors.length ? actorText(actors[0]) : 'workspaceUi.destinationChangesEmpty')
  fireEvent.click(refreshButton())
  await screen.findByText(actorText('fresh_actor'))
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.queryByText(actorText('previous_actor'))).toBeNull()
  expect(screen.getByText('workspaceUi.destinationChange.unknown', { selector: 'strong' })).toBeTruthy()
  for (const privateValue of ['private-unknown-action', 'private-config-secret', 'https://private.invalid/audit',
    'private-payload', 'private-model', 'private-generation', 'private-secret', rawError]) {
    expect(document.body.innerHTML).not.toContain(privateValue)
  }
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({ data: { workspaceId: 'workspace_123', limit: 25, offset: 0 } })
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(2)
})

it('refreshes at offset zero with both filters and replaces all prior pages and the pagination cursor', async () => {
  listWorkspaceDestinationAuditEvents
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(page(['filtered_first'], 0, true))
    .mockResolvedValueOnce(page(['filtered_second'], 25, true))
    .mockResolvedValueOnce(page(['refreshed_first'], 0, true))
    .mockResolvedValueOnce(page(['refreshed_second'], 25))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await openHistory()
  await screen.findByText('workspaceUi.destinationChangesEmpty')
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesActionFilter'), { target: { value: 'disabled' } })
  await screen.findByText('workspaceUi.destinationChangesEmpty')
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesDestinationFilter'), { target: { value: 'destination_1' } })
  await screen.findByText(actorText('filtered_first'))
  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.loadMore' }))
  await screen.findByText(actorText('filtered_second'))
  expect(screen.getAllByRole('listitem')).toHaveLength(2)

  fireEvent.click(refreshButton())
  expect(screen.queryByRole('listitem')).toBeNull()
  await screen.findByText(actorText('refreshed_first'))
  expect(screen.queryByText(actorText('filtered_first'))).toBeNull()
  expect(screen.queryByText(actorText('filtered_second'))).toBeNull()
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.getByRole<HTMLOptionElement>('option', { name: 'workspaceUi.destinationChange.disabled' }).selected).toBe(true)
  expect(screen.getByRole<HTMLOptionElement>('option', { name: 'First destination' }).selected).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.loadMore' }))
  await screen.findByText(actorText('refreshed_second'))
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(listWorkspaceDestinationAuditEvents.mock.calls.slice(2)).toEqual([0, 25, 0, 25].map(offset => [{ data: {
    workspaceId: 'workspace_123', limit: 25, offset, action: 'disabled', destinationId: 'destination_1',
  } }]))
  expect(screen.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
})

it('disables duplicate refreshes, hides old pages while pending, and clears them on safe failure', async () => {
  const refresh = deferred<ReturnType<typeof page>>()
  listWorkspaceDestinationAuditEvents.mockResolvedValueOnce(page(['old_actor'], 0, true))
    .mockImplementationOnce(() => refresh.promise)
    .mockResolvedValueOnce(page([]))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await openHistory()
  await screen.findByText(actorText('old_actor'))
  const button = refreshButton()
  fireEvent.click(button)
  expect(button.hasAttribute('disabled')).toBe(true)
  expect(screen.getByText('workspaceUi.destinationChangesLoading')).toBeTruthy()
  expect(screen.queryByRole('listitem')).toBeNull()
  expect(screen.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
  fireEvent.click(button)
  fireEvent.click(button)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(2)
  await act(async () => { refresh.reject(new Error(rawError)) })
  expect(screen.getByRole('alert').textContent).toBe('workspaceUi.destinationChangesError')
  expect(screen.queryByText(actorText('old_actor'))).toBeNull()
  expect(document.body.innerHTML).not.toContain(rawError)
  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryHistory' }))
  await screen.findByText('workspaceUi.destinationChangesEmpty')
  expect(screen.queryByRole('listitem')).toBeNull()
  expect(screen.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({ data: { workspaceId: 'workspace_123', limit: 25, offset: 0 } })
})

it('prevents refresh and duplicate load-more requests while an audit page is pending', async () => {
  const more = deferred<ReturnType<typeof page>>()
  listWorkspaceDestinationAuditEvents.mockResolvedValueOnce(page(['first_actor'], 0, true))
    .mockImplementationOnce(() => more.promise)
    .mockResolvedValueOnce(page([]))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await openHistory()
  const loadMore = await screen.findByRole('button', { name: 'workspaceUi.loadMore' })
  fireEvent.click(loadMore)
  expect(loadMore.hasAttribute('disabled')).toBe(true)
  expect(refreshButton().hasAttribute('disabled')).toBe(true)
  fireEvent.click(refreshButton())
  fireEvent.click(loadMore)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(2)
  await act(async () => { more.reject(new Error(rawError)) })
  expect(screen.getByRole('alert').textContent).toBe('workspaceUi.destinationChangesMoreError')
  expect(screen.getByText(actorText('first_actor'))).toBeTruthy()
  expect(document.body.innerHTML).not.toContain(rawError)
  expect(refreshButton().hasAttribute('disabled')).toBe(false)
  fireEvent.click(refreshButton())
  expect(screen.queryByRole('alert')).toBeNull()
  await screen.findByText('workspaceUi.destinationChangesEmpty')
  expect(screen.queryByRole('listitem')).toBeNull()
  expect(listWorkspaceDestinationAuditEvents.mock.calls.map(([request]) => request.data.offset)).toEqual([0, 25, 0])
})

it.each([
  ['action', 'success', 'pending'], ['action', 'failure', 'pending'],
  ['destination', 'success', 'pending'], ['destination', 'failure', 'pending'],
  ['workspace', 'success', 'pending'], ['workspace', 'failure', 'pending'],
  ['action', 'success', 'settled'], ['action', 'failure', 'settled'],
  ['destination', 'success', 'settled'], ['destination', 'failure', 'settled'],
  ['workspace', 'success', 'settled'], ['workspace', 'failure', 'settled'],
] as const)('ignores stale refresh %s-scope %s while the current request is %s', async (scope, outcome, currentState) => {
  const stale = deferred<ReturnType<typeof page>>()
  const current = deferred<ReturnType<typeof page>>()
  listWorkspaceDestinationAuditEvents.mockResolvedValueOnce(page(['original_actor']))
    .mockImplementationOnce(() => stale.promise)
    .mockImplementationOnce(() => current.promise)
    .mockResolvedValueOnce(page(['final_actor']))
  const { rerender } = render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await openHistory()
  await screen.findByText(actorText('original_actor'))
  fireEvent.click(refreshButton())
  if (scope === 'workspace') {
    rerender(<WorkspaceDestinations enabled workspaceId="workspace_456" />)
    expect(screen.getByRole('button', { name: 'workspaceUi.destinationChanges' }).getAttribute('aria-expanded')).toBe('false')
    await openHistory()
  } else {
    fireEvent.change(screen.getByLabelText(scope === 'action'
      ? 'workspaceUi.destinationChangesActionFilter' : 'workspaceUi.destinationChangesDestinationFilter'), {
      target: { value: scope === 'action' ? 'disabled' : 'destination_1' },
    })
  }
  const expectedRequest = { data: {
    workspaceId: scope === 'workspace' ? 'workspace_456' : 'workspace_123', limit: 25, offset: 0,
    ...(scope === 'action' ? { action: 'disabled' } : {}),
    ...(scope === 'destination' ? { destinationId: 'destination_1' } : {}),
  } }
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith(expectedRequest)
  if (currentState === 'settled') {
    await act(async () => { current.resolve(page(['current_actor'])) })
    expect(screen.getByText(actorText('current_actor'))).toBeTruthy()
  }
  await act(async () => {
    if (outcome === 'success') stale.resolve(page(['stale_actor'], 0, true))
    else stale.reject(new Error(rawError))
  })
  expect(screen.queryByText(actorText('stale_actor'))).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  if (currentState === 'pending') {
    expect(screen.getByText('workspaceUi.destinationChangesLoading')).toBeTruthy()
    expect(refreshButton().hasAttribute('disabled')).toBe(true)
    fireEvent.click(refreshButton())
    expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(3)
    await act(async () => { current.resolve(page(['current_actor'])) })
  }
  expect(screen.getByText(actorText('current_actor'))).toBeTruthy()
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
  fireEvent.click(refreshButton())
  await screen.findByText(actorText('final_actor'))
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith(expectedRequest)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(4)
})
