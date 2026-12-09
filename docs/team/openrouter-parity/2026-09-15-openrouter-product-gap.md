# OpenRouter 产品能力与 AI Gateway 商业闭环差距

核查日期：2026-09-15。结论：**先完成“可登录→可支付/可用额度→可靠推理→费用可核对→故障可恢复”的小规模商业闭环，再扩展治理、路由优化和 SDK 生态。** 公开目录、官网布局及大量 API 路径都不是闭环完成的证据。最终全功能追赶目标不变，交付顺序按风险和可验收性收敛。

本研究按 research 技能的第一方来源规范执行，是主任务的并行研究子任务。仅以 HTTP 读取官方 `llms.txt`、其列出的 Markdown 文档及 OpenAPI；没有登录、推理、充值、写入第三方或部署。GitHub 仓库清单由另一 agent 负责，本报告不重复清点仓库。官方文档抓取保存在 `/tmp/agw-product-research/`，公开 OpenAPI 约1.46MB，声明 OpenAPI3.1、API version1.0.0；这个版本号不是其内部服务版本。

## 1. 证据分层与架构边界

| 证据层 | 可以得出的结论 | 不可以得出的结论 |
| --- | --- | --- |
| 官方 OpenAPI/参数与错误文档 [S1–S4] | 客户端应发送/接收什么，认证与约束如何表达；可制作黑盒契约测试 | 每个模型/供应商组合真实可用；内部数据库、队列、部署拓扑、调度算法实现代码 |
| 官方功能文档 [S5–S14] | 官方声明的排序、预算、数据策略、费用归属和可观测行为 | 宣传中的可靠性已经由我们独立测量；同名本地功能已经等价 |
| 本项目源码/测试/实地证据 [L1–L7] | 哪些路径已实现，在哪种环境通过；已明确保留的限制 | 单测等于商业 Provider 或生产支付认证；本地构建等于已经上线 |

从公开产品能还原的是**逻辑能力链**：身份和 Workspace/Key → 参数、预算与数据策略检查 → 候选模型/endpoint 过滤与排序 → Provider attempt/fallback → 协议与流式归一化 → usage/费用/Activity → 可选诊断和观测导出。官方 Router Metadata 文档也公开描述多阶段处理 [S10]。这不是对 OpenRouter 内部微服务、存储引擎或事件总线的推断。对 AGW 的建议是继续深化现有模块边界，而非为了模仿未知内部架构先拆微服务。

## 2. 核心能力：公开契约与本地差距

| 能力 | 官方可验证的公开契约/声明 | AGW 当前证据与真实缺口 | 对小团队的优先级 |
| --- | --- | --- | --- |
| 协议与参数 | OpenAPI 包含 Chat、Responses、Embeddings、Messages 等推理及管理接口；`require_parameters` 可要求所有参数被支持。模型/endpoint 支持集合决定工具、结构化输出等可用性。[S1–S3,S12] | 已有多协议 adapters、JSON/SSE、两轮 tools 控制测试。2026-09-15 OpenAI/Anthropic fixture20次 dispatch 证明 ID、并行及增量参数路径；不证明真实商业上游、多模态或全部组合。[L3] | P0：先认证公开承诺的少数组合；不支持组合明确拒绝。 |
| 两层 fallback | `models` 按模型顺序回退；`provider.order/only/ignore/allow_fallbacks` 控制供应商池。最终响应 `model` 是实际使用模型，按实际模型计费。官方还给出 Anthropic `fallbacks` 的冲突和数量约束。[S2,S5] | 已有路由政策和 attempt/计费边界；需真实故障矩阵确认所有 retry/fallback 都维持预算、Provider、Workspace、BYOK限制。不能把流式已输出后的再次调用当透明无副作用重试。[L1,L2] | P0：重试权限与费用边界；P1：更多排序策略。 |
| 健康与性能路由 | 文档称按响应时间、错误率、可用性反馈；默认先考虑健康，再以价格权重负载分配，显式 sort/order 关闭默认负载分配。价格/latency/throughput 可排序；性能偏好只降序，不保证满足；`max_price` 是硬约束。百分位按滚动5分钟统计是官方声明。[S2,S6] | 现有 `provider-routing.ts` 接单点 latency/throughput；百分位对象降为单个 cutoff，源码明确没有完整百分位遥测。基础健康/价格/延迟是 M1要求，但跨实例、样本过期、恢复证据仍待认证。[L1,L4] | P1：可靠基础路由先于 p99/自动智能路由。 |
| usage 与收费 | Usage Accounting 声明自动返回 token、cost、reasoning/cache 明细；流式终块有 usage；按 generation 可异步取元数据。`usage.cost` 与 `upstream_inference_cost` 意义不同，generation查询中的后者对非BYOK可能0/null。Broadcast明确 null/缺失不等于0，估算应有 `usage_is_estimated`。[S7,S8,S11] | 免费真请求与 room/usage 已验证；付费本地余额扣减、正确价格、账本、恢复需同generation真实验收。已有未知费用 hold、持久 reconciler和价格授权版本，不能丢弃它们换成“token×当前价”简单扣款。[L1,L2,L5] | **P0最高：账实一致、重复不双扣、未知不伪零。** |
| BYOK 是资金来源及治理 | 官方区分 Prioritized/Fallback keys、是否可转 shared capacity、model applicability、API Key限制、ZDR/region声明、预算是否计BYOK。文档当前还定义平台BYOK费用及按套餐的list-price allowance；这些是官方当日规则，不是AGW收费政策。[S9] | 已有加密凭据/Workspace、BYOK未知费用和预算控制。UI编辑全部优先级/适用范围及真实回退仍不完整。必须分开“用户付给上游”“AGW平台费”“AGW额度消费”，未获授权不能默默转换资金来源。[L1,L2] | P0禁止越权兜底；P1完整管理与审计。 |
| Workspace/Key治理 | 官方 Guardrail创建不等于生效，需 assignment或workspace default；allowlist取交集，ZDR更严格规则优先，预算独立检查。Workspace日/周/月/终身预算及UTC重置是具体契约，Enterprise可用性是官方套餐范围。[S13,S14] | 已有Workspace/Key范围、预算、撤权和隔离测试；不是“从零无治理”。仍需多实例在途预算、撤权缓存、默认workspace缺失、成员变化、BYOK计入策略端到端。[L1,L2] | P0个人/邀请用户范围正确；P1团队治理。 |
| 可观测与支持 | Router Metadata是请求主动opt-in，公开requested/selected/attempt等，SSE在终块提供。Broadcast有采样、Key过滤、每destination隐私模式及异步发送声明；token/费用来源区分明确。[S10,S11] | 已有本地用户主动复制的安全流诊断、generation/Activity与webhook首片。webhook不是全套Broadcast；类型、重试持久化/签名等仍有限。特别是非流式Chat路径 `await` webhook发送，需慢sink实测确认响应增加延迟。[L5,L6] | P0可定位和核账；P1安全可靠sink；P2多平台集成。 |
| SDK生态 | 官方Client SDK自称由OpenAPI生成，TS/Python/Go覆盖REST；与维护多轮循环的Agent SDK分工明确。OpenAI SDK仅需兼容base URL；特有字段要用SDK支持的扩展机制。[S15,S16] | AGW已使用真实OpenAI兼容SDK，应用自己执行工具循环；未发布自家SDK不应写成已有。文档齐全不等于pip/npm可安装或无缝管理API支持。[L3,L7] | P1两语言可运行示例；P2独立SDK和Agent生态。 |

**两点容易照抄错：**

1. 官网文档会变。当前Usage Accounting称`usage.include`与`stream_options.include_usage`已无效果、usage自动返回；不能照旧教程认为不开开关就没有usage。[S7] AGW可保留自身兼容开关，但文档和测试要陈述自身行为。
2. 当前BYOK文档按list-price金额讨论allowance，不应继续沿用“前100万次请求免费”的旧口径，也不能擅自把官网5%费用写为AGW已确定费率。[S9]

## 3. 建议验收顺序：先取得商业可信度

以下是交付门槛，不是工期承诺。建议2–4人分三条责任线：交易/资金、网关/协议、产品/验收；角色可兼任，但扣费和权限修改必须交叉复核。保留当前单仓、Provider adapter及PostgreSQL，不先引入复杂分布式平台。

### P0：一个可以谨慎邀请真实用户的最小产品

| 任务卡 | 交付内容 | 必须可展示的验收证据 |
| --- | --- | --- |
| P0-1 第一笔付费推理 | 固定少量模型与明确平台资金模式；从用户正常API Key入口调用 | 经用户授权的小额真实请求；一张关联 generation→attempt→价格版本→token/usage→账本→余额的证据表；重复提交/重复结算无第二次扣款。BYOK上游扣费不得替代平台钱包验收。 |
| P0-2 充值闭环 | Stripe test Checkout→签名Webhook→一次到账；生产切换独立门禁 | 同payment/event重复、乱序、worker重启/租约失效后一次到账；伪签名/金额币种/账户域不符拒绝；test/live隔离。真实支付由用户完成，不能为了测试擅自操作。 |
| P0-3 流与未知费用恢复 | JSON/SSE成功、调用前失败、已dispatch无usage、途中cancel、完成后client断开分别归档 | 用户响应、generation和账本一致；未知不能置0或擅自释放；重启后持久恢复；人工review有原因和安全证据；SSE已发content不得静默二次生成。完成Chat最小组合后再拓展Responses。 |
| P0-4 权限与额度 | 登录→workspace→key→可调用模型；未知价格、预算、撤权都fail closed | 跨用户/跨workspace否定测试；并发在途不越限；撤销Key在缓存/第二实例生效；403预算、402余额、429速率等按本地公开契约可区分。[S4] |
| P0-5 可运营性 | 安全错误、支持证据、告警/恢复入口和发布回滚手册 | 每个失败可关联固定code和generation，默认不泄露prompt/key/原始URL；pending超龄、Webhook失败、负余额异常可发现；新部署可迁移、回滚并核账。 |

P0完成后，对指定适用范围宣布“哪些API、模型、资金模式已认证”。不要宣称607个公开model全部可调用、全部商业认证或付费系统生产可用。邀请观察和已有release gate继续有效；本报告不重置已批准的计划或授权。

### P1：为小团队客户建立可卖的可靠网关

- **路由故障闭环**：至少两个受控Provider，覆盖429+Retry-After、502、超时、坏SSE、价格不可用；no-fallback、only/ignore、require_parameters、max_price、数据策略在每次attempt都成立。先给endpoint+model+时间窗记录真实健康样本，未知/过期单列；跨实例共享或明确单实例限制。恢复后重新进入候选池有测试。不以静态公开延迟冒充本地实时性能。
- **BYOK治理**：密钥write-only、轮换、范围、优先级和平台兜底许可可解释；禁止shared capacity时fixture和真实受控配置都证明没有平台attempt。预算中的上游成本、平台费、平台额度独立呈现，未知成本策略已定义。管理key不能直接变推理key。
- **观测出口首个可靠版本**：先一个标准webhook/OTLP适配器，元数据默认最小化。慢或坏sink不阻塞响应；抽样、scope、取消/未知状态、签名和可重放delivery状态可测试。持久outbox与账本/请求边界结合是AGW设计建议，不是声称OpenRouter使用同样实现。
- **开发者体验**：OpenAI Python/TS真实安装、配置base URL、JSON/SSE、结构化输出/工具循环、错误重试边界都用同一正常入口跑通；例子从OpenAPI/兼容表检验，不让“复制代码能发请求”与“页面宣称支持”脱节。
- **中国团队的交付取舍**：选择业务允许且能稳定采购的少量上游，明示请求数据流向和计费币种；用中文错误/用量/账单帮助客户排错。面向国内或跨境客户的支付、数据地域、合同与供应商资格分别确认，不把国外服务的套餐、认证、税务承诺照搬为本地事实。优先解决采购和网络失败的可解释性，而非追加模型logo。

### P2：在可靠闭环上扩生态

自家生成式管理SDK、Agent SDK、Apps/归因生态、丰富observability sinks、持久Files与清理配额、托管server tools、音视频异步任务、智能Auto/Exacto/Fusion等按真实需求逐个推进。现有Files/tools/UI资产可以复用，但不能越过其缺失的权限、执行、计费、异步恢复和商业上游验证。客户端工具循环、网关代执行工具、远程agent运行是三种不同能力。

## 4. 公开源码值得借鉴的方式

GitHub具体仓库、许可证和维护状态见并行inventory；此处仅列可迁移的边界，不预设每个仓库都存在完整服务端：

1. **OpenAPI→SDK→契约测试**：以官方S1和S15公开的生成关系为参考，AGW先收敛自己的规范和错误schema，再生成类型/clients，CI阻止参数与示例漂移。不能把官方SDK默认base URL/收费/功能假设直接带入本地。
2. **Provider-neutral stream/tool状态**：参考公开clients/examples的消费方式，复用本地有红绿证据的SSE和tool_call_id契约；不要复制隐藏自动重试破坏本地attempt/结算生命周期。
3. **Provider adapter而非全栈替换**：新的上游接到已有gateway-core、授权和账本边界，按固定矩阵验收；复用协议映射，不拿社区adapter可编译代替能力认证。
4. **元数据与观测schema**：借鉴requested/actual/provider/attempt/usage_provenance及隐私配置的可解释设计；业务账本是真相源，外部trace只是可选副本。
5. **生态示例优先于自创框架**：先让OpenAI SDK和主流现有工具能直接用AGW，再决定是否有必要维护自己的Agent SDK。公开SDK/文档仓库不代表OpenRouter网关/调度/账本已开源。

## 5. 两个应进入后续功能诊断的具体源码点

这两个发现尚未在本研究中运行新增测试；不应写成线上已复现事故。

- `src/lib/ai/chat-completions-api.server.ts`非流式成功路径await `deliverObservabilityTraceEvent`，后者每sink有2s超时。注释与“non-blocking”意图存在差距风险。下一步用受控慢sink比较response返回时间，再决定接既有后台执行/持久outbox；不可直接fire-and-forget导致Worker退出丢事件。[L6]
- `src/lib/routing-policy/provider-routing.ts`的percentile reader把p50/p75/p90/p99压成一个值，注释说明没有完整分位样本。应明确标成降级支持或拒绝超出承诺的精确语义，后续先建立实际遥测再声明与官方百分位相同。[L4,S2]

## 6. 官方来源索引

以下均为2026-09-15 HTTP读取的官方文档，字段/数字是当日版本，商业条款与发布前契约应再核对。

- S1 [文档索引](https://openrouter.ai/docs/llms.txt)、[官方OpenAPI](https://openrouter.ai/docs/openapi/openapi.yaml)：可检查`/chat/completions`、`/generation`、`/credits`、`/byok`、`/workspaces`、`/observability/destinations`等路径及schema。
- S2 [Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection.md)：限制、默认算法声明、sort/partition、性能偏好、max_price。
- S3 [Parameters](https://openrouter.ai/docs/api_reference/parameters.md)：参数语义和模型差异。
- S4 [Errors and Debugging](https://openrouter.ai/docs/api_reference/errors-and-debugging.md)、[Limits](https://openrouter.ai/docs/api_reference/limits.md)：错误、余额和速率边界。
- S5 [Model Fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks.md)：模型回退、实际model归属和Anthropic接口限制。
- S6 [Uptime Optimization](https://openrouter.ai/docs/guides/best-practices/uptime-optimization.md)：健康反馈的公开产品声明；本轮没有测量其SLA。
- S7 [Usage Accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting.md)：native token、usage、cost及deprecated开关。
- S8 [Streaming](https://openrouter.ai/docs/api_reference/streaming.md)、[Generation metadata](https://openrouter.ai/docs/api/api-reference/generations/get-request-&-usage-metadata-for-a-generation.md)：流式和事后取证。
- S9 [BYOK](https://openrouter.ai/docs/guides/overview/auth/byok.md)：优先级、资金兜底、政策和费用；当日源码常量声明5%，本报告不将其用作AGW定价。
- S10 [Router Metadata](https://openrouter.ai/docs/guides/features/router-metadata.md)：主动启用、实际选择及终块元数据。
- S11 [Broadcast](https://openrouter.ai/docs/guides/features/broadcast.md)：trace内容、估算来源、采样、隐私和异步声明。
- S12 [Client Tools](https://openrouter.ai/docs/guides/features/tool-calling.md)、[Structured Outputs](https://openrouter.ai/docs/guides/features/structured-outputs.md)：应用侧工具循环和结构约束。
- S13 [Guardrails](https://openrouter.ai/docs/guides/features/guardrails.md)、[Provider Logging](https://openrouter.ai/docs/guides/privacy/provider-logging.md)、[Data Collection](https://openrouter.ai/docs/guides/privacy/data-collection.md)：政策叠加、assign才生效、供应商与平台数据政策区别。
- S14 [Workspace Budgets](https://openrouter.ai/docs/guides/features/workspaces/workspace-budgets.md)：预算interval、UTC、权限与套餐范围。
- S15 [Client SDKs](https://openrouter.ai/docs/client-sdks/overview.md)：官方生成SDK与Agent SDK职责分工。
- S16 [OpenAI SDK integration](https://openrouter.ai/docs/guides/community/openai-sdk.md)：兼容入口的实际用法。

## 7. 本地证据索引

- L1 [当前交接](../../agents/current-state.md)与[ROADMAP](../../../ROADMAP.md)：区分最新本地和历史生产状态；动态目录数量随合并变化，不作为认证数量。
- L2 [M1基线](2026-09-09-m1-delivery-baseline.md)与[执行计划](2026-09-09-development-test-release-plan.md)：既有财务、并发、Hosted/真实Provider门禁。
- L3 [受控两轮工具认证](2026-09-15-tool-calling-roundtrip.md)：20个loopback dispatch，已发现并修复的Anthropic约束缺陷与未覆盖范围。
- L4 `src/lib/routing-policy/provider-routing.ts`，尤其百分位reader；现有能力不等于官方全量遥测。
- L5 [流式会计边界](2026-09-13-stream-cancellation-accounting.md)、[免费真请求](2026-09-15-free-chat.md)、[安全Chat流诊断](2026-09-15-chat-stream-evidence.md)。
- L6 `src/lib/observability-delivery.server.ts`及`src/lib/ai/chat-completions-api.server.ts`：webhook首片、隐私、scope及实际await位置。
- L7 [Cost Simulator](2026-09-15-cost-simulator.md)、[Docs/Cookbook](2026-09-15-docs-cookbook-fidelity.md)：UI、SDK文档和算术fixture证明范围；本地真实登录history Run仍非已完成浏览器验收。

本轮只新增研究记录，不更改实现、ROADMAP、发布状态、计费策略或生产配置。
