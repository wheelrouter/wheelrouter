# P1 审查问题修复与验证（2026-09-12）

状态：本地修复与验证；尚未预发布或上线。本批只关闭全库审查中的四项 P1，不代表 OpenRouter 功能全部完成，也不关闭原审查的 P2。

## 修复范围

| 审查问题 | 最终行为 | 回归证据 |
| --- | --- | --- |
| 0077 标记旧账本，却仍允许消费旧余额 | 追加 0079，保留原账本和独立资金快照；无法证明为 live 的余额转入 `legacy_balance_micro_usd`，推理只消费正式余额 | PostgreSQL 16：旧实现实际 reservation 成功；0079 后同路径拒绝，含混合环境、负债、旧 hold、重放、并发测试 |
| 重试邮件激活已撤销邀请 | 终态转换同时作废待发送和发送中的任务；激活再次检查终态；只有显式授权的重新邀请才能重开并废除旧版本 | PostgreSQL 16：原七项测试六项失败；修复后扩展至十四项通过，包含发送中撤销、接受/拒绝/过期和并发决定 |
| 适配器隐式重试漏掉 Provider Attempt | 每次 OpenAI-compatible adapter 调用仅发送一次；再次派发由已有网关流程重新授权、预留与追踪 | 本地 HTTP 503、服务端收完请求后断开、撤权及 Chat/Responses/Embeddings 路径 |
| Chat 默认费用授权与实际上游输出不一致 | 未指定或两个上限均为 null 时，实际派发上限为 1024；单字段指定值用于费用、TPM 与上游；相等别名归一，不同值返回 400 | API handler、实际 adapter payload、数据库结算及流式路径 |

`n` 和 `best_of` 当前仅允许 1，避免多结果产生未纳入授权的费用。旧 `*_MAX_ATTEMPTS` 配置不再控制适配器内部重试，相关配置说明已移除。OpenAPI 同步说明默认上限和限制。

端到端资金断言进一步发现并修复了关联分支：失败或断连接进入 pending 时不能释放余额 hold；转入 BYOK fallback 也必须保留此前未知的平台费用预留。为防止一份授权覆盖多次潜在平台成本，同一 Generation 已派发平台请求且成本未知时，后续平台派发返回 `503 platform_attempt_pending_reconciliation`，JSON/SSE 一致。BYOK fallback 仍可执行。完整多平台 fallback 需要后续补齐独立资金授权及成本证据，因此不因本批修复而标为完整验收。

## 资金切换语义

0079 是包含余额重分类的数据迁移，不能仅按“新增字段”对待：

- 正式可消费余额取当前余额与明确 live 净账本金额的较小值，保留历史负债，不通过账本漂移凭空增加资金。
- 旧 free grant 也可能需要核验，不能自动推定其属于正式环境。
- 原账本不删除、不改写；独立快照记录切换前余额、依据、可消费余额和隔离额。
- 未解决的旧 reservation 会拒绝整个迁移；0077 之后释放的旧 hold 也不自动视为正式资金。
- 新迁移被两个迁移入口登记；已执行过 0077 的环境也必须执行 0079。迁移重放不重复隔离后续充值。
- cutover audit 会检查隔离余额及旧 Stripe 记录。有待核验资金时返回退出码 2；缺少 0079 的数据库检查失败。

本批未提供自动解除隔离功能。正式环境中的资金归属需要保留证据并设计追加式核验记录，不能通过手工清零账本或把所有旧余额直接转为 live 绕过审计。

## 验证环境与边界

数据库使用独立 Colima profile 内的 PostgreSQL 16，仅绑定 `127.0.0.1`，各领域使用独立测试数据库。原有远端数据库、Stripe、Resend 和真实 Provider 未被调用。

自动化入口：

- `WORKSPACE_INVITATION_TEST_DATABASE_URL=<隔离本地数据库> pnpm exec vitest run src/lib/workspace-invitations.postgres.test.ts`。该数据库需已有邀请表；测试自行创建和清理独立 schema。
- `CREDIT_QUARANTINE_TEST_DATABASE_URL=<空的隔离本地数据库> pnpm exec tsx scripts/check-credit-wallet-quarantine-postgres.ts`。该数据库需迁移到 0078；脚本包含迁移前复现并执行 0079，不能对现有业务库运行。
- `TEST_DATABASE_URL=<隔离本地测试数据库> pnpm exec tsx scripts/check-chat-billing-postgres.ts`。需已迁移至 0079；调用真实 Chat handler、数据库和本地模拟上游，九个场景覆盖输出上限、JSON/SSE、断连接、平台/BYOK fallback、余额与 TPM hold 以及明确未派发的释放；UUID 测试数据在 finally 清理。
- `pnpm typecheck:all`、`pnpm openapi:check`、`pnpm chat-openapi-sampling:check`、`pnpm billing-environment-schema:check`、`pnpm inference-billing-schema:check`、`pnpm migrations:runner:check`。

最终实际结果：166 个 Vitest 文件、1491 项测试通过（其中十四项邀请测试使用真实 PostgreSQL）；`typecheck:all` 和 Cloudflare 生产构建通过。OpenAPI 76 operations、billing environment 19、inference billing 70、TPM schema 26 及迁移 runner 契约通过。独立 PG 资金切换脚本、上述九场景 Chat 脚本及既有非流式原子结算五项 smoke 均通过。静态 schema 契约自身不作为数据库执行证据。

原先失败的 callable catalog 用例已固定测试时钟，保留预期的 model-row 校验断言，不再因运行日期变化先触发证据过期错误。

主 Agent 保留了本批开始前的源代码快照，两个 Agent 分别按 Standards 和 Spec 对增量交叉复审；两轴均未发现新增阻断。原有财务记录级联删除、BYOK Embeddings 未知费用、工单路由职责与重复结算逻辑仍未关闭。

后续更新：上述 BYOK Embeddings P2 已由 [EXEC-12](2026-09-12-byok-embedding-unknown-cost.md) 在本地修复并验证；历史误记零数据未回填，其余 P2 仍待处理。

## 后续预发布要求

1. 在隔离预发布数据库演练迁移、cutover audit 和应用回退；切换时暂停新计费写入并妥善处理在途请求、Webhook 和恢复 worker，避免把数据迁移当作无状态代码发布。
2. 解决 audit 报告的历史资金归属及未完成旧 hold；未核验资金继续隔离。
3. 使用预发布凭据验证实际 Provider、邀请邮件、认证浏览器流程和 Cloudflare Worker 行为。
4. 通过发布门禁后再部署并核验线上结果。应用回退不应自动撤销资金隔离或恢复已撤销邀请。
