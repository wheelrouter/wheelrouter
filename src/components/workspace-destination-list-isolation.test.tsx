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
const network = vi.fn(() => { throw new Error('Unexpected network request') })
const rawError = 'synthetic private list failure https://private.invalid/internal'
let expectedWebhookSaves = 0

function destination(name: string) {
  return {
    enabled: true, id: 'destination_1', name, type: 'webhook',
    lastDeliveryAt: null, lastDeliveryErrorCode: null, lastDeliveryStatus: null,
  }
}

function list(name: string) {
  return { data: [destination(name)] }
}

function auditPage(actorUserId: string) {
  return {
    data: [{ action: 'disabled', actorUserId, destinationId: 'destination_1', occurredAt: '2026-09-25T01:00:00.000Z' }],
    hasMore: false, limit: 25, offset: 0, totalCount: 1,
  }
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
  return screen.getByRole('button', { name: 'workspaceUi.refreshDestinations' })
}

function expectListPending() {
  expect(screen.getByText('workspaceUi.destinationsLoading').getAttribute('role')).toBe('status')
  expect(refreshButton().hasAttribute('disabled')).toBe(true)
  expect(refreshButton().getAttribute('aria-busy')).toBe('true')
  expect(screen.queryByText('workspaceUi.destinationsEmpty')).toBeNull()
  expect(screen.queryByText('workspaceUi.destinationsLoadError')).toBeNull()
}

beforeEach(() => {
  vi.resetAllMocks()
  expectedWebhookSaves = 0
  vi.stubGlobal('fetch', network)
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  })
  listWorkspaceDestinations.mockResolvedValue(list('Original destination'))
  listWorkspaceDestinationAuditEvents.mockResolvedValue(auditPage('synthetic_actor'))
  for (const mutation of [saveWorkspaceDatadogHttp, saveWorkspaceOtlpHttp, saveWorkspaceWebhook,
    setWorkspaceDestinationEnabled, deleteWorkspaceDestination]) {
    mutation.mockImplementation(() => { throw new Error('Unexpected destination mutation') })
  }
})

afterEach(() => {
  try {
    expect(saveWorkspaceWebhook).toHaveBeenCalledTimes(expectedWebhookSaves)
    for (const mutation of [saveWorkspaceDatadogHttp, saveWorkspaceOtlpHttp,
      setWorkspaceDestinationEnabled, deleteWorkspaceDestination]) expect(mutation).not.toHaveBeenCalled()
    expect(listWorkspaceDestinationDeliveries).not.toHaveBeenCalled()
    expect(network).not.toHaveBeenCalled()
    expect(document.body.innerHTML).not.toContain(rawError)
  } finally {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

const workspaceRaces = (['initial list', 'refresh'] as const).flatMap(request =>
  (['success', 'rejection'] as const).flatMap(staleOutcome =>
    (['pending', 'rows', 'empty', 'error'] as const).map(currentState => ({ request, staleOutcome, currentState }))))

it.each(workspaceRaces)('ignores old $request $staleOutcome while the new workspace has $currentState', async ({ request, staleOutcome, currentState }) => {
  const oldRequest = deferred<ReturnType<typeof list>>()
  const newRequest = deferred<ReturnType<typeof list>>()
  if (request === 'refresh') listWorkspaceDestinations.mockResolvedValueOnce(list('Old workspace destination'))
  listWorkspaceDestinations.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(newRequest.promise)

  const view = render(<WorkspaceDestinations enabled workspaceId="workspace_old" />)
  if (request === 'refresh') {
    await screen.findByText('Old workspace destination')
    fireEvent.click(refreshButton())
  }
  expectListPending()
  view.rerender(<WorkspaceDestinations enabled workspaceId="workspace_new" />)
  expectListPending()
  expect(screen.queryByText('Old workspace destination')).toBeNull()
  expect(listWorkspaceDestinations).toHaveBeenLastCalledWith({ data: { workspaceId: 'workspace_new' } })

  if (currentState !== 'pending') {
    await act(async () => {
      if (currentState === 'error') newRequest.reject(new Error(rawError))
      else newRequest.resolve(currentState === 'empty' ? { data: [] } : list('New workspace destination'))
    })
  }
  const expectCurrentState = () => {
    expect(screen.queryByText('Stale workspace destination')).toBeNull()
    expect(screen.queryByText('Old workspace destination')).toBeNull()
    if (currentState === 'pending') {
      expectListPending()
    } else {
      expect(screen.queryByText('workspaceUi.destinationsLoading')).toBeNull()
      expect(Boolean(screen.queryByText('New workspace destination'))).toBe(currentState === 'rows')
      expect(Boolean(screen.queryByText('workspaceUi.destinationsEmpty'))).toBe(currentState === 'empty')
      expect(Boolean(screen.queryByText('workspaceUi.destinationsLoadError'))).toBe(currentState === 'error')
      const button = screen.getByRole('button', {
        name: currentState === 'error' ? 'workspaceUi.retryDestinations' : 'workspaceUi.refreshDestinations',
      })
      expect(button.hasAttribute('disabled')).toBe(false)
    }
  }
  expectCurrentState()
  await act(async () => {
    if (staleOutcome === 'success') oldRequest.resolve(list('Stale workspace destination'))
    else oldRequest.reject(new Error(rawError))
  })
  expectCurrentState()

  const expectedCalls = request === 'refresh' ? 3 : 2
  if (currentState === 'pending') {
    // A stale finally handler must not unlock the new workspace's pending read.
    fireEvent.click(refreshButton())
    fireEvent.click(refreshButton())
    expect(listWorkspaceDestinations).toHaveBeenCalledTimes(expectedCalls)
    await act(async () => { newRequest.resolve(list('New workspace destination')) })
    expect(screen.getByText('New workspace destination')).toBeTruthy()
    expect(screen.queryByText('workspaceUi.destinationsLoading')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(refreshButton().hasAttribute('disabled')).toBe(false)
  }
  expect(listWorkspaceDestinations.mock.calls).toEqual([
    ...Array.from({ length: expectedCalls - 1 }, () => [{ data: { workspaceId: 'workspace_old' } }]),
    [{ data: { workspaceId: 'workspace_new' } }],
  ])
  expect(listWorkspaceDestinationAuditEvents).not.toHaveBeenCalled()
})

it.each([
  { saveError: false, refreshFails: false },
  { saveError: false, refreshFails: true },
  { saveError: true, refreshFails: false },
  { saveError: true, refreshFails: true },
])('preserves an open draft (save error: $saveError) across root refresh (fails: $refreshFails)', async ({ saveError, refreshFails }) => {
  const refresh = deferred<ReturnType<typeof list>>()
  listWorkspaceDestinations.mockResolvedValueOnce(list('Original destination')).mockReturnValueOnce(refresh.promise)
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  await screen.findByText('Original destination')
  const addWebhook = screen.getByText('Webhook').closest('.or-obs-dest-row')?.querySelector('button')
  if (!addWebhook) throw new Error('Expected the Webhook configuration button')
  fireEvent.click(addWebhook)
  const dialog = screen.getByRole('dialog', { name: 'workspaceUi.addWebhook' })
  const name = within(dialog).getByLabelText<HTMLInputElement>('section.settingsName')
  const url = within(dialog).getByLabelText<HTMLInputElement>('section.settingsWebhookUrl')
  fireEvent.change(name, { target: { value: 'Unsaved synthetic configuration' } })
  fireEvent.change(url, { target: { value: 'https://draft.invalid/webhook' } })
  if (saveError) {
    expectedWebhookSaves = 1
    saveWorkspaceWebhook.mockRejectedValueOnce(new Error(rawError))
    const form = name.closest('form')
    if (!form) throw new Error('Expected the configuration form')
    fireEvent.submit(form)
    expect((await within(dialog).findByRole('alert')).textContent).toBe('workspaceUi.saveError')
    expect(saveWorkspaceWebhook).toHaveBeenCalledWith({ data: {
      workspaceId: 'workspace_1', name: 'Unsaved synthetic configuration',
      url: 'https://draft.invalid/webhook', signingSecret: undefined,
    } })
  }
  const expectDraft = () => {
    expect(screen.getByRole('dialog', { name: 'workspaceUi.addWebhook' })).toBe(dialog)
    expect(name.value).toBe('Unsaved synthetic configuration')
    expect(url.value).toBe('https://draft.invalid/webhook')
    expect(within(dialog).queryByText('workspaceUi.destinationsLoadError')).toBeNull()
    expect(within(dialog).queryByRole('alert')?.textContent ?? null).toBe(saveError ? 'workspaceUi.saveError' : null)
    expect(saveWorkspaceWebhook).toHaveBeenCalledTimes(expectedWebhookSaves)
  }
  fireEvent.click(refreshButton())
  expectListPending()
  expectDraft()
  fireEvent.click(refreshButton())
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2)
  await act(async () => {
    if (refreshFails) refresh.reject(new Error(rawError))
    else refresh.resolve(list('Refreshed destination'))
  })
  expectDraft()
  if (refreshFails) {
    const listError = screen.getByText('workspaceUi.destinationsLoadError')
    expect(listError.getAttribute('role')).toBe('alert')
    expect(dialog.contains(listError)).toBe(false)
    const retry = deferred<ReturnType<typeof list>>()
    listWorkspaceDestinations.mockReturnValueOnce(retry.promise)
    fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryDestinations' }))
    expectListPending()
    expectDraft()
    await act(async () => { retry.resolve(list('Refreshed destination')) })
    expectDraft()
  }
  expect(screen.getByText('Refreshed destination')).toBeTruthy()
  expect(screen.queryByText('workspaceUi.destinationsLoadError')).toBeNull()
  expect(listWorkspaceDestinations.mock.calls).toEqual(Array.from(
    { length: refreshFails ? 3 : 2 }, () => [{ data: { workspaceId: 'workspace_1' } }],
  ))
  expect(listWorkspaceDestinationAuditEvents).not.toHaveBeenCalled()
})

it.each([false, true])('preserves expanded audit history and both filters through root refresh (fails: %s)', async refreshFails => {
  const refresh = deferred<ReturnType<typeof list>>()
  listWorkspaceDestinations.mockResolvedValueOnce(list('Original destination')).mockReturnValueOnce(refresh.promise)
  listWorkspaceDestinationAuditEvents
    .mockResolvedValueOnce(auditPage('initial_actor'))
    .mockResolvedValueOnce(auditPage('action_actor'))
    .mockResolvedValueOnce(auditPage('filtered_actor'))
  render(<WorkspaceDestinations enabled workspaceId="workspace_1" />)
  await screen.findByText('Original destination')
  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.destinationChanges' }))
  await screen.findByText('workspaceUi.destinationChangesActor: initial_actor')
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesActionFilter'), { target: { value: 'disabled' } })
  await screen.findByText('workspaceUi.destinationChangesActor: action_actor')
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesDestinationFilter'), { target: { value: 'destination_1' } })
  await screen.findByText('workspaceUi.destinationChangesActor: filtered_actor')
  const auditToggle = screen.getByRole('button', { name: 'workspaceUi.destinationChanges' })
  const panelId = auditToggle.getAttribute('aria-controls')
  const expectAuditPreserved = () => {
    expect(auditToggle.getAttribute('aria-expanded')).toBe('true')
    expect(auditToggle.getAttribute('aria-controls')).toBe(panelId)
    expect(screen.getByLabelText<HTMLSelectElement>('workspaceUi.destinationChangesActionFilter').value).toBe('disabled')
    expect(screen.getByLabelText<HTMLSelectElement>('workspaceUi.destinationChangesDestinationFilter').value).toBe('destination_1')
    expect(screen.getByText('workspaceUi.destinationChangesActor: filtered_actor')).toBeTruthy()
    expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(3)
  }
  fireEvent.click(refreshButton())
  expectListPending()
  expectAuditPreserved()
  await act(async () => {
    if (refreshFails) refresh.reject(new Error(rawError))
    else refresh.resolve(list('Refreshed destination'))
  })
  expectAuditPreserved()
  if (refreshFails) {
    listWorkspaceDestinations.mockResolvedValueOnce(list('Refreshed destination'))
    fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.retryDestinations' }))
    await screen.findByText('Refreshed destination', { selector: 'strong' })
    expectAuditPreserved()
  }
  expect(screen.getByLabelText<HTMLSelectElement>('workspaceUi.destinationChangesDestinationFilter').value).toBe('destination_1')
  // An explicit audit read still uses the retained filters; root refresh did not issue one.
  fireEvent.click(screen.getByRole('button', { name: 'workspaceUi.refreshDestinationChanges' }))
  await screen.findByText('workspaceUi.destinationChangesActor: synthetic_actor')
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(4)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({ data: {
    workspaceId: 'workspace_1', limit: 25, offset: 0, action: 'disabled', destinationId: 'destination_1',
  } })
  expect(listWorkspaceDestinations).toHaveBeenCalledTimes(refreshFails ? 3 : 2)
})
