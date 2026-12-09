# OpenRouter 与 sub2api 组合：第三组架构评审

> 范围已被用户纠正：OpenRouter 仅作普通用户体验参考，不是本站上游依赖。本文件保留历史讨论，平台 OR 采购及 BYOK A/B 路线不再作为当前主方案。请以 [第四组普通用户产品方案](2026-09-16-consumer-product-review.md) 为准。

日期：2026-09-16。状态：第三组十轮真实往返已完成，方案待用户审核。本次针对用户截图中的链路重新讨论，不复用前两组计数；只修改方案文档，不实施业务、配置、数据库、推理或部署操作。[十轮讨论记录](2026-09-16-openrouter-sub2api-ten-round-discussion.md)。

## 需要撤回的假设

两个产品可以共同使用，但目前不能把“React → sub2api → 所有直连与 OpenRouter”当作已验证架构。前一版遗漏了以下事实：

1. **本站现有 OpenRouter 是用户 BYOK 模式。** 用户提供自己的 OpenRouter Key，外部账户付费，本地 `external_byok` 不扣本站钱包。改成平台采购后向客户收费，是新增商业模式，不能通过换适配器悄悄实现。
2. **sub2api 可配置兼容上游，不等于已完整支持 OpenRouter。** 固定版本有原生 Chat Completions 转发路径，也有协议转换路径；模型改写、流式用量、扩展参数与费用信息仍需验证。
3. **统一后台不要求所有执行必须经过一个模块。** 用户自带凭据若不能被 core 正确隔离和免本站扣款，可以保留有限的独立执行出口；不能因此保留第二套用户钱包。
4. **同一个 Key 访问全部渠道尚未证实。** 独立 BYOK 出口如何可信校验 core Key，需要实际接口契约，不能靠复制 Key 表或请求 `/models` 成功来冒充认证。

“可以一起用”是方向判断；“完美融合、接上几百模型、后台全部能管”目前均没有运行证据。

## 推荐决策：统一业务，按凭据归属分开执行

推荐保留 React 产品层，以 sub2api 作为平台托管业务的用户、Key、客户账务、推理和原生运营核心。OpenRouter 分成两种明确模式：保留现有用户自带 Key 的语义；平台采购渠道作为单独待审核、待验证能力。

```text
React 官网 / Chat / 用户工作台
                │
        统一身份与请求准入
                │
      ┌─────────┴────────────────┐
      │ 平台托管模式             │ 我的 OpenRouter Key
      ↓                          ↓
sub2api 用户Key / 额度 / 账务    受控 BYOK Adapter（候选例外）
      ↓                          ↓
已验证直连账号池              用户自己的 OpenRouter 账户
      或                        外部计费，不扣本站钱包
平台 OpenRouter 渠道（候选）

运营：原生 Vue 管理 core 业务；小型扩展页管理 BYOK 元数据和执行记录
```

图表示待审核职责，不代表已实现。BYOK adapter 可继续利用现有 TS 实现，但必须移除对旧 Better Auth 身份和旧钱包路径的依赖；产品扩展以验证后的 core 主体、对象所有权及团队权限授权。浏览器传来的 user_id 不能作为可信主体。

三种拓扑的选择：

| 方案 | 好处 | 真实代价 | 评审结论 |
|---|---|---|---|
| A：所有模式都进入 core | 管理和执行集中 | 必须证明用户凭据 owner 隔离、external_byok 不扣本站钱包、OpenRouter 协议与计量完整；大改调度/账务可能形成长期 fork | 原生或极小改动可满足才选，不强求 |
| B：core 托管业务 + 受控用户 BYOK 出口 | 复用本地已存在 BYOK，避免把私有 Key 塞进共享账号池 | 需要统一身份、外部 Key 校验、执行记录和少量扩展管理 | 当前优先验证候选；不等于已经可上线 |
| C：原本 TS 客户业务不变，core 仅作供应商 | 原有行为变动小 | Vue 管不了同一套客户余额、订单与 Key，本地仍负责运营核心 | 技术上并非错误，但不满足此次复用原生后台的目标 |

决定 A 或 B 的依据是测试和实际改造量。不能为了架构图只有一条箭头，先把 core 身份、账务、调度重写一遍。A 的 owner 隔离与免本站扣款机制需要验证；B 若需要 core 的认证查询扩展，也不是零修改 core。

BYOK 扩展运营页默认只管理凭据元数据、撤销状态与执行记录，不向管理员明文展示用户 OpenRouter Key。保留既有加密存储要求，主体归属管理与解密执行权限分开。

## 三类凭据和两套成本含义

| 凭据 | 谁向上游付款 | 本站如何处理 |
|---|---|---|
| 本站平台 OpenRouter Key | 平台的 OpenRouter 账户 | 新增托管供应渠道；客户按经批准本站价目由 core 计费 |
| 本站用户的 OpenRouter Key | 该用户的 OpenRouter 账户 | 保持 external_byok；本站客户扣款不适用，不能写成供应成本为零 |
| 用户在 OpenRouter 内配置的厂商 BYOK | 由其 OpenRouter/厂商配置与条款决定 | 本站仅持该用户 OpenRouter Key，不宣称掌控厂商 Key 或知道其完整实付费用 |

不得在用户 Key 失效、额度不足、429/402 或超时时自动换平台 Key；平台同样不得借用用户私有 Key。模式切换是明确用户选择和产品规则，不是故障恢复动作。

core 客户扣款与上游供应成本分别记录：客户价目与扣款归 core；供应执行明细以本站 execution ID / OpenRouter generation ID 关联，存在 core usage ID 时再关联。B 的外部执行可能没有 core usage ID，应标为空或不适用，不能伪造 core 账务记录。目录价格乘 token 只是估算，不等于供应商确认实付。缺失费用保留 unknown，含 cache、reasoning、媒体或付费工具时须核对单位与包含关系，避免重复累加。新增成本明细不是第二客户钱包，不产生可消费余额。

首个平台 OpenRouter 试点建议只选少量可明确计价的文本 Chat 模型，限制最大输出，不含未经核验的付费插件；若费用和限制不能可靠表达，不开放该平台渠道。现有用户 BYOK 行为不因这个试点被删除。

## Adapter 要保留什么，而不是盲目透传

现有 `toProviderChatCompletionBody` 会剥离 `provider`、`models`、`reasoning`、`plugins` 等字段，因此“复用现有 adapter”不等于完整使用 OpenRouter 能力。应形成专用、可测试的 OpenRouter 请求契约：

- 本站渠道选择与 OpenRouter 内部 `provider` 筛选是两个概念，不共用未解析对象。
- 本站硬性授权、隐私与价格约束优先，用户只能在允许范围选择/收紧。OR 对应字段须核对官方文档后映射。
- `model/messages/tools/response_format/reasoning` 各有保留或转换规则；未支持的 fallback、插件、付费工具明确拒绝，不静默删除后返回成功。
- 固定批准的 OpenRouter 端点和请求头白名单，用户凭据不能夹带任意 baseURL；不转发 Cookie、Host 或任意 Authorization。
- 保留本站 request ID 与 OR generation ID，分开记录；归因请求头只是应用归因，不是权限或实际供应商证据。
- 验证 SSE 首帧、工具参数分片、推理字段、末尾 usage、流中 error、非流错误；客户端看到的字段和后台落库分别验证。

core 原生 raw Chat 路径是首个技术候选，必须实际固定配置并捕获出站请求。不能仅凭代码注释说“原样透传”，也不能反过来说所有请求必然转换成 Responses。

## 模型与 SDK 的实际承诺

模型记录至少区分：产品模型 ID、上游原始 slug、执行渠道、凭据所有者、协议/工具能力、计费模式、报价来源。一个模型可以有多个部署渠道，不能用 slug 唯一决定费用。

前台区分公共目录、当前账户资格、该路径已验证能力。目录几百个模型不代表几百个独立厂商，也不代表本平台已经直连或认证了全部模型。所有直连能力必须按“厂商 × 凭据类型 × 模型 × 协议 × 功能”建立矩阵。

候选首发体验：Chat 明确选择“平台额度”或“我的 OpenRouter Key”；平台 SDK Key 先承诺已验证的 core 渠道。独立 BYOK 出口若要接同一 SDK Key，必须存在可验证 owner、撤销与权限的 core 认证契约。当前未确认 introspection 接口，不能新造第二套 Key 来假装统一。若这影响现有 SDK BYOK 能力，必须先交用户审核，不能擅自后置。

## 路由与重试责任

| 层级 | 建议责任 |
|---|---|
| React/BFF | 按选择的计费主体准入与一次 dispatch，不自动重复推理 |
| core | 仅经验证、允许的池内账号尝试；约束总时限与次数，检查原生默认行为 |
| OpenRouter | 使用其已核验的内部供应商、隐私、费率和 fallback 设置；不能推断内部尝试次数 |
| 客户 SDK | 明确其自动重试配置并加入端到端测试，不能只禁服务端重试 |

首期建议明确指定渠道，不自动 direct→OpenRouter。OR 的 `allow_fallbacks` 只约束 OR，不能替代 core 的重试控制。超时、502、响应头丢失和断流均不能自动视为未执行；只有可信未派发或明确可用的幂等语义才可安全自动重试。

分别记录可观察到的 HTTP 次数、core 账号尝试、OR 内部尝试（未知则标 unknown）。不能将 `x-provider-attempts: 1` 当作全链只有一次。一次逻辑请求可能发生多次供应成本，不能承诺所有故障最多只产生一次费用。人工重试是新 execution，旧 unknown 留待查询或处理。

## 复用范围、实施与验收

可复用 sub2api 的现成业务与运营模块；OpenRouter 公开 SDK/工具仅对满足其契约的接口复用，换 baseURL 不保证所有扩展接口可用。`awesome-openrouter` 是生态项目索引，不是商业网关核心源码。UI 参考信息架构和交互，保留本站品牌及真实经营指标。没有核实的开源资产和许可不能当作可直接搬用的核心。

厂商正式 API Key、订阅 OAuth、upstream 代理等账号模式分别核查权限、额度、刷新、稳定性与允许用途；不能把平台枚举中的所有模式都承诺为对外经营渠道，也不作无根据的一刀切否定。

独立验证环境优先利用现有 Node 前台/BFF、Go core、PostgreSQL 不同数据库/角色与 Redis，不引入 Kubernetes 或新消息系统。Worker 仍是现项目的生产候选；其到受保护 HTTPS core 的 SSE、会话刷新、网络信任要实测，不未经审核改变最终部署路线。管理台独立入口，BYOK 管理只补必要页面，不重写整个 Vue 后台。

实施建议分三步，批准方案前不启动：

1. 固定源码和许可证要求，建立一份出站参数/计量/身份能力矩阵；先用隔离 fixture 捕获实际路径、请求体、返回和落库行为。
2. 在凭据及调用授权具备时，对少量真实模型验证协议、工具、流和费用证据，特别包含非 OpenAI 厂商 slug；不能只用 `/models` 200 作为通关。
3. 根据私有凭据隔离、外部 Key 认证和计费测试选择 A/B，再给具体改动清单、首发范围与排期。已有 SDK BYOK 功能若受影响先提请审核。

验证阶段拟 **1–2 个工作日作为投入与报告检查点**，不是全部功能完成承诺。到期报告证据、未通过项和阻塞；若 A/B 都需要大改 core 身份/调度/账务，不强行推进，交回方案取舍。

三道独立决策门（目前全部未执行）：

| 决策门 | 通过证据 | 未通过怎么处理 |
|---|---|---|
| 1：平台 OpenRouter 渠道 | rawCC 精确出站端点/slug/参数/头；非流、流中错误、usage/ID；供应成本可核对，正常请求客户扣款正确 | 平台 OR 仍是未支持候选；不因此否定已有用户 BYOK |
| 2：A 的用户 BYOK 进入 core | 私有凭据不能被其他用户或平台池选用；失效不换平台 Key；本站余额/订阅不扣；外部用量可归属审计；另须通过 OR slug/工具/流/usage 等协议保真用例，不以平台转售经营条件为前提 | 转而验证 B 的独立执行出口，不擅自关闭 BYOK |
| 3：B 的统一 SDK Key | 可信 core Key 校验支持 owner、有效性/撤销、用户禁用、模型/group 访问及适用速率政策；原 SDK BYOK 语义保持，无第二 Key 系统 | 如需 core 认证扩展，明确代码量和维护成本；仅浏览器 BYOK 是待审核临时范围，不能自动替代既有 SDK |

门 1 不证明门 2/3，门 2/3 通过也不代表平台 OR 经营已可用；A/B 均须通过各自实际执行路径的协议测试。external_byok 免本站扣款不等于无限调用或绕过 Key 安全政策。Key 花费限制是否适用于 external_byok 必须明确契约，不能通过扣本站余额替代限额检查。最少反例包括跨用户凭据读取/调度、core 不可用时敏感访问拒绝、core Key 撤销后的外部出口、OR 余额不足与本站余额不足错误区分、未知流状态不自动补发、参考价与已报告成本混淆。

用户和运营用量视图标记执行来源、凭据模式、本站扣款适用性及源 usage ID；B 的外部 usage 不能伪装成 core 已扣款。视图统一不等于所有数据都天然存在于原生 Vue，需小型扩展查询/管理入口。

提交审核的建议是：同意先验证 A/B，不批准“所有请求必须经过 core”的硬约束；保留现有用户 BYOK 语义；平台 OpenRouter 采购作为独立候选。现阶段不批准功能删除、不改实际收费主体，也不执行任何上线或客户迁移。

本方案补充并修正 [前台与后台整合方案](2026-09-16-product-admin-integration-review.md) 的 OpenRouter 执行路线，不替代其中统一身份、支付、撤销、权限与恢复等验收要求。

## 源码与证据状态

本地依据：`src/lib/sub2api-config.ts`；`provider-adapters/chat-completions.server.ts`、`openrouter-byok-only.test.ts`；`ai/providers/openrouter-byok-only.test.ts`；既有身份/Chat/账务源码。当前状态记载了旧 BYOK 的局部运行证据，不证明新 core 路径通过。

core 对照固定 commit `881f3202694c6bc932446931a30c27d9675178b9`，源码位于 `/tmp/agw-sub2api-source-20260916`：`backend/internal/domain/constants.go`、`server/routes/gateway.go`、`service/account.go`、`openai_gateway_chat_completions_raw.go`、`openai_gateway_response_handling.go`、`openai_gateway_service.go`、`handler/openai_gateway_handler.go`。其中已看到 rawCC、用量 token 解析与账号重试代码；没有因此认定 OR 全能力可用或供应费用完整落库。

本轮尝试获取 OpenRouter 官方文档的 provider selection、API overview、BYOK 页面，返回 403/SSL 连接错误，未将这些页面列为已核验的新证据。涉及 OR 最新参数、费用与服务承诺的内容仍须正式接入前核对官方资料。本轮没有真实模型调用、支付测试、上线或整合成功证据。
