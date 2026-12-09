# 子项目 B：Chatroom 重构（设计文档 / Spec）

- 日期：2026-06-24
- 父文档：[2026-06-24-normal-user-journey-design.md](./2026-06-24-normal-user-journey-design.md)（旅程地图 · 阶段 5a）
- 类型：前端重构 + 一处后端新增（自动建 key）
- 状态：待用户审阅

## 1. 目标与范围（Goal & Scope）

把站内 `/chat` 重构成对标 OpenRouter `/chat` 的「多模型对比 Playground」，
让**登录用户在 ~5 分钟内零代码聊成功一次**（阶段 5a「价值首达点」）。

### 范围内（本子项目）
- 视觉对齐 OpenRouter `/chat`（空状态 + 对话中状态，依据用户提供的真实截图）。
- **多模型并排对比**（同一 prompt 喂多个模型，结果并排）。
- **零门槛首聊**：登录用户无需手动建 key，首次发送时后台自动建隐藏平台 key。
- **高级参数面板**（temperature / top_p / max_tokens 等）。
- **余额展示 + 发送前花费预估**。
- i18n（en / zh-CN，复用现有 i18n 层）。

### 第二阶段（本子项目后续，不在首个实现计划内）
- 联网搜索（web search）。
- 附件（图片 / PDF / 语音）。

### 非目标（属于别的子项目）
- 注册引导向导（图1-6）→ 子项目 A。
- 工作台 / 个人主页 `/workspaces`（图7）→ 子项目 C。

## 2. 视觉目标（Visual Target）

以用户提供的两张 OpenRouter 真实截图为准：

### 2.1 空状态（无对话）
- 顶部全局 nav：Logo · Search ⌘K · Models/Fusion/Chat/Rankings/Apps/… · 账户区。
- 左侧会话栏：`Chat` 标题 + 折叠图标 · `New chat ⌘/` · `Search rooms...` ·
  `N rooms / Select` · 空态 "No matching rooms"。
- 主区：左上 `Add Model ⌘J`；中部 **2×2 分类卡片**
  （Flagship / Best roleplay / Best coding / Reasoning，右下角 provider 图标簇）；
  下方**横向 prompt 建议卡**（Car Wash Test、9.9 vs 9.11、Strawberry Test… 可横滑）。
- 底部输入框：`Create Artifact...` · `Start a new message...` ·
  工具条 📎 / 💬 / 🔧(参数, 带角标) / 🎤 / ↑(紫色发送)。

### 2.2 对话中状态
- 主区顶部为**模型标签页**：每个模型一个 chip（如 `< Auto Router ×`）+ `[+]` 加模型。
- 消息区：用户消息=紫色右对齐气泡；AI 回复**标注实际模型名**（如 "✦ Gemini 2.5 Flash Lite"）。
- 多模型时：同一 prompt 的多个模型回答**并排成列**（每列一个模型，列头是模型名）。
- 底部输入框工具条同上，参数按钮（🔧）激活态高亮。

### 2.3 设计基调
白色简洁、留白充足、紫色主操作色（发送 / 主按钮）。深浅色跟随全局主题。

## 3. 关键决策（已与用户确认）

| 决策 | 选择 | 含义 |
|------|------|------|
| 重构方式 | **完全重写前端** | `chat.tsx` 单体（3299 行）的 **UI 层从零重写**并拆成模块/hooks；**后端接线与端点全部复用**，不重写后端。 |
| 零门槛首聊 | **自动建隐藏平台 key** | 登录用户首次发送消息时，后台静默确保存在一个"平台聊天 key"（复用 `api-keys` 后端），UI 无感。 |
| 联网/附件 | **第二阶段** | 先交付对比 Playground + 零门槛首聊 + 高级参数。 |

> 风险提示（完全重写）：现有实现已有可用的流式 / 重试 / 房间同步逻辑和 8 个 chat 契约。
> "完全重写"仅指**前端 UI 层**——实现时必须**保留这些后端能力**、并让 8 个契约保持 green
> （或在契约确实需要调整时，显式更新并说明）。详见 §7。

## 4. 功能需求（Functional Requirements）

### 4.1 布局与导航
- F1 全局 nav 与左侧会话栏，对齐截图。
- F2 会话栏：新建 / 搜索 / 列表 / 选择（多选删除）；复用现有 `/api/chat/rooms`。
- F3 折叠会话栏（截图右上折叠图标）。

### 4.2 空状态
- F4 `Add Model ⌘J` 打开全屏模型选择器（搜索，支持输入 "free" 过滤）。
- F5 2×2 分类卡片：点击即把该类推荐模型加入当前会话。
- F6 prompt 建议卡：点击填入输入框。

### 4.3 对话与多模型对比
- F7 模型标签页 + `[+]` 加模型（上限沿用现有 4，或与 OpenRouter 一致放宽到 5；实现时定）。
- F8 发送后，同一 prompt **fan-out 到所有已选模型**，回答**并排成列**，列头标模型名。
- F9 流式输出（OpenAI 兼容；复用现有 SSE 读取）；每列独立流式。
- F10 每条 AI 回复标注实际模型名（Auto Router 场景显示被选中的真实模型）。
- F11 保留请求生命周期、停止、失败重试（复用现有逻辑）。

### 4.4 零门槛首聊
- F12 登录用户进入 `/chat` 即可输入；**首次发送时**调用后端确保平台 key 存在（§5.2）。
- F13 未登录用户：引导登录（不在本子项目处理注册引导细节）。
- F14 发送前若余额不足，给出明确提示并链接充值（Credits）。

### 4.5 余额与花费
- F15 顶部/输入框区展示**当前余额**（复用 `getCreditSummaryForUser`）。
- F16 发送前展示**预估花费**（依据所选模型定价 × 预估 tokens）。
- F17 成功后展示实际用量/花费（复用现有 usage ledger 卡片能力）。

### 4.6 高级参数
- F18 🔧 按钮打开参数面板：temperature、top_p、max_tokens（替换现有写死的 768）等。
- F19 参数随请求发送；面板状态在会话内保持。

### 4.7 国际化
- F20 所有文案走 i18n（en / zh-CN）。

## 5. 技术方案（Technical Design）

### 5.1 前端结构（从单体拆分）
将 `src/routes/chat.tsx`（3299 行）重写为薄路由 + 组件 + hooks：
- `src/routes/chat.tsx`：仅装配。
- `src/components/chat/`（新建）：`ChatSidebar`、`ModelTabs`、`ModelPickerModal`、
  `EmptyState`（分类卡 + prompt 卡）、`CompareColumns`、`MessageBubble`、
  `Composer`（工具条）、`AdvancedParamsPanel`、`BalanceBadge`、`CostEstimate`。
- `src/lib/chat/`（新建，客户端 hooks/纯逻辑）：`useChatRooms`（同步）、
  `useChatCompletion`（fan-out + 流式 + 重试 + 生命周期）、`useAdvancedParams`、
  `costEstimate.ts`（纯函数，便于单测）。
- 把现有 `chat.tsx` 里可用的流式/重试/同步逻辑**搬运**进上述 hooks，不丢功能。

### 5.2 零门槛首聊：自动建隐藏平台 key
- 新增 server 函数 `ensureChatPlatformKeyForCurrentUser()`（`src/lib/chat-rooms.server.ts`
  或新建 `src/lib/chat-key.server.ts`）：基于登录会话，查找该用户名为约定值
  （如 `"__chat_platform__"`）的 key；不存在则用现有 `createApiKeyForUser()` 创建一个，
  标注来源以便在工作台/列表中可隐藏或区分。
- 新增端点 `GET /api/chat/session-key`（会话态鉴权）：返回该平台 key 供聊天 UI 使用。
- 聊天 UI 首次发送时取此 key，调用现有 `POST /v1/chat/completions`，**不改网关鉴权路径**
  （网关继续只认 key，复杂度最小）。
- 安全：该 key 仅经会话态端点下发给本人；遵循现有 SHA256 存储、限速/预算字段。

### 5.3 复用的后端（不重写）
- `POST /v1/chat/completions`（流式、`stream_options.include_usage`）。
- `GET/POST/DELETE /api/chat/rooms` 及 `chat-rooms.server.ts`。
- `api-keys.server.ts`（建 key / 查 key）、`credits.server.ts`（余额/扣费）、
  `ai/models.ts`（模型目录 + `estimateModelCostMicroUsd`）。

### 5.4 多模型并排数据模型
- 一个 room 记录已选 `modelIds[]`（现有 `chatRoom.modelIds` 已支持）。
- 每次发送：对每个 model 各发一条请求，UI 以 model 为列聚合流式结果。
- 消息存储：沿用 `chatRoom.messagesJson`；每条 assistant 消息带 `model` 字段以便分列渲染。

## 6. 数据与状态
- 本地：会话列表、参数面板状态、草稿（沿用现有 localStorage 约定）。
- 服务端：`chatRoom` 表（房间 + messagesJson + modelIds）；平台 key 入 `apiKey` 表。
- 余额：实时从 `getCreditSummaryForUser` 拉取，发送后刷新。

## 7. 测试与验证（遵循项目 Verification Policy）
- **8 个 chat 契约**（`scripts/check-chat-*.ts`）必须保持 green；UI 重写需对齐其断言
  （room-controls、first-request-layout、first-success-quality、first-response-proof、
  retry-closeout、request-lifecycle、streaming-response、usage-ledger-result）。
  若某契约因新布局需调整，**显式修改契约并在 PR 说明**。
- 纯逻辑（`costEstimate.ts`、参数序列化）：Vitest 单测。
- 自动建 key：新增针对 `ensureChatPlatformKeyForCurrentUser` 与 `/api/chat/session-key`
  的契约/冒烟测试。
- 不跑全量 release gate（按 AGENTS.md，仅里程碑才跑）。

## 8. 分阶段实现（建议切片）
1. **骨架重写**：拆分组件/hooks，搬运现有逻辑，视觉对齐空状态 + 单模型对话（契约保持 green）。
2. **零门槛首聊**：`ensureChatPlatformKeyForCurrentUser` + `/api/chat/session-key` + 首发自动取 key。
3. **余额 + 花费预估**：BalanceBadge + CostEstimate（含单测）。
4. **多模型并排对比**：ModelTabs + CompareColumns + fan-out。
5. **高级参数面板**：AdvancedParamsPanel + 请求接参（替换写死的 768）。
6. **（第二阶段）联网搜索 + 附件**。

## 9. 约束（项目 AGENTS.md）
- 路由薄、逻辑入 `*.server.ts` / hooks；金额 micro-USD；信用点账本式、不破坏性更新。
- 日常工作不提交/部署，除非用户要求。改动配最小化验证。
- UI 密集、可扫读、响应式、可访问；中英双语。

## 10. 开放问题（实现前可再定）
- 多模型上限：维持 4 还是放宽到 5（与 OpenRouter 一致）？
- 平台 key 在工作台 / key 列表里是「隐藏」还是「只读展示」？
- 花费预估的 token 估算方式（按输入字符粗估 vs 调用 tokenizer）。
