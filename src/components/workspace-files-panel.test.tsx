// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WorkspaceFilesPanel } from './workspace-files-panel'
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }))
const fetcher = vi.fn()
const keys = [{ id: 'key-a', name: 'First key' }, { id: 'key-b', name: 'Second key' }]
function reply(filename?: string) { return Response.json({ keys, files: filename ? [{ id: filename, filename, sizeBytes: 4, createdAt: '2026-09-15T00:00:00Z', downloadable: false }] : [], cursor: null, hasMore: false }) }
beforeEach(() => { fetcher.mockReset(); vi.stubGlobal('fetch', fetcher) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('offers API Keys when no eligible key exists without accepting an API secret', async () => {
  fetcher.mockResolvedValue(Response.json({ keys: [], files: [], cursor: null, hasMore: false }))
  const openKeys = vi.fn()
  render(<WorkspaceFilesPanel workspaceId="workspace-a" onOpenKeys={openKeys} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open API Keys' }))
  expect(openKeys).toHaveBeenCalledOnce()
  expect(screen.queryByLabelText('Choose a file')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('ignores a delayed previous-workspace response after workspace switching', async () => {
  let finishOld!: (value: Response) => void
  fetcher.mockImplementation((url: string) => url.includes('workspace-a') ? new Promise<Response>(resolve => { finishOld = resolve }) : Promise.resolve(reply()))
  const view = render(<WorkspaceFilesPanel workspaceId="workspace-a" onOpenKeys={() => {}} />)
  view.rerender(<WorkspaceFilesPanel workspaceId="workspace-b" onOpenKeys={() => {}} />)
  await screen.findByLabelText('API key')
  finishOld(reply('old-secret.txt'))
  await waitFor(() => expect(screen.queryByText('old-secret.txt')).toBeNull())
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes('key_id=')).every(([url]) => String(url).includes('workspace-b'))).toBe(true)
})

it('clears file rows and delete confirmation immediately when key changes', async () => {
  fetcher.mockImplementation((url: string) => Promise.resolve(reply(url.includes('key_id=key-a') ? 'first.txt' : url.includes('key_id=key-b') ? 'second.txt' : undefined)))
  render(<WorkspaceFilesPanel workspaceId="workspace-a" onOpenKeys={() => {}} />)
  await screen.findByText('first.txt')
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'key-b' } })
  expect(screen.queryByText('first.txt')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Confirm delete' })).toBeNull()
  await screen.findByText('second.txt')
  expect(fetcher.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false)
})

it('ignores a previous-key file response after selecting another key', async () => {
  let finishOld!: (value: Response) => void
  fetcher.mockImplementation((url: string) => url.includes('key_id=key-a') ? new Promise<Response>(resolve => { finishOld = resolve }) : Promise.resolve(reply(url.includes('key_id=key-b') ? 'second.txt' : undefined)))
  render(<WorkspaceFilesPanel workspaceId="workspace-a" onOpenKeys={() => {}} />)
  await screen.findByLabelText('API key')
  fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'key-b' } })
  await screen.findByText('second.txt')
  finishOld(reply('old-secret.txt'))
  await waitFor(() => expect(screen.queryByText('old-secret.txt')).toBeNull())
})

it('uploads and deletes using only the selected real key ID and refreshes files', async () => {
  fetcher.mockImplementation((url: string, options?: RequestInit) => Promise.resolve(options?.method ? Response.json({ id: 'first.txt' }) : reply(url.includes('key_id=') ? 'first.txt' : undefined)))
  render(<WorkspaceFilesPanel workspaceId="workspace-a" onOpenKeys={() => {}} />)
  await screen.findByText('first.txt')
  fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [new File(['data'], 'new.txt')] } })
  fireEvent.click(screen.getByRole('button', { name: 'Upload file' }))
  await waitFor(() => expect(fetcher.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(true))
  const posted = fetcher.mock.calls.find(([, options]) => options?.method === 'POST')![1]
  expect(posted.body.get('workspace_id')).toBe('workspace-a')
  expect(posted.body.get('key_id')).toBe('key-a')
  expect(posted.headers).toBeUndefined()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' }).hasAttribute('disabled')).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
  await waitFor(() => expect(fetcher.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(true))
  const deleted = fetcher.mock.calls.find(([, options]) => options?.method === 'DELETE')![1]
  expect(JSON.parse(deleted.body)).toEqual({ workspace_id: 'workspace-a', key_id: 'key-a', file_id: 'first.txt' })
})
