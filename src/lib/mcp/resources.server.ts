// First-cut MCP resource registry + dispatch for the hosted MCP server.
//
// These resources are READ-ONLY and expose only already-public developer docs
// (the same llms.txt / llms-full.txt / OpenAPI content our public docs surface
// serves). They are intentionally unauthenticated for this first cut and wrap
// the existing doc generators — no new data layer.
//
// FOLLOW-UP: per-user auth + an OAuth-minted scoped key (like OpenRouter's
// hosted MCP) belongs here before any resource touches user-scoped, billing, or
// otherwise non-public data. Do not add such resources without that gate.

import {
  createLlmsFullTxt,
  createLlmsTxt,
} from '#/lib/llms-docs.server'
import { createOpenApiDocument } from '#/lib/openapi-contract.server'

// Stable, public base used to render links inside the generated docs. Mirrors
// the base used by the docs_search tool so resource text stays consistent.
const DOCS_ORIGIN = 'https://ai-gateway.example'

export type McpResourceDefinition = {
  uri: string
  name: string
  description: string
  mimeType: string
}

type McpResource = McpResourceDefinition & {
  // Returns the generated document text for this resource.
  read: () => string
}

const resources: Array<McpResource> = [
  {
    uri: 'gateway://docs/llms.txt',
    name: 'llms.txt',
    description:
      'Public llms.txt: the concise WheelRouter product map — core docs and ' +
      'API entrypoints with descriptions and links. Wraps createLlmsTxt().',
    mimeType: 'text/markdown',
    // Wraps createLlmsTxt() from src/lib/llms-docs.server.ts.
    read: () => createLlmsTxt(DOCS_ORIGIN),
  },
  {
    uri: 'gateway://docs/llms-full.txt',
    name: 'llms-full.txt',
    description:
      'Public llms-full.txt: the full developer docs digest — product map plus ' +
      'OpenAI-compatibility notes, request-control validation rules, and the ' +
      'current public API surface. Wraps createLlmsFullTxt().',
    mimeType: 'text/markdown',
    // Wraps createLlmsFullTxt() from src/lib/llms-docs.server.ts (same source
    // the docs_search tool searches).
    read: () => createLlmsFullTxt(DOCS_ORIGIN),
  },
  {
    uri: 'gateway://docs/openapi.json',
    name: 'openapi.json',
    description:
      'Public OpenAPI 3.1 contract for the OpenAI-compatible gateway API ' +
      '(SDK generation + integration checks). Wraps createOpenApiDocument().',
    mimeType: 'application/json',
    // Wraps createOpenApiDocument() from src/lib/openapi-contract.server.ts.
    read: () => JSON.stringify(createOpenApiDocument(DOCS_ORIGIN), null, 2),
  },
]

export class McpResourceError extends Error {}

export function listMcpResources(): Array<McpResourceDefinition> {
  return resources.map(({ uri, name, description, mimeType }) => ({
    uri,
    name,
    description,
    mimeType,
  }))
}

export function readMcpResource(
  uri: unknown,
): { uri: string; mimeType: string; text: string } {
  if (typeof uri !== 'string' || uri.length === 0) {
    throw new McpResourceError('resources/read requires a string "uri"')
  }
  const resource = resources.find((candidate) => candidate.uri === uri)
  if (!resource) {
    throw new McpResourceError(`Unknown resource: ${uri}`)
  }
  return {
    uri: resource.uri,
    mimeType: resource.mimeType,
    text: resource.read(),
  }
}
