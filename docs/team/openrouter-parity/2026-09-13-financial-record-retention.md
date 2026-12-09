# EXEC-13 — 财务记录保留（2026-09-13）

状态：本地实现与隔离 PostgreSQL 回归通过，未提交、推送、部署或迁移生产。用户当前只恢复代码修改与测试；生产操作继续暂停。

## 问题与修复

在已迁移至 0080 的 PostgreSQL 16 中，直接删除存在账本的账号会成功并级联删除交易。首次执行 `scripts/check-financial-retention-postgres.ts` 返回 `Missing expected rejection`，事务最终回滚，未污染旧测试库。数据库无自定义删除触发器，根因是三项 `ON DELETE CASCADE`；应用路由不是此次复现的必要条件。

新增 `0081_financial_record_retention.sql`：

- `credit_ledger`、`credit_wallet`、`billing_customer` 的 owner 外键改为 `RESTRICT`。只要仍有这些记录，直接删除账号就失败；包含多账号的同一删除语句整体回滚，不清空余额、债务、隔离额或支付资料。
- `credit_ledger.usage_event_id` 改为独立财务身份快照。正常清理 usage 后不再置空，既有唯一 debit 索引继续阻止同一 generation 重复扣款。Workspace/Key 删除也不更改账本。
- Drizzle schema、两个迁移入口及 readiness 同步到 0081。迁移没有重写交易或资金，也不推断历史已丢失的 NULL 引用。
- 测试清理集中到 scripts 专用 `deleteFixtureUsers`，在事务中按明确 fixture IDs 删除相关财务记录及身份；生产账号删除不能调用此工具。24 个原先只删除用户的测试入口接入；另三个 PostgreSQL 脚本补齐显式清理。结算 smoke 不再吞掉清理错误。
- 新增 `financial-retention:smoke`，CI 增加独立临时数据库上的硬失败步骤。CI 配置仅在本地修改，未推送，因此没有远端运行结果。

此修复是数据库保留边界，不是完整账号注销/脱敏产品。财务期限及经过审计的归档/注销流程仍由 DEC06.d 等决策约束；不会为了允许删除而手工清账。持有数据库写权限的管理操作仍能显式删除账本，本次没有实现数据库角色权限或永久不可变存储。

## 本轮实际验证

环境：本机独立 Colima `agw-p1-review`、PostgreSQL 16、loopback 55479。新建 `agw_retention_20260913_test`；Embeddings 使用其固定专用库 `agw_embedding_unknown_test`。只调用本地受控 Provider，无真实付费请求或外部邮件。完成后测试数据已清理、专用 Colima profile 已停止、Docker context 恢复为 `colima`。

| 检查 | 结果与覆盖 |
| --- | --- |
| 原始复现 | 旧 0080 库失败；修复后相同删除断言通过 |
| 带数据迁移演练 | 0080 库事务中执行真实 0081 SQL，全部账本/钱包/客户行逐字段不变；随后回滚 DDL 与 fixture |
| 空库与重放 | 0000–0081 实际迁移通过；再次运行迁移 runner 跳过已记录迁移 |
| 财务保留回归 | 三类 owner 删除拒绝、批量删除原子性、无财务账号可删除、Workspace/Key/usage 清理后账本保留、重复 debit 拒绝 |
| 双连接竞态 | 先入账后删号：删除等待锁后拒绝；先删号后入账：入账等待锁后拒绝，无丢账或无归属记录 |
| Fixture 清理 | 明确作用域、其他用户 sentinel 不变、重复清理幂等；业务回归后新测试库 user/ledger/wallet/customer/request/attempt 均为 0 |
| Chat+PG+本地 HTTP | 九场景通过，覆盖成功、默认上限、JSON/SSE、未知成本 hold、fallback、未派发释放 |
| Embeddings+PG+本地 HTTP | 四次调用覆盖已知零/正费用、缺失/部分 usage；scope、预算、TPM、账本无扣款及未知显示通过 |
| 非流式结算与唯一 debit | 各五项通过，包括重放、变更拒绝、事务回滚、并发唯一扣款 |
| 类型与契约 | 应用/脚本 typecheck 通过；readiness 六项测试通过；migration runner、deployment readiness、billing environment schema 23/23 通过 |

隔离源码候选：基于 `e6c3614c5bfe3486df40879e310c55b2a81bde88`，包含本次未提交增量；锁文件 SHA-256 `60826248f8238872e2bef9cd20de682818eae6bac036f33234d2b58cb72a1018`。快照 tracked diff SHA-256 `0b33dade00a4862d031edcc444c96632f0ee969cb7a83ee43a757d8641389a5c`。新增 SQL 与回归文件摘要见本地 `/tmp/agw-retention-candidate-manifest.json`。后续文档更新不改变已测应用代码。快照使用同一已安装依赖，属于源码隔离，**不是干净依赖安装认证**。

原始日志保存在 `/tmp/agw-retention-*.log`。快照中 pnpm 尝试自动校准符号链接依赖目录时拒绝无 TTY 操作，未继续安装；后续通过项目原始 Node/tsx/Vitest 入口执行等价检查。Embeddings 第一次使用新通用测试库被其固定库名保护拒绝，随后使用原专用库并迁移到 0081 后通过。两项环境入口失败不记为业务通过。

## 仍未完成

- 独立复核、完整账号保留/注销策略、历史已丢失数据的可恢复性核验。
- 生产/预发布迁移、真实 Worker/Provider/浏览器验收。此次不运行完整发布门禁，也不声称百万用户容量或全功能验收通过。
- 既有流式取消契约、Automation operator archive、OpenRouter parity 三组发布阻断保留。下一轮可处理流式取消旧 smoke 与 reservation/pending 事实的一致性；结算逻辑复用和工单路由职责仍在待办。
