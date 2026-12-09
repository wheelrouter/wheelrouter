# Chatroom 重构（子项目 B）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把站内 `/chat` 重构成对标 OpenRouter `/chat` 的多模型对比 Playground，并让登录用户零代码（首次发送自动建隐藏平台 key）即可聊成功。

**Architecture:** 完全重写前端：把现有 3299 行单体 `src/routes/chat.tsx` 拆成薄路由 + `src/components/chat/*` 组件 + `src/lib/chat/*` 客户端 hooks/纯逻辑；新增一处后端（自动建平台 key 的 server 函数 + 会话态端点）；复用现有网关/房间/计费后端。8 个 chat 契约同步重写以对齐新结构。

**Tech Stack:** TanStack Start (React 19, 文件路由) · Drizzle/PostgreSQL · Better Auth · Tailwind · Vitest · TypeScript · 契约脚本(tsx 字符串匹配)。

## Global Constraints

- 不使用 Prisma；统一 Drizzle。金额一律 micro-USD 整数。信用点/用量账本式、不做破坏性更新。
- 路由薄；业务逻辑入 `src/lib/*.server.ts`（服务端）/ `src/lib/chat/*`（客户端纯逻辑/ hooks）。
- 模块导入别名为 `#/...`（如 `#/lib/...`、`#/db`）。
- API key 明文格式 `sk-agw_...`；存储仅存 `sha256` 哈希（`hashApiKey`）。
- 平台 key 命名常量 `CHAT_PLATFORM_KEY_NAME = '__chat_platform__'`（全计划统一）。
- 所有用户可见文案走 i18n（`#/lib/i18n` 的 `useI18n` / `t(...)`），中英双语。
- 日常工作不提交/部署，除非用户要求；本计划每个 Task 末尾的 commit 是给执行者的，执行时按用户节奏。
- 验证用最小手段：纯逻辑用 Vitest（`npm test -- <file>`）；UI/集成用对应 `*:check` 契约脚本；不跑全量 release gate。
- **类型检查现实**：本项目无 `typecheck` 脚本，且 `npx tsc --noEmit` 当前有约 143 个既有类型错误（项目用 vite/esbuild 构建、不做 tsc 门禁）。故本计划的"类型检查"=只确认**我们自己的 chat 文件无 tsc 错误**，命令统一为：`npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`，期望输出仅 `no chat-file tsc errors`。
- 视觉目标 = 用户提供的 OpenRouter `/chat` 真实截图（空状态 + 对话中状态），记录在 spec `2026-06-24-chatroom-refactor-design.md` §2。

## 复用的现有后端（不改）

- `POST /v1/chat/completions`：流式，body `{ model, messages, stream:true, stream_options:{include_usage:true}, max_tokens }`，headers `authorization: Bearer <key>` / `http-referer` / `x-openrouter-title`。
- `GET/POST/DELETE /api/chat/rooms` → `#/lib/chat-rooms.server`（`listChatRoomsForRequest` / `syncChatRoomsForRequest` / `deleteChatRoomForRequest`）。
- `#/lib/api-keys.server`：`createApiKeyForUser(userId, input)` 返回 `{ ...controlRow, plaintextKey }`；`hashApiKey`。
- `#/lib/session.server`：`readCurrentSession()` → `{ user:{ id,name,email } } | null`。
- `#/lib/credits.server`：`getCreditSummaryForUser(userId)` → `{ data:{ balance_micro_usd, balance, ... } }`。
- `#/lib/ai/models`：`findGatewayModel(id)`、`estimateModelCostMicroUsd({model,promptTokens,completionTokens})`、`gatewayModels`、`model.pricing.inputPerMillionUsd/outputPerMillionUsd`。

## File Structure（创建/修改总览）

| 文件 | 职责 |
|------|------|
| `src/lib/chat/cost-estimate.ts` (新) | 纯函数：token 粗估、请求花费预估、格式化 |
| `src/lib/chat/cost-estimate.test.ts` (新) | 上面的 Vitest 单测 |
| `src/lib/chat-key.server.ts` (新) | `ensureChatPlatformKeyForCurrentUser()` 自动建/轮换隐藏平台 key |
| `src/routes/api/chat/session-key.ts` (新) | `GET /api/chat/session-key` 会话态下发平台 key |
| `src/lib/chat/use-session-chat-key.ts` (新) | 客户端 hook：取/缓存平台 key |
| `src/lib/chat/use-chat-rooms.ts` (新) | 从 chat.tsx 搬出的房间状态/同步逻辑 |
| `src/lib/chat/use-chat-completion.ts` (新) | 搬出的发送/流式/重试/生命周期逻辑（含被契约断言的类型与函数） |
| `src/lib/chat/use-advanced-params.ts` (新) | temperature/top_p/max_tokens 面板状态 |
| `src/components/chat/*` (新) | `ChatSidebar` `ModelTabs` `ModelPickerModal` `EmptyState` `CompareColumns` `MessageBubble` `Composer` `AdvancedParamsPanel` `BalanceBadge` `CostEstimate` |
| `src/routes/chat.tsx` (重写) | 仅装配上述组件/hooks |
| `src/lib/i18n.tsx` (改) | 新增 chat 文案键 |
| `scripts/check-chat-*.ts` ×8 (改) | 重写断言以对齐新文件结构 |

---

## Phase 1 · 纯逻辑：花费预估（最独立，先做）

### Task 1: 花费预估纯模块

**Files:**
- Create: `src/lib/chat/cost-estimate.ts`
- Test: `src/lib/chat/cost-estimate.test.ts`

**Interfaces:**
- Consumes: `findGatewayModel`, `estimateModelCostMicroUsd` from `#/lib/ai/models`.
- Produces:
  - `estimateTokenCount(text: string): number`
  - `estimateChatRequestCostMicroUsd(input: { modelId: string; promptText: string; maxTokens: number }): number | null`
  - `formatCostEstimateUsd(microUsd: number): string`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/chat/cost-estimate.test.ts
import { describe, expect, it } from 'vitest'

import {
  estimateChatRequestCostMicroUsd,
  estimateTokenCount,
  formatCostEstimateUsd,
} from '#/lib/chat/cost-estimate'

describe('chat cost estimate', () => {
  it('estimates token count at ~4 chars per token', () => {
    expect(estimateTokenCount('')).toBe(0)
    expect(estimateTokenCount('abcd')).toBe(1)
    expect(estimateTokenCount('abcde')).toBe(2)
  })

  it('formats micro USD as 4-decimal dollars', () => {
    expect(formatCostEstimateUsd(0)).toBe('$0.0000')
    expect(formatCostEstimateUsd(1_250_000)).toBe('$1.2500')
  })

  it('returns null for unknown models', () => {
    expect(
      estimateChatRequestCostMicroUsd({
        modelId: 'does/not-exist',
        promptText: 'hello',
        maxTokens: 100,
      }),
    ).toBeNull()
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test -- src/lib/chat/cost-estimate.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```ts
// src/lib/chat/cost-estimate.ts
import { estimateModelCostMicroUsd, findGatewayModel } from '#/lib/ai/models'

// 粗估：约 4 个字符 = 1 token。发送前预算用，足够给用户安全感；
// 真实计费仍以网关 usage 为准。
export function estimateTokenCount(text: string): number {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

export function estimateChatRequestCostMicroUsd(input: {
  modelId: string
  promptText: string
  maxTokens: number
}): number | null {
  const model = findGatewayModel(input.modelId)
  if (!model) return null
  return estimateModelCostMicroUsd({
    model,
    promptTokens: estimateTokenCount(input.promptText),
    completionTokens: input.maxTokens,
  })
}

export function formatCostEstimateUsd(microUsd: number): string {
  return `$${(microUsd / 1_000_000).toFixed(4)}`
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test -- src/lib/chat/cost-estimate.test.ts`
Expected: PASS（3 个用例）

- [ ] **Step 5: 提交**

```bash
git add src/lib/chat/cost-estimate.ts src/lib/chat/cost-estimate.test.ts
git commit -m "feat(chat): add cost estimate pure module"
```

---

## Phase 2 · 后端：零门槛首聊（自动建隐藏平台 key）

### Task 2: 平台 key 命名常量 + 纯校验 helper

**Files:**
- Create: `src/lib/chat-key.server.ts`
- Test: `src/lib/chat-key.server.test.ts`

**Interfaces:**
- Produces: `CHAT_PLATFORM_KEY_NAME: string`、`isChatPlatformKeyName(name: string): boolean`（纯函数，先单测；DB 编排在 Task 3）。

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/chat-key.server.test.ts
import { describe, expect, it } from 'vitest'

import {
  CHAT_PLATFORM_KEY_NAME,
  isChatPlatformKeyName,
} from '#/lib/chat-key.server'

describe('chat platform key naming', () => {
  it('uses the reserved hidden name', () => {
    expect(CHAT_PLATFORM_KEY_NAME).toBe('__chat_platform__')
  })
  it('identifies platform keys by name', () => {
    expect(isChatPlatformKeyName('__chat_platform__')).toBe(true)
    expect(isChatPlatformKeyName('Default key')).toBe(false)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test -- src/lib/chat-key.server.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现（仅常量 + 纯 helper，DB 函数下个 Task 补）**

```ts
// src/lib/chat-key.server.ts
import { and, eq, isNull } from 'drizzle-orm'

import { db } from '#/db'
import { apiKey } from '#/db/schema'
import { createApiKeyForUser } from '#/lib/api-keys.server'
import { readCurrentSession } from '#/lib/session.server'

export const CHAT_PLATFORM_KEY_NAME = '__chat_platform__'

export function isChatPlatformKeyName(name: string): boolean {
  return name === CHAT_PLATFORM_KEY_NAME
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test -- src/lib/chat-key.server.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/lib/chat-key.server.ts src/lib/chat-key.server.test.ts
git commit -m "feat(chat): add platform key naming constant and helper"
```

### Task 3: `ensureChatPlatformKeyForCurrentUser()`（轮换式建 key）

**Files:**
- Modify: `src/lib/chat-key.server.ts`

**Interfaces:**
- Consumes: `readCurrentSession`、`createApiKeyForUser`、Drizzle `db`/`apiKey`、`CHAT_PLATFORM_KEY_NAME`。
- Produces: `ensureChatPlatformKeyForCurrentUser(): Promise<{ key: string; name: string }>`。
  语义：撤销该用户旧的同名平台 key（避免堆积），新建一个并返回**明文** key。仅在客户端缺少可用 key 时调用。

- [ ] **Step 1: 追加实现**

```ts
// 追加到 src/lib/chat-key.server.ts 末尾

// 平台 key 明文只在创建时可得；故采用"轮换"语义：客户端没有可用 key 时，
// 撤销旧的隐藏平台 key 并新建一个返回。这样无需把明文长期留存于服务端。
export async function ensureChatPlatformKeyForCurrentUser(): Promise<{
  key: string
  name: string
}> {
  const session = await readCurrentSession()
  if (!session) {
    throw new Response('Unauthorized', { status: 401 })
  }
  const userId = session.user.id

  await db
    .update(apiKey)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiKey.userId, userId),
        eq(apiKey.name, CHAT_PLATFORM_KEY_NAME),
        isNull(apiKey.revokedAt),
      ),
    )

  const created = await createApiKeyForUser(userId, {
    name: CHAT_PLATFORM_KEY_NAME,
    requestsPerMinute: 240,
  })

  return { key: created.plaintextKey, name: CHAT_PLATFORM_KEY_NAME }
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`
Expected: 通过（确认 `created.plaintextKey` 等字段存在；若 `formatApiKeyControlRow` 未透出 `plaintextKey`，回看 `createApiKeyForUser` 返回 `{ ...controlRow, plaintextKey }`，明文在顶层）。

- [ ] **Step 3: 提交**

```bash
git add src/lib/chat-key.server.ts
git commit -m "feat(chat): auto-provision rotating hidden platform key"
```

### Task 4: `GET /api/chat/session-key` 端点

**Files:**
- Create: `src/routes/api/chat/session-key.ts`

**Interfaces:**
- Consumes: `ensureChatPlatformKeyForCurrentUser`（动态 import，仿 `rooms.ts` 模式）。
- Produces: `GET /api/chat/session-key` → `200 { key, name }` 或 `401`。

- [ ] **Step 1: 实现路由（仿 `src/routes/api/chat/rooms.ts` 结构）**

```ts
// src/routes/api/chat/session-key.ts
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/chat/session-key')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { ensureChatPlatformKeyForCurrentUser } = await import(
            '#/lib/chat-key.server'
          )
          const result = await ensureChatPlatformKeyForCurrentUser()
          return Response.json(result)
        } catch (error) {
          if (error instanceof Response) {
            return error
          }
          console.error('Could not provision chat session key', error)
          return Response.json(
            { error: { code: 'session_key_failed', message: 'Could not provision chat key.' } },
            { status: 503 },
          )
        }
      },
    },
  },
})
```

- [ ] **Step 2: 类型检查 + 路由树生成**

Run: `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`
Expected: 通过（dev 时 routeTree 自动重生成）。

- [ ] **Step 3: 新增契约脚本验证端点存在与形状**

```ts
// scripts/check-chat-session-key-contract.ts
import { readFileSync } from 'node:fs'

const route = readFileSync('src/routes/api/chat/session-key.ts', 'utf8')
const server = readFileSync('src/lib/chat-key.server.ts', 'utf8')

const checks: Array<[string, boolean]> = [
  ['route_registers_session_key', route.includes("createFileRoute('/api/chat/session-key')")],
  ['route_provisions_via_server', route.includes('ensureChatPlatformKeyForCurrentUser')],
  ['server_uses_reserved_name', server.includes("CHAT_PLATFORM_KEY_NAME = '__chat_platform__'")],
  ['server_rotates_old_key', server.includes('revokedAt: new Date()')],
  ['server_returns_plaintext', server.includes('created.plaintextKey')],
]

const failed = checks.filter(([, ok]) => !ok)
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
if (failed.length) {
  console.error(`\n${failed.length} assertion(s) failed`)
  process.exit(1)
}
console.log('\nchat session-key contract OK')
```

- [ ] **Step 4: 运行契约**

Run: `npx tsx scripts/check-chat-session-key-contract.ts`
Expected: 全 PASS

- [ ] **Step 5: 提交**

```bash
git add src/routes/api/chat/session-key.ts scripts/check-chat-session-key-contract.ts
git commit -m "feat(chat): add GET /api/chat/session-key endpoint + contract"
```

---

## Phase 3 · 客户端逻辑骨架（从 chat.tsx 搬出，保持行为）

> 本阶段把现有 chat.tsx 中**已能跑**的逻辑搬进 `src/lib/chat/*` hooks，**逐字保留**被契约断言的类型名/函数名/字符串（见各契约），为 Phase 6 的 UI 重写做准备。每个 Task 搬完后立即 `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`。

### Task 5: `use-session-chat-key.ts`（取/缓存平台 key）

**Files:**
- Create: `src/lib/chat/use-session-chat-key.ts`

**Interfaces:**
- Produces: `useSessionChatKey(): { key: string | null; ensureKey: () => Promise<string>; clearKey: () => void }`
  - `ensureKey`：若 localStorage `ai-gateway-platform-chat-key` 有值直接返回；否则 `GET /api/chat/session-key`，存入 localStorage 并返回明文。
  - 调用方在收到 401 时调用 `clearKey()` 后重试 `ensureKey()`。

- [ ] **Step 1: 实现**

```ts
// src/lib/chat/use-session-chat-key.ts
import { useCallback, useState } from 'react'

const PLATFORM_CHAT_KEY_STORAGE = 'ai-gateway-platform-chat-key'

export function useSessionChatKey() {
  const [key, setKey] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    return window.localStorage.getItem(PLATFORM_CHAT_KEY_STORAGE)
  })

  const ensureKey = useCallback(async () => {
    if (key) return key
    const response = await fetch('/api/chat/session-key')
    if (!response.ok) {
      throw new Error('session_key_unavailable')
    }
    const data = (await response.json()) as { key: string }
    window.localStorage.setItem(PLATFORM_CHAT_KEY_STORAGE, data.key)
    setKey(data.key)
    return data.key
  }, [key])

  const clearKey = useCallback(() => {
    window.localStorage.removeItem(PLATFORM_CHAT_KEY_STORAGE)
    setKey(null)
  }, [])

  return { key, ensureKey, clearKey }
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`
Expected: 通过

- [ ] **Step 3: 提交**

```bash
git add src/lib/chat/use-session-chat-key.ts
git commit -m "feat(chat): add useSessionChatKey hook"
```

### Task 6: 搬出房间状态 → `use-chat-rooms.ts`

**Files:**
- Create: `src/lib/chat/use-chat-rooms.ts`
- Modify: `src/routes/chat.tsx`（暂时 import 新 hook，删除被搬走的内联实现）

**Interfaces:**
- Produces: `useChatRooms()` 暴露当前 chat.tsx 用到的房间 API（`rooms`、`activeRoom`、`createRoom`、`renameRoom`、`deleteRoom`、`syncRooms` 等——以 chat.tsx 现有内部函数签名为准，逐一搬出，名字保持不变）。

- [ ] **Step 1:** 通读 `src/routes/chat.tsx` 中所有房间相关 state/函数（搜索 `chatRoomsStorageKey`、`syncChatRooms`、`/api/chat/rooms`），原样剪切到 `use-chat-rooms.ts` 的 `useChatRooms()` 内，导出同名值。
- [ ] **Step 2:** 在 chat.tsx 用 `const {...} = useChatRooms()` 替换。
- [ ] **Step 3:** Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'` → 通过。
- [ ] **Step 4:** Run `npx tsx scripts/check-chat-room-controls-contract.ts`（旧断言此时可能仍读 chat.tsx；若失败属预期，Phase 7 统一重写契约——本步只确保 typecheck 通过）。
- [ ] **Step 5:** 提交 `git commit -m "refactor(chat): extract useChatRooms"`。

### Task 7: 搬出发送/流式/重试 → `use-chat-completion.ts`

**Files:**
- Create: `src/lib/chat/use-chat-completion.ts`
- Modify: `src/routes/chat.tsx`

**Interfaces:**
- Consumes: `useSessionChatKey`、`POST /v1/chat/completions`。
- Produces: `useChatCompletion(...)`，内部**逐字保留**契约断言字符串：`type ChatCompletionStreamChunk`、`type ChatStreamReadResult`、`async function readChatCompletionStream(`、`stream: true`、`stream_options: {`、`include_usage: true`、`updateRequestLifecyclePhase('streaming')`、`onContent: (streamedContent)`、`content: streamedContent || t('chat.assistantStreaming')` 等（这些将由 Phase 7 改成断言新文件）。
- **关键改动（零门槛）**：发送前 `const trimmedKey = await ensureKey()` 取平台 key，替换原先从输入框/`ai-gateway-playground-key` 读 key 的逻辑；收到 401 时 `clearKey()` 后重试一次。

- [ ] **Step 1:** 把 chat.tsx 的 `sendPrompt`/`readChatCompletionStream`/生命周期/重试相关函数与类型整体搬入 `useChatCompletion`，保留名字与字符串。
- [ ] **Step 2:** 在发送处接入 `ensureKey()`（见上）。保留 fetch 的 body/headers 结构（`max_tokens` 改为读 Task 11 的参数；本 Task 先保留 768）。
- [ ] **Step 3:** Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'` → 通过。
- [ ] **Step 4:** 提交 `git commit -m "refactor(chat): extract useChatCompletion + zero-friction key"`。

---

## Phase 4 · UI 组件重写（对齐 OpenRouter 视觉）

> 视觉以 spec §2 的两张真实截图为准。每个组件 Task 的"验收"=该组件渲染出契约（Phase 7 重写后）所断言的 `data-*` 属性/结构 + 人工比对截图。先把组件建出来并在 chat.tsx 装配，Phase 7 再让契约对齐这些组件。

### Task 8: `EmptyState` 组件（空状态）

**Files:**
- Create: `src/components/chat/EmptyState.tsx`
- Modify: `src/routes/chat.tsx`（无活动对话时渲染 `<EmptyState/>`）

**Interfaces:**
- Produces: `EmptyState(props: { onPickCategory: (category: 'flagship'|'roleplay'|'coding'|'reasoning') => void; onUsePrompt: (text: string) => void; onAddModel: () => void })`
- 必含元素（对齐截图 + 供契约断言）：`data-chat-empty-state` 容器；`Add Model ⌘J` 按钮 `data-chat-add-model`；2×2 分类卡 `data-chat-category-card="flagship|roleplay|coding|reasoning"`；prompt 建议卡 `data-chat-prompt-suggestion`。

- [ ] **Step 1:** 实现组件，文案走 `t('chat.*')`（i18n 键在 Task 14 补，先用占位 t-key 并在 Task 14 落实）。结构对齐截图：顶部 Add Model、居中 2×2 卡片、底部横向 prompt 卡。
- [ ] **Step 2:** 在 chat.tsx 装配；Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'` → 通过。
- [ ] **Step 3:** 提交 `git commit -m "feat(chat): EmptyState component"`。

### Task 9: `Composer` 组件（输入框 + 工具条）

**Files:**
- Create: `src/components/chat/Composer.tsx`
- Modify: `src/routes/chat.tsx`

**Interfaces:**
- Produces: `Composer(props: { value: string; onChange: (v:string)=>void; onSend: ()=>void; onStop: ()=>void; sending: boolean; balanceLabel: string; costLabel: string | null; onToggleParams: ()=>void; paramsActive: boolean })`
- 必含：`data-chat-composer` 容器；`Create Artifact...` 行；`textarea` 占位 `t('chat.composerPlaceholder')`；工具条 `data-chat-attach`(📎)、`data-chat-params-toggle`(🔧)、`data-chat-voice`(🎤)、发送 `data-chat-send`；余额 `data-chat-balance`、花费预估 `data-chat-cost-estimate`；`Cmd+Enter` 发送。

- [ ] **Step 1:** 实现（附件/语音按钮先渲染为禁用占位，第二阶段接后端）。Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`。
- [ ] **Step 2:** 提交 `git commit -m "feat(chat): Composer component"`。

### Task 10: `ChatSidebar` + `ModelTabs` + `ModelPickerModal` + `MessageBubble`

**Files:**
- Create: `src/components/chat/ChatSidebar.tsx`、`ModelTabs.tsx`、`ModelPickerModal.tsx`、`MessageBubble.tsx`
- Modify: `src/routes/chat.tsx`

**Interfaces:**
- `ChatSidebar(props:{ rooms; activeRoomId; onNew; onSelect; onRename; onDelete; query; onQuery })`，必含 `data-chat-room-rename`、`data-chat-room-delete`（room-controls 契约要求，支持 Enter/Escape）。
- `ModelTabs(props:{ models; onAdd; onRemove })`：每个模型一个 chip + `[+]`（`data-chat-add-model-tab`）。
- `ModelPickerModal(props:{ open; query; onQuery; results; onPick; onClose })`：⌘K 全屏，支持输入 "free" 过滤。
- `MessageBubble(props:{ role; content; modelId?; timestamp; status })`：用户紫色右对齐；assistant 标注模型名（`data-chat-message-model`）。

- [ ] **Step 1:** 逐个实现并在 chat.tsx 装配，替换旧内联 JSX。Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`。
- [ ] **Step 2:** 提交 `git commit -m "feat(chat): sidebar, model tabs, picker, message bubble"`。

---

## Phase 5 · 多模型并排对比

### Task 11: `CompareColumns` + fan-out 发送

**Files:**
- Create: `src/components/chat/CompareColumns.tsx`
- Modify: `src/lib/chat/use-chat-completion.ts`、`src/routes/chat.tsx`

**Interfaces:**
- `useChatCompletion` 增加：当 `selectedModelIds.length > 1` 时，对每个 model **各发一条**请求，按 model 聚合到列。每条 assistant 消息带 `modelId`。
- `CompareColumns(props:{ columns: Array<{ modelId: string; messages: ChatMessage[]; streaming: boolean }> })`，容器 `data-chat-compare-columns`，每列列头标模型名。

- [ ] **Step 1:** 实现 fan-out（复用单条发送逻辑，循环各 model；保留流式/重试）。
- [ ] **Step 2:** 实现 `CompareColumns`，单模型时退化为单列。Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`。
- [ ] **Step 3:** 提交 `git commit -m "feat(chat): multi-model compare columns + fan-out"`。

---

## Phase 6 · 高级参数 + 余额/花费接线 + 路由装配收尾

### Task 12: `use-advanced-params.ts` + `AdvancedParamsPanel`

**Files:**
- Create: `src/lib/chat/use-advanced-params.ts`、`src/components/chat/AdvancedParamsPanel.tsx`
- Modify: `src/lib/chat/use-chat-completion.ts`（请求带 temperature/top_p/max_tokens，替换写死的 `768`）

**Interfaces:**
- `useAdvancedParams(): { params: { temperature: number; topP: number; maxTokens: number }; setParam; reset }`，默认 `{ temperature: 1, topP: 1, maxTokens: 768 }`。
- `AdvancedParamsPanel(props:{ open; params; onChange; onReset })`，容器 `data-chat-advanced-params`。
- 发送 body：`max_tokens: params.maxTokens, temperature: params.temperature, top_p: params.topP`。

- [ ] **Step 1:** 实现 hook + 面板，🔧 按钮开合。Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`。
- [ ] **Step 2:** 提交 `git commit -m "feat(chat): advanced params panel"`。

### Task 13: `BalanceBadge` + `CostEstimate` 接线

**Files:**
- Create: `src/components/chat/BalanceBadge.tsx`、`src/components/chat/CostEstimate.tsx`
- Modify: `src/routes/chat.tsx`（拉余额）、`Composer` 传入 label

**Interfaces:**
- 余额：页面加载与每次发送后 `GET`（复用现有 credits 端点；若无客户端端点则新增 `GET /api/chat/balance` 走 `getCreditSummaryForUser`，仿 session-key 模式）。展示 `data-chat-balance`。
- 花费：输入变化时 `estimateChatRequestCostMicroUsd({ modelId, promptText, maxTokens })` → `formatCostEstimateUsd`，展示 `data-chat-cost-estimate`；余额不足时禁用发送并提示充值链接。

- [ ] **Step 1:** 实现并接线。Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'`。
- [ ] **Step 2:** 提交 `git commit -m "feat(chat): balance badge + send-time cost estimate"`。

### Task 14: i18n 文案 + chat.tsx 最终瘦身

**Files:**
- Modify: `src/lib/i18n.tsx`（补齐所有 `t('chat.*')` 键，en + zh-CN）
- Modify: `src/routes/chat.tsx`（确认仅剩装配；删除残留内联逻辑）

- [ ] **Step 1:** 为本计划新增的所有 t-key 补 en/zh-CN 文案。
- [ ] **Step 2:** Run `npx tsc --noEmit 2>&1 | grep -E 'chat-key.server|src/lib/chat/|src/components/chat/|src/routes/api/chat/|src/routes/chat.tsx' || echo 'no chat-file tsc errors'` → 通过。
- [ ] **Step 3:** 提交 `git commit -m "feat(chat): i18n keys + final route assembly"`。

---

## Phase 7 · 重写全部 8 个 chat 契约对齐新结构

> 现有契约 `readFileSync('src/routes/chat.tsx')` 并 `includesAll` 旧字符串。重写为读取新文件（`src/lib/chat/*`、`src/components/chat/*`）并断言新结构/`data-*`。逐个重写、逐个跑。
>
> **范围修正（执行中发现）**：耦合 chat.tsx 的契约**不止 8 个，实为约 13 个**。先 grep 枚举：`grep -lE 'chat\.tsx' scripts/*.ts`。完整集合 = 9 个 chat 契约（first-response-proof、room-controls、first-success-quality、**failure-recovery**、first-request-layout、request-lifecycle、retry-closeout、usage-ledger-result、streaming-response）+ 2 个 dashboard 契约（**dashboard-api-key-chat-handoff、dashboard-provider-runtime-settings**）+ **public-discovery**（断言 `/chat` 路由 + 模型发现字符串）+ **automation-heartbeat**（核对其是否断言具体 chat 字符串）。Phase 7 必须把**这一整套**都重指向到新的组件/hook 文件，而不是只改 8 个。**不要**为讨好字符串匹配在 chat.tsx 里保留死代码。

### Task 15: 重写 streaming / request-lifecycle / retry-closeout 契约

**Files:** Modify `scripts/check-chat-streaming-response-contract.ts`、`check-chat-request-lifecycle-contract.ts`、`check-chat-retry-closeout-contract.ts`

- [ ] **Step 1:** 把 `source.chatRoute` 改为读取 `src/lib/chat/use-chat-completion.ts`；更新断言字符串为搬迁后实际所在文件中的字符串（类型/函数/`stream: true` 等保留，故断言文本不变，仅文件来源变）。
- [ ] **Step 2:** 逐个 Run：`npx tsx scripts/check-chat-streaming-response-contract.ts` 等 → 全 PASS。
- [ ] **Step 3:** 提交 `git commit -m "test(chat): re-point streaming/lifecycle/retry contracts"`。

### Task 16: 重写 room-controls / first-request-layout / first-success-quality / first-response-proof / usage-ledger-result 契约

**Files:** Modify 对应 5 个 `scripts/check-chat-*.ts`

- [ ] **Step 1:** 各契约改读对应新文件：room-controls→`ChatSidebar.tsx`（断言 `data-chat-room-rename`/`data-chat-room-delete`）；first-request-layout→`EmptyState.tsx`+`Composer.tsx`（断言 `data-chat-add-model`/`data-chat-category-card`/`data-chat-prompt-suggestion`/`data-chat-composer`）；first-success-quality/first-response-proof/usage-ledger-result→`use-chat-completion.ts`+相关组件（断言保留的 evidence/ledger 字符串）。
- [ ] **Step 2:** 逐个 Run 对应脚本 → 全 PASS。
- [ ] **Step 3:** 提交 `git commit -m "test(chat): rewrite remaining chat contracts for new structure"`。

### Task 17: 全量契约 + 构建总验证

- [ ] **Step 1:** Run `npm run contracts:check`（聚合 34 项，含全部 chat 契约 + 新增 session-key 契约——记得把新脚本加进 `scripts/check-contracts.ts` 清单）。Expected: 全 PASS。
- [ ] **Step 2:** Run `npm test`（含 cost-estimate、chat-key 单测）→ PASS。
- [ ] **Step 3:** Run `npm run build` → 成功。
- [ ] **Step 4:** 提交 `git commit -m "test(chat): wire session-key contract into contracts:check; full green"`。

---

## 验收（Definition of Done）
- 登录用户进入 `/chat` 直接输入即可，**首次发送自动建平台 key**、无需手动建 key。
- 空状态/对话中视觉对齐 OpenRouter 截图；多模型并排对比可用。
- 余额与发送前花费预估可见；高级参数可调（替换写死 768）。
- `npm run contracts:check`、`npm test`、`npm run build` 全绿；8 个 chat 契约 + 新 session-key 契约通过。
- i18n en/zh-CN 完整。

## 第二阶段（不在本计划内）
- 联网搜索（web search 开关 + 后端）。
- 附件（图片/PDF/语音）。

## 已知开放问题（执行中定）
- 多模型上限：维持 4 还是放宽到 5（OpenRouter 一致）。
- 平台 key 在工作台/key 列表是否隐藏展示（子项目 C 再统一）。
- 余额端点：复用现有还是新增 `GET /api/chat/balance`（Task 13 按实际定）。
