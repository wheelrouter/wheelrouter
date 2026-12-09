// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const listWorkspaceDestinations = vi.fn()
const listWorkspaceDestinationDeliveries = vi.fn()
const listWorkspaceDestinationAuditEvents = vi.fn()
const saveWorkspaceDatadogHttp = vi.fn()
const saveWorkspaceOtlpHttp = vi.fn()
const saveWorkspaceWebhook = vi.fn()
const setWorkspaceDestinationEnabled = vi.fn()
const deleteWorkspaceDestination = vi.fn()
const fetchDenied = vi.fn()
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
vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({ locale: 'en', t }),
}))

const { WorkspaceDestinations } = await import('./workspace-destinations')
const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')

function destination(id: string, name: string) {
  return {
    id,
    name,
    enabled: true,
    type: 'webhook',
    lastDeliveryAt: null,
    lastDeliveryErrorCode: null,
    lastDeliveryStatus: null,
  }
}

type ListResult = { data: ReturnType<typeof destination>[] }

function deferredList() {
  let resolve!: (value: ListResult) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<ListResult>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const forbiddenCalls = [
  listWorkspaceDestinationDeliveries,
  listWorkspaceDestinationAuditEvents,
  saveWorkspaceDatadogHttp,
  saveWorkspaceOtlpHttp,
  saveWorkspaceWebhook,
  setWorkspaceDestinationEnabled,
  deleteWorkspaceDestination,
  fetchDenied,
]

beforeEach(() => {
  vi.resetAllMocks()
  for (const mock of forbiddenCalls) {
    mock.mockImplementation(() => {
      throw new Error('Only the mocked destination list read is allowed')
    })
  }
  vi.stubGlobal('fetch', fetchDenied)
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  })
  listWorkspaceDestinations.mockResolvedValue({ data: [] })
})

afterEach(() => {
  cleanup()
  try {
    for (const mock of forbiddenCalls) expect(mock).not.toHaveBeenCalled()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    for (const [name, descriptor] of [['showModal', originalShowModal], ['close', originalClose]] as const) {
      if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
      else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
    }
  }
})

function expectLoading() {
  expect(screen.getByText('workspaceUi.destinationsLoading')).toBeTruthy()
  expect(screen.queryByText('workspaceUi.destinationsEmpty')).toBeNull()
}

function expectSuccessfulList() {
  expect(screen.queryByText('workspaceUi.destinationsLoading')).toBeNull()
  expect(screen.queryByText('workspaceUi.destinationsLoadError')).toBeNull()
  expect(screen.queryByRole('button', { name: 'workspaceUi.retryDestinations' })).toBeNull()
  expect(screen.getByRole('button', { name: 'workspaceUi.refreshDestinations' }).hasAttribute('disabled')).toBe(false)
}

it('recovers from the first list failure through retry and clears the old error', async () => {
  const initial = deferredList()
  const retry = deferredList()
  listWorkspaceDestinations
    .mockReturnValueOnce(initial.promise)
    .mockReturnValueOnce(retry.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  expectLoading()
  expect(screen.queryByText('workspaceUi.destinationsLoadError')).toBeNull()
  await act(async () => initial.reject(new Error('synthetic private list failure')))
  expect(screen.getByRole('alert').textContent).toBe('workspaceUi.destinationsLoadError')
  expect(screen.queryByText('workspaceUi.destinationsLoading')).toBeNull()
  expect(screen.queryByText('workspaceUi.destinationsEmpty')).toBeNull()
  expect(document.body.innerHTML).not.toContain('synthetic private list failure')

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryDestinations' }))
  expectLoading()
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2)
  expect(listWorkspaceDestinations).toHaveBeenNthCalledWith(2, { data: { workspaceId: 'workspace_123' } })
  await act(async () => retry.resolve({ data: [destination('recovered', 'Recovered destination')] }))

  expect(screen.getByText('Recovered destination')).toBeTruthy()
  expectSuccessfulList()
  expect(screen.queryByText('workspaceUi.destinationsEmpty')).toBeNull()
  expect(screen.queryByText('workspaceUi.saveError')).toBeNull()
})

it('shows empty only after success, including a successful empty retry after refresh failure', async () => {
  const initial = deferredList()
  const refresh = deferredList()
  const retry = deferredList()
  listWorkspaceDestinations
    .mockReturnValueOnce(initial.promise)
    .mockReturnValueOnce(refresh.promise)
    .mockReturnValueOnce(retry.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  expectLoading()
  await act(async () => initial.resolve({ data: [] }))
  expect(screen.getByText('workspaceUi.destinationsEmpty')).toBeTruthy()
  expectSuccessfulList()

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.refreshDestinations' }))
  expectLoading()
  await act(async () => refresh.reject(new Error('synthetic refresh failure')))
  expect(screen.getByRole('alert').textContent).toBe('workspaceUi.destinationsLoadError')
  expect(screen.queryByText('workspaceUi.destinationsEmpty')).toBeNull()
  expect(screen.queryByText('workspaceUi.destinationsLoading')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryDestinations' }))
  expectLoading()
  await act(async () => retry.resolve({ data: [] }))
  expect(screen.getByText('workspaceUi.destinationsEmpty')).toBeTruthy()
  expectSuccessfulList()
  expect(listWorkspaceDestinations.mock.calls).toEqual([
    [{ data: { workspaceId: 'workspace_123' } }],
    [{ data: { workspaceId: 'workspace_123' } }],
    [{ data: { workspaceId: 'workspace_123' } }],
  ])
})

it('refreshes the root list with updated rows using only its read function', async () => {
  const refresh = deferredList()
  listWorkspaceDestinations
    .mockResolvedValueOnce({ data: [destination('same-id', 'Original destination'), destination('removed', 'Removed destination')] })
    .mockReturnValueOnce(refresh.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Original destination')

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.refreshDestinations' }))
  expectLoading()
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2)
  expect(listWorkspaceDestinations).toHaveBeenLastCalledWith({ data: { workspaceId: 'workspace_123' } })
  await act(async () => refresh.resolve({ data: [destination('same-id', 'Updated destination'), destination('added', 'Added destination')] }))

  expect(screen.getByText('Updated destination')).toBeTruthy()
  expect(screen.getByText('Added destination')).toBeTruthy()
  expect(screen.queryByText('Original destination')).toBeNull()
  expect(screen.queryByText('Removed destination')).toBeNull()
  expectSuccessfulList()
})

it.each(['refresh', 'retry'] as const)('suppresses duplicate %s clicks while its list read is pending', async (action) => {
  const pending = deferredList()
  if (action === 'retry') listWorkspaceDestinations.mockRejectedValueOnce(new Error('synthetic initial failure'))
  else listWorkspaceDestinations.mockResolvedValueOnce({ data: [destination('original', 'Original destination')] })
  listWorkspaceDestinations.mockReturnValueOnce(pending.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  const button = await screen.findByRole('button', {
    name: action === 'retry' ? 'workspaceUi.retryDestinations' : 'workspaceUi.refreshDestinations',
  })
  if (action === 'refresh') await screen.findByText('Original destination')

  act(() => {
    fireEvent.click(button)
    fireEvent.click(button)
    fireEvent.click(button)
  })
  expectLoading()
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2)
  for (const control of screen.getAllByRole('button', { name: /workspaceUi\.(refreshDestinations|retryDestinations)/ })) {
    fireEvent.click(control)
  }
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2)
  await act(async () => pending.resolve({ data: [destination('settled', 'Settled destination')] }))
  expect(screen.getByText('Settled destination')).toBeTruthy()
  expectSuccessfulList()

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.refreshDestinations' }))
  await screen.findByText('workspaceUi.destinationsEmpty')
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(3)
})

it.each([
  new Error('synthetic-password https://private.example.invalid/path?token=synthetic-token'),
  'synthetic-password https://private.example.invalid/path?token=synthetic-token',
  { message: 'synthetic-password', details: { endpoint: 'https://private.example.invalid', token: 'synthetic-token' } },
])('renders only the fixed list error for rejected value %#', async (failure) => {
  listWorkspaceDestinations.mockRejectedValueOnce(failure)
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.destinationsLoadError')
  expect(screen.getByRole('button', { name: 'workspaceUi.retryDestinations' })).toBeTruthy()
  expect(screen.queryByText('workspaceUi.saveError')).toBeNull()
  for (const privateDetail of ['synthetic-password', 'private.example.invalid', 'synthetic-token']) {
    expect(document.body.innerHTML).not.toContain(privateDetail)
  }
})

it('keeps a list failure separate from the add-destination modal', async () => {
  listWorkspaceDestinations.mockRejectedValueOnce(new Error('synthetic list failure'))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('workspaceUi.destinationsLoadError')
  const addWebhook = screen.getByText('Webhook').closest('.or-obs-dest-row')?.querySelector('button')
  if (!addWebhook) throw new Error('Expected the Webhook add button')
  fireEvent.click(addWebhook)

  const dialog = screen.getByRole('dialog', { name: 'workspaceUi.addWebhook' })
  expect(within(dialog).queryByRole('alert')).toBeNull()
  expect(screen.getByText('workspaceUi.destinationsLoadError').closest('dialog')).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'workspaceUi.cancel' }))
  expect(screen.getByRole('alert').textContent).toBe('workspaceUi.destinationsLoadError')

  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryDestinations' }))
  await screen.findByText('workspaceUi.destinationsEmpty')
  expectSuccessfulList()
})

it.each(['success', 'failure'] as const)('ignores stale workspace %s after the current workspace list succeeds', async (outcome) => {
  const stale = deferredList()
  listWorkspaceDestinations
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce({ data: [destination('current', 'Current workspace destination')] })
  const view = render(<WorkspaceDestinations enabled workspaceId="workspace_old" />)
  expectLoading()
  view.rerender(<WorkspaceDestinations enabled workspaceId="workspace_current" />)
  await screen.findByText('Current workspace destination')

  await act(async () => {
    if (outcome === 'success') stale.resolve({ data: [destination('stale', 'Stale workspace destination')] })
    else stale.reject(new Error('synthetic stale workspace failure'))
  })
  expect(screen.getByText('Current workspace destination')).toBeTruthy()
  expect(screen.queryByText('Stale workspace destination')).toBeNull()
  expectSuccessfulList()
  expect(listWorkspaceDestinations.mock.calls).toEqual([
    [{ data: { workspaceId: 'workspace_old' } }],
    [{ data: { workspaceId: 'workspace_current' } }],
  ])
})
