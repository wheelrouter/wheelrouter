import { createServer, request } from 'node:http'
// Fixed-target incoming proxy; no CONNECT, URL overrides, or outbound relay.
createServer((incoming, response) => {
  if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//') || incoming.method === 'CONNECT') {
    response.writeHead(400).end(); return
  }
  const upstream = request({ hostname: 'sub2api', port: 8080, path: incoming.url,
    method: incoming.method, headers: { ...incoming.headers, host: 'sub2api:8080' } }, result => {
    response.writeHead(result.statusCode ?? 502, result.headers)
    result.pipe(response)
  })
  upstream.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end() })
  incoming.on('aborted', () => upstream.destroy())
  incoming.pipe(upstream)
}).listen(8080, '0.0.0.0')
