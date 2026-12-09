# Stripe processing receipt 崩溃恢复（2026-09-15）

范围：M1 `G03.stripe-test` / `G05.environment` / WP05，承接[签名与账本验收](./2026-09-15-stripe-ledger-acceptance.md)。源码为本地 `d2d7667` 加未提交增量。此次修复过期 `processing` receipt 被永久当成已完成重复事件的问题；不包含外部付款或部署认证。

## 复现与诊断

按 `diagnosing-bugs` 技能先扩展 `scripts/check-stripe-webhook-postgres.ts`：在独立 PostgreSQL 写入一条十分钟前的 `processing` receipt，未写任何对应充值，再通过生产 `handleStripeWebhook` 重投同一个有正确签名的合成 paid Checkout。

执行命令（连接通过安全环境注入，未打印凭据）：

```sh
STRIPE_ACCEPTANCE_TEST_DATABASE_URL='<独立 loopback 测试库>' npx tsx scripts/check-stripe-webhook-postgres.ts
```

旧实现连续两次失败，每次约一秒；HTTP 已返回 200，余额断言为：

```text
actual test_balance_micro_usd:   10000000
expected test_balance_micro_usd: 15000000
```

最小触发条件是“旧 processing receipt + 未到账 + 同事件重投”；不需要真实 Stripe API 或浏览器。

诊断假设及核验：

1. 领取分支仅允许 `failed` 重试。预测：同一有效付款 fixture 在 failed 场景能到账，在 processing 场景不会。既有 failed→并发重试正例通过，新 processing 反例稳定失败，符合预测。
2. 处理记录没有时间期限，老 processing 永远不进入领取分支。预测：把 created_at 改成十分钟前仍不能恢复。复现符合；旧表没有 lease 列，领取逻辑也未读取 created_at。
3. 账本已经记过交易而幂等检查挡住了入账。预测：应存在该 session 的 topup。复现中没有这笔账；处理分支在执行 side effect 前就返回 duplicate，排除此解释。

根因：事件去重把“正在处理”与“已持久完成”都压缩成一个 false，调用方对两者一律返回成功；receipt 又没有期限或崩溃后的接管能力。

## 实现

- `0084_stripe_webhook_processing_lease.sql` 为 receipt 新增 `processing_token` 和 `processing_lease_expires_at`（timestamptz）两列。没有改写历史 receipt 或财务记录；Drizzle schema 与两个 migration runner 同步。
- 每次领取产生新的随机 token。通过单条 `INSERT … ON CONFLICT … DO UPDATE … WHERE` 原子插入或接管，只能领取 `failed` 或已经到期的 `processing`。
- 租约为 300 秒，以 PostgreSQL `clock_timestamp()` 计算和判定。旧 receipt 的 NULL lease 使用 `created_at + 300 秒`；旧新记录都不会无限期占有处理权。应用机器时钟不参与领取或终态授权。
- 领取返回 `claimed` / `processed` / `busy`。只有 durable processed 才返回 HTTP 200 duplicate；fresh lease、竞争失败或状态不确定返回 HTTP 503 和 `Retry-After: 30`，保留 Stripe 后续重投机会。
- 写 processed/failed 都必须同时匹配 scoped event ID、当前 token、processing 状态及未到期 lease。旧 owner 或过期 owner 的终态写入返回 false，handler 返回可重试 503，不覆盖新 owner。
- 已提交的充值仍由原有 session scoped external ID、钱包行锁及 ledger 幂等保护。租约到期允许再次运行 handler，但不会因此重复加钱。此切片没有重写 grant/ledger 核心。

不存在周期扫描或新建 automation。恢复由 Stripe 的自动重投或受控手工重投触发；如果停止投递，过期 receipt 仍需重新投递才会恢复。此次 fencing 保护 receipt 状态，不能取消已经在运行的旧处理调用；财务 side effect 继续依赖既有账本幂等。

## 验证证据

数据库：本机 PostgreSQL 16，`127.0.0.1:55479/agw_stripe_acceptance_20260915_test`，此切片只向该隔离库应用 0084。复用原 harness 的无外网哨兵、随机 fixture 身份及 finally 清理。所有事件、PaymentIntent 回复及收据均为合成 fixture。

| 新增场景 | 结果 |
| --- | --- |
| 旧 NULL lease processing，崩溃在入账前 | 重投恢复成 processed，仅加一次 5,000,000 test micro-USD |
| 新领取的 fresh lease | DB 计算剩余时间在 0–300 秒；重投 503 + Retry-After，token 和余额不变 |
| lease 过期、尚无新 owner | 原 token 写成功或失败均被拒绝 |
| 8 个独立连接并发接管同一过期 receipt | 恰有 1 个 claimed、7 个 busy；新 token 与旧 token 不同 |
| 接管后旧 owner 写 processed / failed | 均返回 false，新 token 和 processing 保持；之后的当前 owner 失败可重试 |
| 新 owner 完成后旧 owner 再写 failed | 被拒绝，processed 不被回退 |
| 调用生产 grantCredits 提交后，模拟崩溃而不写 processed | 租约到期后重投成功，ledger 行数和钱包无第二次增长 |
| 实际 handler 在受控 PaymentIntent 查询期间失去租约 | 旧 handler 返回 503；已提交 credit 保留；下一次重投成为 processed 且不重复到账 |

最终 harness 包含 11 组、51 次 HTTP handler 投递，加上独立连接的领取和终态 CAS 检查。上一轮“并发处理中也全返回 200”的结果是旧实现行为；本轮允许尚未完成的投递返回 503，全部完成后的重放仍为 200。

运行结果：

- 原始复现由红转绿；11 组最终通过。为核验清理中的并发问题，之后连续运行 5 次也全部通过。
- `stripe-webhook-event.test.ts`、`billing-environment.test.ts`、`billing-credit-mutation.test.ts`、`credits-checkout.test.ts`、`billing-format.test.ts`：5 文件 39 项测试通过。
- 完整应用 `npm run typecheck` 通过（15 秒）；`git diff --check` 通过。主 agent 后续集成验证：12 文件 115 项测试、scripts typecheck、生产构建、readiness / OpenAPI / Files / migration runner / Chat 契约通过；39 项聚焦测试包含在集成范围内，不另加到总数。
- harness 并发步骤改为等待 `Promise.allSettled` 后才抛断言，避免先失败的任务触发 finally 时其他事务还在运行。首次调试曾在清理中碰到 FK 拒绝；已按明确 UUID 清理该次 fixture。最终独立 SQL 核验 `user`、`credit_wallet`、`credit_ledger`、`stripe_webhook_event` 均为 0。

首次调试的清理错误没有证明业务账本异常；后续核对确认只是隔离测试 fixture。没有借此改动用户账本。

## 发布与剩余边界

上线需先应用 0084，再切换代码，并等待旧版本正在处理的 webhook 请求排空；旧二进制没有 token fencing，混跑时不能据新代码测试结果承诺完整保护。新代码的 readiness 最低 schema 版本由主 agent 配套更新。主 agent 已向本地 preview 安全应用 0084，并验证 readiness 为 ready；没有资金或用户数据变更，也不是生产部署。此 agent 仅迁移独立验收库，没有修改预览支付配置、外部付款、提交、推送或部署。

真实 Stripe Checkout 付款成功、真实签名 relay、实际重投以及 Cloudflare 运行环境仍沿用上一份验收记录的待办。本轮也不认证退款/订阅不同事件之间的业务排序；恢复机制保证同一 event 的 receipt 可重新领取，不能替代跨 event 的业务规则。
