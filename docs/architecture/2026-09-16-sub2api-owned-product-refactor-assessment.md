# sub2api 自有品牌产品：重构决策调研

> 后续：用户质疑后，主 agent 与独立挑战者已于 2026-09-16 至 17 完成新一组十轮往返。[修改与优化方案](2026-09-16-sub2api-refactor-reassessment-proposal.md) 撤回“先定长期 fork/Better Auth 桥接”和不适用的客户迁移前提，改为原生整合优先、必要缺口再补丁。本文件保留原调研历史；新稿亦待用户审核，不是已批准实施的架构决定。

日期：2026-09-16。状态：**架构建议，待选择实施路线**。用户已确认用途为自己的品牌、对外提供服务。本轮为三名架构研究 agent 与主 agent 的源码调研，未启动重写或修改业务代码。

## 建议

建议进行有范围的重构：**保留 React/TanStack Start 产品，维护受控的 sub2api Go fork，先统一身份与客户账务，再逐步定制运营界面。**

当前收益最大的工作是让一个用户、一次充值和一次调用在前后台对应起来。统一所有代码的语言暂未证明能减少这些工作。Go 调度、账号池、凭据刷新、协议转换和连接管理具有独立复用价值；把它们转为 TypeScript 是行为重写，需要重新验证。

这也不是建议原样接受 core 的全部财务行为。固定版本在缺价、余额不足和异步记账方面有需要对照本项目规则加固的路径，见下文。若这些加固最终超过保留 core 的收益，应重新评估继续完善现有 TS Gateway 的方案。

建议保留 Better Auth 作为用户的登录入口和凭据管理者，core 维护关联的计费主体。这是相对旧文档“core 统一用户身份”的**新建议**，尚未成为批准的架构决定；core 作为唯一登录权威仍是可选方案。

## 调研依据与边界

- sub2api 固定 commit：`881f3202694c6bc932446931a30c27d9675178b9`。本轮核实本地 `.source` HEAD 与 lock 一致，工作树干净。[source.lock](../../integrations/sub2api/source.lock.json)
- 当前产品为 TanStack Start、React 19、TypeScript、Drizzle、Better Auth、PostgreSQL；Go 核心使用 Gin、Ent、Redis，Vue 管理界面已运行。[项目规则](../../AGENTS.md)、[core go.mod](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/go.mod#L1)、[core frontend](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/frontend/package.json#L1)
- 本轮以实际源码为主；之前的 28 项接入测试、构建与本地绑定属于历史切片证据，不能替代本次方案的完整链路、资金故障或容量验收。[已交付切片](2026-09-16-sub2api-auth-bff-slice.md)
- 当前文档中的旧“实施暂停”状态已被用户后续开发授权超过，但重构路线尚未选定。此报告不修改既有需求与收费规则。

## 三条路线

| 路线 | 实际要做的事 | 收益 | 代价与结论 |
| --- | --- | --- | --- |
| A：受控 fork，保留 Go 业务核心 | React 产品调用稳定的 core 用户接口；身份接合、账务加固、少量扩展；Vue 后台先复用 | 保留已有账号池、分组、订单、订阅和运营能力；最快形成可核对闭环 | 仍维护 TS 与 Go；需要持续合并上游。**当前推荐** |
| B：TS 接管全部产品业务，Go 仅做执行 | TS 拥有用户、Key、订单和结算；从 Go 中抽取账号调度与推理执行 | 更多业务逻辑集中于现有技术栈 | 原生准入、余额、组、订阅、usage 与执行深度耦合；需要定义跨进程执行证据和故障恢复协议。作为后续备选 |
| C：全部 TypeScript | 重建 Go 调度、连接池、凭据轮换、并发租约、协议差异和管理能力 | 最终语言统一 | 等价能力需重新验收，长期跟进上游也由自己承担。当前无足够收益依据 |

还有一个范围变化后的选择：若未来明确只支持官方 API Key 型上游，并不需要 sub2api 的账号池/OAuth/专有连接能力，继续完善现有 TS Gateway 可能更合理。这属于产品范围决定，不等于完成 sub2api 全量移植。

## 为什么重构应从这里开始

### 1. 当前绑定只是桥接阶段

绑定表关联本地用户与 core 用户；账户摘要同时要求本地会话、持久绑定和有效 core 会话。现有 Dashboard、Key、Chat 和充值仍有本地实现，不能把“连接成功”解释为全部业务已统一。[绑定状态](../../src/lib/sub2api-user-link.server.ts#L175)、[账户摘要](../../src/lib/sub2api-account-summary.server.ts#L44)、[当前接入](../../src/lib/sub2api.server.ts#L12)

已发现具体恢复缺口：core token 失效会清 Cookie，绑定状态仍为 true；连接弹窗在 linked 状态只显示 Done，没有重新认证入口。下一次实现应修复此状态机，并分别表达“已建立绑定”和“当前会话有效”。这属于当前切片缺口，不能让普通用户长期承担。[会话](../../src/lib/sub2api-user-auth.server.ts#L437)、[弹窗](../../src/components/sub2api-account-linker.tsx#L101)

### 2. Go 执行模块包含长期状态

- 调度不仅选择模型提供商，也处理用户组、上游账号、会话粘连、前序响应、传输能力与排除账号。[account scheduler](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/openai_account_scheduler.go#L70)
- Redis Lua 管理跨实例槽位；WebSocket 租约有续约与丢租处理。替换成进程内计数会改变行为。[并发缓存](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/repository/concurrency_cache.go#L63)、[并发管理](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/concurrency_service.go#L131)
- WebSocket response-to-account 和 response-to-connection 的存放位置不同；部分连接状态只在原进程有效。上游 token 刷新也联动缓存与可调度状态。[WS state](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/openai_ws_state_store.go#L62)、[token refresh](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/token_refresh_service.go#L20)

因此，React 替换 Vue 与 TS 替换 Go 的工作范围不可混为一谈；Better Auth 的用户登录也不能替代上游账号的 OAuth 刷新。

### 3. 账务需要保留一套写入权威，同时加固规则

本项目已有 Reservation、Settlement、Price Snapshot 和 Unknown Cost 行为，不能只保留 UI 后把它们丢弃。[领域定义](../../CONTEXT.md)、[本地预留与结算](../../src/lib/inference-billing/platform-credit-reservation.server.ts#L27)、[未知费用恢复](../../src/lib/inference-billing/reconciliation.server.ts#L239)

固定 core 版本的具体差异：

| 源码事实 | 对外服务的设计要求 |
| --- | --- |
| 缺少价格的测试明确期望 usage 成本为 0；通用计费计算失败也返回 `ActualCost: 0` | 上游调用前缺价要阻止未获授权的收费路径；已派发但费用无法确定时记录 Unknown Cost 并进入对账。不可把未知宣传为免费 |
| 余额扣减在余额不足时有第二次无余额条件的 UPDATE，可形成负余额 | 要明确是否允许欠款；若产品要求硬预算，需通用预留/并发验收，不能仅依赖请求前余额检查 |
| core 已有事务 dedup；部分图片路径已有 reserve/capture/release | 应复用并扩展现有机制；不能笼统声称 core 没有幂等或没有预留 |
| usage 任务池默认 overflow 为 sync；显式配置也支持 drop/sample | 不应误称默认丢账；收费文本路径应禁用丢弃策略，并验证可靠写入与进程崩溃恢复。同步降级本身不证明内存任务可恢复 |
| core 金额规范到 8 位小数，当前 TS 账务使用 6 位整数 micro-USD | 定义金额 DTO、舍入和残差策略。迁移不得随意浮点乘除、逐行截断或相加两边余额 |

证据：[缺价测试](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/openai_gateway_record_usage_test.go#L346)、[计算失败](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/gateway_usage_billing.go#L1106)、[余额与图片预留](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/repository/usage_billing_repo.go#L243)、[金额协议](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/usage_billing.go#L18)。以上是源码行为核查，本轮未运行财务实验。

此外，当前 TS→core Adapter 的 `x-provider-attempts=1` 只证明一次 HTTP 调用，core 内部仍可能换账号重试。应能关联每个 Provider Attempt 的证据，再用于最终成本核对。[现有 Adapter](../../src/lib/sub2api.server.ts#L23)、[core 重试](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/openai_gateway_handler.go#L893)

## 推荐职责归属

| 能力 | 推荐唯一负责人 | 改造方式 |
| --- | --- | --- |
| 公开页面、用户工作台、聊天交互和品牌 | React/TanStack 产品 | 复用现有页面；逐个改接读取与命令 |
| 登录凭据、社交登录、用户认证会话 | Better Auth（新建议） | 登录一次；凭据不复制到 core；选择并验证受信身份接合 |
| 客户计费主体、API Key、余额、订单、订阅、最终客户扣费 | 加固后的 sub2api core | 与产品用户形成不可变映射；切换后同一业务路径只有 core 可写 |
| 上游账号、刷新、调度、限流、协议转发 | sub2api Go | 先保留实现，在稳定 Interface 后运行 |
| 工作区、聊天历史、产品偏好等扩展 | 现有产品数据库 | core group 不等于 workspace；权限依赖单独保留并验收 |
| 运营后台 | 初期原生 Vue；后续选择性 React | 先验证可运营闭环，再按实际使用频率重做页面 |

```mermaid
flowchart LR
  U[用户] --> P[React 产品与 Better Auth 登录]
  P --> B[服务端身份接合与产品接口]
  B --> C[sub2api Go 核心]
  C --> A[上游账号与模型]
  C --> D[core 账务数据库 / Redis]
  O[运营人员] --> V[原生管理台]
  V --> C
  P --> E[产品扩展数据库]
```

这是部署建议，不要求把所有 Module 搬到新仓库。Drizzle 管理产品表，Ent 管理 core 表；禁止两边直接写同一业务表。独立数据库不意味着两套可消费钱包。

## 身份重构先验证原生能力

固定版本已有 OIDC authorization-code 登录，提供 issuer/audience/nonce 的配置化校验，并以 provider type、issuer、subject 关联身份；数据模型有唯一约束。严格校验、PKCE 和 nonce 必须实际启用并验证，不能因源码支持便视为当前已生效。它提供了比按邮箱自动绑定更好的候选 Seam。[OIDC 路由](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/auth.go#L181)、[OIDC 实现](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/auth_oidc_oauth.go#L300)、[身份唯一性](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/ent/schema/auth_identity.go#L93)

首个实验比较：

1. 产品能否作为标准 OIDC IdP，并使已有 core 登录流满足一次登录、BFF Cookie 和多端退出要求。当前 Better Auth 安装不等于已经配置 IdP；需核验插件与协议。
2. 若原生流不适合，新增受限身份交换：服务端签发短时、指定 audience 的断言，以不可变 issuer+subject 原子创建/查找 core principal，执行重放防护、权限白名单和审计。它目前不是现成的 core token-exchange 端点。

不共享用户密码，不共享全局 JWT 签名密钥，不让浏览器提交可任意选择的 core user ID，也不使用广权管理 Key 冒充所有用户。已有邮箱冲突要求用户证明对原账号的控制。退出、停用、凭据变更与跨实例刷新必须明确传播规则；长效 core API Key 不能代替用户认证会话。

用 codebase-design 的术语，身份接合应形成一个深 Module：调用方只需得到当前 product user 对应的有效 core principal，Interface 隐藏首次建档、幂等冲突、令牌轮换和撤销细节。core 属于 remote-but-owned 依赖，在这个 Seam 使用 HTTP Adapter 与契约测试 Adapter。Stripe 是外部依赖，其付款测试单独验证。不要增加只做字段转发、让所有调用者自己处理状态的包装层。

## 现有资产的去留

- React 页面、翻译、模型发现、聊天布局、工作区及产品数据保留。无需先重做后台才接用户闭环。
- 当前 TS 支付、API Key 与账务实现保留到相关切片验收完成；切换后的路径停止旧写入口。原有财务测试保留其行为要求，在新 Interface 上重建对应验收后再退休旧实现测试。
- 社交登录和 SIWE 不因 core 接入静默移除。工作区、BYOK 必须按权限与 Provider Funding Source 独立评估，不能用 core group 一键替代。[工作区](../../src/lib/workspaces.server.ts#L126)、[BYOK](../../src/lib/byok.server.ts#L60)
- Stripe SDK 可以在前端复用；真正的订单创建、Webhook 验签、履约与退款选择一个写入方。现有 subscription 事件更新状态并不证明全部周期套餐权益已实现。[本地支付处理](../../src/lib/billing.server.ts#L842)
- 首期“余额+订阅”继续保留需求；core 原生按组走订阅，并不意味着订阅用完自动扣余额。价格、续期、超额收费和退款规则仍按已确认业务决策执行。[订阅契约](2026-09-16-sub2api-user-contracts.md#补充余额与订阅同时首发的原生语义)

## 可审核的实施顺序

| 阶段 | 交付物 | 通过依据 | 相对工作量 |
| --- | --- | --- | --- |
| 0：重构基线 | 受版本管理的 fork、upstream 基线、补丁清单、职责决定、构建复现记录 | 原始版本可重建；现有数据/未提交改动可追踪 | 小到中 |
| 1：身份实验 | OIDC 或受限交换择一；一个登录入口；可恢复会话 | 用户 A 无法读取用户 B；并发建档只产生一个映射；过期/撤销/多实例刷新通过 | 中 |
| 2：最短调用闭环 | 一个用户、一个组、一个模型、内部凭据、流式聊天和 usage 关联 | 同一 Generation 对应可查 Provider Attempts 与一次最终客户结算；不要求用户手工建内部 Key | 中到高 |
| 3：商业账务 | core 缺价/未知费用/并发预算加固，测试订单、订阅、退款与对账 | 重复/乱序事件不重复履约；未知费用不归零；余额差额可解释；旧写入口退出 | 高，主要不确定性 |
| 4：运营和扩展 | 管理台联动、所需协议/BYOK/团队逐项验收，选择性 React 后台 | 后台停用在下一请求生效，权限与现有功能没有无声降级 | 随范围变化 |

可以先给基线与身份实验设 **2–4 人日的调查与实验窗口**，结束后按证据选择身份方案并估算剩余工作。这是建议的工程投入时间盒，不是日历交付日期或完整商业产品的交付承诺。完整 TS 重写目前不适合给确定日期；决定因素是要保留的上游能力与财务恢复要求。

验收最少覆盖四组：身份越权；SSE 成功/首 token 后断开/客户端取消/换账号；多个 core 实例下的并发槽和凭据刷新；付款与 Settlement 的重复、迟到、故障恢复。以已确认的 10 并发聊天为目标，使用明确模型/输出长度测首 token、错误率与资源，不能用语言推测性能。

切换按环境/测试用户分批固定业务路由。涉及账务时暂停新订单和新调用、排空在途、对账后切换；禁止请求失败自动退回旧钱包。切换后若已有新 core 订单或扣款，回退必须先排空和对账，不是只翻回一个开关。

## fork、部署与上游维护

`.source` 当前是可验证的 upstream 快照：下载脚本拒绝 dirty checkout 与不同 origin。长期 fork 应单独受版本管理并保留 upstream remote，产品通过锁定的 fork commit/image 使用它；本轮未创建远端仓库或执行 fork。[fetch-source](../../integrations/sub2api/fetch-source.py#L22)

补丁按身份、产品契约、账务加固、运营扩展分组，优先新增明确扩展点，避免批量改名和全库格式化。每次上游更新在单独分支跑相同核心契约与数据库升级测试；同时记录 upstream commit、fork commit、schema version 和镜像摘要。能够反馈上游的通用修复单独维护，减少长期差异。

Go 当前以 Linux 二进制和独立 PostgreSQL/Redis 部署，Dockerfile 还包含系统工具。保留 React 在 Workers 或 Node，不要求 Go 同样运行于 Workers。[Dockerfile](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/Dockerfile#L97)、[现有部署](../../integrations/sub2api/compose.yaml)

Workers 支持流式 HTTP，客户端保持连接时没有固定墙钟截止；但断开后的 `waitUntil` 有 30 秒延长窗口，运行时内存、连接和 Node 兼容性也各有约束。结算恢复不应只依赖某个请求结束后仍然活着的进程。是否把 TS 执行逻辑部署到 Workers，需要独立验证；构建成功不能证明 Go 行为已等价迁移。[Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/)、[Node compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)，本轮读取于 2026-09-16。

## 自有品牌与许可证

固定源码 `LICENSE` 是 LGPL v3，README 同时标明 v3-or-later。可以研究 fork 和独立品牌，但不能因换名、跨语言翻译或分开部署，就断言原代码的许可义务消失。[LICENSE](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/LICENSE)、[README license](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/README.md#L893)

需特别核对该版本 README 的 “No Commercial Authorization” 表述与 LGPL 授权，以及运营告知文档：不能把它简单解释为 MIT 式无条件许可，也不能仅凭 README 这一句就认定 LGPL 禁止商业使用。产品品牌可独立设计；保留适用版权、许可和修改通知，不暗示获得 upstream 运营背书。[README notice](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/README.md#L21)、[运营告知](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/docs/legal/admin-compliance.en.md#L9)

LGPL 引入的 GPL v3 区分仅网络交互与分发副本；向用户交付修改版镜像/程序、浏览器端原生代码等场景应单独确认义务。对外服务所用上游 API/账号的商业授权还需独立确认。这是源码许可尽调结论，并非法律意见；此项不阻止当前架构调研。[GNU GPL v3 §0、§2](https://www.gnu.org/licenses/gpl-3.0.html)

## 何时重开完整重写决定

当出现可测量证据再选择 B/C：所需账号池能力已大幅缩减；现有 fork 连续多个关键需求都遭遇深层耦合；升级冲突与维护成本持续高于替换成本；或者候选 TS 实现已通过同条件协议、故障与账务等价实验。届时以维护时间、交付周期、成本和稳定性比较，不能仅按代码行数或语言偏好决定。

当前建议进入“受控 fork 的身份与计费契约实验”。调研结果可用于选择路线；正式重构的第一份交付应是上述具体实验和可审核差异。

补充源码依据与分层估算见 [Go 核心研究笔记](2026-09-16-sub2api-core-refactor-research.md)，包含 usage 默认同步降级及显式丢弃策略的具体位置。
