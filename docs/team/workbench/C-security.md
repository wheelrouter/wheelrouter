# 子项目 C · 用户工作台 / 个人主页 — 安全设计 / 威胁建模

- 角色：安全工程师（@Security，Tech Lead 团队）
- 范围：在既有 workspace API 之上的工作台/个人主页 UI（列出/编辑 workspace、预算、成员）。
- 配套：（待补）C-requirements.md、C-architecture.md
- 状态：待 Tech Lead / Reviewer 评审
- **本文只做威胁建模，不写代码。** 所有结论已对照现有源码（见下"代码现状"）。

---

## 0. 代码现状（建模前先读，结论以此为准）

工作台是多租户管理面，头号风险是 **workspace 维度的越权（IDOR / 水平越权）**。先盘清现有两条进入路径与它们的鉴权：

| 路径 | 鉴权方式 | 文件 |
|------|---------|------|
| **UI server fn**（仪表盘当前在用，C 大概率复用/扩展）| **会话态** `readCurrentSession()` → `session.user.id` | `src/lib/workspaces.ts`（`listWorkspaces`、`updateWorkspaceBudget`）|
| **REST `/workspaces/$id*`**（OpenRouter 兼容端点）| **API key** `authenticateApiRequest` + 强制 `canManageKeys` | `src/routes/workspaces/$id*.ts` → `src/lib/workspaces-api.server.ts`（`requireWorkspaceManagementKey`）|

**关键好消息（现状已做对的部分）**：两条路径最终都落到 `src/lib/workspaces.server.ts` 里的 `getWorkspaceRowForUser(userId, idOrSlug)`，其查询是：

```
and( eq(workspace.userId, userId),
     or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)) )
```

即**每一次取 workspace 行都同时按 `userId` 过滤**。所有写操作（update / budget upsert / delete / member add/remove）也都 `where(and(eq(workspace.id, existing.id), eq(workspace.userId, userId)))`。因此：

- **IDOR 在数据访问层是闭合的**：传别人的 `$id`/`slug` → `getWorkspaceRowForUser` 返回 `null` → 端点回 404。**这是 C 必须不破坏的不变量。**
- 列表 `listOpenRouterWorkspacesForUser` 也按 `eq(workspace.userId, userId)` 过滤 → 只见自己的 workspace（scoping 正确）。

**关键坏消息 / 设计前提（C 必须知道）**：

1. **授权模型 = "owner-only"，不是 "membership-based"。** 唯一的真实权限位是 `workspace.userId`（创建者）。`workspace_member` 表 + `role`（admin/member）字段**存在但从不参与鉴权**——没有任何代码读 `workspaceMember.role` 来决定能否写。`role` 只在 `addOpenRouterWorkspaceMembersForUser` 写入时按"是不是 owner 本人"贴 admin/member 标签（schema.ts 默认 `'member'`），以及 `organization-members.server.ts` 展示时按"是不是 owner"算 `org:admin`/`org:member`。
2. 因此 **"被加进别人 workspace 的 member" 实际上拿不到任何写权限**——因为所有写都按 `workspace.userId == caller` 过滤，member 不是 owner。这反而避免了经典的"成员提权"漏洞，但也意味着 **C 的 UI 绝不能假装 member 能管理 workspace**（见 R3）。
3. **REST 写端点要求 `canManageKeys` 管理密钥**，但 owner-scoping 仍生效，所以一把管理密钥也只能动**自己账户**的 workspace。

> 一句话给 build squad：**C 是纯前端 + 复用现有 owner-scoped server fn。安全底线 = 不要新增任何绕过 `getWorkspaceRowForUser(userId, …)` 的读写路径。** 新加的每个 server fn 第一行必须 `readCurrentSession()`，且取 workspace 必须经 owner-scoped helper。

---

## 1. 资产与信任边界

| 资产 | 敏感度 | 出现位置 |
|------|--------|---------|
| 会话 cookie（Better Auth）| 🔴 高 | httpOnly cookie |
| workspace 预算 / 花费（micro-USD）| 🟠 中（财务）| `workspace.monthlyBudgetMicroUsd` |
| 成员列表（email / 姓名 / role）| 🟠 中 PII | `organization-members.server.ts` 返回 email+first/last name |
| workspace 配置（默认模型、io-logging key ids、采样率）| 🟡 低-中 | `workspace` 表 |
| 管理密钥 `sk-agw_…`（仅 REST 路径）| 🔴 极高 | 见子项目 A 的 key 纪律，不在 C 范围 |

信任边界：浏览器（会话态）↔ 我们的服务端 ↔ DB。C 不接触支付、不接触明文 key。**唯一新增攻击面 = 新的会话态 server fn / loader**。

---

## 2. 🔴 R1 — 新增 server fn / loader 漏掉 owner-scoping（头号风险）

**问题**：现有代码把 IDOR 防护放在 `getWorkspaceRowForUser` 这一层。C 要做"编辑 workspace 设置""改预算""管成员"等新 UI，开发者很容易为了省事**新写一个直接 `db.select().from(workspace).where(eq(workspace.id, idFromClient))` 的 loader/server fn**——一旦不带 `eq(workspace.userId, session.user.id)`，立刻就是水平越权（任意用户读/改任意 workspace）。`workspace.id` 是 UUID 但**会出现在 URL/前端状态里**，可枚举可被改包。

**裁定（不可协商）**：
- C 的**每一个**触达 workspace 的 server fn / loader：① 第一步 `readCurrentSession()`，无会话 → 401；② **必须**经 `getWorkspaceRowForUser` / `resolveOpenRouterWorkspaceIdForUser` 或等价的 `…ForUser(session.user.id, idOrSlug)` 复用函数取行，**禁止**直接用 client 传来的 `id` 查表/写表而不带 `userId` 谓词。
- 写操作沿用现有"`where(and(eq(workspace.id, existing.id), eq(workspace.userId, userId)))`"模式；不要新建只按 `id` 的 update/delete。
- 越权一律回 **404**（与现状一致，`workspaceNotFound()`），不要回 403——避免泄漏"该 workspace 存在但不属于你"。

**已做对**：现有 `listWorkspaces` / `updateWorkspaceBudget`（`workspaces.ts`）已 `readCurrentSession()` + owner-scoped helper。C 复用它们是安全的；新增项照抄此模式。

---

## 3. 🟠 R2 — 预算篡改（budget tampering）

**问题**：预算是财务控制（`monthlyBudgetMicroUsd`），改它会影响花费门限。攻击是"改别人 workspace 的预算"。

**现状（已闭合）**：`updateWorkspaceBudgetForUser` / `upsertOpenRouterWorkspaceBudgetForUser` / `deleteOpenRouterWorkspaceBudgetForUser` 都先 `getWorkspaceRowForUser(userId, …)`（不属于自己 → 404），写入再次带 `eq(workspace.userId, userId)`。金额走 `readNullableUsdMicroAmount`：拒负数/0/非数，封顶 `1_000_000` USD，micro-USD 整数存储（符合 AGENTS.md 的钱用整数 micro-USD 的纪律）。

**给 C 的要求**：
- UI 改预算**只能**经现有 `updateWorkspaceBudget` server fn 或 REST budget 端点，**不要**新写绕过 owner-scoping 的预算写入。
- 前端不要信任前端校验：金额上下限/非负由服务端 `readNullableUsdMicroAmount` 把关，C 不得引入新的、未做同等校验的金额写路径。
- 注意：`monthlyBudgetMicroUsd` 是 `integer`（32-bit），封顶 1e6 USD = 1e12 micro 已**超出 int4 范围（~2.1e9）**——这是既有数据层隐患（写满额会溢出）。**C 不负责修**，但建模在此标注，建议 Tech Lead 转一个 backlog issue（改 bigint 或下调封顶），C 的 UI 不要诱导用户填超大预算。

---

## 4. 🟠 R3 — 成员管理：提权 / 误导性 UI

**问题点**（按攻击意图）：
1. **把自己加进别人的 workspace** → 被 R1 同款 owner-scoping 挡住：`addOpenRouterWorkspaceMembersForUser` 先 `getWorkspaceRowForUser(callerUserId, …)`，非 owner → 404。✅ 已闭合。
2. **移除 owner / 把 owner 踢出** → `removeOpenRouterWorkspaceMembersForUser` 显式 `filter(memberUserId !== userId)`，**caller（=owner）无法把自己移除**。✅ 已闭合。注意：owner 身份来自 `workspace.userId`，不是 member 表，所以删 member 行不影响所有权。
3. **自我提权 role** → member 的 `role` 字段**对鉴权无效**（见 §0），改不改都拿不到写权限。add 时 role 由服务端按"是不是 owner 本人"贴标，**client 无法指定 role**（`user_ids` 只收字符串数组，没有 role 入参）。✅ 无提权面。
4. **加任意外部 user_id**（成员表是 plain text，不外键到 `user`）→ 可往**自己的** workspace 塞任意字符串 user_id（最多 100 个/次，长度 1-160，见 `normalizeMemberUserIds`）。影响有限（只污染自己 workspace 的成员表，且这些 id 不存在本地 user 时会被 `organization-members.server.ts` 的展示逻辑过滤），但仍是**写放大 / 垃圾数据**面。

**给 C 的要求**：
- **UI 必须如实呈现 owner-only 模型，不得制造"我能管理我所属的别人 workspace"的错觉。** 工作台只展示/管理 `listWorkspaces`（= owner 自己的）。不要做"切换到我是 member 的 workspace 然后给管理按钮"——那些写操作会一律 404，徒增困惑且可能被误读为"应该能改"。
- 成员管理 UI **只在 owner 视角下出现**。role 是只读展示位（admin=owner / member），**不要做改 role 的控件**（后端无此能力，做了就是死控件/误导）。
- 加成员输入做基本前端约束（数量/长度），但**真正把关在服务端**；C 不得新增绕过 `normalizeMemberUserIds` 的成员写路径。

---

## 5. 🟠 R4 — 成员/角色读泄漏（PII in member lists）

**问题**：`listOpenRouterOrganizationMembersForUser` 返回成员 **email + first_name + last_name + role**。这是 PII。泄漏面有二：
1. **scoping**：该函数按 `workspace.userId == ownerUserId` 选出 owner 名下所有 workspace 的成员，再 `inArray(user.id, memberUserIds)` 取 user 行。scoping 正确（只 owner 自己的 workspace 成员）✅。**C 不得**新增按 client 传入 workspaceId 直接列成员而不验 owner 的读路径（同 R1）。
2. **过度返回**：当前对每个成员返回完整 email + 姓名。工作台 UI 若把成员列表渲染进 SSR HTML / 客户端缓存 / devtools 可见的 loader 数据，等于把同 owner 下所有成员 PII 摊开。

**给 C 的要求**：
- 成员列表读**必须**走 owner-scoped 的 `listOrganizationMembers` server fn（会话态 + `session.user.id`），不接受 client 指定的 owner/workspace 作为信任输入。
- **数据最小化**：UI 若只需展示，考虑只取展示所需字段；email 这类 PII 不要写进可被缓存/日志的地方（对齐 AGENTS.md"不泄密入日志/构件"）。不要把成员 email 放进 URL/查询参数。
- i18n：成员/角色的中英双语展示走现有 i18n 层，不硬编码。

---

## 6. 认证 / 会话 / CSRF（横切）

- C 全部 UI server fn / loader **会话态门禁**：首行 `readCurrentSession()`，无会话 → 401 / 重定向登录（复用 `session.server.ts`）。
- **写类 server fn（POST）需 CSRF 防护**：复用 Better Auth 的同源/cookie 策略；服务端校验 `Origin`/`Referer` 同源。预算/成员/配置的修改都是状态变更，必须是 POST 且带 CSRF，不得做成 GET 副作用。
- C **不引入** API-key 路径的新 UI 入口；管理密钥（`canManageKeys`）属 REST 兼容面，不是工作台 UI 的鉴权手段。若 C 需要在 UI 里读/写，一律走会话态 server fn，避免在浏览器侧暴露 `sk-agw_` 管理密钥。

---

## 7. 加固清单（build squad + QA 必须满足）

- [ ] C 新增的**每个** server fn / loader 首行 `readCurrentSession()`，无会话 → 401
- [ ] 触达 workspace 的读/写**全部**经 `…ForUser(session.user.id, idOrSlug)` / `getWorkspaceRowForUser`，无任何"只按 client `id` 查表/写表"的路径
- [ ] 越权访问回 **404**（不泄漏存在性），与现状 `workspaceNotFound()` 一致
- [ ] 预算修改只走现有 owner-scoped 预算 server fn；无新增未校验金额的写路径
- [ ] 成员管理 UI 只在 owner 视角出现；role 只读、无改 role 控件；加成员经 `normalizeMemberUserIds`
- [ ] 成员列表读经 owner-scoped fn；email/姓名 PII 不进 URL/日志/可缓存构件；按需最小字段
- [ ] 写类 server fn 为 POST + CSRF / 同源校验
- [ ] UI 文案中英双语走 i18n；不硬编码

---

## 8. 安全验收标准（Reviewer / QA 把关）

1. **越权读**：用户 B 拿用户 A 的 `workspace.id`/`slug` 调 C 的任一读端点 → 404，且响应不含 A 的任何数据。
2. **越权写**：用户 B 试改用户 A 的 workspace 预算 / 加成员 / 改配置 → 404，A 数据不变。
3. **未登录**：所有 C 端点未登录访问 → 401 / 重定向。
4. **静态检查**：仓库内**搜不到**新增的、对 `workspace` 表只按 `id` 不带 `userId` 谓词的 `db.select/update/delete`。
5. **PII**：成员 email/姓名不出现在 URL、日志、`.artifacts/` 构件中。
6. **role 提权**：client 无法指定/修改成员 role；改 member 行不能改变 workspace 所有权。

---

## 9. 给 Tech Lead 的结论

- **R1 是 build squad 唯一必须主动守的东西**：现有 IDOR 防护集中在 `getWorkspaceRowForUser(userId, idOrSlug)` 这一层；C 只要**新写任何绕过它、只按 client `id` 取/改 workspace 的 server fn，就立刻造出水平越权**。底线 = 每个新 fn 会话态 + 经 owner-scoped helper，越权回 404。
- **现状大体安全**：预算（R2）、成员提权/移除 owner（R3）、成员/列表 scoping（R4）在数据层都已闭合。C 是**纯前端 + 复用 owner-scoped server fn**；安全工作 90% 是"不破坏既有不变量"，而非新建防护。
- **授权模型务必如实呈现**：系统是 **owner-only**（`workspace.userId`），`workspace_member.role` 不参与鉴权。UI 不得做改-role 控件或"管理我作为 member 的别人 workspace"的入口——会产生死控件 + 误导 + 用户困惑。
- **Top-3 给 build squad**：① 新增 server fn 一律会话态 + owner-scoped helper，越权 404（R1）；② 成员列表 PII 最小化、不入 URL/日志/构件（R4）；③ 写操作 POST + CSRF（R6）。
- **转 backlog（非 C 范围）**：`monthlyBudgetMicroUsd` 是 int4 但封顶 1e6 USD = 1e12 micro，会溢出——建议改 bigint 或下调封顶（R2 备注）。
