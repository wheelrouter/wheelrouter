# OpenRouter 功能对照与缺口清单

核查日期：2026-09-09。版本：v2（按用户批准的十轮审查方案修订；执行记录更新至2026-09-10 EXEC-10）。项目代码审计基线：`54ea234841d16d2c7770a07f2357837ae6493bca`；最新执行证据单独记录，不把本地自动化等同真实运行认证。

## 1. 目标、范围与阅读方式

**最终目标：实现与 OpenRouter 对应的产品功能和公开 API 行为。邀请制个人开发者版只是第一个里程碑，团队、企业、多模态及生态功能保留在最终范围内。**

本版保留 **12 类、104 个父功能条目**及 **63 个官方证据编号**。父条目用于导航；原子能力、支持组合与验收见[M1 交付基线](./2026-09-09-m1-delivery-baseline.md)，来源覆盖见[范围索引](./2026-09-09-scope-register.md)，政策见[决策台账](./2026-09-09-decision-register.md)。条目归属完整不等于参考站全部能力已穷尽，也不表示完成率。

执行安排见[开发、测试与上线计划](./2026-09-09-development-test-release-plan.md)：保留 WP01–WP29 主题，以 S0–S5 检查点和子任务推进；本清单记录功能事实和差距。[已批准修订方案](./2026-09-09-plan-review-proposal.md)及[十轮讨论](./2026-09-09-plan-review-discussion.md)保留决策过程。

本清单覆盖本轮核实的官网导航、官方文档索引、OpenAPI 和公开接口，形成可持续更新的功能基线。它不是 OpenRouter 私有后台、内部算法、商业合同或未公开功能的完整规格。参考站的收费/隐私设置等登录后流程尚未亲自执行；这些项以官方文档为依据，并保留联调验收。

EXEC-10（2026-09-10）本地推进 H02、G05、H07：Chat/Responses JSON+SSE TPM、Stripe/ledger/wallet test/live 隔离，以及邀请生命周期与持久投递 outbox 已通过自动化验证。最终已知证据为 Vitest 163 文件/1453 项、`typecheck:all`、OpenAPI 76、billing environment 14、TPM 26、billing 70、migration/release/deployment/discovery/dashboard/workspace/automation/stream contracts及 Cloudflare 生产构建。状态仍为 `developing`；`0077`/`0078` 未执行，真实 PostgreSQL/Stripe/Resend/Provider/浏览器/Worker、Chat/Responses TPM 跨实例并发和部署均待验。

- **来源**：[官方参考证据](./2026-09-09-reference-evidence.md)记录获取方式、URL、参考站发布状态和限制。文末列出本地代码证据。
- **本地核查**：EXEC-10 已运行全量测试及所列契约；未运行真实支付、真实推理或生产部署。本地通过不等于真实环境已认证。
- **线上状态**：[current-state](../../agents/current-state.md)记录 Cloudflare Workers 生产提交 `75b39da`；本轮没有新部署证明。此前访问健康接口超时，仅能说明该次探测失败。
- **完成率**：不按页面数或接口文件数给百分比。以下“有实现”也不能直接计为“与 OpenRouter 完全兼容、已上线”。
- **边界**：功能等价不意味着拥有 OpenRouter 的模型授权、用户量、流量、全部供应商合同和独立评测数据；这些须独立获取和验证。

### 四轴状态、类别与阶段

下方父条目“本地状态与证据”是源码审计摘要。实际交付必须分别填写四轴，不能由父条目摘要推导测试/部署已通过：

| 轴 | 可记录状态 | 本版基线 |
| --- | --- | --- |
| 参考发布 | 公开稳定、beta/预览、退役、待核实、不适用（自定义或支撑） | 按来源逐能力记录；索引证据不能推断 GA |
| 本地实现 | 有实现、部分、契约/原型、未发现、待核实 | 保留下方代码证据，父条目有实现不代表所有子能力已有 |
| 验收 | 未执行、blocked、failed、passed、不适用（附依据） | EXEC-10 本地自动化通过；真实服务与跨实例并发未认证 |
| 部署 | 未核实、候选已验、已部署待观察、观察达标 | 本轮均未取得该代码基线的新部署证明 |

另记类别：参考功能、已确认自定义差异、运行支撑、待研究。白名单、本站加成/数据政策属于产品决定；L 类属于运行支撑，不伪称 OpenRouter 私有实现。父项混合类别时在子能力拆开。`skipped` 是测试执行情况，不可作为验收通过；本地未支持仍保持缺口。

为便于理解，下方保留原审计用语：

| 状态 | 含义 |
| --- | --- |
| 有实现·待验 | 已找到执行逻辑；需要当前环境和目标 Provider 的验收 |
| 部分 | 已找到部分路径逻辑，存在明确缺口；历史工作记录不等于本轮复验 |
| 契约/预览 | 仅 schema、演示数据、空结果、进程内原型或 501，不算可用产品能力 |
| 未发现 | 在本轮检查的路由、业务层、schema 中未发现对应实现；实施前再检查复用点 |
| 待核实 | 参考行为、权限或当前线上状态证据不足 |
| 参考站预览/退役 | 这是参考发布轴的状态，本地实现/验收/部署仍独立记录 |

阶段：**M0** 可信基线与发布门；**M1** 邀请制个人开发者；**M2** 完整推理、多模态和高级路由；**M3** 正式商业运营与团队；**M4** 发现、评测与开发者生态；**M5** 企业身份、治理及运营保障。阶段表示交付范围，不强制全部串行；企业基础设计可提前。

## 2. 已确认决策与尚未确认的边界

### 已确认

| 主题 | 决策 |
| --- | --- |
| 最终范围 | 完整 OpenRouter 功能对标；替代早期将最终范围收窄为核心 API 的理解 |
| M1 用户 | 邀请制个人开发者，管理员维护邮箱白名单 |
| M1 产品面 | Models、API Keys、Credits、Usage、Docs、Chat、Playground；其余功能进入后续里程碑 |
| M1 API | models、chat/completions、streaming、tools、structured outputs、responses、embeddings；兼容承诺按模型/Provider 能力矩阵发布 |
| 模型供给 | 平台 OpenAI/Anthropic 等核心直连；BYOK 首批 OpenAI、Anthropic、OpenRouter |
| 资金 | BYOK 与平台 Credits 并存；首期 Stripe 测试支付；平台通道采用成本加可配置百分比，百分比数值尚未确定 |
| 目录与界面 | 全量发现目录明确区分可调用、仅发现、需要 BYOK；Chat 日常多轮，Playground 调参和请求/响应检查 |
| 身份 | 邮箱密码、Google、GitHub；邮箱验证与密码找回必需 |
| Workspace | 首期一个人可建多个 Workspace，暂不对外开放团队成员；后续团队仍在范围内 |
| 路由与预算 | 健康/价格/延迟选路，可锁定 Provider；调用前预留、完成后结算；Key 有 RPM、Token 与金额预算 |
| 初始额度 | 选择了等值 $5 的测试额度；是否由平台承担真实调用成本尚待 DEC01 明确 |
| 数据 | 默认不记录请求/回复诊断正文，主动开启后保存；请求元数据 90 天，正文至多 30 天；账本另定长期保留期限 |
| Alpha 退出 | 20 名邀请用户中至少 10 名完成首调；连续 7 天稳定运行；至少 100 次真实成功调用；账单全部可核对。稳定性的具体 SLO 待补 |

### 决策边界

用户已批准修订方法、完整 M1 范围、六个检查点、证据标准和滚动排期。DEC05 改为已有产品差异记录，不再阻断价格模型设计。DEC01–04 的具体业务选项尚未因此自动选定；DEC06 拆成限额配置、收费政策、发布指标与保留期限，未知成本处置单列 DEC07。唯一明细维护在[决策台账](./2026-09-09-decision-register.md)，按当批阻塞项提出，不重复整套访谈。

金额单位、不可变价格快照、权限关系、恢复状态机可先设计；真实赠送、钱包迁移、跨来源付费、默认云保存等在相关行为启用前确定。60 RPM/每日 $5 仍只是建议，不能混同已选的 $5 初始测试额度。

## 3. 功能对照矩阵

每行“验收”都是完成定义，不是本轮已通过的结果。同一模块列到后续阶段不代表永久放弃。

### A. 账号、邀请与首次成功

参考：官方证据 R08/R43–R44；官网 Signup → Buy Credits → Get API Key、官方 Quickstart；M1 的邮箱白名单是本项目阶段性规则。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| A01 | 邮箱注册、登录、退出与会话 | 有实现·待验；[auth] L16、[register] | 新账户登录、过期、退出后失效；拒绝跨用户访问 | M1 |
| A02 | Google / GitHub 身份 | 本地实现·单测通过；Google/GitHub 均有服务端配置，GitHub 仅接受 provider 明确验证的邮箱，未验证回调不创建 session | 尚需真实 Google/GitHub 回调、账号关联冲突及失败恢复 hosted 验收 | M1 |
| A03 | 邮箱验证 | 本地实现·单测通过；Resend 投递、1h 链接、未验证登录门禁、重复链接及匿名重发统一响应已覆盖 | 尚需真实发件域、退信监控、限流及 hosted 邮件验收；严格恒定时延仍需异步队列 | M1 |
| A04 | 忘记/重置密码 | 本地实现·单测通过；通用请求响应、有界时延下限、1h token、同事务改密/撤销会话/失效全部重置链接及故障回滚已覆盖 | 尚需隔离 PostgreSQL 事务、真实邮件、旧 session 与资产归属 hosted 验收 | M1 |
| A05 | 邀请邮箱白名单 | 本地实现·单测通过；Better Auth 服务端用户创建 hook 同时覆盖邮箱和 OAuth，新名单不追溯封禁已有账户 | 尚需配置生产名单、白名单变更审计、真实 OAuth/邮箱注册与 hosted 验收 | M1 |
| A06 | 引导与第一笔真实调用 | 有实现·待验；[onboarding]、[onboarding-server] | 新用户→Workspace→Key→BYOK/额度→指定模型→同一 generation 的 Activity/账本 | M1 |
| A07 | 账户生命周期与安全设置 | 部分/待核实；[settings]、[auth] | 审计改密、会话撤销、导出/删除、OAuth 关联路径；商业保留规则与删除不能冲突 | M3 |

### B. 模型、Provider 与发现

参考：官方证据 R02–R06/R62–R63；Models、Providers、Discover、Collections、模型详情及官方模型目录 API。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| B01 | 搜索、过滤、排序与模型详情 | 有实现·待验；[models-page]、[model-detail] | 价格、模态、上下文、能力、来源与筛选一致；移动端/中英文/空状态 | M1 |
| B02 | discovered / eligible / live_verified 分离 | 本地实现·自动化测试通过；列表/详情 fail closed，严格 tier、Workspace scope、来源 observation、数量口径和 receipt identity 已进入契约 | 用真实调用生成并核对 generation/usage/Provider receipt；真实账户、缓存撤权及浏览器验收，目录可见不冒充可调用或真实认证 | M1 |
| B03 | BYOK 动态目录到调用入口 | 本地实现·组件测试通过；Chat/Playground 使用 Workspace scoped callable 目录，目录/预检/派发共享首方 Key 与 BYOK allowlist，保留 exact ID，撤权及非法 scope 阻止发送 | 尚需真实账户/Workspace、BYOK 添加与撤销、Provider 请求及 Activity 关联的浏览器验收 | M1 |
| B04 | 模型端点/Provider 性能与健康 | 有实现·待验；[providers-page]、[provider-detail]、[model-detail] | TTFT/吞吐/错误率/在线率来自真实样本；缺失、历史窗口、更新时间明确 | M1→M4 |
| B05 | latest aliases 与模型生命周期 | 部分；[latest-alias] 按模型 ID 中版本数字选最新 | 按官方别名和发布事实维护映射、停用及替代；不能把数字排序当完整官方语义 | M2 |
| B06 | 模型比较 | 有实现·待验；[compare] | 精确模型的价格/性能/能力并列；未知值不补零，进入试用时保留模型 | M4 |
| B07 | Discover 推荐产品页 | 未发现对应页；现有 SEO discovery/目录 API 不等于推荐页 | 按真实 usage、性能及独立评测提供推荐，说明排序和来源 | M4 |
| B08 | Collections 集合 | 未发现对应产品模块 | 免费/折扣/编程/模态等集合及详情；集合成员和资格来自可追溯元数据 | M4 |
| B09 | Provider 覆盖与可用模型规模 | 部分·本地 evidence count 已验证；公开发现与 Workspace eligible 分别报告来源、观测时间、过滤、输入、去重和返回数，未知基数保持 null | 建模型×Provider×能力认证表；以真实权限、配额、价格同步与供给合同认证规模，不硬编码“全部模型可调用” | M2 |

### C. 推理接口与协议兼容

参考：官方证据 R02/R13/R34/R54/R57；协议细节仅索引覆盖的见 R01。默认 `/v1` 的 SDK 路径与根目录控制面路由要分别核对，不能将“有同名文件”视作兼容。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| C01 | Chat Completions 非流式 | 有实现·待验；[chat-api] L61 | 三个首批 Provider 的 OpenAI SDK 成功/失败、参数、usage、取消与模型标识 | M1 |
| C02 | Chat SSE 与中断 | 有实现·待验；[chat-api] L914/L1066、[credits-server] L4850 | 真实尾块 usage、断流、缺尾块、客户端取消、重放、pending 恢复及精确扣费 | M1 |
| C03 | tool calling / parallel tools | 有实现·待验；[anthropic-adapter] L434/L600、[tool-tests] | 多轮 tool result、并行调用 ID、流式参数拼接；客户端执行工具不等于网关代执行工具 | M1 |
| C04 | JSON mode / structured outputs | 本地实现·协议测试通过；非流式与 SSE 均校验 JSON/受支持 Schema 子集，成功终帧延迟到验证完成，不支持关键字派发前拒绝 | 需真实 Provider/Worker、完整能力矩阵与数据库账务验收；未知流费用仍依赖 pending 恢复 | M1 |
| C05 | Responses 非流式协议 | 本地实现·协议测试通过；文本、function tools 与 user 图片输入复用 Chat 路由，支持并行 call/output、严格字段/call_id、Responses 独立幂等/账务 surface 与缺 usage 待对账 | 需真实 Provider/SDK 验收；补文件/音频/图片输出、server tools 与更广 response item 能力矩阵，保持 stateless | M1→M2 |
| C06 | Responses streaming | 本地实现·协议测试通过；真实流式上游 fixture 覆盖事件、终态 usage、取消和错误，未知 usage 保持 pending | 尚需真实 PostgreSQL 结算/恢复、Worker 和真实 Provider 验收；当前仅认证既有 OpenAI Responses 文本范围 | M1 |
| C07 | Embeddings | 本地实现·受控测试通过；静态 OpenAI 与动态 OpenRouter BYOK exact ID，批输入、dimensions/encoding、取消及按 token 费用已覆盖；平台调用已接 billing request/attempt 幂等状态机 | 需执行 0073 并做真实 OpenRouter/PostgreSQL 验收；BYOK attempt、余额预留与自动对账仍未完成 | M1→M2 |
| C08 | Anthropic Messages / legacy Completions | 本地协议测试通过：Messages 非流式/SSE/tools/tool result/cache usage，以及 legacy Text Completions 真 SSE、usage、取消、截断和脱敏错误 | 需真实 Anthropic/OpenRouter SDK、Worker 与账务恢复认证；补更广多模态与 Provider 组合 | M2 |
| C09 | 错误、请求 ID、路由 trace、重试契约 | 部分；[usage-server] L319/L493；[chat-api] L544/L1344 已实现metadata opt-in和非流式输出 | 错误与Retry-After、内部retry/fallback及脱敏验收；核对R34最新metadata字段、Responses等surface和末尾SSE，不能以自有trace当全协议等价 | M1→M2 |

### D. 路由、缓存、插件与工具

参考：官方证据 R11/R17/R31–R34/R37/R40/R58–R61，以及 R01 标明的索引级 router/variant/transform 项。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| D01 | Provider order/only/ignore/sort/max_price 等 | 有实现·待验；[routing] L126/L296/L418 | 约束组合、锁定 Provider、端点能力和价格上限；所有回退路径保持限制 | M1→M2 |
| D02 | 健康、优先级、权重与多通道 | 部分；[channel-policy]、[provider-health]；[routing]已有price/latency及运行信号逻辑 | M1认证基础健康/价格/延迟、样本维度/过期/无样本、Provider约束、异常隔离与恢复；复用已有逻辑；后续扩展多通道/高级策略 | M1基础→M2 |
| D03 | BYOK / 平台付费来源的 fallback | 部分且待 DEC03；[byok-attempts] L138 | 直连当前 prioritized BYOK→shared→fallback；增加显式付费来源控制、解释和金额约束 | M1 |
| D04 | Auto / Free / Pareto routers | 部分；[plugins] L36 仅实现 auto-router，策略不等于参考站当前 task-aware router | 根据请求能力/任务/质量价格/隐私限制选择；保留实际模型、公开算法依据；其余 router 补执行 | M2 |
| D05 | Fusion router / server tool 与服务端编排 | 契约/部分；[plugins]、[fusion] | 按R58的router/server-tool及tool_choice语义实施；UI fan-out不等价；候选/评审/结果、失败与总价、可恢复run | M2 |
| D06 | Prompt caching 与 response cache | 部分；[response-cache] 有 DB、TTL、SSE 回放及统计 | 分开上游 prompt cache 与网关结果缓存；认证控制字段、隔离、失效、流完整性与缓存命中账单 | M2 |
| D07 | Server tools：搜索、网页获取等 | 契约/未执行；[chat-validation] L1134/L1205明确拒绝server tools；部分web_search_options字段校验后由[chat-adapter]剥离 | 按R31补真实执行、来源、工具预算、计费和事件；保留未支持的明确错误，旧web plugin只处理迁移兼容 | M2 |
| D08 | file-parser / response-healing / context-compression 等插件 | 契约/明确不支持；[chat-validation] L2280–L2303对非auto-router返回400 | 逐插件补执行与支持表；当前已显式拒绝，不是所有已知plugin都会被成功接受后忽略 | M2 |
| D09 | Reasoning、service tiers、区域与高级请求控制 | 部分/待核实；[openapi]、[chat-adapter]、[routing] | 针对支持模型验证推理字段、预算、tier、区域和透传；枚举接受不保证 Provider 落实 | M2→M5 |
| D10 | Model variants / message transforms / Body Builder | 部分；[routing-shortcuts] L12/L20的nitro/floor已转吞吐/价格选路；其余和参考侧部分仅索引需核实 | 逐项核对 `:free/:extended/:exacto/:thinking/:nitro/:floor`、消息变换和请求组合；补正文规格再认证参数/路由/计费 | M2 |
| D11 | Auto Exacto 的工具质量选路 | 部分/待验；[routing]有exacto相关策略 | R59要求真实tool-call success/throughput/benchmark信号；验收数据采集、排序效果、约束及无样本行为 | M2→M4 |

### E. 多模态、文件与异步任务

参考：官方证据 R02/R05–R06/R12/R14–R15/R35–R36/R54–R57。独立生成 API 与 Chat 输入模态分别验收。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| E01 | 图片/PDF/音频/视频作为对话输入 | 部分；[chat-validation] L33 接受内容类型 | 逐 Provider 认证格式、大小、URI/上传、工具组合及 token/模态计费；UI 上传另见 F04 | M2 |
| E02 | Images 生成/编辑 | 契约/501；[image-api] L44 | 真实adapter、生成/编辑参数与输出存储；R14成功完整计费、失败/取消不计费，不能套用文本流式计费；Chat图像输出和独立images分开覆盖 | M2 |
| E03 | Speech / transcription / audio generation | 契约/部分；[audio-api] L42/L69 的 TTS/STT 为 501 | TTS byte stream及受限voice cloning；STT JSON base64/multipart、时间戳和支持输出格式；音频生成另立矩阵，按字符/时长等真实单位计费 | M2 |
| E04 | Videos 异步生成和结果读取 | 契约/501；[video-api] L53/L77/L114 | 提交、job 持久化、轮询、下载、超时/取消/失败、重复结算、存储到期 | M2 |
| E05 | Rerank | 契约/501；[rerank-api] L33 | 真实 Provider、文档输入/排序结果/top_n、错误和计费 | M2 |
| E06 | Files 上传、列表、元数据、删除与生成文件下载 | 契约/原型；[files-api] L16 使用进程内 Map且上传可下载 | 持久存储、Workspace权限、配额、到期删除；R35用户上传文件不可直接下载，生成文件另走下载路径，须修正当前语义 | M2 |
| E07 | Containers / shell / bash 工作容器 | 未发现独立模块；路由/schema 检查 | 按R36实现隔离容器、ID/生命周期、shell与bash环境区别、文件挂载/下载/promote；验证权限、配额与过期清理 | M2 |
| E08 | Batch API | 未发现独立模块 | R12 beta为inline JSON请求、text-only、24h window，含任务/list/status/results与Workspace作用域；不是照搬OpenAI JSONL文件批处理 | M2 |
| E09 | 各模态模型/voices/端点能力发现 | 部分；[openapi]、现有images/models、videos/models、embeddings/models routes | 对齐R05/R06/R55的voice、尺寸/时长/格式、stream、pricing SKU和endpoint约束；空列表不冒充认证覆盖 | M2 |

### F. Chat、Playground 与交互

参考：官方证据 R08/R57/R58，官网 Chat、模型试用及已确认的 Chat/Playground 分工；本轮未进行参考站登录后的会话验收。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| F01 | 多轮对话、参数、并排比较与停止 | 本地实现·组件测试通过；Workspace scoped 模型目录、exact ID、流式取消、撤权/非法 scope 阻断已覆盖 | 真实浏览器验证长内容、并排比较、错误恢复、键盘、移动端与跨 Workspace 房间体验 | M1 |
| F02 | 房间历史、同步与删除 | 本地实现·竞态测试通过；新增0074后所有 Workspace 可服务端同步，user+membership隔离，单调更新与 tombstone 阻止迟到写复活；旧NULL行只在默认scope | 执行0074并做真实浏览器/PostgreSQL跨设备、并发删除、撤权与级联验收 | M1 |
| F03 | 临时对话/主动保存/正文保留 | 部分且待 DEC04；[chat-rooms] L70 明示 stores_messages，hook 默认云同步 | 实现选定保存方式、到期物理删除；Chat 历史和诊断日志分别明确告知 | M1 |
| F04 | 附件与语音输入 | 契约/占位；[chat-composer] L76/L126 disabled | 上传/录音、格式/大小、能力匹配、进度和失败；与 E 类运行时一起验收 | M2 |
| F05 | Playground 开发者工作流 | 部分；[playground] | 动态模型、参数能力提示、可复制安全请求/响应、usage/trace、BYOK/额度失败后的恢复 | M1 |
| F06 | Fusion 完整运行历史 | 部分；[fusion] L411 的结果为组件 state | run ID 关联候选与综合 generation，刷新恢复、部分重试与总费用不重复；不要另做一套独立账本 | M2 |

### G. Credits、支付与计费

参考：官方证据 R16/R20/R39/R41/R45–R46。测试支付、成本加成和赠送额度是本项目选定方案，不能宣称就是参考站商业政策。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| G01 | 钱包、余额与追加式账本 | 有实现·待验；[schema] L792、[credits-server] | 当前按 user 唯一钱包；结合 DEC02 验证多 Workspace 汇总、余额重算及账本一致性 | M1 |
| G02 | 一次性体验 Credits | 部分；[credits-server] L144 有钱包初始化 | DEC01决定真实/模拟成本；邀请账户仅领一次、可审计、有平台总预算、不可通过新Workspace重领 | M1 |
| G03 | Stripe Checkout 与 webhook 到账 | 本地实现·受控测试通过；严格 mode identity、事件验签、重复/乱序及 failed→processing CAS 重试已覆盖 | 执行0077并用真实 Stripe 测试模式验证金额/币种、并发重试及支付→余额→账本 | M1 |
| G04 | 调用前预留、实际结算与失败释放 | developing；平台 Embeddings 与 Chat 非流式/SSE 已本地接线；0075 持久 reconciler 使用 DB-time lease/fence、幂等恢复与 manual_review 隔离 | 执行迁移并做真实 PostgreSQL 多 Worker/崩溃恢复；扩展到其余 Responses 路径及其他资金来源；账户/Key/Workspace 统一在途预算 | M1 |
| G05 | 测试/真实金额与调用环境隔离 | developing；严格 Stripe identity 与0077按 checkout/webhook/customer/回执/幂等键隔离 mode，test 只写 test wallet；legacy_unknown 从 live/test 汇总排除并有只读 cutover audit | 执行0077并审阅 cutover audit；用真实 PostgreSQL/Stripe 测跨mode replay、乱序退款/争议、并发幂等和正式切换 | M1 |
| G06 | 非流式/流式原子结算 | 有实现·待验；[credits-server] L4658/L4850 | usage、wallet、ledger 同事务；真实 SSE/取消/重放/rollback 验证；与 G04 预留机制集成 | M1 |
| G07 | BYOK 成本及平台服务费 | 部分；[byok-server]、[byok-attempts] | 保留上游成本、付费来源；本地既有纯 BYOK 无模型扣款证据，不推断 BYOK 永远免费；平台服务费政策须明确 | M1→M3 |
| G08 | 成本、售价、毛利与价格版本 | 未发现完整分账；[models] L724 以单一价格算 cost | 实现已选可配置加成、请求时价格快照、特殊计费单位、实际成本/应收/差额独立存储 | M1→M3 |
| G09 | 自动充值、低余额提醒与支付方式 | 部分；[billing-server] L337/L418 真 off_session 执行；[credits-server] 有提醒与设置 | 并发触发锁/支付幂等、SCA、失败和重复通知；配置项和真实执行都验，M1 仅测试模式 | M3 |
| G10 | 退款、争议、收据与正式商业对账 | 部分；[billing-server] L745/L869/L899 已处理 refund/dispute；billing routes 有 ledger/receipts/export | 补退款申请/执行/状态、部分退款与乱序、余额不足策略、发票税务适用范围；正式收款切换另做发布验收 | M3 |
| G11 | 空输出保险、取消与辅助服务费用 | 部分/待核实；[chat-api]、[credits-server] 已有失败/取消结算 | 按R41分别核对空completion、错误finish_reason、可用媒体输出和已执行server-tool费用；不可笼统承诺所有失败/取消一概零成本 | M2→M3 |
| G12 | 网页加密货币充值与退役接口 | 退役路径已有；[compat-api] 返回Coinbase410；新网页支付未发现闭环 | R46现为网页Coinbase Business Checkouts；补目标支付方式、到账/手续费/退款政策；旧410继续明确退役 | M3 |

### H. API Key、Workspace 与团队

参考：官方证据 R18–R20/R37/R43–R44，及R02各控制面API。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| H01 | Key 创建、一次展示、查看状态、撤销 | 本地实现·权限测试通过；Dashboard/management 操作按 exact Workspace，值仅创建时展示，revoke CAS 与审计同事务，成员撤权后鉴权立即失效 | 需真实 PostgreSQL 双事务交错、浏览器和 hosted Key 生命周期验收 | M1 |
| H02 | Key RPM / TPM / token / 金额限额 | developing；0076 已覆盖 Embeddings、Chat 与 Responses JSON/SSE 的 attempt 级 TPM reservation；BYOK include/exclude、派发前撤权复查、Responses 不双预留、usage settle、取消/断流/缺 usage pending、未派发 release 与409/429 headers 通过自动化测试 | 执行迁移并验证真实 PostgreSQL 跨实例窗口、并发 fallback、撤权和 pending reconciliation；DEC06决定数值 | M1 |
| H03 | 管理 API 与 OAuth/PKCE Key 授权 | 有实现·待验；[auth-key-route]、[auth-code-route]、[key-management] | code 一次性、过期、PKCE、Workspace/scope 不扩大；M2认证API授权，M4扩展SDK集成；不同于后续workload identity | M2→M4 |
| H04 | 个人多 Workspace 与隔离 | 本地实现·权限测试通过；调用入口与房间读写删除均按 user+Workspace 隔离，0074 tombstone 防旧同步复活，非法scope不回退默认 | 执行0074并做真实双用户/双Workspace浏览器/数据库验收；钱包策略待DEC02 | M1 |
| H05 | Workspace 日/周/月/终身预算 | 部分；[usage-server] L934、[schema] L498 | 已有字段与预检；补并发/在途预留、时区窗口、重置与所有 API surface 一致性 | M1 |
| H06 | 团队成员、Owner/Admin/Member | 有实现·待验；[workspaces-server] L27/L678/L734/L853 | 不能列从零开发；补完整权限矩阵、撤权传播、owner 保护、审计；M1 暂不开放入口 | M3 |
| H07 | 邮件邀请、接受、过期和撤销 | developing；0078 提供 accept/reject/revoke/expire、token hash、审计，以及加密版本化 outbox、lease/fence/retry/supersede 和 delivery CLI | 执行0078；用真实 PostgreSQL/Resend/浏览器验证邮箱匹配、一次接受、角色生效、并发重放、投递恢复与撤权 | M3 |
| H08 | Presets 与版本化配置 | 部分/待验；[presets-server]、presets routes | CRUD、版本、Key/Workspace作用域、调用展开及权限；与别名、路由、工具策略组合验收 | M2 |
| H09 | 个人/组织切换、组织钱包及system keys | 部分/待核实；[workspaces-server]、[schema]有Workspace成员但钱包按user | R20组织身份/共享Credits、管理员账务、个人额度迁移条件及R18的Workspace-owned system keys单独验收；团队成员表不能替代组织域模型 | M3 |

### I. Usage、Activity、排名、评测与观测

参考：官方证据 R02/R07/R09/R34/R38–R39/R42/R53。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| I01 | Activity/Generation 明细、过滤、导出 | 有实现·待验；[activity]、[usage-server] L319/L493 | 同一请求关联用户/Key/Workspace/model/provider/source/usage/费用；unknown latency 不伪装为零 | M1 |
| I02 | 通用 Analytics 查询与图表 | 契约/部分；[analytics-api] L37 总返回空 data；已有 Activity 不能替代查询引擎 | metrics/dimensions/time-range/filter 真查询、分页/聚合、与账本核对及图表 | M4 |
| I03 | Rankings 与真实任务分类 | 部分；[rankings] 使用本网关流量；[classifications] 按目录数量推算 share | 排名属本网关而非 OpenRouter；分类 share 必须来自实际流量，补窗口/分类口径与冷启动 | M4 |
| I04 | Apps 目录、验证、归因与榜单 | 有实现·待验；[apps-server] L56/L114/L179/L205、[apps-page] | 归因头→usage→公开授权→榜单/详情，域名验证；生态数量须真实 | M4 |
| I05 | Benchmarks API、页面与可重现评测 | 契约/预览；[benchmarks-api] L65/L86 按分类、上下文/index 推算分数；[benchmarks-route] 为 API 非产品页 | 真实评测任务/配置/时间/成本/原始证据、数据授权和模型映射；生成预览不得计真实成绩 | M4；预览误用防护 M0 |
| I06 | Broadcast / 外部观测目标 | 部分；[observability] L48/L109/L132 已 webhook POST、sampling、privacy masking | 持久投递队列、重试/状态/签名、其它 sink、所有 API surface 覆盖，接收端对账 | M2→M5 |
| I07 | Status、事故与 Provider 运营 | 有实现·待验；[status-page]、[incidents]、[provider-health] | 真实健康采集、事故发布/恢复、订阅/通知、无样本状态及可用性统计 | M1→M5 |
| I08 | 邮件/Slack通知及接收规则 | 部分；[credits-server]有余额/风险提示，完整通知渠道待核实 | 对齐R39低余额/Workspace预算/Key消费/模型退役；接收者权限、去重、退订与投递证据，页面提示不算已发信 | M3 |
| I09 | Custom Classifiers异步分类 | 未发现对应执行闭环；[classifications]当前为静态目录分类 | R38请求后调用分类模型、taxonomy/preset、消费Credits、生成标签及Activity汇总；需异步任务和账单追溯 | M4 |
| I10 | Datasets / generation content & feedback / user tracking | 部分/待验；datasets、generation/content、generation/feedback routes及[usage-server] | 按R01/R02逐接口核权、分页、时间窗口、内容保留和真实数据；导出/反馈授权、来源及隐私；空/静态占位不能算数据服务 | M4 |

### J. 隐私、安全与企业

参考：官方证据 R21–R30/R60。R27通用隐私页与专项R22/R24有矛盾，暂按专项文档分类并保留待核实，不宣称已实测参考站执行。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| J01 | BYOK 加密、轮换、撤销与权限 | 有实现·待验；[byok-server] L378/L502/L629/L749 | 不泄露密钥、作用域约束、失效传播与加密密钥轮换；三种首批 Provider 真连接验收 | M1 |
| J02 | ZDR / no-training / Provider 数据政策 | 部分；[data-policy-routing]、[routing]、[provider-detail] | 策略确实排除不合规通道；供应商能力须认证；ZDR metadata 不等于平台/供应商已保证零留存 | M2→M5 |
| J03 | 元数据90天、正文主动开启且≤30天 | 部分且有差异；[generation-content] L23 默认7天、L284可到365天，L189仅读取过滤过期 | 落实已选上限、覆盖接口、实际清理/备份到期、账本独立保留；Chat单独遵循DEC04 | M1→M5 |
| J04 | Guardrails 策略及内容治理 | 部分；[guardrails] L445/L555 有模型/Provider/ZDR及关键词/regex block；L90标PII/redact仅控制面 | 补 PII/redact/flag、输出过滤及全接口接线，管理页保存成功不能代替执行证据 | M2→M5 |
| J05 | SSO/SAML、SCIM、Workload Identity | 未发现运行时；[auth] 仅 cookie plugin，[enterprise] L152 planned | IdP/域验证/强制SSO、成员生命周期/停用撤权、机器身份/token exchange及审计 | M5 |
| J06 | 企业合同、区域、SLA与合规材料 | 部分/待核实；[enterprise] 为公开说明 | 明确服务边界、区域实际执行、审计导出、备份演练、合同与真实认证证据；不靠自写badge验收 | M5 |
| J07 | In-region / Sovereign区域路由 | 部分声明/待验；[routing]与[openapi]有相关元数据，实际区域部署未验证 | R23/R24的区域域名、模型发现、区域endpoint路由、无候选拒绝；数据实际驻留与供应商保证，不能只显示region标签 | M5 |
| J08 | Private Models / 专属端点 | 未发现完整私有模型入驻闭环；[runtime-catalog]的BYOK scoped模型不是同一能力 | R60定制/微调/专属endpoint入驻、组织授权、只对获准人可见，禁止进入公共搜索/排名/评测 | M5 |
| J09 | 平台数据使用授权与私有日志独立选择 | 部分/待核实；[generation-content]、隐私设置已有部分控制 | R26把允许平台使用正文与私有日志分别opt-in；不得以开启历史/诊断日志自动取得训练或数据再利用授权 | M3→M5 |

### K. 文档、SDK、工具与生态

参考：官方证据 R08/R10/R47–R52及R01索引级集成目录。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| K01 | Quickstart、API Reference、OpenAPI与示例 | 有实现·待验；[docs-page]、[openapi]、[sdk-page] | 公共 base URL 一致、实际 curl/Python/TS 跑通、未实现字段明确标注；兼容差异自动检查 | M1 |
| K02 | 自有 TS/Python SDK 与其它语言客户端 | 未发行/计划中；[sdk-page] L305/L312/L319/L326 | 生成/手写边界、版本、发布包、stream/tools/errors/分页测试；OpenAI SDK drop-in 不等于已有自有 SDK | M4 |
| K03 | Agent SDK、Vercel provider、CLI | 部分文档/未发行；[sdk-page] | 独立分发、工具循环、状态、取消/重试与可运行示例；与普通 Key/API 兼容分别验收 | M4 |
| K04 | MCP 与基础设施配置工具 | 部分文档；[docs-page] L629/L643 MCP package planned；未发现 Terraform 模块 | 区分外部 MCP server tools、管理用 MCP、可安装 connector；按官方具体产品核验工具/鉴权；IaC可重复创建与撤销资源 | M4 |
| K05 | Ori Harness / Code / Eval | 未发现本地对应模块；参考站公开 CLI 产品 | 分别规划 harness接入、编码agent、评测CLI；遵循其可观察行为，自有实现/名称，不复制示例当运行效果 | M4 |
| K06 | Ori Intern / Desktop 等候补产品 | 参考站预览；本轮 `/ori` 标 Intern private testing、Desktop on the way | 记录观察项，待公开规格成熟后更新；不作为当前GA功能已缺失的确定实现规格 | 后续跟踪 |
| K07 | 公共导航、搜索、SEO、内容与支持入口 | 部分；[public-discovery]、站点现有 Docs/Data/Labs/Support 等页面 | 更新新入口和分类、键盘/响应式/中英文；Blog/公告/帮助/信任/合作等逐项核体验，商业内容基于真实事实 | M4 |
| K08 | Provider入驻、SDK DevTools及框架集成 | 待核实；参考R01相关集成目录，本地[docs-page]/[sdk-page]有部分示例 | 逐项补正文证据；Provider onboarding、适配认证、故障/费率维护和工具集成实际安装运行，不能只列logo | M4→M5 |

### L. 发布、运行可靠性与持续对标

这些是可交付同等功能的支撑要求，并非对 OpenRouter 私有运维实现的推断。

| ID | 功能 | 本地状态与证据 | 需补齐 / 验收 | 阶段 |
| --- | --- | --- | --- | --- |
| L01 | 可重复构建与契约门 | 待复验；[handoff]记录3项契约红灯及本机依赖架构阻塞 | 恢复依赖后跑适量检查；修过期断言/文档回归；不能把旧记录称本轮实跑结果 | M0 |
| L02 | 当前提交部署与 hosted smoke | 待核实；[worker]、[wrangler]、[handoff] | health/readiness 精确 commit、迁移、auth/首调/账本 hosted验证及回滚；执行发布须另有授权 | M0→M1 |
| L03 | API 完整路径/方法/参数的兼容台账 | 部分；[openapi]、[compare-openapi] | 对当前官方 OpenAPI 每个 operation分类：执行/明确不支持/退役/参考beta；验证真实 base URL 别名与schema差异 | M0→M2 |
| L04 | Alpha 退出与真实用户可用性 | 待验收；已确认20/10/100/7天目标 | 定义SLO与排除项、记录实际首调成功率/错误/延迟/账本差异；测试支付不计真实收入 | M1 |
| L05 | 容量、告警、恢复与参考版本更新 | 部分/待核实；[incidents]、[handoff]、既有smoke | M1具备预留恢复/清理的持久触发、重试、失败可见性及隔离恢复演练；后续扩容量/多sink/企业保障；参考增量持续登记 | M1基础→M5 |

## 4. 优先级与执行顺序

执行顺序按已批准 S0–S5 检查点，均指补缺口和验收。主题 WP 不是一次性大改动；父项的首期子集通过不会关闭其后续范围。

| 顺序 | 交付包 | 对应条目 | 完成条件 |
| --- | --- | --- | --- |
| S0 | 可信起点 | L01–L03、I05 | 复验当前实际红灯，最小Worker构建与隔离测试资源；完整来源盘点待核的项保持待办 |
| S1 | 边界契约 | G01/G04/G07/G08、H01/H04、D03、F02/J03 | 价格版本、授权额、付费来源、关联ID、数据归属先于实现；未定政策标明 |
| S2 | 内部首次成功 | A01/A05/A06、B02/B03、H01/H04、C01、F01、I01 | 同一认证/路由/usage/ledger路径，外部用受控响应；exact ID及权限负例通过；不关闭真实资金门 |
| S3 | 可控真实首调 | G01–G08、D01–D03、B04、H02/H05、J01、L05 | 定价/预留/来源/恢复、基础选路与有限组合真实认证；未知成本可核账，授权与实际成本分离 |
| S4 | 全部M1能力 | 见M1交付基线的完整映射 | 三种登录/三种BYOK、所有首期API、各产品入口、预算及分类保留/清理齐全；不能遗漏Responses SSE |
| S5 | 候选、部署、Alpha退出 | L02/L04/L05、I07及全部M1子能力 | 三卡分别有证据；顺序观察至少10天，最后7天稳定，满足20/10/100目标 |
| 后续 | M2–M5完整对标 | 本清单所有剩余能力 | 协议/媒体/任务/组织商业/数据生态/企业逐项细化；未支持、待研究不能计完成 |

## 5. 必须保留的纠偏

1. **工具调用已有，structured outputs 也已有非流式响应校验**；缺口是具体Provider/协议/流式覆盖，不能继续写“仅校验请求，执行未实现”。
2. **Chat 流式真实usage与原子结算已有**；未实现的调用前reservation是另一个问题。Responses SSE和Messages SSE/tools也不能借Chat的能力算完成。
3. **自动充值、退款事件处理、低余额设置已有**；剩余是并发幂等、完整商业流程和环境验收。
4. **团队角色/成员/邀请记录已有**；缺的是邮件投递、接受token及端到端角色生效，不是团队模块完全空白。
5. **Chat 云端历史已有**；与默认不记录正文的选定政策如何共存仍未定，不能误报仅本地或默认不保存。
6. **latest aliases、Activity、cache和webhook投递已有代码**；旧PLAN待办不等于当前状态。
7. **图片/音频/视频/rerank的schema和路由存在但核心返回501；Files只用Map；Analytics固定空集；Benchmarks/分类含推算数据**。这些都不能计为功能完成。
8. **OpenRouter 本身仍在变化**：旧web-search插件/`:online`与新server tools要区分；Coinbase退役不列新增开发；Ori候补功能单列。
9. **多数非auto-router插件和server tools已明确返回不支持错误**；部分高级控制字段才是校验后剥离。metadata opt-in及非流式输出、nitro/floor快捷选路也已有实现，剩余是最新协议与跨surface覆盖。

## 6. 验收证据模板

每项关闭时至少填写：

```text
功能ID / 参考URL与版本日期 / 项目commit / 环境
用户前提：身份、Workspace、Key scope、Provider、付费来源
输入与操作：脱敏请求或浏览器步骤
期望：响应、事件、数据持久化、费用、权限、失败行为
实际：可复现输出、generation/request ID、账本/usage关联
证据级别：源码 / fixture / 控制上游集成 / 真实Provider / hosted用户验收
剩余差异及支持限制 / 验收人 / 验收日期
```

可复用测试入口见 [package.json]、[首次成功smoke]、[动态目录smoke]、[非流式结算smoke]、[流式状态smoke]、[Workspace预算smoke]。这些只是现有验证工具，本轮没有执行；补功能后按最小有效范围运行，里程碑才跑完整release gate。

本轮产出为需求和证据清单，不表示已修复、提交、发布或完成grilling全部决策。DEC01–DEC06须在依赖它们的实施前收敛。

## 7. 本地证据索引

下列链接基于本清单的Git基线，正文行号为该版本定位；后续代码变化应同步修订。

[auth]: ../../../src/lib/auth.ts
[register]: ../../../src/routes/register.tsx
[auth-ui]: ../../../src/components/auth/auth-page.tsx
[onboarding]: ../../../src/routes/onboarding.tsx
[onboarding-server]: ../../../src/lib/onboarding.server.ts
[settings]: ../../../src/routes/settings.tsx
[models-page]: ../../../src/routes/models.tsx
[model-detail]: ../../../src/routes/models/$provider/$model.tsx
[callable-route]: ../../../src/routes/api/models/callable.ts
[runtime-catalog]: ../../../src/lib/ai/runtime-model-catalog.server.ts
[chat-page]: ../../../src/routes/chat.tsx
[playground]: ../../../src/routes/playground.tsx
[providers-page]: ../../../src/routes/providers.tsx
[provider-detail]: ../../../src/routes/providers_.$provider.tsx
[latest-alias]: ../../../src/lib/ai/model-latest-alias.ts
[compare]: ../../../src/routes/compare.tsx
[chat-api]: ../../../src/lib/ai/chat-completions-api.server.ts
[credits-server]: ../../../src/lib/credits.server.ts
[anthropic-adapter]: ../../../src/lib/ai/providers/anthropic.server.ts
[tool-tests]: ../../../src/lib/provider-adapters/tool-calling-passthrough.test.ts
[chat-adapter]: ../../../src/lib/provider-adapters/chat-completions.server.ts
[structured]: ../../../src/lib/gateway-core/structured-output-conformance.ts
[responses]: ../../../src/lib/ai/responses-api.server.ts
[embeddings]: ../../../src/lib/ai/embeddings-api.server.ts
[messages]: ../../../src/lib/ai/messages-api.server.ts
[text-completions]: ../../../src/lib/ai/text-completions.server.ts
[usage-server]: ../../../src/lib/usage.server.ts
[routing]: ../../../src/lib/routing-policy/provider-routing.ts
[routing-shortcuts]: ../../../src/lib/ai/model-routing-shortcuts.ts
[channel-policy]: ../../../src/lib/ai/provider-channel-policy.ts
[provider-health]: ../../../src/lib/provider-health.ts
[byok-attempts]: ../../../src/lib/ai/provider-byok-attempts.server.ts
[plugins]: ../../../src/lib/gateway-core/plugins.ts
[fusion]: ../../../src/routes/fusion.tsx
[response-cache]: ../../../src/lib/response-cache.server.ts
[chat-validation]: ../../../src/lib/ai/chat-request-validation.ts
[openapi]: ../../../src/lib/openapi-contract.server.ts
[image-api]: ../../../src/lib/ai/image-api.server.ts
[audio-api]: ../../../src/lib/ai/audio-api.server.ts
[video-api]: ../../../src/lib/ai/video-api.server.ts
[rerank-api]: ../../../src/lib/ai/rerank-api.server.ts
[files-api]: ../../../src/lib/files-api.server.ts
[chat-composer]: ../../../src/components/chat/Composer.tsx
[chat-rooms-hook]: ../../../src/lib/chat/use-chat-rooms.ts
[chat-rooms]: ../../../src/lib/chat-rooms.server.ts
[schema]: ../../../src/db/schema.ts
[billing-server]: ../../../src/lib/billing.server.ts
[compat-api]: ../../../src/lib/openrouter-compat-api.server.ts
[byok-server]: ../../../src/lib/byok.server.ts
[models]: ../../../src/lib/ai/models.ts
[keys-server]: ../../../src/lib/api-keys.server.ts
[key-management]: ../../../src/lib/api-key-management-api.server.ts
[key-introspection]: ../../../src/lib/key-introspection-api.server.ts
[auth-key-route]: ../../../src/routes/api/v1/auth/keys.ts
[auth-code-route]: ../../../src/routes/api/v1/auth/keys/code.ts
[workspaces-server]: ../../../src/lib/workspaces.server.ts
[presets-server]: ../../../src/lib/presets.server.ts
[activity]: ../../../src/routes/activity.tsx
[analytics-api]: ../../../src/lib/analytics-api.server.ts
[rankings]: ../../../src/routes/rankings.tsx
[classifications]: ../../../src/lib/classifications-api.server.ts
[apps-server]: ../../../src/lib/apps.server.ts
[apps-page]: ../../../src/routes/apps.tsx
[benchmarks-api]: ../../../src/lib/benchmarks-api.server.ts
[benchmarks-route]: ../../../src/routes/benchmarks.ts
[observability]: ../../../src/lib/observability-delivery.server.ts
[status-page]: ../../../src/routes/status.tsx
[incidents]: ../../../src/lib/provider-incidents.server.ts
[data-policy-routing]: ../../../src/lib/ai/data-policy-routing.ts
[generation-content]: ../../../src/lib/generation-content.server.ts
[guardrails]: ../../../src/lib/guardrails.server.ts
[enterprise]: ../../../src/routes/enterprise.tsx
[docs-page]: ../../../src/routes/docs.tsx
[sdk-page]: ../../../src/routes/sdk.tsx
[public-discovery]: ../../../src/lib/public-discovery.server.ts
[handoff]: ../../agents/current-state.md
[worker]: ../../../src/cloudflare-worker.ts
[wrangler]: ../../../wrangler.jsonc
[compare-openapi]: ../../../scripts/compare-openrouter-openapi.ts
[package.json]: ../../../package.json
[首次成功smoke]: ../../../scripts/smoke/personal-first-success-controlled-provider.ts
[动态目录smoke]: ../../../scripts/smoke/openrouter-runtime-catalog.ts
[非流式结算smoke]: ../../../scripts/smoke/non-streaming-usage-settlement.ts
[流式状态smoke]: ../../../scripts/smoke/stream-accounting-state.ts
[Workspace预算smoke]: ../../../scripts/smoke/workspace-budget-enforcement.ts
