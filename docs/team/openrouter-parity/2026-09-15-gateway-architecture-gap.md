# AI Gateway 架构与能力缺口：本地证据盘点

日期：2026-09-15。范围：只读当前代码、ROADMAP、current-state 和既有验证记录；本轮没有运行大测试、请求外部模型、操作支付或部署。此文评估 AGW 本身，OpenRouter 官网/GitHub 的外部对照由本轮其他研究补充。不能根据公开 SDK 推定 OpenRouter 私有后端架构，也不以页面数量计算完成百分比。

## 判断与起点

AGW 已有可工作的统一推理路径、账号作用域、Provider Adapter、持久账本和恢复状态机，适合继续按能力闭环推进。最先做的应是“指定账户、指定 Provider、指定资金来源的一次真实调用及核账”，随后覆盖中断恢复与部署运行。再扩展模型数量或继续装饰工具页面，不能代替这些验收。

这里的 Module 是具有 Interface 与内部实现的一组能力。Interface 不仅是参数，还包括鉴权、重试、资金和终态约定；Seam 是可替换行为的位置；Adapter 是在该位置接入真实 Provider 或 PostgreSQL 的具体实现。所谓 deep Module，是调用方只需理解较小的 Interface，就能得到完整行为，而不是把内部状态机复制到每个入口。现有单体部署不妨碍这样设计，不建议立即拆成微服务。

## 请求路径与值得保留的结构

```text
SDK /v1/chat/completions ───────────────────┐
浏览器 /api/chat/completions → session/workspace → first-party key
                                          ↓
共同 Chat handler → key/policy/budget → 请求转换与可调用模型
                                          ↓
模型/Provider 选路 → attempt 预留与价格快照 → Provider Adapter
                                          ↓
JSON/SSE + generation → usage/settlement 或 pending → 对账恢复
                                          ↓
PostgreSQL wallet / ledger / request / attempt / usage
```

| 关键位置（当前工作树行号） | 观察与架构意义 |
| --- | --- |
| `src/routes/v1/chat/completions.ts:14`；`src/routes/api/chat/completions.ts:14` | SDK 与浏览器共用 handler；浏览器先校验显式 workspace，再派生 first-party key，并传递 request signal。保留薄 route。 |
| `src/lib/openai-compatible.ts:90`；`src/lib/ai/chat-completions-api.server.ts:64` | 共同认证及编排入口；后者处理预算、dispatch 前预留、usage、JSON/SSE 结算。真正的复杂性在生命周期，不能只把函数移文件就称重构完成。 |
| `src/lib/ai/chat-completions.server.ts:27`；`src/lib/routing-policy/provider-routing.ts:115` | 模型 fallback 与 Provider 路由已分开；可验证 only/order/价格/能力等约束在所有 attempt 中保持。 |
| `src/lib/provider-adapters/chat-completions.server.ts:98` | Provider 差异集中到真实 Adapter，已有 OpenAI-compatible 与 Anthropic 的受控协议证据；禁止将特定厂商分支扩散到 UI/账本。 |
| `src/lib/inference-billing/platform-credit-reservation.server.ts:27,109,288` | pending stream、预留、结算是具有实质深度的 Module：锁顺序、重复结果、资金预留和审计可以集中验证。 |
| `src/lib/inference-billing/reconciliation.server.ts:130,327,466` | 纯恢复判定与持久 store 分离，已有数据库时间 lease/fencing。恢复的 Interface 应由可核对证据驱动，而不是“失败就退钱”。 |
| `src/db/index.ts:46,54` | Node pool 与请求数据库上下文；流读取/取消期间保持数据库上下文并关闭连接。运行时寿命值得在真实 Worker 验证，构建通过不证明连接容量。 |

短期维护点：共同 Chat handler 同时承载较多策略与终态副作用。先以现有行为测试锁住“授权→attempt→dispatch→终态”，再把跨 Chat/Responses/Embeddings 的重复结算行为收敛到既有 Module；不要增加一层只是转发参数的包装，也不要一次改完所有协议。真实 Adapter 和隔离 PG 是已经存在的 Seam，无需为了想象中的未来存储先建立通用框架。

## 四级证据矩阵

“代码”表示存在实现；“受控”表示真实 handler/数据库或单元测试，但上游可能是 loopback；“外部”要求真实第三方行为；“生产”要求目标部署和运行证据。本轮只引用有日期记录，不把测试数量相加为总覆盖率。最新工作树未部署；下表所有生产列均不能从本地结果推定通过。

| 能力 | 代码存在 | 受控证据 | 真实外部证据 | 生产运行证据与限制 |
| --- | --- | --- | --- | --- |
| 统一文本推理与持久会话 | 共同 Chat handler、adapter、room 存储 | Chat 回归及 handler/PG harness | [免费 Chat](2026-09-15-free-chat.md)：真实 OpenRouter BYOK JSON/SSE 成功、token 和 room 回读；一次 SSE 无可用终态，随后成功 | 最新代码未部署。免费 BYOK 成功不证明平台付费或全部模型成功。 |
| 可发现/有资格/实测模型 | `model-catalog-evidence.ts:18` 区分 discovered/eligible/live_verified；`runtime-model-catalog.server.ts:31,90` 按上下文查目录；`callable-model-catalog.ts:91` 校验 workspace | 目录/ID/作用域回归；[全模型审计](2026-09-15-all-model-pages-audit.md)是 HTTP/SSR 身份审计 | 指定账户当时取得 444 个目录模型，真正调用仅记录内的少量模型 | 冻结公开 607 与后续浏览器合并 609 是不同快照；二者都不是 live_verified 分母。构造 eligible 的代码明确令 live_verified=null。 |
| 基础选路与数据约束 | ProviderRoutingOptions；`usage.server.ts:636,683` 提供近期使用信号及最低样本门槛 | 路由测试及两种 Adapter 工具路径 | 免费模型只验证指定路径，不认证完整故障/恢复组合 | 本地信号不是 OpenRouter 全网指标；`provider-routing.ts:1081` 明示 exacto 是本站近似策略，不能宣称相同算法或质量。 |
| 流式取消、工具调用 | AbortSignal、pending stream、SSE parser；function tools 和 Anthropic parallel 映射 | [中断核账](2026-09-13-stream-cancellation-accounting.md)：5 PG/runtime 场景；[tools](2026-09-15-tool-calling-roundtrip.md)：8 个两轮正常场景、4 个缺 usage/终态场景 | 免费 SSE 与用户回复截图有成功；历史间歇性失败原因未证实；没有商业 Provider 两轮工具认证 | 本地 failure counters 有助排查，不是完整 Provider→gateway→browser 分段 trace；不提供网关自动执行 server tools 的证明。 |
| 正价平台推理账本 | micro-USD、不可变 attempt 价格事实、reserve/release/settle、未知费用 pending | [正价核账](2026-09-15-paid-ledger-acceptance.md)：4 正价请求、16 并发结算重放、4 冲突重放，test credit 不资助 live 推理 | 无该切片的真实商业平台付费 Provider 验收；BYOK 费用不等于本地 wallet debit | 现有 snapshot 不等于完整可运营价格版本注册表；已结算重放不等于两笔新请求争抢不足余额的全套并发验收。 |
| Stripe 充值与恢复 | `billing.server.ts:745,1143,1180`：签名、环境隔离、原子 lease、fenced 终态；只读 audit | [恢复](2026-09-15-stripe-webhook-recovery.md)：11组、51次合成 handler delivery，崩溃/重复/接管；[audit](2026-09-15-stripe-webhook-audit.md)：15 fixtures/4 PG组 | 真实 Checkout 支付成功、真实 delivery/redelivery 尚待完成 | audit 不自动重投；若外部停止投递，receipt 不会因为存在 lease 自动恢复。未知状态不能盲目重放。 |
| 身份与 workspace | Better Auth、SIWE、first-party key；`auth-origin.ts:4` loopback扩展仅 development/http；`workspace-files.server.ts:12` 重验成员与 key | OAuth origin/钱包 session/Files 撤权隔离回归 | [本地登录](2026-09-15-auth-local-origins.md)真实 Google/GitHub 回调；钱包真实签名及 session 刷新有独立记录 | 生产回调、公共 signup/invite/邮件回路仍属发布验收；不同登录身份不自动共享 BYOK 或钱包，不能用自动合并掩盖目录差异。 |
| Files 与多模态 | `file-storage.server.ts:17` metadata+bytes 单行持久化；文件 API/UI；`chat-request-validation.ts:1899` 拒绝非 text 输出 | [Files](2026-09-15-files-persistence.md)：6 组跨进程 PG；Files UI另4组 PG | 无真实模型读取该上传 file_id 的完整证据 | 上传不等于模型附件可用；quota/cleanup、100 MiB缓冲的 Worker容量、生成下载等未闭合；公开 image/audio/video详情不等于推理入口已支持这些输出。 |
| 观测、部署、维护 | usage/generation/Activity、read-only audit、对账CLI；`deployment-health.server.ts:5,26` 要求0085 | 最新 app/scripts typecheck、Node/Cloudflare build 已有通过记录 | 近期本地 OAuth/免费推理不能替代 hosted smoke | readiness 检查数据库与最低迁移，不探测所有 Provider/付款/恢复任务。历史线上版本记录不等于本轮生产验证；五组 discovery source contract仍红。 |

## 优先五个工作包与退出标准

### 1. 指定组合的真实资金链验收（首先做）

这是优先补证与定位缺陷，不是假定整个计费系统缺失。按已有 M1 AC01/AC03/AC04 将真实平台资金源与 BYOK 分开，先列明账号、workspace、Provider/model、最大消费额和预期 ledger。外部调用/付款需另行明确授权，本次分析不执行。

验收：一笔真实正价 JSON 和一笔 SSE，在 generation/request/attempt/usage/price/ledger/wallet 上相互一致；重复客户端重试和并发结算不重复扣费；不足余额不 dispatch；未知 usage 保持未知。另行完成 Stripe **test** Checkout→真实 webhook→一次 test 入账→真实重投不重复入账，伪签名与 test/live 错域被拒绝。两条验收独立记录，不能拿 test 余额消耗 live 推理构造假闭环。价格变更后旧 attempt 的结算不得改价。

### 2. 中断与恢复成为可运营流程

以现有 pending/lease/fencing/audit 为基础补齐运维责任：谁观察积压、如何取得权威费用证据、何时人工审核、如何安全重投。历史 intermittent SSE 仍是未定位问题，不先猜网络、余额或 Provider bug，也不把局部重试当修复。

验收：用共同 generation ID 串联客户端收到字节/终态、上游 request identity、attempt 和核账状态；在无 usage、EOF、用户取消、进程崩溃及恢复竞争下证明终态与资金不矛盾。受控故障测试之外，捕获并分类下一次实际失败；在目标运行时演练 pending 积压识别、人工隔离和受控恢复。运营阈值与观察时段需先约定，CLI 存在不等于后台任务已部署。

### 3. 可调用性与路由证据收敛

将已有目录证据作为共用 Interface，供 Chat、模型页及 Fusion 消费；Fusion 仍只有17本地文本模型，避免各入口各自发明 available。先认证 M1 选定组合，再扩大供给，不做所有模型的昂贵盲测。

验收：公开发现、当前 workspace eligible、成功请求 live_verified 分开呈现；标记来源、观测时间和过期；换身份/workspace立即隔离结果。故障、信号过期、无样本、恢复、only/order/max_price/data policy 的受控路由验收均可解释每次 attempt 的选择；商业 Provider实测仅覆盖已声明组合。不可用不回填假延迟/吞吐，官方算法不公开的地方明确本站策略。

### 4. Files 接到最小真实推理用途

先选择一个确实支持的附件协议与模型，把授权 file_id 解析接到该 Adapter；不要先做大范围多模态页面。现有 FileOwner 与 PG storage 是起点。只有实际容量/流式上传需求确定后再为 R2 增加第二个存储 Adapter。

验收：同一用户/key/original-workspace 上传→引用→模型实际读取成功；跨 scope、撤销、删除、过期引用均在 dispatch 前拒绝且无内容泄漏。写明支持类型/大小，覆盖解析失败与费用路径；在目标 Worker测容量/内存/超时，补配额和清理政策。普通文件引用成功不自动认证 image generation、audio 或 video。

### 5. 发布与验证体系收口

保留单体部署、Provider Adapter、PG事务；把部署证据与本地能力证据分开。维护源码契约时，逐条判断是移动/改名还是缺少真实行为，逐步以公开 Interface/HTTP/DOM可达行为替换脆弱源码字串断言，而非删除失败检查求绿。

验收：五组 discovery 红项逐项有行为证据或缺陷修复，M1必需 gate 不豁免；按明确候选 revision 完成迁移演练、备份恢复、Node/Worker一致性、真实 hosted auth/key/workspace首调核账、取消和数据库连接寿命测试、回滚与值班手册。记录请求分母、失败分类、延迟、积压及观察时间；构建成功或100次成功都不推出生产SLA。生产发布需另外授权。

## 官方公开架构文档带来的对照

本轮并行 OSS 研究已读取 OpenRouterTeam/docs 固定 commit `4480d29ef3e31853a9f45db497f9fd728d5433df`，提供以下可核查文档。此补充是团队的官方文档证据；本 agent 没有执行其系统。仓库对应位置是 Markdown 说明，不能据此宣称已取得可部署核心源码，亦不能推断当前生产配置。

| 官方文档 | 可借鉴原则及 AGW 对应工作 |
| --- | --- |
| [cfw-spend-guard](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/cfw-spend-guard/README.md) | 描述每个计费实体的 Durable Object/SQLite admission ledger，同时考虑 open reservations 与 unsettled actual spend；私有 service binding，DO 不读写数据库。可对照 AGW 已有预留与未决费用语义，重点验证并发准入和释放条件；不是迁移到 DO/SQLite 的依据。 |
| [usage-record](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/usage-record/README.md) | 描述 generation/pending-charge 写入、异步账务流、interactive/batch 分路及 stale charge 处理。可对照 AGW request/attempt/usage/reconciliation 是否有持久证据和积压处置；不因此引入 Spanner、Pub/Sub 或 Dataflow。 |
| [router STREAMING](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/packages/router/STREAMING.md) | 描述 InternalStreamChunk 与 RouterLifecycleEvent 分离、usage Promise 独立于 body、UsageComplete 先于 StreamClosed，以及异常 abort 后的 drain/waitUntil。可用于包2检查“客户端流结束”和“账务事实完成”是否被混淆；应按目标运行时与费用证据验证，不能简单延长全部请求或把缺失 usage 当完成。 |

这些来源支持优先打通准入、执行、终态和账务恢复的建议，而不是证明 AGW 与 OpenRouter 已同构。AGW 可以在现有 PostgreSQL 和单体运行模型内落实同样的可验证不变量。

## 建议执行顺序与本轮限制

先冻结一个窄的 M1 支持矩阵和验收账户，优先工作包1；工作包2的只读观测/故障证据可并行准备。包3先统一语义，再扩模型；包4在文本/财务闭环稳定后推进；包5的测试维护可持续进行，但最终发布门禁必须检查同一个候选产物。每包都以反例、恢复路径和实测证据退出，不用任意百分比或统一乐观时间估计。

主要依据：当前 [handoff](../../agents/current-state.md)、[ROADMAP](../../../ROADMAP.md)、[M1基线](2026-09-09-m1-delivery-baseline.md)及表中专项记录。此文的代码行号基于当前未提交工作树，后续编辑可能漂移；没有重新认证历史测试，没有读取密钥，也没有证明最新生产状态。
