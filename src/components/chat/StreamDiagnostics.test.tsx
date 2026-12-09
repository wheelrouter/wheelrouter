// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { StreamDiagnostics } from './StreamDiagnostics'

afterEach(cleanup)

it('renders only local metadata within the existing collapsed details surface', () => {
  const { container } = render(
    <details>
      <summary>Details</summary>
      <StreamDiagnostics
        generationId="generation-evidence"
        diagnostics={{
          received_bytes: 100,
          data_event_count: 3,
          parsed_json_count: 2,
          done_received: false,
          content_type: 'text/event-stream',
          content_encoding: null,
          transport_error: 'read_failed',
        }}
        t={(key) => key}
      />
    </details>,
  )
  expect(container.querySelector('details')?.open).toBe(false)
  expect(container.querySelectorAll('dl > div')).toHaveLength(8)
  expect(screen.getByText('generation-evidence')).toBeTruthy()
  expect(screen.getByText('100')).toBeTruthy()
  expect(screen.getByText('read_failed')).toBeTruthy()
  expect(screen.getByText('chat.streamNotReported')).toBeTruthy()
  expect(screen.getByText('chat.streamEvidenceLocal')).toBeTruthy()
})
