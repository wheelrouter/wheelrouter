import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({ findUserIdByApiKey: vi.fn() }))
// Contract tests isolate persistence; the PostgreSQL script exercises the real store.
vi.mock('#/lib/file-storage.server', () => {
  const files = new Map<string, StoredFileMetadata & FileOwner>()
  const owns = (file: FileOwner, owner: FileOwner) => file.userId === owner.userId && file.apiKeyId === owner.apiKeyId && file.workspaceId === owner.workspaceId
  return {
    storeUploadedFile: vi.fn(async (input: Parameters<typeof storeUploadedFile>[0]) => {
      const file = { ...input, source: 'user_upload' as const, sizeBytes: input.bytes.byteLength, createdAt: new Date() }
      files.set(file.id, file)
      return file
    }),
    readStoredFile: vi.fn(async (owner: FileOwner, id: string) => {
      const file = files.get(id)
      return file && owns(file, owner) ? file : null
    }),
    deleteStoredFile: vi.fn(async (owner: FileOwner, id: string) => {
      const file = files.get(id)
      if (!file || !owns(file, owner)) return null
      files.delete(id)
      return { id }
    }),
    listStoredFiles: vi.fn(async (owner: FileOwner, limit: number, cursor?: string) => {
      const rows = [...files.values()].filter(file => owns(file, owner)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
      const cursorIndex = cursor ? rows.findIndex(file => file.id === cursor) : -1
      if (cursor && cursorIndex === -1) return null
      return { files: rows.slice(cursorIndex + 1, cursorIndex + 1 + limit), hasMore: rows.length > cursorIndex + 1 + limit }
    }),
  }
})

import { findUserIdByApiKey } from '#/lib/api-keys.server'
import { storeUploadedFile, type FileOwner, type StoredFileMetadata } from '#/lib/file-storage.server'
import {
  handleFileContentRequest,
  handleFileDeleteRequest,
  handleFileMetadataRequest,
  handleFilesListRequest,
  handleFilesUploadRequest,
} from '#/lib/files-api.server'

type KeyLookup = Awaited<ReturnType<typeof findUserIdByApiKey>>
const keys = new Map<string, KeyLookup>()
let owner: ReturnType<typeof identity>

function identity(userId = randomUUID(), apiKeyId = randomUUID(), workspaceId: string | null = 'workspace_a') {
  return {
    allowedModels: [], apiKeyId, apiKeyName: 'Files fixture', apiKeyHash: 'fixture',
    budgetResetInterval: 'monthly' as const, canManageKeys: false, creatorUserId: userId,
    expiresAt: null, includeByokUsageInLimits: true, lastUsedAt: null,
    monthlyBudgetMicroUsd: null, requestsPerMinute: 60, userId, workspaceId,
  }
}

function request(path = '/files', token: string | null = 'owner', init?: RequestInit) {
  return new Request(`http://gateway.test${path}`, {
    ...init, headers: token ? { authorization: `Bearer ${token}` } : {},
  })
}

async function upload(token = 'owner', filename = 'input.txt', extra: Record<string, string> = {}) {
  const body = new FormData()
  body.set('file', new File(['private fixture content'], filename, { type: 'text/plain' }))
  for (const [key, value] of Object.entries(extra)) body.set(key, value)
  return handleFilesUploadRequest(request('/files', token, { method: 'POST', body }))
}

const protectedOperations = [
  ['list', (req: Request, _id: string) => handleFilesListRequest(req)],
  ['upload', (req: Request, _id: string) => handleFilesUploadRequest(req)],
  ['metadata', handleFileMetadataRequest],
  ['delete', handleFileDeleteRequest],
  ['content', handleFileContentRequest],
] as const

beforeEach(() => {
  keys.clear()
  owner = identity()
  keys.set('owner', owner)
  vi.mocked(findUserIdByApiKey).mockImplementation(async token => keys.get(token) ?? null)
})

describe('uploaded file source and content boundary', () => {
  it('sanitizes persistence errors instead of exposing database details', async () => {
    vi.mocked(storeUploadedFile).mockRejectedValueOnce(new Error('postgres://private password fixture'))
    const response = await upload()
    expect(response.status).toBe(500)
    const body = await response.json()
    expect(body.error.code).toBe('file_storage_unavailable')
    expect(JSON.stringify(body)).not.toContain('password')
  })
  it('marks uploads as non-downloadable and ignores spoofed source/ownership fields', async () => {
    const response = await upload('owner', 'input.txt', { source: 'generated', downloadable: 'true', owner_key: 'other', workspace_id: 'other' })
    const file = await response.json()
    expect(response.status).toBe(200)
    expect(file).toMatchObject({ downloadable: false, filename: 'input.txt', mime_type: 'text/plain', size_bytes: 23, type: 'file' })
    expect(Object.keys(file).sort()).toEqual(['created_at', 'downloadable', 'filename', 'id', 'mime_type', 'size_bytes', 'type'])
    const metadata = await handleFileMetadataRequest(request(), file.id)
    expect(await metadata.json()).toEqual(file)
    const list = await (await handleFilesListRequest(request())).json()
    expect(list.data).toEqual([file])
    const content = await handleFileContentRequest(request(), file.id)
    expect(content.status).toBe(400)
    expect(content.headers.get('content-disposition')).toBeNull()
    const error = await content.json()
    expect(error.error.code).toBe('file_not_downloadable')
    expect(JSON.stringify(error)).not.toContain('private fixture content')
  })

  it('deletes only the owned file and then makes every read return not found', async () => {
    const file = await (await upload()).json()
    expect(await (await handleFileDeleteRequest(request(), file.id)).json()).toEqual({ id: file.id, type: 'file_deleted' })
    for (const handler of [handleFileMetadataRequest, handleFileContentRequest, handleFileDeleteRequest]) {
      const response = await handler(request(), file.id)
      expect(response.status).toBe(404)
      expect((await response.json()).error.code).toBe('file_not_found')
    }
    expect((await (await handleFilesListRequest(request())).json()).data).toEqual([])
  })
})

describe.each(protectedOperations)('%s authentication', (_name, handler) => {
  it.each([
    ['missing', null, 401, 'missing_api_key'],
    ['revoked', null, 401, 'invalid_api_key'],
    ['disabled', { disabled: true }, 403, 'disabled_api_key'],
    ['expired', { expired: true }, 401, 'expired_api_key'],
  ] as const)('rechecks %s credentials before touching file data', async (state, lookup, status, code) => {
    const file = await (await upload()).json()
    keys.set('owner', lookup)
    const response = await handler(request('/files', state === 'missing' ? null : 'owner'), file.id)
    expect(response.status).toBe(status)
    expect((await response.json()).error.code).toBe(code)
    keys.set('owner', owner)
    expect((await handleFileMetadataRequest(request(), file.id)).status).toBe(200)
  })
})

describe('key and workspace isolation', () => {
  it.each(['other_user', 'same_user_other_key', 'same_key_other_workspace'] as const)('hides files from %s', async scenario => {
    const file = await (await upload()).json()
    keys.set('other', scenario === 'other_user' ? identity()
      : scenario === 'same_user_other_key' ? identity(owner.userId)
      : { ...owner, workspaceId: 'workspace_b' })
    expect((await (await handleFilesListRequest(request('/files', 'other'))).json()).data).toEqual([])
    for (const handler of [handleFileMetadataRequest, handleFileContentRequest, handleFileDeleteRequest]) {
      const foreign = await handler(request('/files', 'other'), file.id)
      const missing = await handler(request('/files', 'other'), 'file_missing')
      expect(foreign.status).toBe(404)
      expect(missing.status).toBe(404)
      expect((await foreign.json()).error.code).toBe((await missing.json()).error.code)
    }
    expect((await handleFileMetadataRequest(request(), file.id)).status).toBe(200)
  })

  it('accepts only the key workspace as an explicit listing scope', async () => {
    await upload()
    expect((await (await handleFilesListRequest(request('/files?workspace_id=workspace_a'))).json()).data).toHaveLength(1)
    for (const scope of ['workspace_b', '']) {
      const response = await handleFilesListRequest(request(`/files?workspace_id=${scope}`))
      expect(response.status).toBe(400)
      expect((await response.json()).error.code).toBe('unsupported_workspace_scope')
    }
  })
})

describe('file pagination', () => {
  it('returns deterministic pages without overlap when uploads share a timestamp', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-09-15T00:00:00Z'))
      const ids: string[] = []
      for (let i = 0; i < 3; i++) ids.push((await (await upload('owner', `${i}.txt`)).json()).id)
      const first = await (await handleFilesListRequest(request('/files?limit=2'))).json()
      expect(first.data.map((file: { id: string }) => file.id)).toEqual(ids.sort((a, b) => b.localeCompare(a)).slice(0, 2))
      expect(first.has_more).toBe(true)
      expect(first.first_id).toBe(first.data[0].id)
      expect(first.last_id).toBe(first.cursor)
      const second = await (await handleFilesListRequest(request(`/files?limit=2&cursor=${first.cursor}`))).json()
      expect(second.data.map((file: { id: string }) => file.id)).toEqual(ids.slice(2))
      expect(second.has_more).toBe(false)
      const alias = await (await handleFilesListRequest(request(`/files?limit=2&after=${first.cursor}`))).json()
      expect(alias).toEqual(second)
      const empty = await (await handleFilesListRequest(request(`/files?cursor=${second.cursor}`))).json()
      expect(empty).toEqual({ cursor: null, data: [], first_id: null, last_id: null, has_more: false })
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects foreign, missing and deleted cursors without restarting pagination', async () => {
    const file = await (await upload()).json()
    keys.set('other', identity())
    const foreign = await (await upload('other')).json()
    await handleFileDeleteRequest(request(), file.id)
    for (const cursor of [file.id, foreign.id, 'file_missing']) {
      const response = await handleFilesListRequest(request(`/files?cursor=${cursor}`))
      expect(response.status).toBe(400)
      expect((await response.json()).error.code).toBe('invalid_cursor')
    }
  })

  it.each(['0', '-1', '1.5', 'garbage', '1001', '1e2'])('rejects limit=%s outside the integer contract', async limit => {
    const response = await handleFilesListRequest(request(`/files?limit=${limit}`))
    expect(response.status).toBe(400)
    expect((await response.json()).error.code).toBe('invalid_limit')
  })
})
