# 子项目 A · 注册引导向导 — 安全设计 / 威胁建模

- 角色：安全工程师（由 Tech Lead 直接补全；原安全 agent 长跑后连接中断）
- 配套：[A-requirements.md](./A-requirements.md)、[A-architecture.md](./A-architecture.md)
- 状态：待 Tech Lead / Reviewer 评审

## 1. 资产与信任边界

| 资产 | 敏感度 | 出现位置 |
|------|--------|---------|
| 一次性明文 API key `sk-agw_…` | 🔴 极高 | 创建时返回，仅步骤2 展示一次 |
| 会话 / OAuth token | 🔴 高 | Better Auth cookie（httpOnly）|
| 调研来源（survey source）| 🟡 低 PII | 步骤4，可选 |
| 账单地址（姓名/国家/邮编）| 🟠 中 PII | 步骤3，Stripe 用于反欺诈 |
| 支付方式（卡号）| 🔴 极高 | **只进 Stripe，永不进我们的服务器** |

信任边界：浏览器 ↔ 我们的服务端（会话态）↔ DB；支付走浏览器 ↔ Stripe（我们的服务器不碰 PAN）。

## 2. 🔴 R1 深入：一次性明文 key 的暴露（PM + 架构师共同标记的头号风险）

**问题**：`createApiKeyForUser()` 只在创建时返回 `plaintextKey`（之后只存 SHA256，`api-keys.server.ts`）。架构师初版把它放进 `GET /api/onboarding/state` 的响应体——**任何响应体日志/APM 抓包都会捕获明文**，且 state 端点会被多次调用（每次 wizard 状态查询都带出明文）。

**裁定（安全推荐）：采用架构师的"隔离方案"——独立的一次性端点，明文绝不进通用 state 端点。**

- 新增 `POST /api/onboarding/key-reveal`（**POST 且会话态**），逻辑：
  - 若该用户的引导平台 key 尚未创建 → 用 `createApiKeyForUser` 创建（幂等：见 R5），把 `plaintextKey` **仅此一次**返回。
  - 若已创建过（`user_onboarding.onboardingKeyId` 已存在）→ 返回 `{ revealed: false }`，**不再返回明文**（明文已无法从 hash 还原，符合"只显示一次"）。
- `GET /api/onboarding/state` **永不包含明文**，只含 `keyPrefix`/`keyLast4`（安全展示）。
- **不可协商的硬性要求**：该端点响应必须 `Cache-Control: no-store`，且**必须在响应体日志中对 `sk-agw_` 前缀做脱敏**（项目已有"不记密钥/不存 prompt 内容"的纪律，见 `personal-onboarding-readiness.server.ts` 的 `stores_prompt_or_response_content:false`；本端点要显式加入脱敏白名单/中间件）。
- 客户端：明文**只存 `useRef`/内存**，**禁止 localStorage**，禁止写进 URL/SSR。复制按钮用 `navigator.clipboard`；离开步骤2 即从内存清除。

## 3. 支付 / PCI

- 卡数据**只经 Stripe**（SetupIntent + Stripe Elements/Checkout setup-session，复用 `billing.server.ts` 的 `createPaymentMethodSetupSessionForCurrentUser`）。我们的服务端**永不接触 PAN/CVC**，因此落在 PCI **SAQ-A** 最小范围。
- 账单地址：只收反欺诈所需（姓名/国家/邮编），不收街道全址。"I'll do this later" 必须始终可点（步骤可跳过）。
- webhook 校验：复用现有 Stripe webhook 签名校验（`stripe-webhook-event.ts`），不在引导里新建未签名的支付回调。

## 4. PII / 合规

- survey source + 账单地址遵循**数据最小化**：survey 可选、可空；不与第三方共享。
- 保留：onboarding 完成后 survey source 可保留作分析（去标识聚合）；账单地址由 Stripe 持有为主，本地只存必要引用。
- 对齐项目数据政策（AGENTS.md 的"无密钥入库/日志"）；中英双语展示隐私说明链接。

## 5. 认证 / 会话 / CSRF

- 整个 `/onboarding` 及 4 个新端点**会话态门禁**：每个 server fn 先 `readCurrentSession()`，无会话 → 401/重定向登录（复用 `session.server.ts`）。
- 4 个 **POST** 端点（state/survey/complete/key-reveal）需 **CSRF 防护**：复用 Better Auth 的同源/cookie 策略；校验 `Origin`/`Referer` 同源。
- 自动建的引导 key 必须**最小权限**：核对 `createApiKeyForUser` 默认（per-user、`requestsPerMinute` 默认值、无 `canManageKeys`）——引导 key **绝不**设 `canManageKeys:true`。

## 6. 滥用 / 限流 / 幂等（R5）

- **幂等建 key**：`key-reveal` 必须以 `user_onboarding.onboardingKeyId` 为幂等锁——并发/刷新/重试**只建一把**引导 key，避免 key-spray。先查 onboarding 记录，存在则不再建。
- 注册/引导端点加**限流**（复用现有 per-user/IP 限流思路），防自动化刷注册。
- "完成引导" `complete` 端点幂等：重复调用不重置状态。

## 7. 加固清单（build squad + QA 必须满足）

- [ ] 明文 key 只经 `POST /api/onboarding/key-reveal`，`no-store` + 日志脱敏中间件覆盖该路由
- [ ] `GET /api/onboarding/state` 经断言**不含** `sk-agw_`（加一条契约：grep 响应构造里无明文字段）
- [ ] 客户端明文仅 `useRef`、无 localStorage、无 URL/SSR
- [ ] 4 个端点全部 `readCurrentSession()` 门禁 + 同源校验
- [ ] 引导 key 默认无 `canManageKeys`、带默认限速/预算
- [ ] `key-reveal` 幂等（onboardingKeyId 锁），并发只建一把
- [ ] 支付走 Stripe setup-session，服务端无 PAN；账单地址最小化
- [ ] survey 可空可跳过；隐私说明中英双语
- [ ] 注册/引导端点限流

## 8. 安全验收标准（Reviewer/QA 把关）

1. 静态检查/契约：仓库内**搜不到**把 `plaintextKey` 放进 `state` 响应或写入 localStorage/URL 的代码。
2. `key-reveal` 二次调用返回 `revealed:false`，**不**再吐明文。
3. 所有引导端点未登录访问 → 401/重定向。
4. 引导 key 的 `canManageKeys=false`，有默认限速。
5. 无任何日志/构件包含 `sk-agw_` 明文（grep 构件目录为空）。

## 9. 给 Tech Lead 的结论

- **R1 裁定**：用独立 `POST /api/onboarding/key-reveal`（不是放进 state 体）+ `no-store` + 日志脱敏（**这条不可协商**）+ 客户端仅内存。
- Top-3 加固：① 明文隔离到一次性 key-reveal 端点并脱敏日志；② 幂等建 key（onboardingKeyId 锁）防 key-spray；③ 支付严格 Stripe-only、账单地址最小化。
