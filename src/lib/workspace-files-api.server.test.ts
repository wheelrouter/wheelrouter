import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('#/lib/session.server', () => ({ readCurrentSession: vi.fn() }))
vi.mock('#/lib/workspace-files.server', async importOriginal => {
  const actual = await importOriginal<typeof import('./workspace-files.server')>()
  return { ...actual, readWorkspaceFilesForUser: vi.fn(), uploadWorkspaceFileForUser: vi.fn(), deleteWorkspaceFileForUser: vi.fn() }
})
import { readCurrentSession } from '#/lib/session.server'
import { readWorkspaceFilesForUser, uploadWorkspaceFileForUser, deleteWorkspaceFileForUser } from '#/lib/workspace-files.server'
import { handleWorkspaceFilesRequest } from './workspace-files-api.server'
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(readCurrentSession).mockResolvedValue({ user: { id: 'session-user', name: 'Fixture', email: 'fixture@example.test' } })
})
it('rejects missing sessions before accessing storage', async () => {
  vi.mocked(readCurrentSession).mockResolvedValue(null)
  const result = await handleWorkspaceFilesRequest(new Request('https://gateway.test/api/workspace-files?workspace_id=w'))
  expect(result.status).toBe(401)
  expect(readWorkspaceFilesForUser).not.toHaveBeenCalled()
})
it.each(['POST', 'DELETE'])('rejects cross-origin and absent-origin %s requests', async method => {
  for (const origin of [undefined, 'https://attacker.test']) {
    const result = await handleWorkspaceFilesRequest(new Request('https://gateway.test/api/workspace-files', { method, headers: origin ? { origin } : {} }))
    expect(result.status).toBe(403)
  }
  expect(uploadWorkspaceFileForUser).not.toHaveBeenCalled()
  expect(deleteWorkspaceFileForUser).not.toHaveBeenCalled()
})
it('uses the session identity instead of a client-supplied owner for uploads', async () => {
  const form = new FormData()
  form.set('workspace_id', 'workspace')
  form.set('key_id', 'key')
  form.set('user_id', 'victim')
  form.set('file', new File(['data'], 'file.txt'))
  vi.mocked(uploadWorkspaceFileForUser).mockResolvedValue({ id: 'f', filename: 'file.txt', mimeType: 'text/plain', sizeBytes: 4, createdAt: '', downloadable: false })
  const response = await handleWorkspaceFilesRequest(new Request('https://gateway.test/api/workspace-files', { method: 'POST', headers: { origin: 'https://gateway.test' }, body: form }))
  expect(response.status).toBe(200)
  expect(uploadWorkspaceFileForUser).toHaveBeenCalledWith('session-user', 'workspace', 'key', expect.any(File))
})
it('sanitizes unexpected backend failures', async () => {
  vi.mocked(readWorkspaceFilesForUser).mockRejectedValue(new Error('private database password'))
  const response = await handleWorkspaceFilesRequest(new Request('https://gateway.test/api/workspace-files?workspace_id=w'))
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ code: 'file_storage_unavailable' })
})
it('binds a same-origin deletion to session identity and exact submitted scope', async () => {
  vi.mocked(deleteWorkspaceFileForUser).mockResolvedValue({ id: 'file', type: 'file_deleted' })
  const response = await handleWorkspaceFilesRequest(new Request('https://gateway.test/api/workspace-files', {
    method: 'DELETE', headers: { origin: 'https://gateway.test', 'content-type': 'application/json' },
    body: JSON.stringify({ workspace_id: 'workspace', key_id: 'key', file_id: 'file', user_id: 'victim' }),
  }))
  expect(response.status).toBe(200)
  expect(deleteWorkspaceFileForUser).toHaveBeenCalledWith('session-user', 'workspace', 'key', 'file')
})
