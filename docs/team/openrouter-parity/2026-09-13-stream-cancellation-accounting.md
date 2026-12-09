# EXEC-14 — 流式中断事实与待对账回归（2026-09-13）

状态：本地实现及针对性验证通过。未提交、推送、生产迁移或部署；不表示完整发布门禁通过。

## 复现与修复

旧流式契约 `controlled_stream_cancellation_persists_499_without_billing` 实际失败。新增真实 handler + PostgreSQL + loopback HTTP 回归后发现更深的问题：平台流式路径只在成功结算时创建 usage；中断仅把 billing request/attempt 标记待对账。因此取消后的 generation 详情没有记录，而不是一条已证实零费用的失败记录。首次实际回归在 `assert(row)` 失败。

- 中断终态调用 `recordPendingPlatformStream`。在钱包、request 与 usage 的事务锁下保存 499/502、取消/上游错误、来源与归属；保留余额 hold 和未知 Provider 成本，不写 debit 或 release。
- 同一终态重复执行幂等，迟到取消不覆盖已结算请求；身份/Key/Workspace/surface/授权不一致拒绝。正常完整流继续使用既有原子结算流程。
- 新增 0082，将未知费用 `null` 的允许范围扩展到真正流式且 accounting 为 pending/quarantined 的记录。SQL 使用 `IS TRUE` 防止 NULL 三值逻辑放宽边界；非流式、缺失 accounting state 或已 finalized 的平台未知费用仍被拒绝。没有改写历史数据。
- `logUsageEvent`、Drizzle schema、两个迁移入口、readiness 与 OpenAPI 同步。generation 增加 `stream_accounting_state`，取消费用显示未知；已有 Activity/CSV/预算的 nullable-cost 路径继续生效。
- 旧取消/上游中断 smoke 改为核验未知费用、真实 reservation、无已结算 debit，以及钱包减少额等于 hold。每个失败场景使用独立测试账号，因为未知成本会按现有规则阻止同账号的有限预算继续派发；不清空 pending 资金来继续测试。
- 新增聚焦 HTTP 模式 `stream-outcomes:http`：使用生产构建的本地 Node 应用、真实登录态和本地 Provider。仅验证本切片，输出独立 object，不覆盖完整首调认证产物、不执行无关页面门禁。完整首调入口仍保留原有成功、错误及取消场景。
- CI 的隔离 PostgreSQL 步骤增加 `stream-cancellation:postgres` 硬失败检查。配置尚未推送，没有本次远端 CI 结果。

## 实际证据

| 用例/检查 | 本轮结果 |
| --- | --- |
| ST14 / 无 usage 取消 | 499 与 client_cancelled 持久化，关闭上游 socket，pending 与 null cost；hold/TPM 不释放 |
| ST14 / 部分 usage 取消 | 仍待对账，不把片段作为最终结算证据 |
| ST14 / 有完整 usage、无 DONE | 取消后仍待对账，不提前扣费 |
| ST14 / 上游错误 | 502 与原错误保存，Activity 可见，成本未知 |
| G04 / 完整成功流 | 200、finalized、一次 debit，余额与实际费用一致 |
| G04 / 重放与身份变更 | 重复/迟到终态不改 usage/request/ledger；不同 Key 身份拒绝 |
| H02 / 有限预算 | 未知成本后同账号新推理返回 429，未增加 Provider 派发 |
| ST37 / schema | 空库 0000–0082 与重复迁移通过；0081 财务保留回归在新 schema 下仍通过 |
| 已有业务回归 | Chat 九场景与 Embeddings 四次上游调用通过，未知 Embeddings 与非 BYOK 非流式 NULL 拒绝保持 |
| HTTP 集成 | 27/27，通过真实登录、generation、Activity、ledger、credits 与上游取消计数核验 |
| 单元与类型 | 七文件 104/104；应用和脚本 typecheck 通过 |
| 契约 | 流式契约 20/20；OpenAPI 76 operations、migration runner、deployment readiness、billing environment 23/23 通过 |

本机专用 Colima `agw-p1-review` / PostgreSQL 16 / loopback 55479；新增空库 `agw_stream_fresh_test`，已有专用 retention 与 embedding 库升级到 0082。没有访问生产数据库、真实收费 Provider 或发送测试邮件。完成后核验三个测试库的 user/usage/wallet/ledger/request 均为 0，专用 Colima profile 已停止，Docker context 已恢复为 `colima`。HTTP 测试使用新建、已验证的临时账号测试真实登录，不认证邀请注册或邮件投递流程。

源码以 `e6c3614c5bfe3486df40879e310c55b2a81bde88` 加未提交增量为准，包含上一轮 EXEC-13。隔离快照代码清单 SHA-256 `ac6f25922bb6da6f89f61a9a49db266d9e281d4d8a606be5d6f0697f948907ec`，锁文件 SHA-256 `60826248f8238872e2bef9cd20de682818eae6bac036f33234d2b58cb72a1018`，逐文件摘要在 `/tmp/agw-stream-candidate-manifest.json`。快照共享已安装依赖，不是干净安装认证。最终日志包括 `/tmp/agw-stream-postgres-final.log`、`/tmp/agw-stream-http-final.log`、`/tmp/agw-stream-contract-final.json`、`/tmp/agw-stream-fresh-migration.log`、`/tmp/agw-stream-replay-migration.log`、`/tmp/agw-stream-chat.log` 和 `/tmp/agw-stream-embeddings.log`。

## 限制与下一步

- 本切片覆盖平台出资 Chat 及复用该流程的中断记录；不自动修复历史缺失 usage 或历史误记零，不宣称全部 BYOK/Responses/其它协议已认证。
- Pending 成本不会自动按零释放；证据补录、费用确认与人工复核流程仍待完善。未知成本会阻止有限预算继续消费，需真实对账证据解除限制。
- 独立复核、预发布迁移/应用回退、真实 Worker/Provider/浏览器、全量发布门禁与容量验收仍未完成。
- 原三组发布阻断中的流式契约已聚焦通过；Automation execution archive 和 OpenRouter parity 仍未解决，未重跑全量 gate，不能据此推断只剩两项失败。
- 下一轮可继续结算逻辑复用及工单路由职责，或完善有证据的 pending 费用恢复；按实际依赖选择小切片。
