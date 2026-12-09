import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { getAuthCookie } from './auth.ts'
import { baseUrl, configureFetchProxy } from './http.ts'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

const args = new Set(process.argv.slice(2))
const emitJson = args.has('--json')
const checkedAt = new Date().toISOString()
const jsonArtifactPath =
  '.artifacts/automation/openrouter-chat-rooms-sync-smoke.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-chat-rooms-sync-smoke.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-chat-rooms-sync-smoke.csv'

configureFetchProxy()

const assertions: Array<Assertion> = []
const roomId = `chat-room-sync-smoke-${Date.now()}`

try {
  const cookie = await getAuthCookie({})
  await syncRoom(cookie)
  await listRooms(cookie, true)
  await deleteRoom(cookie)
  await listRooms(cookie, false)
} catch (error) {
  record('chat_rooms_sync_unhandled_error', false, {
    message: error instanceof Error ? error.message : String(error),
  })
}

const failedAssertions = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: 'openrouter',
  checked_at: checkedAt,
  entry_urls: ['/chat'],
  object: 'chat_rooms_sync_smoke',
  ready: failedAssertions.length === 0,
  room_id: roomId,
  status: failedAssertions.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
}

writeArtifacts(artifact)

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`)
} else {
  process.stdout.write(
    `chat-rooms-sync smoke ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  )
}

if (!artifact.ready) {
  process.exitCode = 1
}

async function syncRoom(cookie: string) {
  const response = await fetch(`${baseUrl}/api/chat/rooms`, {
    body: JSON.stringify({
      rooms: [
        {
          id: roomId,
          messages: [
            {
              content: 'Smoke test account-synced Chat room.',
              createdAt: checkedAt,
              id: `${roomId}-message`,
              role: 'user',
              status: 'sent',
            },
          ],
          modelIds: ['openai/gpt-4.1-mini'],
          title: 'Chat room sync smoke',
          updatedAt: checkedAt,
        },
      ],
    }),
    headers: {
      cookie,
      'content-type': 'application/json',
      origin: new URL(baseUrl).origin,
    },
    method: 'POST',
  })
  const body = (await readJsonOrText(response)) as Record<string, unknown>

  record('sync_chat_room_status', response.ok, { status: response.status })
  record(
    'sync_chat_room_object',
    body.object === 'chat_room_sync_receipt',
    body,
  )
  record(
    'sync_chat_room_policy_no_key_storage',
    isSyncPolicyWithoutKeyStorage(body.sync_policy),
    body.sync_policy,
  )
  record(
    'sync_chat_room_summary',
    isRecord(body.summary) && body.summary.synced_rooms === 1,
    body.summary,
  )
}

async function listRooms(cookie: string, shouldContainRoom: boolean) {
  const response = await fetch(`${baseUrl}/api/chat/rooms`, {
    headers: { cookie },
  })
  const body = (await readJsonOrText(response)) as Record<string, unknown>
  const rooms = Array.isArray(body.rooms) ? body.rooms : []
  const containsRoom = rooms.some(
    (room) => isRecord(room) && room.id === roomId,
  )

  record(
    shouldContainRoom ? 'list_chat_rooms_contains_room' : 'list_chat_rooms_deleted_room',
    response.ok && containsRoom === shouldContainRoom,
    { contains_room: containsRoom, status: response.status },
  )
  record(
    'list_chat_rooms_object',
    body.object === 'chat_room_list',
    { object: body.object },
  )
}

async function deleteRoom(cookie: string) {
  const response = await fetch(`${baseUrl}/api/chat/rooms`, {
    body: JSON.stringify({ id: roomId }),
    headers: {
      cookie,
      'content-type': 'application/json',
      origin: new URL(baseUrl).origin,
    },
    method: 'DELETE',
  })
  const body = (await readJsonOrText(response)) as Record<string, unknown>

  record('delete_chat_room_status', response.ok, { status: response.status })
  record(
    'delete_chat_room_object',
    body.object === 'chat_room_delete_receipt' && body.deleted === true,
    body,
  )
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isSyncPolicyWithoutKeyStorage(value: unknown) {
  return (
    isRecord(value) &&
    value.stores_api_keys === false &&
    value.stores_authorization_headers === false &&
    value.stores_messages === true
  )
}

async function readJsonOrText(response: Response) {
  const text = await response.text()
  if (!text) return {}

  try {
    return JSON.parse(text) as unknown
  } catch {
    return { text }
  }
}

function writeArtifacts(payload: typeof artifact) {
  writeJson(jsonArtifactPath, payload)
  writeText(markdownArtifactPath, renderMarkdown(payload))
  writeText(csvArtifactPath, renderCsv(payload.assertions))
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function renderMarkdown(payload: typeof artifact) {
  return [
    '# Chat Rooms Sync Smoke',
    '',
    `- Status: ${payload.status}`,
    `- Ready: ${payload.ready}`,
    `- Room id: ${payload.room_id}`,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...payload.assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n')
}

function renderCsv(rows: Array<Assertion>) {
  return [
    'assertion,passed',
    ...rows.map((row) => `${escapeCsv(row.name)},${row.passed ? 'yes' : 'no'}`),
    '',
  ].join('\n')
}

function escapeCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
