# WheelRouter 支付与消费：已批准设计及实施记录

日期：2026-09-19。用户已认可单图中的支付/消费方案，授权按此开发；不是上线、真实扣款或切换现有账本的授权。

## 2026-09-22 P6 商业配置闸门（仍未启用）

- 新增 `wheelrouter.managed-commercial-policy.v1` 严格策略，绑定 Stripe
  billing environment、managed environment 与 instance ID，并显式声明层级、
  平台费或 markup basis points、USD/micro-USD 额度规则、支付方式白名单及税务处理。
- `MANAGED_COMMERCIAL_POLICY_ENABLED` 默认 false；JSON 缺失、占位、未知字段、
  绑定不一致或金额/税务语义不完整都会 fail closed。该门禁已纳入
  `pnpm managed-release:check`，也可独立运行
  `pnpm managed-commercial-policy:check`。
- 检查仅解析配置并输出脱敏元数据，不访问 Stripe、数据库、native 或 Provider。
  本轮没有接受商业条款、开放付款方式、启用 managed release 或部署。

同日补齐了验收证据链的本地结构：完整 PostgreSQL sandbox 与 authenticated
HTTP smoke 只有全部断言通过后才输出严格 JSON；`managed-acceptance-artifact`
importer 规范化并计算内容 SHA-256；manifest builder 再绑定当前 managed 目标与
图片 allowlist，生成由生产 reader 自校验的 manifest。所有命令均不会代替实际
运行和运营复核，本轮未执行 stateful harness，也未生成可发布证据。

P4 继续修复了一处真实隔离缺口：`getUsageQuotaForUser` 的每日请求数和 30 天
费用/未知费用聚合现均使用当前 ledger scope，避免 legacy、其他 managed 环境或
其他 instance 的记录影响当前用户准入额度。

## 2026-09-21 可调用目录与恢复入口（仍未切换商用）

- Managed 文本请求增加本地硬性费用上界
  `SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD`，并在预留和真实派发前检查
  保守费用估算、模型 context window、输入/输出模态。派发前还会使用当前
  用户映射的原生 Key 重新读取 `/v1/models`，确认模型仍属于该账户/分组；
  目录不可达、畸形或模型已移除时失败关闭。该上界不是原生价格等价证明，
  正式切换仍需运营方核验分组价格和限额。
- Managed 模式不再把本地静态目录直接当作“可调用”。服务端使用当前 WheelRouter 用户对应的原生 Sub2API Key 请求原生 `/v1/models`，再与 WheelRouter 已实现的文本输出适配器取交集。Chat 初次打开会在服务端先建立或复用该用户自己的内部 Key；浏览器拿不到原生 Key。
- `/v1/models`、Chat 选模和 Chat/Responses 推理校验复用同一个账户级目录。原生没有广告、WheelRouter 没实现、不是文本输出，或不属于当前用户/Key/分组的模型都不会进入可调用清单；推理端也拒绝绕过清单的模型 ID。匿名公共发现页仍是静态发现目录，不冒充账户可用性。
- 原生目录不可达、超限或返回畸形数据时失败关闭，不回退到 500+ 展示快照。响应体上限 2 MiB，禁止重定向，固定 10 秒超时；不会把原生 Key 写入响应或日志。
- 新增认证恢复入口 `POST /api/internal/managed-recovery`。它只恢复已确认付款但尚未入账的订单，并轮询已经发出的 native 用量；每类最多 50 条、单进程互斥，返回 200/202/409/503 的可观测状态。它不会创建扣款、重放推理或猜测消费。
- 调度器除独立且至少 32 字符的 `MANAGED_RECOVERY_SECRET` Bearer 凭据外，还必须显式设置 `MANAGED_RECOVERY_ENABLED=true`；默认关闭时入口返回 404 且不执行任务。启用配置要求 managed core 同时开启、拒绝示例占位密钥，并把每类处理量限制在 1–50。`pnpm managed-recovery-scheduler:check` 只输出脱敏配置就绪状态，不访问数据库、支付或推理服务。202 表示仍有 durable pending/failed 工作，应稍后再次调用；409 表示另一实例正持有 PostgreSQL session advisory lock。锁由专用数据库会话持有完整扫描周期，正常结束显式释放，连接或进程异常时由 PostgreSQL 自动释放；锁获取或释放故障均 fail closed，响应不包含数据库或凭据细节。
- `.env.example` 和 `.env.production.example` 已列出 managed 与恢复配置，但全部默认关闭。部署手册定义外部平台调度器的 POST/header/状态码合同；仓库不会自动安装或启用 cron。本轮没有安装生产 cron、没有开启 off-session 自动充值、没有修改真实余额/付款方式、没有部署。
- 多媒体边界保持诚实：图片生成已具备默认关闭的 managed 转发适配器，只有完整 managed 配置与显式定价模型白名单同时有效时才会发布模型并接受请求。适配器按用户/Key 做准入与最大费用预留，固定转发到原生 `/v1/images/generations`，以返回的 `x-client-request-id` 对账；图片回执必须同时包含正数图片数量及受支持的原生计费模式，账本只投影原生 `billing_mode`、媒体类型、图片数量/尺寸/尺寸明细，不产生第二次 WheelRouter 扣款。该路径尚未完成 8091 图片沙箱端到端验收，因此环境示例仍为 `[]`，正式环境不会自动开放。普通用户 Usage DTO 没有完整暴露视频计数/时长/分辨率，所以语音/视频继续明确返回 501，不能复用按 token 估算的文本结算路径。

## 2026-09-21 查询隔离切片（P4，未切换运行账本）

- 新增共享查询条件：旧账本要求三个 native 身份字段均为空；managed 账本要求实例、test/live、origin 三者完全匹配。managed 配置损坏时拒绝查询，不回退展示旧账本。
- 已接入账户用量摘要、Activity 列表/导出/图表及各分组汇总、Key 用量窗口/分组、模型/供应商账户统计、消费 Billing 汇总、generation 元数据/保留内容/反馈。所有条件与原有用户、Key 或工作空间管理员权限相交，不替代权限检查。保留内容查询同时核对 generation 的用户归属。
- 本切片仅控制当前账本的展示查询，不迁移、清理或重写历史数据。尚无跨历史账本选择器；旧 WheelRouter 记录没有 native 环境身份，本切片不宣称隔离旧账本内部的 Stripe test/live 消费。
- 预算、配额、速率及在途预留沿用现有保守规则，没有因展示过滤而放宽限制。全站其余统计入口、公共排名测试流量排除、Activity 精确原生费用跨时间桶汇总，以及 managed 准入失败记录的归属仍需后续审计，不把这一切片视为 P4 全部完成。
- 验证：9 个聚焦文件 / 56 项测试通过；包括实际服务查询边界和 PostgreSQL 执行实例/环境/origin/用户/Key 的排除测试。数据库测试只在 `agw-p1-postgres` 事务中创建临时表，结束回滚，不修改应用表或余额。应用 TypeScript 检查通过。
- 3000/8088 运行模式不变；未启用 managed、新建真实订单、保存付款方式、扣卡、发布或部署。此前 8091 沙箱通过记录是历史证据，本次未重新执行原生全链路验收。

用户此次选择的四条工作线继续保留：① P1–P6 账户/充值/消费闭环；② 实际 Sub2API 账户可用模型目录与调用限制一致；③ 自动充值实测、恢复调度和上线保障；④ 多媒体适配与独立重构。当前①完成 P4 查询切片；②代码与回归已完成、待真实 managed 账户验收；③已有安全恢复入口、仍待生产调度与 saved-card 实测；④图片原生回执投影/校验、最大费用上界及默认关闭的 guarded 转发适配器已完成，8091 无外网 fixture 与 PostgreSQL 验收脚本也已补齐，但本轮因缺少独立测试数据库环境变量且 8091 未运行而没有执行，不能记为通过；语音/视频尚未接通。

## 最新沙箱验收（同日；不等于正式商用验收）

管理员已自行完成 8091 合规确认。本轮没有代签或绕过。原生程序 + 独立 PostgreSQL + 合成签名支付事件的业务闭环通过：自动建立独立用户/Key、同一订单只入账一次、Chat/Responses 同步/流式四条路径、原生余额与前台消费汇总一致、延迟回执恢复、两 worker 并发恢复、入账后响应丢失恢复、停用 Key 拒绝消费。测试供应是无外网 HTTPS fixture，不消耗真实模型或银行卡资金。

实测修正了四个不能仅靠单元 mock 发现的问题：

1. 原生 HTTP 参数允许 128 字符，但数据库兑换码最多 32 字符。现用 4 字符前缀 + 28 字符随机串（168-bit），原失败记录不偷偷换码。
2. 原生 HTTP 幂等缓存会脱敏兑换码。重放时按返回的记录 ID 做管理端 GET，完整核对原 code/用户/金额/状态；不能接受脱敏值作为成功凭据。
3. 原生主动忽略传入的 `X-Client-Request-ID`。保存其响应头返回的真实 ID，再按 instance/env/user/key/request 精确查询。没有收到响应头时保留待核对，绝不靠相近时间/模型猜测或重放推理。
4. 原生 input 不含缓存，而 WR/OpenAI prompt 包含缓存；reasoning 已包含在 output。费用保留原生 10 位小数、求和后再转展示 micro-USD。四次 fixture 调用共 100 Token（含 24 个缓存输入，reasoning 不再额外相加），实际合计 `$0.0000222000`，展示 22 micro-USD，与余额变化一致。

恢复工具：使用同一应用的显式数据库和 managed 配置运行 `npx tsx scripts/reconcile-managed-core.ts --apply`。它仅恢复**已确认付款**的待入账订单，以及已保存对应关系的待核对消费；不发起 Stripe 扣款、不收费，也不重新调用或重放模型推理。一次最多 50 条，失败轮转避免饿死后续记录。尚未安装定时执行器。

对非 loopback 数据库执行恢复前，CLI 必须在加载任何数据库、Stripe 或 Provider
业务模块之前同时验证两个显式环境变量：
`MANAGED_RECOVERY_REMOTE_AUTHORIZATION=apply-approved-managed-recovery`（静态确认
token）以及 `MANAGED_RECOVERY_EXPECTED_REMOTE_HOST`（必须与 `DATABASE_URL` 解析、
规范化后的 hostname 精确相等）。缺失或错误 token、缺失或不匹配的 expected
host，以及缺失或畸形的 `DATABASE_URL` 均固定脱敏失败，且不得尝试连接外部服务。
这两个运行时保护只防止误操作，**不替代**用户针对目标环境和本次具体生产恢复
操作给出的明确授权；没有该次授权时不得设置 token 或执行 `--apply`。

只读运营审计：`pnpm managed-reconciliation:audit -- --page=1 --page-size=25` 只读取当前显式 configured managed instance/environment/origin 下的 pending usage，并按年龄、binding 状态及脱敏原因聚合。输出只含计数、分页信息和 `automatic_poll`、`manual_binding`、`manual_review` 动作；不返回用户、Key、generation/request/receipt 标识或上游错误原文，不修改数据库，也不访问 native provider。内部数据库扫描使用有界 keyset 分页；超过安全清单上限时 fail closed。

新增 0091/0092 保存消费归属、原生回执和精确费用；0093 保存 Stripe PaymentIntent/charge/source 归属及退款/争议调整账。0090–0093 已用于隔离测试库及本地 preview 的增量 schema 兼容，旧余额/记录不迁移，3000 不启用 managed、8088 不变。退款/争议/债务和自动充值的 8091 无外网沙箱闭环已通过；六个聚焦文件 89 项测试、应用/脚本类型检查、76 操作 OpenAPI 契约及 diff check 通过。

普通 3000 账本随后完成一笔真实 Stripe TEST Checkout：用户明确确认后支付 USD 5.00，`payment_intent.succeeded` 与 `checkout.session.completed` 均由签名 Webhook 返回 200；前端显示 USD 5.0000 余额、充值记录和 Stripe 收据。数据库订单为 `credited`，保存 PaymentIntent/charge，并且仅有一条 5,000,000 micro-USD 匹配流水。这不等于 native managed 入账验收。

随后真实 hosted setup 首次发现 Stripe 当前账户/API 版本要求 `mode: setup` 显式携带 `currency`。先用回归测试复现，再将 Billing 和 Onboarding 两个入口统一到同一个参数构造器并固定 `usd`；11 项 checkout 测试与两套 TypeScript 检查通过，修复后的 Stripe TEST 保存付款方式页面已成功加载。最终保存动作仍等待用户单独确认。

**仍需完成**：保存付款方式后的 off-session 自动充值实测；native managed Checkout 的真实商户验收；恢复调度；全部查询页面/历史环境隔离；原生价格及限额/策略等价；丢失响应头的运营处理。保留 LIVE Checkout 关闭；不得据此宣布全部支付功能完成。

## 前一轮实施进展（历史，以上述最新验收为准）

- 0090 新增按环境绑定的 native 账户及逐 Key 映射，凭据加密且绑定 instance/env/记录 ID；网络调用前先提交随机身份，崩溃后用密码证明恢复，不能按相同邮箱收编已有账户。后台已删除的映射 Key 不自动重建。
- Managed 模式的 Chat、同步/流式及 Responses 分支已编码，复用现有准入规则，直接使用 native 用户 Key；不依赖浏览器 Connect，不再把 native 当 BYOK。用稳定请求 ID 匹配 native actual_cost/token 回执，WR 仅保存展示投影。回执暂缺保留待核对，不记假零消费。目前短时轮询后仍缺回执的持久恢复任务尚未完成。
- Credits 主余额读取 native。新订单只允许进入特定隔离测试实例；正式 native Checkout 仍封闭，自动充值暂禁用，退款/争议保留失败可重试，避免误写旧平台账本。其他推理端点及未验证的路由/数据策略拒绝使用 managed 分支。
- 新建 sandbox（8091）使用 native 原程序、独立 PG/Redis/卷、固定协议 fixture；native 和 fixture 仅接内部网络，通过固定目标入口代理开放本机访问。8088 与现有 3000 未改变。0090 仅迁移到本地隔离测试库。
- 真实 native 验收目前在新实例的管理接口返回 423：需要管理员本人阅读并接受部署与运营合规承诺。未代用户同意、未绕过、未向 native 创建用户/分组/入账；已编写验收脚本，但不能称其通过。6 文件 / 63 单元与组件测试及类型检查通过，不代替完整联调。
- 本节覆盖下方旧切片状态。P2/P3 已有受开关保护的代码但未完成验收，P4 部分实现，P5/P6 仍开放。缺少退款/自动充值、商用配置、正式支付和认证浏览器验收，不能启用商用或宣布全流程完成。

## 已确认的产品规则

- 普通用户只使用 WheelRouter 注册、选套餐/充值、管理密钥、调用和查看余额/使用记录。最终客户不需要手工 Connect；原生 Sub2API 后台与诊断入口继续保留。
- 实际资金经 Stripe 进入 WheelRouter 商户账户，再按商户结算规则进入银行。Sub2API 只管理产品额度和消费，不收银行卡资金；上游 Azure 等费用由运营方另行支付。
- 最终原生接入方案中，Sub2API 是额度与消费唯一权威。WheelRouter 保存订单、支付凭据、身份/密钥映射及展示投影，不对同一次消费再扣一份平台余额。
- 前台等级/平台费、余额充值、周期订阅是不同业务概念。参考 OpenRouter 的 Standard/Business PAYG，不自动等同于 Sub2API 订阅分组；费率、税费、可用支付方式必须由正式配置和能力决定。
- 支付成功以验签回调及订单金额/币种/客户匹配为准。前端跳转、保存付款方式、创建 Checkout 都不是充值成功。
- 已收款但额度未发放必须显示“待入账”，用同一订单恢复，不能要求客户再次付款。Stripe 测试资金不得进入可调用真实供应商的原生余额。

这些规则覆盖此前“共享管理员 Key + 两侧各记一份余额”的验收桥接方案。桥接环境暂不原地切换；独立重构候选和原生兜底仍按双轨计划分别保留。

## 本次实际实现：支付订单与发放模块

1. Hosted 与 Elements 充值先写 `billing_credit_order`，再创建 Stripe Checkout；Checkout 和 PaymentIntent metadata 带订单号，Stripe 创建调用带订单级幂等键。绑定付款方式不创建充值订单。
2. 订单快照固定客户、test/live、额度、实付金额和账本所有者。已创建订单不随运行开关变化改收款用户/账本；尚未引入平台费，此时实付和额度仍为已有 1:1 规则。
3. 签名回调将新订单依次推进 `pending_payment → pending_credit → credited`；入账失败保留 paid/pending，抛出可重试错误供既有 Stripe receipt/lease 机制和 Stripe 重投恢复。
4. 真正加额的 adapter 必须永久幂等。现有 WheelRouter adapter 复用原 `stripe:<environment>:checkout:<id>` 账本键，兼容历史事件，不改旧余额和流水。
5. Sub2API adapter 复用锁定源码的 `POST /api/v1/admin/redeem-codes/create-and-redeem`。原生 `RedeemForAdminFulfillment` 在事务中同时占用兑换记录与增加余额；使用订单中独立随机、持久化且不公开的 code，不依赖会过期的 HTTP 幂等缓存。核验回执的 code、type、value、used_by、status。原生响应不匹配不得显示成功，不回落到平台钱包。
6. 原生 adapter 拒绝 test 订单；校验 live 环境和 instance ID，独立后台凭据、HTTPS/回环地址、超时、禁止重定向。它不是浏览器或推理 API Key。
7. Credits 增加按当前用户及支付环境查询的订单状态面板，有明确测试标记、待入账提示、手工刷新和错误状态；不公开原生用户、兑换码、后台凭据。最近展示 10 条新订单，旧流水仍在已有交易记录。
8. 新迁移 `0089` 只增加表/索引，不迁移或清理历史金额。订单保留身份快照，不随用户或 Connect 删除级联消失。

**重要：当前公开 Checkout 仍固定旧 WheelRouter 账本 target；原生 adapter 已编写，但尚未开放客户订单选择 native target。不能把本切片说成“支付和消费全流程已完成”。**

### Native Checkout 商业切换门槛

Managed 推理与新订单的支付账本归属是两个独立能力。仅配置或启用
`SUB2API_MANAGED_ENABLED` 不再改变普通 Checkout：订单继续固定到
WheelRouter 账本。只有显式设置 `MANAGED_NATIVE_CHECKOUT_ENABLED=true`，
managed core 完整有效、Stripe 与 native 的 test/live 环境一致，并且
`MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF` 与
`MANAGED_SAVED_CARD_ACCEPTANCE_REF` 都指向已完成、经运营复核的验收证据，
才允许新订单固定为 Sub2API authority。开关为真但任一条件缺失时，在创建
订单或 Stripe Session 前失败关闭；不会静默回落，也不会改变历史订单。

`pnpm managed-native-checkout:check` 仅输出脱敏就绪状态，不访问数据库、
Stripe 或 native 服务。当前两项验收仍未完成，示例配置全部默认关闭，因此
本切片是发布防护而不是 native Checkout 上线授权。

## 后续切片与切换门槛（已列入开发，不需要重新选择架构）

| 切片                     | 必须完成的内容                                                                                                                          | 当前状态                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1 订单与幂等发放        | 服务端订单、签名确认、目标固定、待入账、重复/崩溃恢复、状态展示                                                                         | 隔离沙箱通过；合成签名付款及重放只入账一次，尚非真实 Checkout 验收                                                                                                       |
| P2 无 Connect 身份与密钥 | 自动原生用户 provisioning；已有同邮箱不能越权收编；逐用户/工作空间 Key 映射；停用/撤销一致                                              | 核心沙箱闭环通过；独立用户/Key、跨用户拒绝和停用 Key 拒绝已验证，认证浏览器验收待做                                                                                      |
| P3 唯一消费账本          | Chat/API/stream/Responses 全入口共用用户身份；native 准入与扣费；不再共享 admin Key；严格保留 WR Key/Workspace 权限和预算约束           | Chat/Responses 同步与流式沙箱通过；其他端点及完整策略/限额等价仍待验证                                                                                                   |
| P4 余额/用量查询与对账   | 从 native 读用户可用额度和使用记录；稳定请求 ID；token/cache/推理 token/价格口径逐条对账                                                | 核心沙箱对账通过；精确费用、缓存/推理 token、延迟回执和并发恢复已验证，全部页面/历史环境隔离待做                                                                         |
| P5 退款/争议/自动充值    | 原订单目标固定、乱序/部分退款、防重、履约未确定状态、同一低余额事件不重复扣卡、持久恢复任务                                             | 核心沙箱通过；0093 调整账、部分退款、争议债务/恢复、PaymentIntent 归属和并发自动充值已验证。生产调度与真实 saved-card/off-session 验收仍开放                             |
| P6 商业配置与验收        | Pricing/Manage Plan 权益、费率与实付/额度拆分、商户可用支付方式、真实 Stripe test Checkout/重投、隔离 native 测试环境和最后本地受控消费 | 普通 3000 账本的真实 Stripe TEST Checkout、签名 Webhook、前端入账/收据及数据库唯一流水已通过；native managed Checkout、saved-card 自动充值、商业配置及正式供应调用未验收 |

P2–P5 的核心同一身份/同一账本沙箱闭环已通过，但这不是切换授权。P5 的生产调度/saved-card 实测及 P6 正式商业验收尚未完成；在这些 gate 共同通过前，不启用 LIVE native 新订单。原生实例 ID、core user ID、独立 code 必须固定到每个订单；不要靠直接改环境变量把旧订单迁移到另一账本，旧余额和未决订单要另做迁移方案。

## 验证范围

- 单元/组件覆盖订单金额、币种、客户、用户、环境不匹配；paid/pending/credited；重复与崩溃恢复；中文/英文状态；上游回执校验和 test 禁止原生入账。
- `scripts/check-stripe-webhook-postgres.ts` 使用隔离 PostgreSQL、合成 Stripe 签名事件及受控 HTTP，验证真实 handler/lease/账本事务、并发重放、pending-credit 恢复与无错误账本 fallback。
- 以上不是 Stripe 商户完成付款、native 实际充值或真实供应消费验收。本次未提交、部署、重启 native、修改原生余额或动真实资金。
- 实测 14 组 PostgreSQL 场景通过；应用/脚本类型检查、Node 构建、迁移 runner 契约通过。0089 仅应用到本地隔离测试库和 `agw_local_preview`，3000/8088 健康检查正常。新面板浏览器验收因浏览器控制认证不可用而未运行，不以组件测试代替。
- 最终聚焦回归 10 文件 / 84 测试通过，含用户/环境查询隔离和私有发放字段不进入公共订单投影。
