# Stripe webhook 与隔离账本验收（2026-09-15）

范围：M1 `G03.stripe-test`、`G05.environment` / WP05 / T05。基线为本地 `d2d7667` 加本轮未提交的验收脚本。对应 [M1 交付基线](./2026-09-09-m1-delivery-baseline.md)、[范围登记](./2026-09-09-scope-register.md) 与 [Credits 支付进展](./2026-09-13-credits-payment-flow.md)。

结论：新增可重复执行的 PostgreSQL 验收 harness，真实运行生产 webhook handler、Stripe SDK 签名验证、事件领取和钱包/账本事务。本轮六组 45 次受控事件投递通过。事件与 PaymentIntent 查询回复均为本地合成 fixture；没有创建或完成真实 Stripe 测试付款，不能据此关闭 `G03.stripe-test` 的外部集成验收。

## 实现与安全边界

- 入口：`scripts/check-stripe-webhook-postgres.ts`。仅接受显式 `STRIPE_ACCEPTANCE_TEST_DATABASE_URL`，要求 loopback、`agw_stripe_*test` 专用库名及无连接查询覆盖参数，不使用运行时数据库作为默认值。
- 不读取预览 Stripe key。执行进程使用明确无效的本地 fixture key 和随机 webhook secret；测试正反两个模式时只替换本进程配置，没有触达 live 商户。
- 所有 `fetch` 由网络哨兵拦截；仅指定 fixture PaymentIntent 的读取返回合成收据，其余请求被拒绝，并在结尾断言没有意外请求。没有 HTTP 服务端口、付款创建、绑卡或外部通知。
- 正例 Checkout 金额和 metadata 来自生产 `buildCreditsCheckoutParams`：5 USD → 500 cents → 5,000,000 micro-USD。Webhook 通过生产 `handleStripeWebhook` 和独立 `runWithRequestDatabase` 连接执行，并非重写账本算法的 mock。
- UUID 标记测试用户与事件；`finally` 仅清理自己创建的记录，不删除其他数据。运行库仍须为独立验收库。

## PostgreSQL 实证

环境：本机 Colima `agw-p1-review` / 容器 `agw-p1-postgres` / PostgreSQL 16 / `127.0.0.1:55479`。新建空库 `agw_stripe_acceptance_20260915_test`，使用现有 migration runner 应用完整迁移至 0083；只读核验 `_ai_gateway_migrations` 最新记录为 `0083_wallet_sign_in.sql`，`public.wallet_address` 表存在。预览数据库、用户资金、预览配置、Docker context 和运行进程均未改变。

| 场景 | 预期及实际 |
| --- | --- |
| 首个 paid completion 同时投递 8 次 | 全部 HTTP 200；只有一个事件 receipt 和一个 topup；test 余额增加 5,000,000；ledger 金额、余额、session ID、PaymentIntent ID、收据及环境一致 |
| 同 event 再投递 8 次、同 session 用 8 个不同 event ID 投递 | 全部 HTTP 200；该 session 仍只有一次到账 |
| unpaid completion → async paid success → 重放 unpaid / 新 event 的旧 unpaid 状态 | 未支付不入账，async 成功只加一次，后到未支付事件不撤销或重复入账 |
| 缺签名、错误 secret、签名后篡改 body、过期 600 秒 | 均 HTTP 400；没有持久化事件 receipt，没有资金变化 |
| live event 到 test handler、test event 到本地模拟 live 配置 | 均 HTTP 400；没有持久化事件 receipt，没有资金变化 |
| event 为 test、内部 Checkout 为 live，或 metadata 声明 live | 均 HTTP 500 且记录 failed，可见失败；没有资金变化 |
| paid event 对应用户不存在，创建 fixture 用户后并发重试 8 次 | 首次 HTTP 500、receipt 为 failed、没有 ledger；重试后 processed，test 余额 5,000,000，只有一个 topup，live 为 0 |

第一位测试用户初始 live=12,345、legacy=67,890 micro-USD。在所有正反例后两者完全不变；test 最终=10,000,000，恰等于两个不同 session 的到账总和。第二位用户只接收失败后恢复的 5,000,000 test 额度。结束后独立核验 `user`、`credit_wallet`、`credit_ledger`、`stripe_webhook_event` 四表计数均为 0。

## 已有测试盘点与本轮检查

- `credits-checkout.test.ts`：Checkout setup/payment 模式、USD/cents/micro-USD、hosted 参数、crypto 与金额边界。
- `billing-environment.test.ts`：key 与模式组合、对象环境、余额视图、隔离 external ID、退款身份。
- `stripe-webhook-event.test.ts`：failed→processing 的并发 CAS。
- `billing-credit-mutation.test.ts`：钱包锁、ledger 幂等与重放。
- `billing-format.test.ts`：金额及 Stripe 事件 retry 的基础语义。
- 聚焦运行上述 5 文件，32 项 Vitest 全部通过。新增 PG harness 最终版运行通过；未运行全量发布检查，未提交、推送或部署。

重复执行：先将当前应用迁移应用到新的独立 loopback `agw_stripe_*test` 数据库，然后使用安全环境注入运行：

```sh
STRIPE_ACCEPTANCE_TEST_DATABASE_URL='<专用测试数据库连接>' npx tsx scripts/check-stripe-webhook-postgres.ts
```

脚本拒绝缺少变量、非 loopback、非约定库名或连接查询覆盖参数的目标。不要把预览、共享业务或生产库连接传入。

## 尚未完成的真实支付证据

1. 在已授权的 Stripe test 商户完成实际 Checkout 付款，记录脱敏 session ID、PaymentIntent ID、金额、货币、`livemode=false` 和付款成功状态。
2. 核实实际 Stripe / CLI 转发的签名事件到达运行应用，关联 event receipt、session external ID、ledger 及充值前后 test 余额；验证 live/legacy 不变。
3. 通过真实 Stripe 测试事件重新投递，确认账本不重复到账。记录实际 relay 和 HTTP 结果，不能将本轮合成事件当作该证据。
4. 绑卡、自动充值、hosted 浏览器确认与支付方式支持仍按既有范围另行验收；本轮也不认证 Cloudflare 部署目标、进程崩溃后永久 processing receipt 恢复、付款取消/退款全生命周期。

本轮没有复现需要修改生产支付逻辑的缺陷。同步修正 `docs/stripe-webhooks.md` 的接入文档：补全 async 成功及其他已处理事件，将错误 metadata 字段 `amountMicroUsd` 改为实际 `creditsMicroUsd`，说明环境作用域和隔离验收入口。
