// First-cut hosted MCP (Model Context Protocol) server over HTTP.
//
// Minimal JSON-RPC 2.0 endpoint at POST /api/mcp exposing a few READ-ONLY
// tools backed by our existing public data server fns (model catalog +
// rankings). GET returns a small info/health payload.
//
// AUTH: intentionally public + read-only for this first cut — the advertised
// tools expose only already-public catalog/rankings data. A follow-up should
// add per-user auth and an OAuth-minted scoped key (like OpenRouter's hosted
// MCP) before exposing any user-scoped, billing, or private data. No billing
// or user data is wired here.
//
// This is a first cut and still needs validation against a real MCP client.

import { createFileRoute } from '@tanstack/react-router'

import {
  McpToolError,
  callMcpTool,
  listMcpTools,
} from '#/lib/mcp/tools.server'
import {
  McpResourceError,
  listMcpResources,
  readMcpResource,
} from '#/lib/mcp/resources.server'

const PROTOCOL_VERSION = '2024-11-05'
const SERVER_INFO = { name: 'ai-gateway-mcp', version: '0.1.0' }

// JSON-RPC 2.0 error codes.
const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INTERNAL_ERROR = -32603
// MCP-specific: resource not found (per MCP spec, resources/read failures are
// reported as a JSON-RPC error, not a tool-style isError result).
const RESOURCE_NOT_FOUND = -32002

const NO_STORE_JSON: HeadersInit = {
  'content-type': 'application/json',
  'cache-control': 'no-store',
}

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      GET: handleGet,
      POST: handlePost,
    },
  },
})

function handleGet() {
  return new Response(
    JSON.stringify({
      status: 'ok',
      protocol: 'mcp',
      transport: 'http-jsonrpc',
      protocolVersion: PROTOCOL_VERSION,
      serverInfo: SERVER_INFO,
      endpoint: '/api/mcp',
      note: 'POST JSON-RPC 2.0 requests here. Public read-only tools.',
    }),
    { status: 200, headers: NO_STORE_JSON },
  )
}

async function handlePost({ request }: { request: Request }) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonRpcResponse(errorEnvelope(null, PARSE_ERROR, 'Parse error'))
  }

  if (!isJsonRpcRequest(body)) {
    return jsonRpcResponse(
      errorEnvelope(readId(body), INVALID_REQUEST, 'Invalid Request'),
    )
  }

  const id = body.id ?? null
  const params = (body.params ?? {}) as Record<string, unknown>

  try {
    switch (body.method) {
      case 'initialize':
        return jsonRpcResponse(
          resultEnvelope(id, {
            protocolVersion: PROTOCOL_VERSION,
            serverInfo: SERVER_INFO,
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
            },
          }),
        )

      case 'ping':
        return jsonRpcResponse(resultEnvelope(id, {}))

      // Notifications (e.g. notifications/initialized) carry no id and expect
      // no response body per JSON-RPC / MCP.
      case 'notifications/initialized':
        return new Response(null, { status: 204, headers: NO_STORE_JSON })

      case 'tools/list':
        return jsonRpcResponse(
          resultEnvelope(id, { tools: listMcpTools() }),
        )

      case 'tools/call': {
        const name = params.name
        const args = params.arguments
        try {
          const result = await callMcpTool(name, args)
          return jsonRpcResponse(
            resultEnvelope(id, {
              content: [{ type: 'text', text: JSON.stringify(result) }],
            }),
          )
        } catch (error) {
          if (error instanceof McpToolError) {
            // MCP convention: tool-level failures are reported as a result with
            // isError, not as a JSON-RPC protocol error.
            return jsonRpcResponse(
              resultEnvelope(id, {
                content: [{ type: 'text', text: error.message }],
                isError: true,
              }),
            )
          }
          throw error
        }
      }

      case 'resources/list':
        return jsonRpcResponse(
          resultEnvelope(id, { resources: listMcpResources() }),
        )

      case 'resources/read': {
        try {
          const resource = readMcpResource(params.uri)
          return jsonRpcResponse(
            resultEnvelope(id, {
              contents: [
                {
                  uri: resource.uri,
                  mimeType: resource.mimeType,
                  text: resource.text,
                },
              ],
            }),
          )
        } catch (error) {
          if (error instanceof McpResourceError) {
            // MCP convention: resources/read failures are JSON-RPC errors.
            return jsonRpcResponse(
              errorEnvelope(id, RESOURCE_NOT_FOUND, error.message),
            )
          }
          throw error
        }
      }

      default:
        return jsonRpcResponse(
          errorEnvelope(id, METHOD_NOT_FOUND, `Method not found: ${body.method}`),
        )
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal error'
    return jsonRpcResponse(errorEnvelope(id, INTERNAL_ERROR, message))
  }
}

type JsonRpcRequest = {
  jsonrpc: '2.0'
  method: string
  id?: string | number | null
  params?: unknown
}

function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).jsonrpc === '2.0' &&
    typeof (value as Record<string, unknown>).method === 'string'
  )
}

function readId(value: unknown): string | number | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const id = (value as Record<string, unknown>).id
    if (typeof id === 'string' || typeof id === 'number') {
      return id
    }
  }
  return null
}

function resultEnvelope(id: string | number | null, result: unknown) {
  return { jsonrpc: '2.0' as const, id, result }
}

function errorEnvelope(
  id: string | number | null,
  code: number,
  message: string,
) {
  return { jsonrpc: '2.0' as const, id, error: { code, message } }
}

function jsonRpcResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: NO_STORE_JSON,
  })
}
