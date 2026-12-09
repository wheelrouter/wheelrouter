# 全代码审查 — 2026-09-15

后续状态：本文件保留修复前的审查证据。修复与上线前验收记录见 [2026-09-16 验收报告](2026-09-16-prelaunch-verification.md)，不要将下文的历史复现误认为当前代码仍未修改。

## 范围与结论

按用户要求审查当前整个应用工作树，包含未提交与未跟踪源码，而非只看某一次 diff。定位基点：`d2d7667911ae91c22a1fe0fc06700e3c259b887c`；建立 1158 个文件的 SHA-256 清单用于检查审查期间漂移。全树盘点后，深查鉴权、工作区、BYOK、路由、Chat/Responses/Embedding、计费预留与结算、配额和观测。**不等同于逐行人工证明所有 UI 和 Provider，也不构成上线认证。**

本次共 12 项：Standards 3 项、Spec 9 项。当前不建议直接向外部用户开放付费推理。只新增本审查文档，没有修改应用实现、提交或部署。

## Standards

### N1 — P1 — 已撤权成员仍可撤销其原先创建的工作区 BYOK 凭据

位置：`src/lib/byok.server.ts:733`，尤其 738–743；入口 `src/routes/api/byok.ts:21`。

`revokeProviderCredentialForCurrentUser` 仅要求当前登录用户与凭据原创建者相同。它没有读取凭据所属工作区或重新校验管理员身份。该成员被移出工作区或降级后，旧会话仍可撤销原先创建的共享凭据，影响仍使用此凭据的工作区请求。创建路径在 `byok.server.ts:337` 明确要求工作区管理员权限，但撤销路径未遵循该边界。

规范依据：`AGENTS.md:57` 目标架构的“API key authentication and policy checks”先于业务执行，`:83` 要求“narrow validation at boundaries”；领域资格要求 `docs/agents/domain.md:31` 的当前 workspace/API-key policy；功能矩阵 J01 明确“作用域约束、失效传播”。这里报告现有权限边界不一致，不是 Fowler 风格偏好。团队入口未开放时暴露面较小；开放团队后需要拦截。

验证：实际服务函数经 TypeScript 转译，使用只允许原创建者条件的模拟数据库与已撤权会话执行。返回 `ok:true`，所有实际更新条件匹配，workspace membership 检查次数为 0。未对真实用户、真实凭据操作。修复应先按凭据记录解析 scope，再在写事务内验证现时管理员权限并进行撤销和审计；同时检查 update/get 的同类授权契约。

### N2 — P1 — 原始数据库错误会把敏感参数写入日志

位置：`src/lib/api-keys.server.ts:547`；同类位置 `src/lib/response-cache.server.ts:176`、`src/lib/generation-content.server.ts:65`。

这些 catch 把完整 error 交给 console。DrizzleQueryError 包含 SQL 和绑定参数：授权码查询参数是用户提交的兑换码，缓存写入参数包含完整模型回复，内容存储包含输入和输出。数据库异常因此会让日志成为绕过原存储访问与保留策略的副本。

硬性规范：`AGENTS.md:91`：“Do not leak secrets into code, logs, tests, fixtures, screenshots, or docs.”

验证：实际缓存写入函数配合合成 DrizzleQueryError，确认一个纯合成私密回复标记原样出现在捕获日志中。没有读取或打印真实授权码、密钥或对话。授权码同类问题由实际查询参数及 catch 调用链确认。应输出白名单错误类别、SQLSTATE 和关联 ID，禁止整个错误对象、query、params、cause 或请求内容进入日志。

### N3 — P1 — Webhook 目的地址缺少生产出站边界

位置：`src/lib/observability-destinations.server.ts:279`、`src/lib/observability-delivery.server.ts:125`。

用户可配置的 webhook URL 仅检查 http/https；没有针对 loopback、私网、链路本地目标或 DNS 解析结果的限制。fetch 还默认跟随重定向。开启 workspace broadcast 后，服务器会向该地址发送 POST。这是多租户部署的 SSRF 风险：用户提供的目的地址可以利用网关所在网络的可达性。

规范依据：`AGENTS.md:83`：“Use TypeScript types and narrow validation at boundaries.” 这里需要网络信任边界验证，URL 能解析不等于可用于公共租户出站。

验证范围：只使用自己创建的隔离数据库账户与本地模拟接收器；真实处理链成功向 `127.0.0.1` 接收器投递一次。没有访问任何真实内部服务或云元数据。可利用影响取决于部署网络及运行时出站策略，未声称能够读取内部响应内容。应按部署制定允许目标规则，验证解析后的地址，禁止重定向或逐跳重新验证；确需私有目标的部署使用显式、受控的允许列表。

上述三项为具体边界/规范问题。未把格式化、lint 可检查事项或泛泛的大文件/重复代码偏好列为缺陷。

## Spec

以下保留独立 Spec 审查轴的顺序、严重度与证据类型，不与 Standards 混合排序。

### S0 — P1 — Auto-router can dispatch a model outside the Key allowlist

**Classification:** Wrong implementation. **Anchor:** src/lib/ai/chat-completions.server.ts:59-68; upstream validation src/lib/ai/chat-completions-api.server.ts:170-182.

The outer handler checks allowedModels against the initial model. The inner handler subsequently lets auto-router replace it without rechecking the selected model against the authenticated key. A key allowing only openai/gpt-4.1-mini can submit that allowed model plus an auto-router plugin selecting openai/gpt-4.1 and execute the forbidden model. The downstream beforeAttempt checks token/key lifecycle but not selected-model authorization.

**Requirement:** docs/agents/domain.md Eligible model: “allowed by the current account, workspace, API-key, and provider policy.” Feature matrix H02/J01 requires key policy and scoped credentials enforced at dispatch.

**Proof supplied by parent:** real full handler against isolated migrated PostgreSQL + loopback mock HTTP provider, /tmp/agw-review-auto-router.log. Direct forbidden gpt-4.1 returns 403 / zero dispatch; allowed mini + auto-router selecting gpt-4.1 returns 200 / actual gpt-4.1 dispatch. No real provider was called. Revalidate the final routed model at the dispatch boundary, and calculate its authorization terms there.

### S1 — P1 — Native Responses bypasses credit authorization and reservation

**Classification:** Wrong implementation / partially wired financial lifecycle. **Anchor:** src/lib/ai/responses-api.server.ts:183-191 (beforeAttempt only reserves TPM); secondary src/lib/credits.server.ts:4966 and :5194.

Plain text `POST /v1/responses` (no tools/rich content) and all native SSE take this path. With an ordinary valid key and platform OpenAI configured, zero available wallet funds do not prevent upstream dispatch: `readResponsesControls` checks quota/key/workspace usage only, and the handler never calls `hasSufficientCredits` or prepares an inference credit reservation. After real tokens are consumed it calls the legacy `settleNonStreamingUsageBilling`; that directly subtracts from the wallet with no sufficient-funds condition. Native stream finalization has the same subtraction. Missing wallet instead fails only after upstream cost. Thus an account can spend platform funds with no authorized available balance, and concurrent requests have no financial hold.

**Requirement:** docs/team/openrouter-parity/2026-09-09-m1-delivery-baseline.md:48 G04.reserve: “执行前按价格版本/授权额原子预留”; :95 AC03: “可支用$1，两请求各需$0.7…至多一个进入上游”. Native Responses is explicitly included at :33-35 and :81.

**Proof:** responses.test.ts zero-wallet fixture sets credit-check result to disallowed/zero. Actual handler reaches mocked upstream and settlement, returns 200, and credit check is never called. The negative balance outcome follows directly from settlement subtraction, not a real DB experiment. Fix by sharing the platform request/attempt reservation and immutable settlement lifecycle with Chat, for JSON and SSE.

### S2 — P1 — Key and Workspace budgets ignore in-flight reservations

**Classification:** Wrong implementation. **Anchor:** src/lib/usage.server.ts:899-911; secondary :944-955 and src/lib/inference-billing/platform-credit-reservation.server.ts:124-177.

Key budget sums only usage_event costs; Workspace does the same. Chat/Embeddings then compare estimated spend against these snapshots before provider dispatch. Wallet reservation locks/debits the user's wallet, but does not lock/recheck/reserve Key or Workspace monetary limits. With wallet $10, Workspace or Key budget $1, and two concurrent requests costing $0.7 each, both see $1 available and both reserve from the ample wallet; the policy budget becomes $1.4. Sequential new requests during a slow in-flight call have the same exposure because the hold is not counted in the usage sum. Workspace aggregation also coalesces pending unknown costs to zero.

**Requirement:** M1 baseline :56 H02.money-budget: “Key金额限额与钱包预留联合约束”; :58 H05.workspace-budget: “日/周/月/终身预算、时区/重置/跨API在途并发”. Plan :69 says “原子RPM/Token/金额及Workspace预算窗口”.

**Evidence:** Complete source path shows independent aggregate reads plus wallet-only reservation. No actual Postgres concurrency reproduction run, so do not claim DB certification. This applies even though wallet overdraft protection for normal Chat is working. Needs atomic scoped money reservations and lifecycle release/settlement, not just another read.

### S3 — P1 — Native Responses silently discards provider restrictions

**Classification:** Wrong implementation. **Anchor:** src/lib/ai/responses-api.server.ts:462-464; dispatch :213-217.

`POST /v1/responses` with text input and `provider: {ignore:['openai']}` still dispatches to OpenAI. `only`, `max_price`, `zdr`, etc. are accepted by the published Responses schema but the native path simply removes provider before direct OpenAI dispatch; it never invokes provider routing. A caller's explicit privacy/provider/price restrictions therefore do not constrain this surface. The rich non-streaming compatibility path happens to go through Chat, creating content-dependent policy behavior.

**Requirement:** feature-gap-matrix.md:131 D01: “约束组合、锁定 Provider、端点能力和价格上限；所有回退路径保持限制”; OpenAPI schema src/lib/openapi-contract.server.ts:3722 publishes ProviderPreferences on Responses. M1 baseline :45/AC04 requires retained Provider restrictions.

**Proof:** actual native handler fixture with ignore=openai and zero max_price returns 200 and calls OpenAI; the provider object is absent from outgoing body. Apply the shared policy before dispatch, or reject unsupported provider preferences explicitly.

### S4 — P2 — Native Responses stores missing usage as known zero cost

**Classification:** Wrong implementation. **Anchor:** src/lib/ai/responses-api.server.ts:323-340 (also :350-351 and :377).

When the upstream succeeds without `usage`, `readResponsesUsageFromResponse` correctly sets `hasReliableUsage=false`, but the flag only controls TPM finalization. Cost is still computed from default zero counts, written as `costMicroUsd:0` with no pending financial state for JSON, and returned as `usage.cost_micro_usd:0`. The native SSE initial pending record also starts at zero and the missing-usage finalizer does not null the cost. No inference billing request exists to reconcile these costs. This makes unknown provider spend look free and lets aggregates treat it as known zero.

**Requirement:** domain.md Fact Authority: “Unknown facts remain null, unpublished, or sample-insufficient.” M1 baseline :59 I01.activity “未知值不伪零”; :93 AC01 “未知费用不归零…进入有期限可见核账”; :50 “未知usage恢复”.

**Proof:** real JSON handler fixture with `{id:'up',status:'completed',output:[]}` records zero/nonpending and returns zero public cost. Fix reliability gating + durable unknown cost state for this financial path, retaining reliable explicit zero as zero.

### S5 — P2 — External BYOK Chat skips even explicitly included Key budget

**Classification:** Wrong implementation. **Anchor:** src/lib/ai/chat-completions-api.server.ts:341-346.

For runtime catalog models with `billingMode:'external_byok'`, the `!guaranteedExternalByok` gate skips Key spend enforcement unconditionally. It does so even when `includeByokUsageInLimits=true`, `remainingMicroUsd=0`, and the key's aggregate already contains unknown BYOK costs. TPM correctly respects the same include setting, so a key which appears exhausted for money can keep dispatching BYOK Chat. This is distinct from the intended zero *platform wallet charge* for BYOK.

**Requirement:** docs/team/openrouter-parity/2026-09-12-byok-embedding-unknown-cost.md:10: “将BYOK计入有限预算时，未知成本不能被当作免费请求继续放行；排除BYOK的Key仍按其配置计算。” M1 baseline :56 key money limits and published include_byok_in_limit control.

**Proof:** chat.test.ts uses actual handler with exhausted/unknown budget and include=true; it reaches BYOK beforeAttempt/provider boundary instead of returning budget rejection. Compute/check counted BYOK cost separately from platform funding, obeying the include flag.

### S6 — P2 — Native Responses authorizes 1024 output tokens but sends no cap

**Classification:** Wrong implementation. **Anchor:** src/lib/ai/responses-api.server.ts:171-174; estimate :101-110.

When `max_output_tokens` is absent (valid/default SDK request), budget/TPM estimate uses 1024 but the outgoing payload simply spreads parsed body and does not apply that cap. The provider is free to generate beyond the amount used to authorize token/spend limits. The Chat path already applies an output default before dispatch; native Responses bypasses that normalization. Input uses length/4 too, making this authorization less conservative than the Chat byte estimate, but the concrete finding is the missing output cap.

**Requirement:** M1 baseline :48 G04 authorization before execution, :55 H02.token-budget “估算和actual差额正确释放/结算”, :103 “用户有效授权额…分别核验”.

**Proof:** actual handler fixture for input hello reserves 1026 tokens while provider body has no max_output_tokens. Use the same normalized bounded request for authorization and provider dispatch.

### S7 — P2 — RPM limits count completions rather than admit requests atomically

**Classification:** Wrong implementation. **Anchor:** src/lib/usage.server.ts:869-881.

RPM enforcement is `count(usage_event in last 60s) < limit`; nothing is reserved/recorded at admission. With RPM=1 and a slow provider, concurrent arrivals all see zero and all dispatch; many sequential sends before the first provider returns do too. Token reservations only enforce TPM and don't enforce RPM. Native Chat JSON writes usage after provider completion; stream records also aren't admitted before provider dispatch. This invalidates configured RPM independently of the monetary limit issue.

**Requirement:** M1 baseline :54 H02.rpm: “多实例RPM窗口原子限制，准确速率错误/重试提示”.

**Evidence:** source trace, no real DB concurrency test. Use an atomic window admission counter/reservation keyed by API key, retaining independent TPM semantics.

### 未计入发现的线索

### S8 — P2 — Slow observability sink blocks non-streaming model response

**Classification:** Wrong implementation. **Anchor:** src/lib/ai/chat-completions-api.server.ts:855.

The completed non-streaming request awaits `deliverObservabilityTraceEvent` before returning the provider response. Delivery waits for all sink attempts with `Promise.allSettled`; each sink has a 2-second timeout. Consequently a slow/unreachable sink adds approximately the slowest sink duration (not the sum of durations) to customer-visible inference latency even after provider completion and usage processing.

**Explicit requirement:** src/lib/observability-delivery.server.ts:8-10 says a slow/unreachable sink must “NEVER affect the model response.”

**Parent's independent proof:** actual full handler + migrated isolated PostgreSQL + loopback webhook delayed 400ms; /tmp/agw-review-auto-router.log records HTTP200, webhookCount1, elapsed477ms, sinkDelay400ms. No real provider or external webhook was contacted. Move delivery to durable asynchronous dispatch / runtime background execution so inference response latency is not tied to sink availability.

## Additional leads not reported as verified findings

Auto-router root reproduction is incorporated as S0 above. Native Responses accepting stateful `store`/previous_response_id despite stateless spec is another lead, not validated in this lane. BYOK Chat JSON missing usage may also still become zero via estimateModelCostMicroUsd, but not separately fixture-proven here; avoid multiplying S4 without tracing all persistence branches.


## 本次验证与局限

- Spec 审查执行 6 个现有测试文件 / 112 项通过；额外 2 文件 / 5 项缺陷复现通过，主代理重跑后结果一致。临时复现断言的是缺陷存在，**通过不代表缺陷已修复**。
- 主代理真实隔离 PostgreSQL + 本地模拟上游：受限 Key 直接禁止模型 403/无派发；Auto-router 路径 200/实际派发该模型。
- 同一隔离环境：本地 webhook 延迟 400ms，整次调用约 477ms，收到 1 次投递。确认出站边界与响应等待；未访问真实内部资源。
- Standards 受控函数验证：撤权后撤销路径不检查成员资格；合成数据库错误暴露合成回复内容。
- 金额预算和 RPM 并发风险来自完整源码调用链；本轮未将它们表述为 PostgreSQL 并发实测。Responses 零余额与 Provider 约束等使用真实 handler 加模拟边界，未消费真实商业上游。
- 未运行真实支付、商业 Provider 或外部生产安全测试；没有声称页面全部逐像素一致。已有功能待办和先前测试通过项不重复列为本轮新缺陷。
- 临时证据：`/tmp/agw-review-auto-router.log`、`/tmp/agw-review-auto-router.mts`、`/tmp/agw-review-standards-proof.cjs`、`/tmp/agw-review-spec-tests/`、`/tmp/agw-review-20260915-manifest.json`。临时文件可能被系统清理；关键结论和限制已保存在本报告。

Standards：3 项，最高 P1；Spec：9 项，最高 P1。两条轴分别处理，未给出跨轴单一排名。
