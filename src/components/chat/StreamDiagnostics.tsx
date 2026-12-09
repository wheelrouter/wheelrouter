import type { ChatStreamDiagnostics } from '#/lib/chat/use-chat-completion'

export function StreamDiagnostics({
  diagnostics,
  generationId,
  t,
}: {
  diagnostics: ChatStreamDiagnostics
  generationId: string | null
  t: (key: string) => string
}) {
  const fields = [
    ['chat.streamGeneration', generationId ?? t('chat.streamNotReported')],
    ['chat.streamReceivedBytes', diagnostics.received_bytes],
    ['chat.streamDataEvents', diagnostics.data_event_count],
    ['chat.streamParsedJson', diagnostics.parsed_json_count],
    ['chat.streamDoneReceived', String(diagnostics.done_received)],
    [
      'chat.streamContentType',
      diagnostics.content_type ?? t('chat.streamNotReported'),
    ],
    [
      'chat.streamContentEncoding',
      diagnostics.content_encoding ?? t('chat.streamNotReported'),
    ],
    [
      'chat.streamTransportError',
      diagnostics.transport_error ?? t('chat.streamNoReadError'),
    ],
  ]
  return (
    <div data-chat-stream-diagnostics="true">
      <p>{t('chat.streamEvidenceLocal')}</p>
      <dl>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{t(String(label))}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
