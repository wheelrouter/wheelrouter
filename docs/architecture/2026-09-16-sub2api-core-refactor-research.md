# sub2api Go 核心重构研究：自有品牌对外服务

日期：2026-09-16。状态：架构建议，待决策；没有实施重构。

本笔记仅以固定源码 `881f3202694c6bc932446931a30c27d9675178b9` 为证据，路径前缀为 `integrations/sub2api/.source/`。已只读核对该目录 HEAD 与干净工作树；没有启动、重启、测试、迁移、部署、推理或付款，没有读取运行秘密。下文列出的测试是**源码中存在的测试**，不是本轮通过结果。许可证与部署运行时由主报告另行研究。

## 研究结论

建议保留 Go 核心及其 PostgreSQL/Redis 状态，以轻量 fork 实现自有品牌产品需要的身份接入和商业语义补强。React/TanStack Start 负责用户体验，core 保持唯一客户计费主体、Key、余额、订阅、扣费和上游账号池的权威。Better Auth 可以继续是终端登录凭据的权威，但需要一个明确的、可撤销的外部身份 Interface，而不是永久要求用户登录两个系统。

sub2api 的可复用价值集中在账号池调度、上游认证续期、协议转换、SSE/WS 生命周期、限流与运营状态；这些实现已经与用户、Key、分组、订阅、计费交织。抽成“纯推理引擎”是另一项工程，不能通过删除 Vue 或把 Go 文件搬入 TypeScript 获得。

“轻 fork”也不等于原生代码已满足本项目所有商业承诺。源码存在缺价记零、请求后不足余额仍记欠款、可配置丢弃文本记账任务等语义，与本项目 `CONTEXT.md` 的 Unknown Cost、Reservation 和 Settlement 不同。应该先对最短付费链进行有针对性的验证与补丁，不能直接宣传严格预算、冻结价格或账务全量可恢复。

## Go 核心实际调用关系

```text
SDK / React Chat 的用户专属 Key
  → /v1 路由
  → APIKeyAuth：User + Key + Group + Subscription
  → 模型准入 / Composite 目标解析
  → Handler：用户并发槽 → 账号选择 → 账号并发槽
  → GatewayService / OpenAIGatewayService
  → 协议 Adapter + 上游认证 + HTTP / SSE / WS
  → ForwardResult（含使用证据、上游模型、部分失败信息）
  → RecordUsage → 定价 / 余额或订阅分支
  → UsageBillingRepository.Apply（事务幂等）
  → 使用日志 / 缓存失效 / 账号配额 / 调度 outbox
```

这不是一个只收 `model + messages` 就能独立运行的现成 Module：

| Module | 核心事实与证据 | 重构含义 |
|---|---|---|
| 请求准入 | `backend/internal/server/routes/gateway.go:185` 先装 Key 鉴权，再装组模型白名单、Composite 和分组要求；`:218`、`:237` 按平台派发 Responses/Chat | 不能用一个共享后台 Key 代替用户隔离；路径存在不代表任何平台支持该端点 |
| 用户/Key/组 | `backend/internal/server/middleware/api_key_auth.go:100` 加载关联用户/组；`:148` 校验 active 用户；`:193` 加载组订阅；`:237` 处理订阅限额，否则检查余额；`:275` 写入上下文 | 这些类型是执行前置条件，去掉原生用户表会影响整个链条 |
| 核心装配 | `backend/internal/service/gateway_service.go:762` 与 `openai_gateway_service.go:443` 同时依赖账号、用户、订阅、用量、计费、缓存、并发、价格/渠道 | 现有构造依赖表比“转发器”广；应在外层收窄产品 Interface，避免 React 学会所有 Go 内部类型 |
| 调度 | `backend/internal/service/openai_account_scheduler.go:123` 有 `Select/ReportResult/ReportSwitch/SnapshotMetrics` Interface；`:382` 检查隐私/能力/组兼容，依次考虑 previous response、guardian、session sticky，最后 `:472` 按负载选择 | 属于真正有价值的内部 Seam，可保留选择与反馈闭环；不是随机挑一个账号 |
| 账号池 | `backend/internal/service/account.go:23` 账号包含平台、认证类型、凭据、代理、并发、倍率及 GroupIDs；`scheduler_snapshot_service.go:170` 初始化、轮询 outbox 与周期重建 | 账号是受状态驱动的资源，不能仅迁移凭据 JSON；需要同步禁用、配额及调度快照 |
| 并发 | `backend/internal/service/concurrency_service.go:23` 区分 user/account 槽和队列；`backend/internal/repository/concurrency_cache.go:71` 用 Redis Lua、Redis TIME、有序集合清理及原子占槽 | 必须保留跨实例控制；React 本地计数不能替代；并发槽不等于资金 Reservation |
| 转发生命周期 | `backend/internal/handler/openai_gateway_handler.go:645` 每次 failover 前检查客户端取消；`:775` Forward；`:792` 对失败携带的部分 usage 仍记账 | 只包一层 `fetch` 会丢失取消、流尾计量、重试和账号反馈语义 |
| 协议 Adapter | `backend/internal/service/openai_gateway_chat_completions.go:40`、`:118`、`:267` 处理直转与 Chat→Responses；`openai_gateway_messages.go:140` 处理 Anthropic→Responses；`backend/internal/pkg/apicompat/` 有请求与流事件转换 | 把转换保留在 Go，产品只消费已验证的公共协议；不能假设所有可转换字段/工具都等价 |
| 记账 | `backend/internal/service/gateway_usage_billing.go:809` 按订阅/余额分支；`:855` 建立扣费命令；`backend/internal/repository/usage_billing_repo.go:35` 在事务内先 claim dedup 再应用效果 | 应保留一个扣费权威；复制到 Drizzle 将引入两个账户状态机 |
| 支付/权益 | `backend/internal/service/payment_order.go:134` 套餐必须关联有效订阅组；`payment_fulfillment.go:526` 获取履约 lease，`:556` 通过订单审计避免重复授予订阅 | 支付与用户、订阅、邀请返利和审计有关联；替换时不能只改 Stripe 回调 URL |

还有一个现成 transport 插件 Seam，但范围有限：`backend/internal/service/plugin_manifest.go:18` 的能力标识是 `openai.oauth.outbound_transport.v1`，`plugin_runtime.go:205` 负责出站 roundTrip。它不是外部用户认证或财务 Module 的通用插件协议，不应拿来绕过前述改造。

## 身份接入：可优先复用原生 OIDC

固定版已有真实 OIDC 浏览器流程：

- `backend/internal/server/routes/auth.go:181` 注册 start/callback/complete-registration/bind-login/create-account。
- `backend/internal/handler/auth_oidc_oauth.go:163`、`:174` 根据配置使用 PKCE 与 nonce；`:300` 验证 ID token；`:349` 检查 ID token 与 UserInfo subject 一致。
- `auth_oidc_oauth.go:376` 以 `provider_type=oidc`、`provider_key=issuer`、`provider_subject=sub` 建立身份；`backend/ent/schema/auth_identity.go:93` 对这三个字段设唯一索引。
- `auth_oidc_oauth.go:994`、`:1007` 核对 audience、issuer 和 nonce。这些严格选项要实际配置和验证，不能仅因源码支持便当成已启用。
- `backend/internal/server/middleware/jwt_auth.go:71` 每次查最新用户，校验 active、TokenVersion 和会话绑定；`backend/internal/service/auth_service.go:1689` 生成带会话 family 的 access/refresh token pair。

因此有两种具体方案，应该先验证第一种，按真实 UX/部署差异再选第二种：

| 方案 | 可复用内容 | 仍需开发/验证 |
|---|---|---|
| Better Auth 提供合格 OIDC issuer，core 作为 OIDC client | 原生授权码流程、issuer+subject 映射、用户创建、token pair、用户业务接口 | Better Auth 项目是否已提供 IdP 尚未由本笔记确认；需要端到端验证 Redirect/PKCE/nonce、BFF 的 callback 和 cookie、登出/撤销、多标签页、现有手动映射迁移 |
| 受限服务端 identity exchange/provisioning | 复用 identity 唯一模型、用户校验、创建事务、GenerateTokenPair、后续用户接口 | 新建受信 assertion 验证 Module；校验 issuer/audience/sub/过期/jti/重放；只允许普通用户身份创建/交换；原子绑定与首次赠额幂等；记录审计；BFF 持久服务端会话和刷新竞争控制 |

第二种并非现成协议端点：已检查的 auth 路由和 handler 中，`auth_oidc_oauth.go:745` 的 `grant_type` 是 `authorization_code`，没有确认 RFC 8693 风格 `subject_token` exchange 或后台代用户登录端点。需要把“原生支持 OIDC”和“现在已支持无跳转交换 Better Auth 会话”区分开。

不能通过调用仅传邮箱的 `LoginOrRegisterOAuthWithTokenPair`、共享两个系统的 JWT 签名秘密、让浏览器携带管理 Key 或传入任意 core user ID 来实现自动登录。邮箱只是 profile，可变；稳定身份应是可信 issuer+subject。已有账号遇到冲突需保留明确验证/迁移流程，不能仅同邮箱自动接管。SIWE/MetaMask 不在 `auth_identity.go:17` 的原生 provider 枚举内；若由 Better Auth 完成钱包认证，core 可以只看到受信 OIDC/外部主体，未必需要在 Go 再造钱包认证。

用户业务 Interface 已存在，适合经 BFF 做产品投影：`backend/internal/server/routes/user.go:20` 使用用户 JWT、面板限流与审计，`:31` profile，`:76` Keys，`:86` available groups/rates，`:98` usage。React 不需要复刻 core 的用户/余额表；也不需要为了读自己的余额使用管理身份。

## 商业语义差异：先补哪里

| 本项目领域要求 | 固定源码事实 | 优先行动 |
|---|---|---|
| Generation 与 Provider Attempt 分离 | `openai_gateway_handler.go:653` 重选账号，`:808` 按 result 记 usage；`usage_billing.go:19` 以 request/key 为扣费命令，未表达完整 Generation→多个 Attempt 账本 | 先定义稳定 gateway/generation/attempt 关联与脱敏证据；不要把 provider request ID 当全部身份；内部重试与客户重试分别建模 |
| Price Snapshot 不可变 | `gateway_usage_billing.go:753` 传 `PricingAt`，`:1088` 在记账时 resolve 价格；usage schema 记录倍率等字段，但本次检查未确认完整版本化价格表快照 | 时间点、已记录倍率不是完整锁价；商用报价固定时需在准入时冻结适用价格并传到 Settlement，前端 hash 不能代替执行保证 |
| Reservation 约束实际承诺 | `usage_billing.go:221` 的通用 `Apply` 之外只有 batch image Reserve/Capture/Release；`usage_billing_repo.go:243` 先足额扣款，失败后 `:259` 仍扣款形成欠款 | 普通文本路径不能承诺“余额绝不负数”或硬预算；如产品承诺硬上限，需要通用 Reservation、输出约束及失败恢复，不能仅最后拒绝记账 |
| Unknown Cost 与 0 分离 | `gateway_usage_billing.go:1106` 价格计算失败返回 `ActualCost:0`；`openai_gateway_record_usage_test.go:346` 明确断言缺价 usage 成本为 0；`ent/schema/usage_log.go:92` 多个成本列默认 0 | 优先 fail closed 拒绝无法报价的新付费请求；已执行但缺证据应单独 `pending/unknown`，不能当免费成功；补偿要保留原证据 |
| Settlement 至多一次、持久可恢复 | `usage_billing_repo.go:69` 按 request/key 唯一 claim 并核对 fingerprint，`:174` 同事务更新余额、订阅、Key/账号配额；usage 日志另 best-effort 写入（`gateway_usage_billing.go:869`） | 现成 dedup 值得复用，但不是证明执行恰好一次；需要 crash/断网/重放验证及可重试的财务证据持久化，不能依靠 usage 查询反推一切 |
| 所有有价调用都可追账 | `usage_record_worker_pool.go:21` 默认 overflow 是 sync；但 `:153` 支持显式 drop/sample；`openai_gateway_handler.go:3252` 保留显式丢弃，`:3275` 媒体/search/voice 使用 mandatory fallback | 不能误说默认丢账。商业配置应禁用有价文本 drop/sample；同步降级也不解决进程崩溃前的内存任务丢失，需可靠写入/恢复验证 |
| 限流故障规则明确 | `billing_cache_service.go:779` 同时检查适用组/用户 RPM，`:787` Redis 故障 fail-open；`:702` 说明用量更新只把超支窗口限制在 in-flight 请求内 | 必须让运行策略与对外“硬限额”承诺一致；RPM/并发/金额额度是三件事，不能混用测试结论 |

也有局部完整性保护值得保留：`backend/internal/service/openai_gateway_usage_integrity.go:16` 检查 Grok 的 billable usage，`:46` 对缺 usage 构造明确错误与运营证据。这证明部分协议已处理缺失证据，不代表全部协议已拥有统一 Unknown Cost/Settlement 状态机；其 failover 与已产生上游费用之间仍需按 Provider Attempt 契约验证。

这里不是建议重写所有财务逻辑。建议先在 core 的准入/定价/记账 Seam 增加窄补丁，并用失败注入证明其语义。若团队希望保留当前 TS Reservation/Settlement 为唯一财务权威，就应明确选择“抽引擎”路线并重新估算；不能让两个钱包同收款、同扣费后再同步。

## 推荐的 Interface 与改动位置

外部产品 Module 的 Interface 应隐藏 core DTO、分组策略、token 和重试复杂度。第一阶段有实际变化的 Adapter 是“本地 legacy”与“sub2api core”，可在部署级选择；不做每个请求失败后自动切另一钱包。

| Interface / Seam | 推荐承担的职责 | 具体候选位置（计划，不是已修改） |
|---|---|---|
| External identity → core principal | 普通用户 provisioning/exchange、issuer+subject、封禁/撤销、审计 | 原生方案主要复用 `backend/internal/handler/auth_oidc_oauth.go`；扩展方案新增 `internal/service/external_identity_exchange.go` 与薄 handler/route，复用 `auth_pending_identity_service.go`、`auth_service.go`；按需要更新 `ent/schema/auth_identity.go`、迁移和 Wire 装配 |
| Product account Interface | 用户资料、余额、Keys、Usage 的窄 DTO，core 为权威 | 现有 `src/lib/sub2api-user-auth.server.ts`、`sub2api-user-link.server.ts` 及产品 BFF；core 原生 `routes/user.go`、`api_key_handler.go`、`usage_handler.go`；通常无须改底层 Go Module |
| Execution admission | 认证 Key、可购模型、报价状态、额度授权、Generation 身份 | `backend/internal/server/middleware/api_key_auth.go`、`internal/service/billing_cache_service.go`、`internal/handler/openai_gateway_handler.go` 及其他实际使用协议 handler；建议公共内部 Admission Module，避免四条协议各抄一份 |
| Usage/Settlement evidence | 接收真实 Attempt 使用证据，区分未知/零，可靠提交、幂等结算 | `gateway_usage_billing.go`、`openai_gateway_usage.go:154`、`usage_billing.go`、`repository/usage_billing_repo.go`、`usage_record_worker_pool.go`、`ent/schema/usage_log.go`；先收窄为文本闭环 |
| 价格投影 | 客户可购报价与实际执行价格关联 | `internal/service/model_pricing_resolver.go`、`billing_service.go`、`gateway_usage_billing.go`、产品 catalog Adapter；展示价格来源，不把上游模型目录等同本站可调用目录 |
| 账号池/调度/协议 | 保持账号租约、上游认证、粘性、failover 和流处理 | 优先不改 `openai_account_scheduler.go`、`concurrency_service.go`、`gateway_forward.go`、`openai_gateway_chat_completions.go`、`pkg/apicompat/`；只为已证实差异添加测试和窄修改 |

源码命名应在实施前按固定版确认；新增文件名是建议，不是已存在的契约。每个 Module 的生产调用方和契约测试跨同一个 Seam，避免另造“测试专用调用路径”掩盖真实路由/中间件问题。不要把所有 core 路由无差别代理给浏览器：那只是大 Interface 包着小 Adapter，泄漏内部复杂度。

## 抽成纯推理引擎会多出什么

一个可用的纯执行 Module 应接受已验证的执行授权和价格引用，隐藏账号池/协议实现，产出可关联的 Attempt 证据；其 Interface 必须描述取消、输出已开始、重试可否发生、未知费用和恢复，而不只返回一条文本。

实际需要完成：

1. 从 Key/User/Group/Subscription 具体结构中提取执行授权，替换所有协议的准入读取；明确哪一侧拥有封禁、模型权限、RPM、并发与预算。
2. 把 core 内部 retry/failover 暴露为稳定 Attempt 事件，并在出站前记录“可能已发送”；客户端掉线或 usage 缺失不能直接释放 Reservation。
3. 用财务 Interface 替换 `UsageBillingRepository` 的客户余额/订阅效果，同时保留账号池自身配额与健康反馈。现有 `Apply` 同时处理这两类效果，不能整个设为 no-op。
4. 在跨 TS/Go 的 durable inbox/outbox 或等价机制中保存证据；解决重复、乱序、服务重启、已付上游但本地未记账、终态重放。同步 HTTP 回调不能实现跨库事务。
5. 重建运营视图：原生后台的余额、订阅、订单、Usage 已不再全部来自原生数据，需要标明权威来源或增加查询 Adapter。
6. 逐协议验证 SSE/WS/工具/媒体异步任务生命周期；已经有测试的 Go 转换实现应继续复用。

所以“只要 Go 负责转发，TS 用现成 Drizzle 钱包”并非小幅改造。`simple` 模式也不等于这个 Interface：它跳过收费但保留原生用户/Key/组依赖（`api_key_auth.go:174`、`gateway_usage_billing.go:838`），不提供外部授权、Reservation、Attempt 或可靠结算协议。

## 能力分级与工作量

以下是架构估算，不是交付日期。单位是熟悉仓库工程师的投入，包含聚焦测试/联调，不含品牌 UI 大改、生产外部认证/付款审批、历史用户财务迁移、完整媒体矩阵。并行 agent 能减轻查码与独立测试工作，不能线性压缩共享账务设计和运行验证。

| 能力层 | 预估投入 | 完成定义 |
|---|---|---|
| L0：固定 fork 基线、契约清单、原生 OIDC 可行性实验 | 2–4 人日 | 一个合成用户使用稳定 issuer+subject 完成 core 身份及用户业务读取；明确必要补丁，记录未通过项 |
| L1：产品窄 Adapter + 自动身份接入 | 1–3 人周 | 正常用户单次登录；双重注册竞争不重复身份/赠额；禁用、退出、会话轮换与归属隔离通过；Keys/Usage 原生读取接入 |
| L2：对外付费文本链语义补强 | 3–6 人周 | 缺价/Unknown Cost 明确；按选定商业规则实现资金授权与必要 Reservation；多并发、改价、断流、崩溃、重复结算可核对 |
| L3：Go 纯执行 Module，TS 唯一财务权威 | 8–16+ 人周 | 执行授权/Attempt/可靠证据协议，双端恢复、全部被选协议与新运营视图通过；本范围仍不承诺全量上游功能等价 |

各层并非简单相加；L3 与 core 财务权威路线互斥，L0 后应重新估算。先限定文本 Chat/Responses 中实际首发的一条路径，所需媒体/工具/订阅复杂度会显著改变范围。直接全量 TypeScript 重写的评估由另一份研究负责，本笔记不以语言喜好推导工期。

## 测试资产与下一次应获得的证据

原生已有测试可作为保护网：

- 调度：`backend/internal/service/openai_account_scheduler_compact_test.go:14`（能力筛选）、`openai_account_scheduler_reset_test.go:43`（重置/负载）、`openai_account_scheduler_metrics_test.go:22`。
- 流式：`backend/internal/service/openai_gateway_chat_completions_test.go:449`（断开后 drain usage）、`:586`（已有输出后不 failover）、`:1049`（缺 terminal 的 DONE）；`gateway_service_streaming_test.go:30`。
- 金额幂等：`backend/internal/repository/usage_billing_repo_integration_test.go:18`（余额）、`:83`（订阅）、`:131`（fingerprint 冲突）、`:323`（历史 dedup）；`usage_billing_repo_unit_test.go:47` 刻意验证透支。
- 并发：`backend/internal/repository/concurrency_cache_integration_test.go:31`；必须在独立 Redis 中运行，不能只数测试文件。
- 身份：`backend/internal/handler/auth_oidc_oauth_test.go:58`（token 验证）、`:273`（已存在身份）、`:344`（禁用用户）、`:867`（身份冲突）；`auth_oauth_pending_flow_test.go:380`；`internal/service/auth_pending_identity_service_test.go:75`（浏览器绑定与一次性 code）、`:263`（并发决策幂等）。
- 支付：`backend/internal/service/payment_fulfillment_test.go:532` 等校验 provider metadata；仍需在选定支付测试配置中核对重复回调、订单履约和金额。

这些测试包含值得保留的兼容行为，也包含与新商业要求不同的行为。需要先写新目标契约，再修改冲突断言；不能把“上游测试全过”当作本产品 Reservation/Unknown Cost 已满足。

下一次建议验证：稳定身份 A/B 隔离、10 个并发请求额度、客户端取消与 upstream 已计费、记账前后进程中断、未知报价、执行期间改价、重复 usage 消息、Redis 故障与 RPM 策略、core 禁用立即生效的期限。所有调用使用合成用户、可控上游和独立账务数据；需要真实商用上游的能力再单独记录外部证据。

## 保留上游升级能力

建立受版本管理的独立 fork，保留 `upstream` remote，记录上游基线与自己的补丁串；不把 `.source` 当长期修改目录。当前获取脚本会核验 dirty/origin，临时源码树不适合承载长期产品演进。

补丁按身份扩展、财务语义、产品投影、必要兼容修复分别提交；避开全树格式化/重命名。尽量新增 Module 与窄装配点，核心修复附回归测试并争取反馈上游。Go 内部继续使用其 Ent/迁移体系；不要让 Drizzle 直接写 core 表。新增表/列必须有向前兼容、数据备份与回退策略。

每次升级先在隔离环境对新基线重放契约矩阵，再检查 auth/Group/定价/RecordUsage/SSE 的变化；同时记录上游 commit、补丁 commit、测试证据和镜像 digest。通过验证后才更新主产品 lock。该工作方式是建议，本轮没有建 fork、remote、分支或提交。
