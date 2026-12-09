import { describe, expect, it, vi } from 'vitest'

import {
  FusionRunHistoryClientError,
  createFusionRunHistory,
  deleteFusionRunHistory,
  listFusionRunHistory,
} from './fusion-run-history.client'

const result = (model: string) => ({
  content: `Answer from ${model}`,
  evidence: null,
  error: null,
  model,
  pending: false as const,
  recovery: null,
})
const serverRun = (patch: Record<string, unknown> = {}) => ({
  candidates: [result('openai/gpt-5'), result('anthropic/claude-sonnet-4')],
  createdAt: '2026-09-24T00:00:00.000Z',
  degradationReason: null,
  fused: result('openai/gpt-5'),
  fuserModel: 'openai/gpt-5',
  id: 'fusion_123',
  preset: 'quality',
  prompt: 'Compare these answers.',
  selectedModels: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
  status: 'completed',
  updatedAt: '2026-09-24T00:00:01.000Z',
  userId: 'user_123',
  workspaceId: 'workspace_123',
  ...patch,
})

describe('Fusion run history browser transport', () => {
  it('lists history using an encoded workspace and maps records to UI names', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      data: [serverRun()],
      object: 'fusion_run_list',
    }))
    const [run] = await listFusionRunHistory({
      fetchImplementation,
      workspaceId: 'workspace:team-1',
    })
    expect(fetchImplementation).toHaveBeenCalledWith(
      '/api/fusion/runs?workspace_id=workspace%3Ateam-1',
      expect.objectContaining({ credentials: 'same-origin', method: 'GET' }),
    )
    expect(run).toMatchObject({
      fuser: 'openai/gpt-5',
      selected: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
    })
    expect(run).not.toHaveProperty('userId')
    expect(run).not.toHaveProperty('workspaceId')
  })

  it('posts only the server create shape with JSON and same-origin credentials', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      data: serverRun(),
      object: 'fusion_run',
    }, { status: 201 }))
    const candidates = [result('openai/gpt-5'), result('anthropic/claude-sonnet-4')]
    await createFusionRunHistory({
      candidates,
      degradationReason: null,
      fused: result('openai/gpt-5'),
      fuser: 'openai/gpt-5',
      preset: 'quality',
      prompt: 'Compare these answers.',
      selected: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
      status: 'completed',
      workspaceId: 'workspace_123',
    }, { fetchImplementation })
    const [url, init] = fetchImplementation.mock.calls[0]
    expect(url).toBe('/api/fusion/runs?workspace_id=workspace_123')
    expect(init).toMatchObject({
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      candidates,
      degradationReason: null,
      fused: result('openai/gpt-5'),
      fuserModel: 'openai/gpt-5',
      preset: 'quality',
      prompt: 'Compare these answers.',
      selectedModels: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
      status: 'completed',
    })
  })

  it('deletes an encoded item path and validates the receipt', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      deleted: true,
      id: 'fusion:item',
      object: 'fusion_run_delete_receipt',
    }))
    await expect(deleteFusionRunHistory({
      fetchImplementation,
      id: 'fusion:item',
      workspaceId: 'workspace_123',
    })).resolves.toEqual({ deleted: true, id: 'fusion:item' })
    expect(fetchImplementation).toHaveBeenCalledWith(
      '/api/fusion/runs/fusion%3Aitem?workspace_id=workspace_123',
      expect.objectContaining({ credentials: 'same-origin', method: 'DELETE' }),
    )
  })

  it.each([
    { data: serverRun(), object: 'fusion_run_list' },
    { data: [serverRun({ selectedModels: ['only-one'] })], object: 'fusion_run_list' },
    { data: [serverRun({ keyReference: 'secret/ref' })], object: 'fusion_run_list' },
    { data: [serverRun({ createdAt: 'not-a-date' })], object: 'fusion_run_list' },
  ])('rejects malformed or cross-shaped list payloads', async (payload) => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload))
    await expect(listFusionRunHistory({ fetchImplementation })).rejects.toMatchObject({
      code: 'malformed_response',
    })
  })

  it('returns a typed safe error for non-2xx responses', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      error: 'postgres://secret@internal',
    }, { status: 503 }))
    const failure = listFusionRunHistory({ fetchImplementation })
    await expect(failure).rejects.toBeInstanceOf(FusionRunHistoryClientError)
    await expect(failure).rejects.toMatchObject({ code: 'request_failed', status: 503 })
  })

  it('passes the abort signal through and preserves AbortError identity', async () => {
    const controller = new AbortController()
    const aborted = new DOMException('aborted', 'AbortError')
    const fetchImplementation = vi.fn<typeof fetch>().mockRejectedValue(aborted)
    await expect(listFusionRunHistory({
      fetchImplementation,
      signal: controller.signal,
    })).rejects.toBe(aborted)
    expect(fetchImplementation.mock.calls[0][1]?.signal).toBe(controller.signal)
  })
})
