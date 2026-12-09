# 平台正价推理账本：隔离 PostgreSQL 验收

日期：2026-09-15。范围：M1 `G01.wallet`、`G04.reserve`、`G05.environment`、`G06.settle`、`G08.price-version`、`I01.activity` 的本地受控核账切片，对应范围索引 `UI-04`。这不是上述子能力整体关闭，也不是实际商业 Provider 的认证。

## 环境与实现

基于已有 `scripts/check-chat-billing-postgres.ts` 扩展验收，未新增另一套重复 harness，未修改生产业务逻辑。PostgreSQL 16 位于共享本机容器的 loopback 55479；新建专用数据库 `agw_paid_ledger_20260915_test`，全新应用迁移 0000–0083。应用 handler 通过真正的 PostgreSQL 连接和随机 loopback HTTP Provider 执行，所有身份和密钥都是本次 UUID fixture。没有使用预览用户的 BYOK、钱包、会话或配置，没有外部付费 API 消费。

请求进入 `handleChatCompletionsApiPost`，然后通过真实本机 HTTP 访问受控 Provider；本次没有启动完整 Vite/Worker 入站 HTTP 服务。正价请求采用平台资金源，API model 为 `openai/gpt-4.1-mini`，Provider 为 `openai`。这是受控 Provider 用于复验本地计费路径的 exact ID，不是成功调用商业 OpenAI 服务的证据。

价格快照为 `schemaVersion=1`、`runtime:openai:openai/gpt-4.1-mini:0.4:1.6`，输入/输出价格分别为每百万 Token $0.4/$1.6。版本身份和完整价格保存在 attempt；本次没有证明已经建立独立、可运营的价格版本注册表。

## 验收结果

所有金额单位为整数 micro-USD。正价测试初始 live 钱包为 10,000,000，另有 test 钱包 10,000,000；后者在所有正价调用中保持不变。

| 场景 | 输入 / 输出 / 总 Token | 实际扣款 | 调用后 live 余额 | 结果 |
| --- | --- | --- | --- | --- |
| 默认输出上限 | 10 / 1024 / 1034 | 1,642 | 9,998,358 | HTTP 200、settled、1 debit |
| 显式输出上限 | 10 / 4096 / 4106 | 6,558 | 9,991,800 | HTTP 200、settled、1 debit |
| SSE | 10 / 1024 / 1034 | 1,642 | 9,990,158 | HTTP 200、settled、1 debit |
| 相同旧/新 Token 上限参数 | 10 / 128 / 138 | 209 | 9,989,949 | HTTP 200、settled、1 debit |

逐个 generation 断言 user、API key、model、Provider、platform funding、非 BYOK、价格快照、Token、upstream cost、实际售价、授权上限、reservation、完整 reservation release、唯一 usage debit 和钱包一致。四次累计扣款 10,051；独立用保存价格与 Token 计算金额，与 usage/attempt/request/ledger 相同。live 钱包与仅 live 账本总额相同。

每个已结算 generation 同时开启四个独立 PostgreSQL 连接重放结算：共 16 次返回未再次扣费，usage、attempt、request、全部账本和钱包事实逐字段不变。每个 generation 再提交冲突 Token/金额重放，共四次拒绝，持久数据保持不变。此项证明已结算结果的并发重放幂等；不是两笔新请求竞争同一不足余额的 AC03 首次预留并发认证。

新增资金环境反例：`BILLING_ENVIRONMENT=test`，钱包只有 test 余额 10,000,000、live 余额为 0 时，平台请求返回 HTTP 402、上游 dispatch 为 0，钱包不变且账本仍只有原 test grant。随后仅对 disposable fixture 增加 live grant 再执行上述正价场景。Stripe 测试余额不能直接作为可消耗的真实平台资金，也不能把测试支付成功与真实商业推理消费合称已完成端到端闭环。

既有五个边界场景同轮通过：收到请求后断流保留未知费用/TPM/资金预留；JSON 和 SSE 禁止未知平台费用后的再次平台回退；平台断流后 BYOK 成功仍保留前一笔未知平台费用预留；未 dispatch 的准备阶段释放预留。BYOK 场景只证明风险预留没有被错误释放，不用它证明平台扣款。

## 复验命令与清理

```sh
MIGRATION_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_paid_ledger_20260915_test node --import tsx scripts/apply-sql-migrations.ts
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_paid_ledger_20260915_test node --import tsx scripts/check-chat-billing-postgres.ts
npm test -- src/lib/inference-billing/embedding-credit-reservation.server.test.ts src/lib/inference-billing/usage-billing-terms.test.ts src/lib/inference-billing/non-streaming-persistence.server.test.ts
```

- 迁移、10 场景 DB/handler/HTTP harness 均退出 0；三个聚焦 Vitest 文件 58 项通过。
- 最终脱敏结果保存于本机 `/tmp/agw-paid-ledger-acceptance.json`，迁移输出为 `/tmp/agw-paid-ledger-migrations.log`。stderr 的四次 `UND_ERR_SOCKET` 是脚本主动断开 loopback socket 的故障场景，不是外部 Provider 故障。
- 脚本清理只删除本次 UUID fixtures。最终独立库 user、usage、wallet、ledger、billing request、billing attempt 均为 0；loopback Provider 已关闭，共享 PostgreSQL 和用户预览保持运行。
- 未运行完整 release gate、未提交/推送/部署、未操作生产，也没有消费真实付费 Provider。真实指定账号的付费调用、完整浏览器 Activity 核账、目标 Worker、商业 Provider 组合与 Alpha 验收仍待后续独立执行。
