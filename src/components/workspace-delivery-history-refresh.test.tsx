// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const listWorkspaceDestinations = vi.fn()
const listWorkspaceDestinationDeliveries = vi.fn()
const listWorkspaceDestinationAuditEvents = vi.fn()
const saveWorkspaceDatadogHttp = vi.fn()
const saveWorkspaceOtlpHttp = vi.fn()
const saveWorkspaceWebhook = vi.fn()
const setWorkspaceDestinationEnabled = vi.fn()
const deleteWorkspaceDestination = vi.fn()
const fetch = vi.fn()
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

function delivery(attemptCount: number) {
  return {
    status: 'delivered', errorCode: null, attemptCount,
    occurredAt: '2026-09-25T09:00:00.000Z',
  }
}

function page(data = [delivery(1)], offset = 0, hasMore = false) {
  return { data, offset, hasMore, limit: 10, totalCount: offset + data.length + (hasMore ? 10 : 0) }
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

beforeEach(() => {
  vi.resetAllMocks()
  fetch.mockRejectedValue(new Error('Unexpected network request in offline history test'))
  vi.stubGlobal('fetch', fetch)
  listWorkspaceDestinations.mockResolvedValue({ data: [{
    id: 'destination_1', name: 'Delivery destination', type: 'webhook', enabled: true,
    lastDeliveryAt: null, lastDeliveryErrorCode: null, lastDeliveryStatus: null,
  }] })
  listWorkspaceDestinationDeliveries.mockResolvedValue(page())
  listWorkspaceDestinationAuditEvents.mockResolvedValue({ data: [], hasMore: false, limit: 25, offset: 0, totalCount: 0 })
})

afterEach(() => {
  cleanup()
  try {
    for (const mutation of [saveWorkspaceDatadogHttp, saveWorkspaceOtlpHttp, saveWorkspaceWebhook, setWorkspaceDestinationEnabled, deleteWorkspaceDestination]) {
      expect(mutation).not.toHaveBeenCalled()
    }
    expect(fetch).not.toHaveBeenCalled()
    expect(listWorkspaceDestinationAuditEvents).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

async function expandHistory() {
  const toggle = await screen.findByRole('button', { name: 'workspaceUi.recentDeliveries' })
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
  if (!panel) throw new Error('Expected expanded delivery history panel')
  return within(panel)
}

function expectRequest(offset: number, workspaceId = 'workspace_1') {
  expect(listWorkspaceDestinationDeliveries).toHaveBeenLastCalledWith({
    data: { workspaceId, destinationId: 'destination_1', limit: 10, offset },
  })
}

it('retries a failed first load in the expanded panel with safe errors and no duplicate pending retry', async () => {
  const retry = deferred<ReturnType<typeof page>>()
  const rawError = 'synthetic private endpoint and database error'
  listWorkspaceDestinationDeliveries
    .mockRejectedValueOnce(new Error(rawError))
    .mockReturnValueOnce(retry.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()

  expect((await history.findByRole('alert')).textContent).toBe('workspaceUi.deliveryHistoryError')
  expect(document.body.innerHTML).not.toContain(rawError)
  const retryButton = history.getByRole('button', { name: 'workspaceUi.retryHistory' })
  fireEvent.click(retryButton)
  fireEvent.click(retryButton)
  expectRequest(0)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(2)
  expect(retryButton.hasAttribute('disabled')).toBe(true)
  expect(history.queryByRole('alert')).toBeNull()

  await act(async () => retry.resolve(page([delivery(7)])))
  expect(history.getByText('workspaceUi.deliveryAttempts: 7')).toBeTruthy()
  expect(history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }).hasAttribute('disabled')).toBe(false)
  expect(history.queryByRole('button', { name: 'workspaceUi.retryHistory' })).toBeNull()
})

it.each(['populated', 'empty'])('refreshes %s history without collapsing the panel', async initial => {
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page(initial === 'empty' ? [] : [delivery(1)]))
    .mockResolvedValueOnce(page([delivery(8)]))
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()
  await history.findByText(initial === 'empty' ? 'workspaceUi.deliveryHistoryEmpty' : 'workspaceUi.deliveryAttempts: 1')

  fireEvent.click(history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }))
  await history.findByText('workspaceUi.deliveryAttempts: 8')
  expectRequest(0)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(2)
  expect(history.getAllByRole('listitem')).toHaveLength(1)
  expect(history.queryByText('workspaceUi.deliveryAttempts: 1')).toBeNull()
  expect(history.queryByText('workspaceUi.deliveryHistoryEmpty')).toBeNull()
  expect(screen.getByRole('button', { name: 'workspaceUi.recentDeliveries' }).getAttribute('aria-expanded')).toBe('true')
})

it('replaces all loaded pages on refresh and resumes pagination from the new first page', async () => {
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page(Array.from({ length: 10 }, () => delivery(1)), 0, true))
    .mockResolvedValueOnce(page(Array.from({ length: 10 }, () => delivery(2)), 10, true))
    .mockResolvedValueOnce(page(Array.from({ length: 10 }, () => delivery(3)), 0, true))
    .mockResolvedValueOnce(page([delivery(4)], 10))
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()
  fireEvent.click(await history.findByRole('button', { name: 'workspaceUi.loadMore' }))
  await history.findAllByText('workspaceUi.deliveryAttempts: 2')
  expectRequest(10)
  expect(history.getAllByRole('listitem')).toHaveLength(20)

  fireEvent.click(history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }))
  await history.findAllByText('workspaceUi.deliveryAttempts: 3')
  expectRequest(0)
  expect(history.getAllByRole('listitem')).toHaveLength(10)
  expect(history.queryByText('workspaceUi.deliveryAttempts: 1')).toBeNull()
  expect(history.queryByText('workspaceUi.deliveryAttempts: 2')).toBeNull()

  fireEvent.click(history.getByRole('button', { name: 'workspaceUi.loadMore' }))
  await history.findByText('workspaceUi.deliveryAttempts: 4')
  expectRequest(10)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(4)
  expect(history.getAllByRole('listitem')).toHaveLength(11)
  expect(history.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
})

it('blocks repeated refresh and load-more clicks while refresh is pending, then replaces rows with empty history', async () => {
  const refresh = deferred<ReturnType<typeof page>>()
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page([delivery(1)], 0, true))
    .mockReturnValueOnce(refresh.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()
  const more = await history.findByRole('button', { name: 'workspaceUi.loadMore' })
  const refreshButton = history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' })

  fireEvent.click(refreshButton)
  fireEvent.click(refreshButton)
  expect(refreshButton.hasAttribute('disabled')).toBe(true)
  const pendingMore = history.queryByRole('button', { name: 'workspaceUi.loadMore' })
  // First-page loading may hide the old rows and pagination entirely.
  if (pendingMore) expect(pendingMore.hasAttribute('disabled')).toBe(true)
  fireEvent.click(pendingMore ?? more)
  expectRequest(0)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(2)

  await act(async () => refresh.resolve(page([])))
  expect(history.getByText('workspaceUi.deliveryHistoryEmpty')).toBeTruthy()
  expect(history.queryAllByRole('listitem')).toHaveLength(0)
  expect(history.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
  expect(history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }).hasAttribute('disabled')).toBe(false)
})

it('blocks refresh and duplicate pagination while load-more is pending', async () => {
  const more = deferred<ReturnType<typeof page>>()
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page([delivery(1)], 0, true))
    .mockReturnValueOnce(more.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()
  const moreButton = await history.findByRole('button', { name: 'workspaceUi.loadMore' })
  fireEvent.click(moreButton)
  const refreshButton = history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' })
  expect(moreButton.hasAttribute('disabled')).toBe(true)
  expect(refreshButton.hasAttribute('disabled')).toBe(true)
  fireEvent.click(moreButton)
  fireEvent.click(refreshButton)
  expectRequest(10)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(2)

  await act(async () => more.resolve(page([delivery(2)], 10)))
  expect(history.getAllByRole('listitem')).toHaveLength(2)
  expect(refreshButton.hasAttribute('disabled')).toBe(false)
})

it('clears pagination errors on refresh, keeps refresh and retry failures safe, and recovers', async () => {
  const rawError = 'synthetic raw failure https://private.invalid/endpoint Authorization=fixture-only'
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page([delivery(1)], 0, true))
    .mockRejectedValueOnce(new Error(rawError))
    .mockRejectedValueOnce(new Error(rawError))
    .mockRejectedValueOnce(new Error(rawError))
    .mockResolvedValueOnce(page([delivery(9)]))
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()
  fireEvent.click(await history.findByRole('button', { name: 'workspaceUi.loadMore' }))
  expect((await history.findByRole('alert')).textContent).toBe('workspaceUi.deliveryHistoryMoreError')

  fireEvent.click(history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }))
  expect((await history.findByRole('alert')).textContent).toBe('workspaceUi.deliveryHistoryError')
  expectRequest(0)
  expect(history.queryByText('workspaceUi.deliveryHistoryMoreError')).toBeNull()
  for (let attempt = 0; attempt < 2; attempt += 1) {
    expect(document.body.innerHTML).not.toContain(rawError)
    expect(document.body.innerHTML).not.toContain('private.invalid')
    const retryButton = history.getByRole('button', { name: 'workspaceUi.retryHistory' })
    expect(retryButton.hasAttribute('disabled')).toBe(false)
    fireEvent.click(retryButton)
    if (attempt === 0) expect((await history.findByRole('alert')).textContent).toBe('workspaceUi.deliveryHistoryError')
  }
  await history.findByText('workspaceUi.deliveryAttempts: 9')
  expectRequest(0)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(5)
  expect(history.queryByRole('alert')).toBeNull()
  expect(history.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
})

it('projects only safe delivery fields from a refreshed page', async () => {
  const privateFields = {
    payload: 'private-payload-fixture', url: 'https://private-delivery.invalid',
    headers: { authorization: 'private-authorization-fixture' },
    model: 'private-model-fixture', generation: 'private-generation-fixture', rawError: 'private-error-fixture',
  }
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce({ ...page(), data: [{ ...delivery(6), ...privateFields, status: 'failed', errorCode: 'private-unrecognized-error-code' }] })
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const history = await expandHistory()
  await history.findByText('workspaceUi.deliveryHistoryEmpty')
  fireEvent.click(history.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }))
  await history.findByText('workspaceUi.deliveryHistoryFailed')
  expect(history.getByText('workspaceUi.deliveryError.unknown')).toBeTruthy()
  expect(history.getByText('workspaceUi.deliveryAttempts: 6')).toBeTruthy()
  for (const value of [...Object.values(privateFields).filter(value => typeof value === 'string'), privateFields.headers.authorization, 'private-unrecognized-error-code']) {
    expect(document.body.innerHTML).not.toContain(value)
  }
})

it.each(['resolve', 'reject'])('isolates an old workspace refresh that later %ss while the new workspace is loading', async outcome => {
  const oldRefresh = deferred<ReturnType<typeof page>>()
  const currentLoad = deferred<ReturnType<typeof page>>()
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce(page([delivery(1)]))
    .mockReturnValueOnce(oldRefresh.promise)
    .mockReturnValueOnce(currentLoad.promise)
  const view = render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  const oldHistory = await expandHistory()
  await oldHistory.findByText('workspaceUi.deliveryAttempts: 1')
  fireEvent.click(oldHistory.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' }))

  view.rerender(<WorkspaceDestinations enabled workspaceId="workspace_2" />)
  await waitFor(() => expect(listWorkspaceDestinations).toHaveBeenLastCalledWith({ data: { workspaceId: 'workspace_2' } }))
  const currentHistory = await expandHistory()
  expectRequest(0, 'workspace_2')
  await act(async () => {
    if (outcome === 'resolve') oldRefresh.resolve(page([delivery(99)], 0, true))
    else oldRefresh.reject(new Error('private-old-workspace-error'))
  })
  expect(currentHistory.queryByText('workspaceUi.deliveryAttempts: 99')).toBeNull()
  expect(currentHistory.queryByRole('alert')).toBeNull()
  expect(document.body.innerHTML).not.toContain('private-old-workspace-error')
  const refreshButton = currentHistory.getByRole('button', { name: 'workspaceUi.refreshDeliveryHistory' })
  expect(refreshButton.hasAttribute('disabled')).toBe(true)
  fireEvent.click(refreshButton)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(3)

  await act(async () => currentLoad.resolve(page([delivery(5)])))
  expect(currentHistory.getByText('workspaceUi.deliveryAttempts: 5')).toBeTruthy()
  expect(currentHistory.queryByText('workspaceUi.deliveryAttempts: 99')).toBeNull()
  expect(currentHistory.queryByRole('alert')).toBeNull()
  expect(currentHistory.queryByRole('button', { name: 'workspaceUi.loadMore' })).toBeNull()
})
