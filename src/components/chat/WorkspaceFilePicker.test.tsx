// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }))

import { WorkspaceFilePicker } from './WorkspaceFilePicker'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('lists owned workspace files and returns a reference without downloading content', async () => {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const url = new URL(String(input), 'https://gateway.test')
    return url.searchParams.has('key_id')
      ? Response.json({ keys: [{ id: 'key_1', name: 'Default key' }], files: [{ id: 'file_1', filename: 'diagram.png', mimeType: 'image/png', sizeBytes: 12, createdAt: '', downloadable: false }], cursor: null, hasMore: false })
      : Response.json({ keys: [{ id: 'key_1', name: 'Default key' }], files: [], cursor: null, hasMore: false })
  })
  vi.stubGlobal('fetch', fetchMock)
  const onSelect = vi.fn()
  const onClose = vi.fn()
  render(<WorkspaceFilePicker acceptedKinds={['image']} attachments={[]} onClose={onClose} onSelect={onSelect} workspaceId="workspace_1" />)

  await waitFor(() => expect(screen.getByText('diagram.png')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))

  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
    filename: 'diagram.png', kind: 'image', workspaceFile: { fileId: 'file_1', keyId: 'key_1' },
  }))
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
