# OpenRouter 官方功能证据基线（2026-09-09）

本文为功能对照清单提供第一方证据，不评判本项目的完成状态。最终目标是对标 OpenRouter 可公开观察的功能；这不等于复刻其未公开商业后台、供应商协议、真实运行规模或品牌。所有获取日期均为 **2026-09-09**。官网未来变化须更新此基线，不能据此承诺永久追平。

## 证据级别与边界

- **D — 文档正文**：本轮 GET 官方 Markdown 正文成功（HTTP 200），读取与功能分类相关的正文/表格节选；未对每一页逐字段穷尽核验，更没有执行收费推理。
- **S — API 规格**：官方 OpenAPI 成功取得并提取路径与方法；规格出现不保证端点仍在服务，需看弃用说明。
- **P — 公开 API**：本轮匿名 GET 实测状态与响应结构，只证明发现接口，无凭据推理未验证。
- **B — 浏览器观察**：主 agent 在本轮查看公开页面并报告的文字/交互。没有登录后台；不把营销文案当运行测试。
- **I — 仅索引**：官方 `llms.txt` 出现标题与描述，尚未检查独立正文。保留为完整范围候选，验收前补证。

不使用本地用户凭据，没有执行推理或写入请求、开通服务、发送消息或支付。以下所有“支持”均指官方文档所述能力，除 P/B 明示内容外不代表本轮已实测业务闭环。API 规模为即时响应快照，不宜作为本项目硬编码承诺。

## 目录、网站与原始 API

| ID | 级别 | 官方来源 | 本轮事实与限制 |
| --- | --- | --- | --- |
| R01 | I | [完整文档索引](https://openrouter.ai/docs/llms.txt) | 已获取；包含 API、路由、多模态、企业、SDK、MCP、Ori、Cookbook 与 OpenAPI 链接。索引中有标题并不自动升级为正文证据。 |
| R02 | S | [OpenAPI YAML](https://openrouter.ai/docs/openapi/openapi.yaml) | HTTP 200，约 145 万字符；提取了全部顶层 paths/methods。包含 Chat、Responses、Messages、Embeddings、Rerank、Image、Audio、Video、Files、Containers、Analytics、Keys、BYOK、Guardrails、Workspace、SCIM 等。Batch beta 未出现在此路径表，不能只用 OpenAPI 定义总范围。 |
| R03 | P | [Models API](https://openrouter.ai/api/v1/models) | HTTP 200；本次 data 431 项；顶层 `data/total_count/links`。模型含 capabilities、价格、支持参数、voices、knowledge cutoff、expiration date、reasoning 等字段。只证明目录，未调用这些模型。 |
| R04 | P | [Providers API](https://openrouter.ai/api/v1/providers) | HTTP 200；本次 105 项，含 slug、隐私/条款/状态页链接、总部和数据中心。 |
| R05 | P | [Image Models API](https://openrouter.ai/api/v1/images/models) | HTTP 200；本次 52 项，含 supported_parameters、supports_streaming、endpoints。 |
| R06 | P | [Video Models API](https://openrouter.ai/api/v1/videos/models) | HTTP 200；本次 28 项，含 duration/resolution/aspect/size、frame images、audio、seed、pricing_skus、passthrough。 |
| R07 | P | [Benchmarks API](https://openrouter.ai/api/v1/benchmarks) | 匿名 GET 返回 **401**；不能把公开网页可见解释为此 API 无需认证。 |
| R08 | B | [主页](https://openrouter.ai/) | 主 agent 本轮浏览器观察顶栏 Models、Benchmarks、Chat、Rankings、Apps、Ori、Enterprise、Docs，底部 Discover、Collections 等。后台注册/登录/支付的交互没有实测。 |
| R09 | B | [Benchmarks](https://openrouter.ai/benchmarks) | 主 agent 观察 quality/value/speed 与任务评测、API 链接；从 All 切换 Reasoning 后 Agents/Search 分类消失，筛选交互已观察。未证明评测数据生成后台可复制。 |
| R10 | B | [Ori](https://openrouter.ai/ori) | 主 agent 观察 Harness、Code、Eval CLI 标为 live；**Intern 为 Waitlist/private testing，Desktop 为 Waitlist/on the way**。后两者不能列成参考站已经 GA 而本站欠缺的已发布功能。 |
| R62 | B | [Collections](https://openrouter.ai/collections) | 主 agent 本轮观察 image/free/discounted/tool-calling/distillable/programming/roleplay/vision/OpenClaw/embeddings/video/audio/TTS/STT/rerank 集合入口。只证明公开集合分类。 |
| R63 | B | [Discover](https://openrouter.ai/discover) | 主 agent 本轮观察基于 usage/benchmark/performance 的推荐、Auto/Free/Pareto/Fusion routers、latest aliases、多模态入口。网页显示584模型，与R03 API本次431项口径不同，不合并、不互推eligibility、不据此设本站模型数量指标。 |

R02 的 paths 是 OpenAPI 相对路径，例如 `/chat/completions`；公开调用 base 为 `https://openrouter.ai/api/v1`，完整地址是 `/api/v1/chat/completions`。Batch 使用另一条 `/api/beta/batches` 路径。本项目的 `/v1`、`/api/v1`、root aliases 是否等价需由本地路由审计核实，不能直接比较去掉 base 后的文本就认定兼容。

## 推理协议、多模态与执行资源

| ID | 级别 | 官方来源 | 功能事实与验收边界 |
| --- | --- | --- | --- |
| R11 | D | [Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection.md) | 默认面向可用性负载均衡；支持 order、allow_fallbacks、require_parameters、data_collection、zdr、only/ignore、quantizations、sort、性能阈值、max_price 和 distillation 限制。不能只实现“最低价排序”就称路由兼容。 |
| R12 | D | [Batch Quickstart](https://openrouter.ai/docs/batch-quickstart.md) | `/api/beta/batches` 异步批处理；inline JSON requests、24h window、workspace 范围列表/状态/结果。Chat、Responses、Messages；Embeddings 正在支持的 provider 上推出。**text-only**，非通用多模态批处理，也不是 OpenAI JSONL 上传流程。 |
| R13 | D | [Responses](https://openrouter.ai/docs/api_reference/responses/overview.md) | 官方描述为 OpenAI-compatible **stateless** API，含 reasoning、tool calling、web search；不能假设有服务端会话/previous_response 持久状态。 |
| R14 | D | [Image Generation](https://openrouter.ai/docs/guides/overview/multimodal/image-generation.md) | 独立 `POST /api/v1/images`、模型和 endpoint 能力发现、参考图片、输出格式/尺寸/n、多 provider 路由；部分模型原生 SSE preview/completed/error。成功完整计费、失败或取消不计费，不能照搬文本流式取消规则。 |
| R15 | D | [Video Generation](https://openrouter.ai/docs/guides/overview/multimodal/video-generation.md) | **异步** `POST /api/v1/videos` → job ID/polling URL → `GET /videos/{jobId}` → content 下载。含文本/参考图/首尾帧、时长/分辨率/宽高比、音频、seed、provider options。Webhook cookbook 在索引存在，本轮未单独核签名文档。 |
| R54 | D | [Embeddings](https://openrouter.ai/docs/api_reference/embeddings.md) | 统一多 provider embedding API；具体输入形状、维度、encoding 和模型能力以 R02/独立参考为准，本轮不把“有端点”当字段全兼容。 |
| R55 | D | [Text-to-Speech](https://openrouter.ai/docs/guides/overview/multimodal/tts.md) | 独立 `/api/v1/audio/speech`，返回 raw audio byte stream；模型/voices 发现、部分模型 stateless voice cloning，并有 provider 能力约束。 |
| R56 | D | [Speech-to-Text](https://openrouter.ai/docs/guides/overview/multimodal/stt.md) | `/api/v1/audio/transcriptions` 支持 JSON base64 与 OpenAI-style multipart；json/verbose_json、word timestamp 等有边界，text/srt/vtt 被拒绝，不能宣称所有 OpenAI 输出格式兼容。 |
| R57 | D | [Multimodal Overview](https://openrouter.ai/docs/guides/overview/multimodal/overview.md) | 图片理解、PDF 解析、音频输入/输出、视频理解、图像/视频生成、TTS/STT 分属不同能力，应分别验收。 |
| R35 | D | [Files API](https://openrouter.ai/docs/guides/features/files-api.md) | workspace 文件上传/列表/元数据/删除与网页文件管理；文档规定上传限制、文件类型和路径规则。用户上传文件**不能直接下载**，沙箱生成文件另有下载路径，不应默认实现成通用网盘。 |
| R36 | D | [Containers](https://openrouter.ai/docs/guides/features/containers.md) | shell/bash 的 workspace 隔离容器、自动/指定 container ID、文件持久化、attach workspace files、文件列表/内容下载和 promote；同 ID 的 shell 与 bash 是分开的计算环境。 |

R02 还明确列出 `POST /messages`（Anthropic Messages）、`POST /rerank`、`GET /embeddings/models`、`GET /model/{author}/{slug}`、`GET /models/user`、`GET /models/{author}/{slug}/endpoints`。本轮未单独读取 Messages/Rerank 全量正文，当前是规格证据，字段/错误/SSE/SDK 行为仍需兼容性测试。Legacy `/completions` 在 R34 正文出现，即使不在当前 R02 路径列表也不可随意忽略。

## 路由、工具、缓存与配置

| ID | 级别 | 官方来源 | 功能事实与验收边界 |
| --- | --- | --- | --- |
| R58 | D | [Fusion Router](https://openrouter.ai/docs/guides/routing/routers/fusion-router.md) | `openrouter/fusion` 与 server tool 共用 pipeline；panel 并行回答、analyst 比较共识/矛盾/缺口。模型可以不触发 Fusion，`tool_choice: required` 才强制；另有 fusion-flash preset。网页多列聊天不等于该协议。 |
| R59 | D | [Auto Exacto](https://openrouter.ai/docs/guides/routing/auto-exacto.md) | 带 tools 请求默认按真实 throughput、tool-call success、benchmark 信号优化 provider 顺序；依赖真实遥测与基准运行能力。 |
| R60 | D | [Private Models](https://openrouter.ai/docs/guides/routing/private-models.md) | Enterprise 定制/微调/专属 endpoint onboarding；只对获准用户/组织可见，不能进入公共搜索/排名/评测。需要供应商接入与权限闭环，不是公开模型别名。 |
| R61 | D | [Pareto Router](https://openrouter.ai/docs/guides/routing/routers/pareto-router.md) | `openrouter/pareto-code` 根据 min_coding_score 选择编码模型档位，再按可用价格或 nitro 速度选择；名单与评测随时间变动。 |
| R31 | D | [Server Tools](https://openrouter.ai/docs/guides/features/server-tools.md) | 模型可调用 0–N 次、由平台执行的工具：web_search、web_fetch、datetime、image_generation、apply_patch、shell、bash、fusion、advisor、subagent、experimental__search_models、tool_search。有外层/内层 step budget；shell/bash/apply_patch/tool_search 有 API surface 限制。 |
| R32 | D | [Plugins](https://openrouter.ai/docs/guides/features/plugins.md) | 请求/响应处理插件启用后执行一次，可有 workspace 默认值与 prevent overrides；PDF parsing、response healing、context compression 与 server tools 应分别建模。**Web search plugin 与 `:online` 已弃用**，推荐 `openrouter:web_search`。 |
| R17 | D | [Response Caching](https://openrouter.ai/docs/guides/features/response-caching.md) | 网关层完整响应缓存；Chat/Responses/Messages/Embeddings、流式/非流式；API key 隔离；命中有新 generation ID、零计费 usage。只缓存成功响应，支持 header/preset TTL 与禁用优先级。 |
| R33 | D | [Prompt Caching](https://openrouter.ai/docs/guides/best-practices/prompt-caching.md) | provider 侧 prompt cache 与 R17 不同；自动/显式 cache_control，provider sticky routing，手动 provider.order 优先；缓存成本与 usage 须保留真实数据。 |
| R34 | D | [Router Metadata](https://openrouter.ai/docs/guides/features/router-metadata.md) | `X-OpenRouter-Metadata` opt-in，成功响应加 openrouter_metadata；Chat/Messages/Responses/legacy Completions，流式末尾含 metadata。自有 x-gateway trace 不能直接视为协议等价。 |
| R37 | D | [Presets](https://openrouter.ai/docs/guides/features/presets.md) | 命名模型/路由/系统提示/参数/tool 配置，可按 preset model slug 请求；R02 同时有 preset version 与专用 Chat/Messages/Responses URL。 |
| R40 | D | [Service Tiers](https://openrouter.ai/docs/guides/features/service-tiers.md) | flex/priority 等 capacity 是独立 endpoint，按实际服务 tier 返回与计费；nitro/floor 与服务等级有关。 |

以下 R01 标题已确认，但本轮未单独读完整正文，应标 **I**：Model Fallbacks、Auto Router、Body Builder、Free Models Router、Latest Model Resolution；`:free/:extended/:exacto/:thinking/:nitro/:floor`；Client Tools、Structured Outputs、Message Transforms、Reasoning Tokens、Streaming、Errors and Debugging、API Versioning。可列入总清单，不能据标题推定参数或覆盖所有 provider。

## 身份、钱包、BYOK 与团队

| ID | 级别 | 官方来源 | 功能事实与验收边界 |
| --- | --- | --- | --- |
| R16 | D | [BYOK](https://openrouter.ai/docs/guides/overview/auth/byok.md) | 加密 provider keys，多 key prioritized/fallback 顺序、shared capacity fallback 限制、model/API key/member filters；BYOK仍受 ZDR/data policy。BYOK 上游直接收费，但 OpenRouter **可能收平台 BYOK 服务费**，并可选择是否计入 guardrail/workspace 预算。 |
| R43 | D | [Management API Keys](https://openrouter.ai/docs/guides/overview/auth/management-api-keys.md) | 管理 key 用于行政操作，**不能用于推理消费**；API key 创建/轮换/限额/重置/停用和其他管理面。普通 key 的 can_manage 标志未必等价于此权限隔离。 |
| R44 | D | [OAuth PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth.md) | 第三方应用授权交换 user-controlled API key；localhost 任意端口和无 callback 的手工 code 流程。与本站 Google/GitHub 社交登录是不同功能。 |
| R45 | D | [FAQ](https://openrouter.ai/docs/faq.md) | 推理按上游价无 markup；文档模板常量显示 Credits 购入 Stripe fee 5.5%（minimum $0.80）、crypto 5%，BYOK 超 allowance 后5%；有手动/自动充值与未用额度退款说明。费用/免费 allowance 应再核 pricing 页面，不能直接用静态值永久承诺。 |
| R46 | D | [Crypto API](https://openrouter.ai/docs/cookbook/administration/crypto-api.md) | 旧 Coinbase Commerce `POST /api/v1/credits/coinbase` **已移除、返回410 Gone**，网页购买改用 Coinbase Business Checkouts。R02 仍有旧路径，须标弃用而不是要求新建活跃旧接口。 |
| R18 | D | [Workspaces](https://openrouter.ai/docs/guides/features/workspaces.md) | Default workspace；隔离 API keys、BYOK、guardrails、routing、presets、plugins、observability、members、budgets；organization 可有 workspace-owned system keys。 |
| R19 | D | [Workspace Budgets](https://openrouter.ai/docs/guides/features/workspaces/workspace-budgets.md) | daily/weekly/monthly/lifetime 同时限额、周期间严格递减约束、403拒绝与 BYOK inclusion；管理 API 为 `/workspaces/{id}/budgets`。不证明其内部采用最大费用预留。 |
| R20 | D | [Organization Management](https://openrouter.ai/docs/cookbook/administration/organization-management.md) | 个人/组织切换、共享 Credits、admin 购买/账务管理、成员集中管理、符合条件的个人额度转组织流程。 |
| R28 | D | [SSO](https://openrouter.ai/docs/guides/features/sso.md) | Enterprise、admin 自助域名验证、SAML/IdP连接/测试/激活；SCIM去激活组织成员及其组织 keys，不影响其个人账户。 |
| R29 | D | [SCIM Group Mappings](https://openrouter.ai/docs/guides/features/scim-mappings.md) | IdP group → workspace/role，sync、refresh、mapping、audit；多 group 取最高角色。需要 SSO/Enterprise，不是普通 member invitation。 |
| R30 | D | [Workload Identity Federation](https://openrouter.ai/docs/guides/overview/auth/workload-identity-federation.md) | RFC8693 JWT token exchange、issuer/policy/claims、JWKS、最长15分钟短期 inference token；撤销 policy 阻止新 exchange，已发 token 持续到期，禁用目标 API key 可立即阻止推理。 |
| R39 | D | [Notifications](https://openrouter.ai/docs/guides/features/notifications.md) | Low balance、workspace budget、API key spend、model deprecation；email/Slack 与角色/个人接收者。单纯显示提示条不能等价通知投递。 |

R45 的退款正文写明购买后24小时内可申请未用 Credits 退款、平台手续费不退、crypto不退。这里只记录参考站规则，**并未替用户采纳其商业政策**。用户本轮已选“上游成本加比例”是本站商业定价决策，应标“有意差异”；“BYOK不扣模型余额”也不能推出“参考站BYOK永远免费”。用户已选 Stripe 测试模式为邀请阶段策略，不是最终取消正式支付。

## 数据治理、观测、生态与 Agent 产品

| ID | 级别 | 官方来源 | 功能事实与验收边界 |
| --- | --- | --- | --- |
| R21 | D | [Guardrails](https://openrouter.ai/docs/guides/features/guardrails.md) | workspace/member/key 分层限制、budget、model/provider allowlist、ZDR分组、region、prompt injection、PII/secret redact/block/custom regex；allowlist交集、严格规则生效。预算按主体分别核算。 |
| R22 | D | [ZDR](https://openrouter.ai/docs/guides/features/zdr.md) | 全局/模型分组/guardrail/请求限制到ZDR endpoint；是否训练与是否保留是不同政策，且 provider 通用政策不等于 endpoint 协议。 |
| R23 | D | [In-Region Routing](https://openrouter.ai/docs/guides/features/in-region-routing.md) | EU/US 域名、region模型发现、只用已接入对应区域的 endpoint，无候选 fail closed；global deployment 和多模型 router 有限制。地区标签本身不能证明数据驻留。 |
| R24 | D | [Sovereign AI](https://openrouter.ai/docs/guides/features/sovereign-ai.md) | Business/Enterprise EU/US 区域路由；涉及实际区域基础设施与供应商保证，不能靠设置开关完成。 |
| R25 | D | [Input & Output Logging](https://openrouter.ai/docs/guides/features/input-output-logging.md) | 私有日志显式开启，API key include/exclude，组织 admin 权限；官方正文为最少3个月、可能更久，request deletion；区域域名有不记录限制。用户选择“正文最长30天”是本站有意差异。 |
| R26 | D | [Data Collection](https://openrouter.ai/docs/guides/privacy/data-collection.md) | 默认不存prompt/response；私有 logging 和允许 OpenRouter 使用正文是两个独立opt-in；metadata用于reporting/rankings。Chat历史是另一个需单独核实的产品行为。 |
| R27 | D | [Provider Logging](https://openrouter.ai/docs/guides/privacy/provider-logging.md) | 描述训练/保留/隐私条款，但正文仍有“no routing rules based on retention”以及区域仅enterprise表述，与R22/R24更专项文档不一致。**记录官方文档冲突，采用专项文档作功能分类，不将冲突当已验证行为。** |
| R41 | D | [Zero Completion Insurance](https://openrouter.ai/docs/guides/features/zero-completion-insurance.md) | 空输出/错误 finish reason免模型token费用，辅助服务已有执行费用另算；音频/图像有可用输出判定；不是“所有失败都一律零成本”。 |
| R42 | D | [Broadcast](https://openrouter.ai/docs/guides/features/broadcast.md) | 外部trace投递，含usage/cost/timing/model/tools、user/session/自定义trace；支持OTel、webhook、S3等多目的地。集成名称需逐个验证投递能力。 |
| R38 | D | [Custom Classifiers](https://openrouter.ai/docs/guides/features/classifiers.md) | 请求后异步模型分类，taxonomy/presets、日志标签与activity汇总；classifier生成也会消耗Credits。 |
| R53 | D | [App Attribution](https://openrouter.ai/docs/app-attribution.md) | HTTP-Referer应用标识、X-OpenRouter-Title/Categories、公开排名/模型Apps/用量分析；有app路径或title字段不代表榜单证据齐全。 |
| R47 | D | [MCP](https://openrouter.ai/docs/guides/overview/mcp-server.md) | 托管 MCP、授权专用key、模型/价格/credits/rankings/docs查询；send-message/generate-image收费，send-feedback写入。未实际连接/授权。 |
| R48 | D | [Terraform](https://openrouter.ai/docs/guides/overview/terraform.md) | 官方provider管理workspace、keys、BYOK、guardrails、observability、SCIM；import/drift/state。不同于提供一份Terraform部署本站的脚本。 |
| R49 | D | [Client SDKs](https://openrouter.ai/docs/client-sdks/overview.md) | TypeScript/Python/Go根据OpenAPI生成、覆盖推理与管理端点；需验证版本发布、错误类型、SSE等，不只存生成文件。 |
| R50 | D | [Agent SDK](https://openrouter.ai/docs/agent-sdk/overview.md) | `@openrouter/agent`多步loop、tools、stop conditions/cost、conversation state、streaming、dynamic params、MCP；区别于薄REST client。 |
| R51 | D | [Ori Harness](https://openrouter.ai/docs/guides/ori/harness.md) | 现有agent CLI通过Ori获得OpenRouter credentials/models/settings，OAuth登录；具体支持CLI名单及安装行为以文档为准。本轮未安装或运行。 |
| R52 | D | [Ori Eval](https://openrouter.ai/docs/guides/ori/eval.md) | `*.eval.ts`、真实项目prompt、harness/model比较、评分与成本；使用真实付费模型，未运行eval。 |

R01/R02 还提供公开 datasets（app rankings、daily model rankings、session cost）、task classifications、benchmarks、generation detail/content/feedback、analytics meta/query/activity、usage/export/user tracking、API changelog、Provider Integration、SDK DevTools 和各框架/编程agent集成。**R02路径存在的为S，只有R01标题的为I**；其具体授权、分页、数据真实性、聚合口径、许可证和实时性待专项验收。

## 给主对照清单的分类建议

完整公开范围至少拆成：①发现/模型详情/评测/榜单/Apps/Collections；②账户/Key/OAuth；③BYOK/钱包/支付；④核心协议/流式/错误/SDK兼容；⑤多模态/Rerank；⑥异步Batch/Video与Files/Containers；⑦provider/model路由、缓存与preset；⑧server tools/plugins/agent执行；⑨Workspace/Organization/SSO/SCIM/WIF；⑩Guardrails/数据治理/区域基础设施；⑪Activity/日志/analytics/broadcast/classifiers/notifications；⑫SDK/MCP/Terraform/Ori/生态接入。

不要把参考站的**已弃用路径**（R46、R32）与**未GA产品**（R10 Intern/Desktop）计入本站“必须追平的已发布缺口”。不要将仅文档声明升级为真实运行验收，或把页面存在、类型定义、契约字符串通过当作最终功能闭环。
