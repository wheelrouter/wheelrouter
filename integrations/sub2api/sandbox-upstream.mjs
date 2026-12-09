import { createServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

// Deterministic upstream protocol fixture, NOT evidence of real model access.
createServer({ key: readFileSync('/fixture/tls/key.pem'), cert: readFileSync('/fixture/tls/cert.pem') }, async (req, res) => {
  if (req.url === '/v1/models') {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ object: 'list', data: [
      { id: 'gpt-4o-mini', object: 'model', owned_by: 'sandbox' },
      { id: 'gpt-image-2', object: 'model', owned_by: 'sandbox' },
    ] }))
    return
  }
  if (!['/v1/responses', '/v1/chat/completions', '/v1/images/generations'].includes(req.url)) { res.writeHead(404).end(); return }
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const id = `resp_sandbox_${randomUUID()}`
    if (req.url === '/v1/images/generations') {
      res.setHeader('content-type', 'application/json')
      res.setHeader('x-request-id', id)
      res.end(JSON.stringify({
        created: Math.floor(Date.now() / 1000),
        data: [{ b64_json: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }],
        usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
      }))
      return
    }
    const output = [{ id: `msg_${randomUUID()}`, type: 'message', role: 'assistant', status: 'completed',
      content: [{ type: 'output_text', text: 'SANDBOX OK', annotations: [] }] }]
    const result = { id, object: 'response', created_at: Math.floor(Date.now() / 1000),
      model: body.model, status: 'completed', output,
      usage: { input_tokens: 20, output_tokens: 5, total_tokens: 25,
        input_tokens_details: { cached_tokens: 6 }, output_tokens_details: { reasoning_tokens: 3 } } }
    res.setHeader('x-request-id', id)
    if (req.url === '/v1/chat/completions') {
      const usage = { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25,
        prompt_tokens_details: { cached_tokens: 6 }, completion_tokens_details: { reasoning_tokens: 3 } }
      const common = { id, created: result.created_at, model: body.model }
      if (!body.stream) {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ ...common, object: 'chat.completion', usage,
          choices: [{ index: 0, message: { role: 'assistant', content: 'SANDBOX OK' }, finish_reason: 'stop' }] }))
      } else {
        res.setHeader('content-type', 'text/event-stream')
        res.write(`data: ${JSON.stringify({ ...common, object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { role: 'assistant', content: 'SANDBOX OK' }, finish_reason: null }] })}\n\n`)
        res.write(`data: ${JSON.stringify({ ...common, object: 'chat.completion.chunk', usage,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`)
        res.end('data: [DONE]\n\n')
      }
      return
    }
    if (!body.stream) {
      res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(result)); return
    }
    res.setHeader('content-type', 'text/event-stream')
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    send('response.created', { response: { ...result, status: 'in_progress', output: [] } })
    send('response.output_item.added', { output_index: 0, item: { ...output[0], status: 'in_progress', content: [] } })
    send('response.content_part.added', { output_index: 0, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } })
    send('response.output_text.delta', { output_index: 0, content_index: 0, delta: 'SANDBOX OK' })
    send('response.output_text.done', { output_index: 0, content_index: 0, text: 'SANDBOX OK' })
    send('response.output_item.done', { output_index: 0, item: output[0] })
    send('response.completed', { response: result })
    res.end()
  } catch { res.writeHead(400).end() }
}).listen(8080, '0.0.0.0')
