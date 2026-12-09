import { containsSourceFragment } from './lib/source-contract'
import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/files-api.server.ts')
const storage = read('src/lib/file-storage.server.ts')
const filesRoute = read('src/routes/files.ts')
const fileRoute = read('src/routes/files/$fileId.ts')
const contentRoute = read('src/routes/files/$fileId/content.ts')

requireIncludes(openapi, [
  'const openRouterFileSchema',
  'const openRouterFileListResponseSchema',
  'const openRouterFileDeleteResponseSchema',
  'const openRouterFileUploadRequestSchema',
  'required: ["cursor", "data", "first_id", "has_more", "last_id"]',
  '"created_at"',
  '"downloadable"',
  '"filename"',
  '"mime_type"',
  '"size_bytes"',
  '"/files": {',
  'operationId: "listFiles"',
  'maximum: 1000',
  'queryParam("cursor", "Cursor file id for pagination.")',
  'workspaceIdQueryParam(',
  'operationId: "uploadFile"',
  '"multipart/form-data"',
  'schema: openRouterFileUploadRequestSchema',
  '"/files/{file_id}": {',
  'operationId: "deleteFile"',
  'operationId: "getFileMetadata"',
  '"/files/{file_id}/content": {',
  'operationId: "downloadFileContent"',
  'binaryResponses("application/octet-stream"',
  '"get /files": [200, 400, 401, 429, 500]',
  '"post /files": [200, 400, 401, 403, 413, 429, 500]',
  '"delete /files/{file_id}": [200, 401, 404, 429, 500]',
  '"get /files/{file_id}": [200, 401, 404, 429, 500]',
  '"get /files/{file_id}/content": [200, 400, 401, 404, 429, 500]',
  '"get /files": ["Files"]',
  '"post /files": ["Files"]',
  '"get /files": "List files"',
  '"post /files": "Upload a file"',
])

requireIncludes(server, [
  'handleFilesListRequest',
  'handleFilesUploadRequest',
  'handleFileMetadataRequest',
  'handleFileDeleteRequest',
  'handleFileContentRequest',
  'authenticateApiRequest(request)',
  'storeUploadedFile',
  'request.formData()',
  'file must be 100MB or smaller.',
  "type: 'file_deleted'",
  'file_not_found',
  'downloadable: false',
  'file_not_downloadable',
  'unsupported_workspace_scope',
])

requireIncludes(storage, ["source: 'user_upload'", '.insert(gatewayFile)', '.delete(gatewayFile)', 'ownedBy(owner)', 'StoredFileReadExecutor'])

requireIncludes(filesRoute, ["createFileRoute('/files')"])
requireIncludes(fileRoute, ["createFileRoute('/files/$fileId')"])
requireIncludes(contentRoute, ["createFileRoute('/files/$fileId/content')"])

if (failures.length > 0) {
  console.error('Files OpenAPI contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Files OpenAPI contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!containsSourceFragment(contents, needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}
