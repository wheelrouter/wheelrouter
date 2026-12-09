# Stripe 恢复状态只读审计（2026-09-15）

范围：承接 [receipt 租约恢复](./2026-09-15-stripe-webhook-recovery.md)，为运营人员提供恢复可见性；不修改 schema、领取或财务逻辑，也不新增公共 HTTP 接口。

## 入口与行为

- `scripts/audit-stripe-webhooks.ts`：显式 `STRIPE_AUDIT_DATABASE_URL`，不回退到应用数据库配置；通过 `runWithRequestDatabase` 保证请求级数据库连接关闭。支持 `--environment=test|live|legacy_unknown|all`、`--limit=1..500`、`--json`、`--help`，默认 all / 100。
- `src/lib/stripe-webhook-audit.server.ts`：PostgreSQL READ ONLY 事务中读取 receipt 明确列。以单个数据库时间快照及 `coalesce(lease_expires_at, created_at + 300 秒) <= clock_timestamp()` 对应规则判定期限，与实际 claim 的边界一致。
- `src/lib/stripe-webhook-audit.ts`：纯分类及严格参数校验；不自行用应用时间重算期限。UTC 时间由数据库格式化到微秒，避免 Drizzle raw timestamp 表示差异或 JavaScript 毫秒精度改变边界。

失败、过期事件优先，其次仍在 processing 的事件，未知状态随后，processed 最后。稳定次序使用 created_at / environment / event ID。读取 limit+1 行判断 `has_more`；`page_counts` 只统计实际返回的页，不把截断结果当作全库总数。最大返回 500 行，没有自动翻页或后台扫描。

| 分类 | 含义与动作 |
| --- | --- |
| processed | 已持久完成；none |
| fresh_processing | lease 尚未过期；wait_for_lease |
| expired_processing | lease 已过期；redeliver_event |
| failed | 处理已失败；review_failure_then_redeliver |
| legacy_processing | processing 的 lease 为 NULL；按 created_at+300 秒区分 wait_for_lease / redeliver_event |
| unknown | 无法识别的状态；review_status，不能盲目重投 |

未完成事件的 `legacy_unknown` 环境使用 `review_environment`，不能按 test/live 直接重投。所有 action 只是建议，不创建或投递事件，不发起付款，不执行定时任务。

每行严格只输出 `event_id`、`type`、`billing_environment`、`status`、`lease_state`、`lease_expires_at`、`effective_lease_expires_at`、`observed_at`、`age_seconds`、`action`。不会 SELECT/输出 error_message 或 processing_token，也不查询用户身份、Stripe 凭据或事件正文。CLI 错误仅显示固定说明，不打印原始数据库异常或连接内容。

## 聚焦验证

`src/lib/stripe-webhook-audit.test.ts`：29 项分类、legacy 期限、数据库边界、allowlist、环境及参数测试通过。CLI 参数用对象测试行传入完整数组，正向覆盖多个参数及任意顺序，反向覆盖重复 limit/json/environment，避免参数数组被测试框架展开后出现假阳性。

`scripts/check-stripe-webhook-audit-postgres.ts`：只接受显式 `STRIPE_ACCEPTANCE_TEST_DATABASE_URL` 的 loopback `agw_stripe_*test` 专用空 receipt 库，要求已有 0084。实际使用 PostgreSQL 16 / `127.0.0.1:55479/agw_stripe_acceptance_20260915_test`，没有读取预览密钥或访问外部数据库。

15 条合成 receipt 覆盖 processed 噪声、fresh/expired、failed、legacy fresh/expired、未知状态及三种环境；同时创建一套标记的钱包/账本 fixture。四组验证全部通过：

1. 将应用 `Date.now()` 改为 0，数据库期限分类仍正确；同一查询的所有 observed_at 相同；test/live 的建议资格与实际 claim SQL 谓词逐行一致。
2. environment 过滤、limit=2、优先级、has_more 和页内计数正确；旧 processed 噪声不会挤掉失败或过期记录；重复读取的身份/分类/建议保持一致。
3. 实际执行 JSON 和文本 CLI；显式数据库连接生效，即使应用 DATABASE_URL 为不可用占位值；输出不含植入 error_message/token/用户资料的私有哨兵，行字段白名单精确匹配。
4. 多次查询前后，对完整 receipt、ledger、wallet 按 ID 排序后计算 SHA-256，三份快照完全一致，证明审计没有改写这些记录。比较只输出断言结果或摘要，不打印原始记录。

测试结束仅清理此次 UUID fixture；随后独立 SQL 核验 user、credit_wallet、credit_ledger、stripe_webhook_event 均为 0。无迁移、付款、外部调用、提交、推送或部署。

运行说明见 [Stripe Webhooks](../../stripe-webhooks.md#read-only-recovery-audit)。这是瞬时运营观察，不证明 Stripe 已实际重新投递或真实支付成功；真实外部支付验收仍按原记录推进。
