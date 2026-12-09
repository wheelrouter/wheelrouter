# OpenRouter 对照分析：公开资产、架构差距与追赶顺序

日期：2026-09-15。这是三项并行研究的综合建议，不是已批准的实施/发布计划。检查范围为 OpenRouterTeam 公开仓库、官方文档与官网，以及当前 AI Gateway 工作树和有日期的验收记录。没有执行上游仓库、调用付费模型、创建云资源或部署。

## 先回答：核心开源了吗？

**本次未在 OpenRouterTeam 当前 40 个公开仓库中找到可独立部署的完整商业网关核心。** SDK、Agent SDK、适配器、评测工具等确有公开代码；部分核心服务的架构说明也公开了。所读 `docs/services` 与 `docs/packages/router` 位置是 Markdown 说明，不是它所描述的完整服务实现。这个结论有明确检查范围，不推断所有组织、非公开仓库或未来发布状态。

[`awesome-openrouter`](https://github.com/OpenRouterTeam/awesome-openrouter) 的 README 标题是 **OpenRouter App Directory**，自述为兼容应用/工具精选目录。根目录的 apps、apps.json、schema、scripts 服务于目录维护；列出的商业服务与开源项目混合，源码和许可需到各条目另查。它不是路由、资金准入、调度或账本实现。

组织 inventory 完整覆盖40项，其中21非fork、19fork。重点仓库另读 README、许可证和选定代码入口，未对40项全部逐行审计。完整清单、commit固定引用、许可证差异与不确定性见[公开仓库研究](2026-09-15-openrouter-oss-research.md)。

## 架构师判断

**目前的主要差距是商业链路的可靠性、可运营性和外部验收证据，而不只是页面数量或模型目录数量。** AGW已有统一推理入口、Provider Adapter、工作区授权、资金预留、PG账本及恢复模块，不需要从头写，也没有足够理由先拆微服务。

607是当前首页冻结公开目录与本地模型按ID合并后的计数，不表示607个模型都能由当前账户调用，更不是607个已经实测通过。应分别记录：公开发现、工作区有资格调用、指定时间和条件下成功验证。

现有免费BYOK调用成功、受控正价扣费测试、真实本地OAuth回调，是三种不同证据；不能合并成“平台付费商用已上线”。本轮最新工作树尚未部署。

## 哪些仓库最值得先看

| 资产 | 用途 | 优先级/限制 |
| --- | --- | --- |
| [docs](https://github.com/OpenRouterTeam/docs) | 公开协议、流生命周期、额度准入、usage/结算架构原则 | 优先读；借设计不等于照搬其基础设施。未明确许可的内容不默认可整库分发。 |
| [typescript-sdk](https://github.com/OpenRouterTeam/typescript-sdk)、[python-sdk](https://github.com/OpenRouterTeam/python-sdk)、[ai-sdk-provider](https://github.com/OpenRouterTeam/ai-sdk-provider) | 序列化、流消费、工具参数、错误契约；作真实客户端兼容测试 | 优先借鉴；替换base URL不等于全部管理接口/Responses已兼容。 |
| [typescript-agent](https://github.com/OpenRouterTeam/typescript-agent) | 客户端工具循环、停止条件、并发/超时、approval | 后于基础网关可靠性。客户端工具执行不等于服务端沙箱；许可文本核对见专项报告。 |
| [benchmark-harness](https://github.com/OpenRouterTeam/benchmark-harness) | 可复现评测、solver/scorer与请求记录 | 用于独立评测进程；不放在生产请求热路径，也不复制未经重跑的分数。 |
| [awesome-openrouter](https://github.com/OpenRouterTeam/awesome-openrouter) | 选客户端接入对象和使用场景 | 先挑少量支持自定义OpenAI端点的客户端认证，不能假设列表内都可换base URL。 |
| [Spawn](https://github.com/OpenRouterLabs/spawn) | 用户云端部署Agent的CLI与manifest | 官方旧组织URL已重定向OpenRouterLabs。它不是推理网关；本站现有页面仅提供配置和命令。 |
| [Switchyard](https://github.com/OpenRouterTeam/Switchyard) | 模型选择算法与执行分离的参考 | 这是NVIDIA-NeMo项目的fork，不能叫OpenRouter生产智能路由源码。晚于基础路由和样本建设。 |

## 差距与先后顺序

| 顺序 | 已有基础 | 真正需要补齐 | 完成判据 |
| --- | --- | --- | --- |
| P0 真实交易闭环 | OAuth、API Key、额度预留、不可变价格事实、账本、Stripe handler | 正式域名登录/注册策略；指定商业Provider的实际正价调用；真实Stripe test事件链 | 一次正常用户路径能关联账户/workspace/key→generation→attempt→usage→ledger→余额；重复不双扣/双入账。Stripe test与live资金严格分开。 |
| P0 流式与恢复 | SSE、取消、pending、lease/fencing、审计及对账CLI | 历史间歇性断流的实际定位；后台恢复部署、积压告警、人工审核路径 | 区分未dispatch、已dispatch、内容已发、usage未知、费用已确定；重启/重复/并发恢复不损坏资金状态，未知费用不伪造为0。 |
| P0/P1 供给与路由 | Provider Adapter、模型/供应商fallback、预算/数据约束 | 可调用性统一；观测样本时效、跨实例健康、基础故障矩阵及商业供应商认证 | 每次attempt维持用户/资金来源/only/max_price/数据策略约束；过期或未知性能不冒充实测，模型数与认证数分开。 |
| P1 可运营与治理 | 工作区、BYOK密钥库、usage/Activity、trace出口 | 在途并发预算/撤权验证，持久观测投递，完整失败取证，目标Worker负载/连接寿命、备份恢复 | 慢观测出口不拖慢推理；每个失败可定位，权限变化及时生效，迁移/回滚/恢复有演练记录。 |
| P1 开发者兼容 | OpenAI兼容接口、示例与文档 | 小范围、持续运行的外部客户端协议测试；规范与实现漂移治理 | Python、TypeScript及少量目标客户端的JSON/SSE/tools/错误/取消矩阵通过；未支持的扩展明确拒绝。 |
| P2 媒体与生态 | Files存储、媒体页面、Fusion/Spawn/Ori入口 | 文件真正进入模型调用、配额清理；音视频异步任务、服务端工具隔离执行、持续评测、托管Agent | 每项都完成权限→执行→费用→恢复→运维闭环，再扩展UI和支持范围。 |

上表不是从零开发清单。已有PG事务和受控测试应复用，优先补外部验收以及实际暴露的缺陷。未复现的源码风险先做诊断，例如非流式响应中等待观测webhook，不能仅凭代码阅读就宣布已发生线上事故。

## 建议保持的逻辑架构

以下是基于现有AGW的目标职责划分，不是OpenRouter的部署拓扑，也不意味着必须拆成独立服务。

```mermaid
flowchart TD
  C[官网 / SDK / 第三方客户端] --> A[身份、工作区与API Key]
  A --> P[能力、数据策略、预算与资金准入]
  P --> R[模型与Provider选路]
  R --> X[Attempt生命周期与Provider Adapter]
  X --> O[规范化JSON / SSE响应]
  X --> U[持久用量与价格事实]
  U --> L[结算账本与余额]
  U --> Q[未决费用与对账恢复]
  Q --> L
  S[Stripe已验证事件] --> L
  U --> T[异步审计与观测投递]
  L --> T
```

最重要的是把复杂行为集中到小而明确的模块接口：调用入口不自己复制扣费逻辑；各Provider不自己决定权限；UI不自己判断财务成功；断流不直接等同于免费或可退款。现有模块可保留单仓/单体部署，等真实容量和故障隔离需求出现，再决定是否拆分。

官方公开[spend guard说明](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/cfw-spend-guard/README.md)、[usage-record说明](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/usage-record/README.md)与[streaming说明](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/packages/router/STREAMING.md)，值得学习的是准入预留、未结费用和流生命周期的关系。文档中出现的DO/Spanner/Dataflow不构成本项目采用相同系统的理由。

## 现在具体从哪里开工

1. **冻结最小支持矩阵。** 建议先选择2个确实能采购/接入的供应商、少量文本模型和明确资金模式；数量是计划建议，不是对现有认证结果的声明。写明支持JSON/SSE、工具、结构化输出的哪些组合。
2. **完成一份真实首调用账表。** 通过正常登录、工作区、Key路径，关联授权的小额正价调用及账务；单独完成Stripe test Checkout真实投递。没有预算或付款授权时先准备受控验证与验收材料，不执行收费动作。
3. **围绕同一矩阵注入失败。** 余额不足、并发、429/502、断流、无usage、用户取消、进程崩溃、重复回调都应有预期终态；观察真实失败并定位，不先猜。
4. **让少量现有客户端实际接入。** 优先OpenAI Python/TS示例，再从awesome目录筛选可自定义端点的客户端。确认许可证和接入模式，不直接搬整套应用。
5. **最后扩大承诺范围。** 只有同一候选版本通过hosted登录、推理、核账、恢复、监控和回滚验收，才宣布相应范围可商用；之后按客户需求扩模型、多模态和Agent。

如果尚未确定客户群，建议先验证“小团队的BYOK、多供应商治理与可核账用量”这个较窄方向；它能利用现有基础。是否转向大规模聚合转售，要依据供应商渠道、成本、支付和真实使用数据决定，不能靠页面相似度判断商业竞争力。此处是建议，未替用户确定商业定位。

## 团队分工与交付物

- 资金/身份线：账本、充值、在途预算、工作区隔离；交付核账表和否定/重复场景证据。
- 网关/协议线：真实Provider、流式/tools/取消、选路、恢复；交付受支持矩阵和可复现失败轨迹。
- 产品/验收线：正常客户路径、SDK客户端、错误解释、状态页及发布演练；交付同版本端到端报告。

三线可以并行；资金和权限变更必须交叉复核。首页视觉已在本轮独立完成桌面/390px中英文验收，不能替代上述商业验收。

## 深入阅读与证据边界

- [公开仓库、完整inventory、固定commit与许可](2026-09-15-openrouter-oss-research.md)
- [本地架构：关键代码行号、四级证据矩阵、工作包](2026-09-15-gateway-architecture-gap.md)
- [官网能力：路由、BYOK、治理、计费、观测与官方引用](2026-09-15-openrouter-product-gap.md)
- [首页结构与浏览器验收](2026-09-15-homepage-reference.md)

官网功能说明是官方契约/声明，未视为我们测得的SLA；架构MD不等于完整可执行源码；代码存在、受控测试、真实外部成功和生产运行四级证据严格分开。本次不提供任意“已完成百分之多少”或无团队/预算依据的工期承诺。
