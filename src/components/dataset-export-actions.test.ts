import { describe, expect, it, vi } from 'vitest'

import { requestDatasetExport } from './dataset-export-actions'

describe('requestDatasetExport', () => {
  it('downloads the server dataset with a bearer API key', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response('{"data":[]}', {
          headers: {
            'content-disposition': 'attachment; filename="app-rankings.json"',
            'content-type': 'application/json',
          },
        }),
    )

    const result = await requestDatasetExport(
      '/datasets/app-rankings?q=agent&subcategory=cli&limit=20',
      '  sk-agw_test  ',
      fetcher,
    )

    expect(fetcher).toHaveBeenCalledWith('/datasets/app-rankings?q=agent&subcategory=cli&limit=20', {
      headers: { Authorization: 'Bearer sk-agw_test' },
    })
    expect(result.filename).toBe('app-rankings.json')
    expect(await result.blob.text()).toBe('{"data":[]}')
  })

  it('surfaces an API error instead of returning an error document as a download', async () => {
    const fetcher = vi.fn(async () => Response.json({ error: { message: 'Invalid API key' } }, { status: 401 }))

    await expect(requestDatasetExport('/datasets/app-rankings?limit=20', 'invalid', fetcher)).rejects.toThrow(
      'Invalid API key',
    )
  })
})
