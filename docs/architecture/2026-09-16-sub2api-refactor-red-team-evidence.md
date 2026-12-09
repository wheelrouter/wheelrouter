# sub2api 重构方案：独立挑战证据

日期：2026-09-16。状态：新一组逐轮架构讨论，未形成批准的实现决定。
本记录只计本次主 agent 与独立挑战者的真实往返，不复用既有讨论文档。
研究方法：依照 research 与 codebase-design，使用仓库源码及已记录需求；未修改业务代码、配置或数据库，未运行付费调用。

## 第 1 轮：受控 fork 与客户账务归属是否被错误绑定

主问题：从自营产品推出 Go 唯一客户账务、Better Auth 登录，依据是否充分？

挑战结论：不能从“自有品牌”推出这三项。旧 consumer plan 的 R03 和开发标准第 1 项确实已记载 core 业务管理、core 唯一客户账务，故其有历史方案依据；但不是本次调研新证明的最优解。保留 Better Auth 被 assessment 自己明确标成新建议。未上线、无客户资金迁移、个人首期、余额与订阅、10 并发则是可引用的需求事实。

源码事实：Go 执行当前依赖用户、订阅、计费和余额缓存（`integrations/sub2api/.source/backend/internal/service/openai_gateway_service.go:443`）；这是现有 Implementation 耦合，不是客户账务必须归 Go 的领域定律。TS 已有持久化 Provider Attempt/Price Snapshot（`src/db/schema.ts:1175`）、Reservation/Settlement（`src/lib/inference-billing/platform-credit-reservation.server.ts:288`）、Unknown Cost 不释放预留（`src/lib/inference-billing/reconciliation.server.ts:239`）。保留 Go 调度价值不能自动推出淘汰这些行为。

未证假设包括：fork 账务加固必然比执行 Interface 抽取便宜、Better Auth 联邦一定比原生身份适配省事、全部原生账号池与特殊传输都属首期必需。三者需要各自实验，不能以“复用最多”一并批准。

竞争方案 B0：继续由现有 TS Product/Accounting Module 管理身份、订单和客户账务，把固定 Go 版本作为受限执行 Adapter；先在隔离环境、单模型、固定账号组验证执行证据 Interface，保持 Go 原生后台运营上游。客户支付不接 Go，Go 内部余额只作执行额度而非客户钱包。它是对旧数据权威方案的显式候选变更，不能静默落地。

致命风险：现有 Adapter 只记录一次 HTTP 调用（`src/lib/sub2api.server.ts:23`），Go 内部可能同号重试和换号（`integrations/sub2api/.source/backend/internal/handler/openai_gateway_handler.go:893`）。若无法可靠带回每个 Provider Attempt 的成本和取消证据，TS 的 Settlement 无法成立；若无法分开 Go 的客户扣费与供应执行额度，又会出现双重准入和双账。因此 B0 是值得并行验证的竞争假说，不是“包一层就完成”的建议。

## 第 2 轮：原生身份优先的适用条件

主 agent 反驳：B0 不满足原生后台管理同一客户账务的既定方向，不能因现有 TS 资产转成默认方案；应先完成原生业务整合，仅在硬缺口出现时补丁。

回应：接受 B0 仅作显式变更候选。原生登录优先的漏洞是把“core 不改”误作“总改动最小”。`src/lib/session.server.ts:5` 直接调用 Better Auth，`src/db/schema.ts:687` 的工作区归属引用本地 user；换 core 登录仍须迁移会话消费者、创建稳定本地主体引用、处理历史与权限。不能靠新建空 profile 来宣称兼容。

三条路线的实际修改面：①原生 core 登录可复用现有 BFF 的密码/2FA（`src/lib/sub2api-user-auth.server.ts:351`），但要让会话 Interface 对全站一致，保留历史主体关联，并解决 refresh/撤销；②Better Auth + OIDC 可保留当前登录和本地主体，却新增 IdP、回调、consent 与两种 session 的生命周期。当前 `src/lib/auth.ts:61` 没有 IdP 插件，core OIDC 是 consumer（`integrations/sub2api/.source/backend/internal/server/routes/auth.go:181`），不能称即插即用；③自造 exchange 新增断言验证、audience、nonce/replay、建档冲突、撤销等协议，维护面最大，只在标准路线已给出具体不满足用例时讨论。

决策规则：先列出已实现且需保留的登录方式/既有账号，再以同一用户跑登录→历史→Chat→后台停用→过期恢复的最小验收。①若在不共享密码、不第二次登录、不遗失历史、不降级既有方式的条件下通过，优先它；若失败仅因现有社交/SIWE身份无法映射且②可保留，则转测②，明确验证 issuer+subject；③只有②无法满足的已复现协议缺口才能触发，不因多一次跳转或插件配置便触发。三条路线都不能省略 core refresh 轮换与停用传播，OIDC 不自动解决它们。

## 第 3 轮：客户结算与供应成本必须分别判定

主 agent 反驳：ActualCost 是倍率后的计费额，不是供应商实际采购成本；缺价写零不代表实际采购成本为零。询问供应成本未知是否必须阻断客户结算。

回应：同意纠正。`billing_service.go:201,1616` 只确定倍率计价语义；`openai_gateway_record_usage_test.go:346` 确定缺价用量记录写零，不证明真实供应成本。若客户授权明确的独立售价、计费维度和完整用量已经确定，可以确定客户扣费，同时保留 Provider Attempt 的 Unknown Cost，令供应对账继续 pending。若售价本身以实际采购成本为基数，或用量不完整，则不能计算最终客户收费。此拆分是候选领域设计；当前 TS reconciler 明确要求全部 attempts cost known（`src/lib/inference-billing/reconciliation.server.ts:174,253`），不能声称现状已支持分离终态，更不能静默修改已有契约。

必须堵住的口子与最小位置：

1. 售价/授权缺失不能因 `gateway_usage_billing.go:1106` 返回零而伪装已确定免费。先在 request pricing/准入处校验并固定收费条款；免费需要明确零价条款；已派发的计算失败留 pending。
2. 在 usage/执行证据处区分 customer charge 与 provider cost 的来源、known/unknown 和状态；`ent/schema/usage_log.go:105` 的 total/actual 字段不能直接改名冒充两种成本，新增最小证据字段/关联记录。
3. 并发余额策略需声明。`usage_billing_repo.go:243` 确有负余额 fallback，但不能单删第二次 UPDATE 来丢弃已经发生的债务。若用户选择硬上限，在准入和现有 repository 原子预留/完成释放；若允许欠款需明确授权与限额。订阅日/周/月配额同样验证并发，不能退化为只做余额。
4. 保留现有 `usage_billing_repo.go:69` dedup，在 handler 的任务交接及持久化位置补可靠 pending/恢复；`gateway_handler.go:2500` 的内存任务提交不是崩溃恢复证据。确认日志与扣费分开提交时如何重放，不能仅靠关 drop。
5. 首期余额与订阅都保留；按已授权产品/组/周期结算，不把“有余额”解释成订阅超限可自动扣钱包。以套餐到期、并发超额、重复回调/退款验收；业务优先顺序仍按用户既定/待确认政策，不由源码默认替用户决定。

上述是定点加固与领域证据修补，不足以推出复制整套 TS 账本或全面重写 Go。

## 第 4 轮：交互防重不等于推理幂等

主 agent 提问：BFF 的主体、Key、发送关联是否会重造小网关？补充证据显示 core correlation ID 不直接接受入站 header。

三个 Module：Identity 只提供受验证主体、有效会话和映射；ProductInteraction 管本地历史、消息 operation ID/请求指纹、内部凭据引用及用户可见恢复；core Accounting/Execution 唯一管理模型资格、组/订阅授权、账户选择、Provider Attempts、Reservation 和 Settlement。BFF 不重算价、不发另一种扣款、不在失败时换账号或绕过 core 权限。

原生 Key 创建确有幂等协调（`handler/api_key_handler.go:220`），但 coordinator 可缺席（`handler/idempotency_helper.go:24`），默认 TTL 24 小时，过期会重新执行（`service/idempotency.go:72,299`）。这不是推理幂等，usage 扣费 dedup 也不阻止第二次模型执行。

Key 响应丢失：先持久保存 provision operation，TTL 内以同键同参数重放；超时域外必须先精确查询/恢复 core key ID、owner 与状态，不能按显示名称猜测。预存随机 custom_key 利用 `api_key_service.go:501` 和 `ent/schema/api_key.go:37` 唯一性是候选恢复办法，但仍需验证软删除、列表权限与响应脱敏；若原生不能精确查询，增 provisioning 关联/查询 Interface。已知撤销记 revoked，不自动重建来绕过用户/管理员撤销，重新启用聊天是显式操作且仍过资格校验。

发送状态：持久 operation（按 user+client operation ID 唯一、指纹冲突拒绝）从 accepted 到 dispatching，再到 streaming/completed/failed_known/unknown。双击同 ID 返回同 operation；派发前可证明未开始才恢复派发，dispatching 后失联进入 unknown，不因 lease 到期再发。UI 给出“结果未确认”、查询状态、支持排查和明确新建 Generation 的入口，旧 Reservation 不因用户重新发起而释放。

`middleware/client_request_id.go:19` 生成本地 UUID，而 `gateway_usage_billing.go:206` 优先该 context ID；当前 `usage_handler.go` 未发现 request_id 查询过滤。因此不能许诺传 header 就可在头前断线后精确找回。可信、按用户 scope 的持久 product operation→core request 关联与查询是具体补丁候选；若要求安全重试同一推理，还需要 core 派发认领，不可由 BFF 防双击替代。在这些能力落地前，unknown 可以显式升级人工处理，但不能宣称自动恢复闭环已完成。

## 第 5 轮：模型名称不能充当收费路径的完整身份

主 agent 提案：普通用户只选模型，后台有稳定模型/资费路径映射，规则缺失不自动钱包兜底。询问缓存、在途改价、Composite 与双资费路径。

挑战：`model→group` 静态映射不足。同模型在订阅组和余额组可有两种合法但收费不同的路径，映射还需受用户资格、明确资费策略和版本约束；内部 Key 的 group 直接选订阅分支（`middleware/api_key_auth.go:193,237`）。错误复用另一资费 Key 会把本可扣订阅的请求扣钱包，或向无该套餐者开放模型。缓存只能加速目录投影，不能授权；core 每次准入校验当前资格，订阅购买/到期/停用导致旧投影失效应显示明确原因，不改走另一收费方式。

在途价格：原生 `gateway_request_pricing.go:14` 冻结时刻和认证父组，这是有用基础，但 `gateway_usage_billing.go:742` 记用量时仍解析用户倍率，再解析具体 billing model；时间戳不等于不可变完整 Price Snapshot。应先用阻塞上游测试，在请求中途修改倍率/价目，核对是否执行已确认报价；如不成立，最小补丁是在 core 记录被接受条款的值或不可变版本，而非 BFF 重算。

Composite：`composite_model_route.go:44` 解决 public model→provider/model 路由，并不合并多个订阅资格；`gateway_request_pricing.go:23` 有父组保护，`gateway_usage_billing.go:768` 又可能按具体转发模型计价。验收必须同时核对公开模型、实际模型、父计费组和最终报价，不按名称猜别名价格，不把 Composite 当钱包/订阅自动兜底。

原生优先方案：产品只展示模型及对用户有意义的“套餐包含/按量价格”状态；后台固定可审计资费映射，资格/价格裁决留 core。同模型双路径的优先与超限行为若未在记录中明确，列成唯一具体待决业务规则，不自行决策。首期同时验收余额充值和订阅购买/授权/用量/续购/到期/退款；`payment/provider/stripe.go:94` 是 PaymentIntent，不能宣称自动周期扣款。固定期手动续购只是待批准建议；若实际业务要求自动续费，则补周期付款与权益事件，同样在首期验收，不推迟订阅。

最小矩阵：同用户有/无/到期订阅×同模型两条资费路径、临界额度并发、目录缓存过期、在途改价、Composite alias/fallback、重复续购与退款恢复。每例核对报价版本、实际消费的 subscription/group、钱包差額与 usage；任一出现未授权切换或无法解释金额即不通过。

## 第 6 轮：排障入口、DTO 和停用传播

主 agent 提案：保留 Vue，只增加小型交互/usage 关联查询，询问排障入口与权限。

回应：用户明确要求当前保留排障入口；生产默认隐藏普通用户只是一项建议，应保留本地可用。前端 flag 不是权限控制，诊断读写必须由服务器核验运行环境、当前操作者权限及对象 scope；不让浏览器提交任意 core user ID。现 `sub2api-user-link.server.ts:175` 只要求本地登录，若生产改成仅排障权限须对应调整 Interface，不能只隐藏按钮。

禁止带广权凭据的通配 proxy，按固定方法/路径/字段 allowlist；每个私有对象校验 owner。原生 DTO 有完整 API Key（`handler/dto/types.go:59`）和 Account credentials（`:215`），内部 Key 不能经普通客户列表、错误日志或诊断导出透出。普通用户看业务状态、时间与可报障 operation ID；获授权运营者额外看 core user/key/usage ID、错误阶段和关联证据，不默认看秘密、完整对话或原始 upstream 请求。

core JWT 校验当前用户状态和 TokenVersion（`middleware/jwt_auth.go:71`），API Key 校验用户/组状态（`api_key_auth.go:148`）。产品不能只信“linked=true”或旧 cookie；已知停用立即阻止新 Chat/Key/订单写操作，不自动重建 Key/账号绕过，历史和财务证据保留不删除。是否给停用账号历史只读须在统一身份政策明确，不能静默放宽。

core 故障与停用是两种状态：新收费/授权操作失败关闭；已验证且仍满足本地权限的历史可按明确政策只读，旧余额只显示上次快照时间和不可刷新，不显示当前正常/支付成功。查询关联失败也不得按同模型同时间猜中记录，返回未能确认及排查编号即可，无须新增全套管理系统。

## 第 7 轮：数据库记录不能原子覆盖远端副作用

主 agent 收紧：历史读取政策未明确时敏感读取 fail-closed。部署拟先 Node 隔离验链、再实测 Workers HTTPS/SSE，仅以既有 DB 实现会话版本/CAS 与待处理关联。

回应：同意该历史默认。DB/CAS 只协调本地 writer，不能与 core Redis 的 token 轮换或上游执行组成跨系统事务。`service/auth_service.go:1847` 先删旧 refresh token 再生成新 pair；若 core 已轮转而 BFF 未持久保存响应，数据库只剩失效旧 token。lease 到期不等于可安全刷新第二遍；无原生可重放轮换 receipt 就标 needs_reauth，重新登录，不复制用户密码或无界重试。若新 pair 已提交 DB，只是发回浏览器前崩溃，则稳定 opaque session 可读回新版本自动恢复。CAS 防陈旧覆盖，不补回丢失的 token。

core 已接收而 BFF 丢头：本地 dispatching 只能证明可能执行。只有可信 core receipt/按 operation 精确查询才可自动恢复状态；证明未派发才可重新派发；无法证明时转 unknown/排查，不自动发送。outbox/CAS 本身也不能提供远端恰好一次。复用现有 DB 可做最小 pending，但若核心没有持久关联，仍需最小 core 改造或保留人工处理，不能许诺自动恢复。

10 并发只验明确首期模型/输出长度/流协议、余额与订阅组合；观察各请求 first byte/first token、持续流不缓冲、完成/错误/取消、租户隔离、槽位回收与最终账务匹配，并注入上述两个窗口和一次实例重启。分别在 Node 与目标 Workers→Go HTTPS 路径运行；受控上游通过不代表商业供应商通过。不能据一次 10 并发宣称百万用户、99.9% 可用性、无丢请求或确定恢复时限；具体性能阈值仍需业务预算与实测基线，当前没有可承诺 SLO。

## 第 8 轮：何时应主动升级到 fork 或结构改造

主 agent 要求：从支持 fork/TS 的立场攻击过度保守的原生整合，并给 L0–L3 升级门槛。

挑战：若每项业务变更都要同步两套主体状态、跨 TS/Go 补报价/事件/恢复，产品 Adapter 的 Interface 会不断外漏实现知识，形成浅 Module；继续原生整合可能使已有 TS 能力重做两次。“保留 Go”必须用实际维护收益检验，不能无期限冻结。

- L0 配置：原生设置已能表达已定规则，且验收通过；仅配置，不制造新账务语义。
- L1 产品 Adapter：欠缺仅为身份、DTO、历史关联或界面语义；可在固定 Interface 完成，核心授权/扣费不变。
- L2 core 补丁/受控 fork：存在可复现的必需验收失败，原生配置/L1 无法修正，例如持久关联、缺价状态或报价快照。补丁必须有最小差异、回归、上游基线与明确维护者；首个必要 core 改动才触发长期 fork 管理，而不是先全面改名。
- L3 结构改造：至少一个实际纵向切片证明 L2 不局部（同一规则散落多处、重复跨语言状态），且候选深 Module 以相同验收降低维护成本；或一次上游升级演练暴露可量化合并/回归负担。抽执行内核的收益是集中业务裁决、压缩 Interface；全 TS 只有必需传输/账号池行为已等价验证，或范围变化明确不再需要它们，才有依据。原生后台同客户账务仍是基线，任何候选需保留该能力或显式申请变更。

复评不无限期推后：身份切片、余额+订阅+Chat切片、第一次上游升级演练各记录实际改动面、跨模块缺陷、适配工时和恢复结果，在商业候选审核前据此重新比较 L2/L3；不按代码行数或语言偏好打分。

最低维护责任：锁 upstream/fork commit、schema 与镜像摘要，保留可重建基线和许可/修改说明，演练数据库升级恢复，记录依赖修复与兼容差异。`fetch-source.py:16,25` 拒不同 upstream/dirty 源码，不能直接在快照里积累未跟踪补丁。固定 `LICENSE:1` 和 `README.md:895` 指向 LGPL v3/v3-or-later；改品牌、翻译语言或独立部署不自动抹掉义务，应按实际交付方式确认，不需重新写法律百科。

## 第 9 轮：审读实际 W0–W4 / V01–V12 草案

跨日记录：本轮于 Asia/Shanghai 2026-09-17 继续，保留原文档文件名。

主 agent 要求：针对实际 `2026-09-16-sub2api-refactor-reassessment-proposal.md` 收敛最多四项，而非重复泛化风险。

1. W0/W1 停止条件和首片拆分。草案 105–106 行把 W0“核验首期原生身份/账务/关联”与 W1“同一用户一次登录”捆得过宽；115 行首个可见结果可能等整个身份选择。改为 W0 每个差异必须落在满足/配置/Adapter/补丁/缺业务决定五类，并绑定责任人与 V 编号，即完成第一版；不得继续无界扫源码。W1a 先修当前诊断的 linked/session/unreachable 与重新认证，W1b 再统一登录；前者明确不冒充正常用户闭环，可在不改身份权威下独立可见。Fixture 页面只依赖固定 DTO 并行，真实入口待准入门槛。
2. W2 的最低资金门槛必须写入表格。111 行已说 W4 穿插，但107行 W2 仍只要求“本人 usage”，容易把零价/错倍率算通过。W2 启用可计费执行前须通过具体模型报价/授权、唯一付款路径、待决保留、重复发送与最小扣款核对；对应 V04/V05/V09 的关键子例先红后修。W4 拆成随包运行的补丁队列与最后汇总验收，而非 W3 后置。可先用受控上游和隔离余额验证，不依赖实际付款渠道，所以不形成 W2 等 W3、W3 又等 W2 的环。
3. V05/V11“可审计人工闭环/明确处理”缺最终责任。65/125/131 行应指定操作记录字段：owner、状态、下一检查时间、查询证据、允许/禁止动作和终态依据；这可在现有支持/运营记录承载，无须任务平台。查不到关联即不能通过精确恢复；manual_review 不是 Settlement completed，未知超时不释放 Reservation。故障恢复验收要示范一个有充分证据的结案与一个保持未知但已指派责任的案例，不能把工单生成当财务结案。
4. W3 旧入口清单需从“将整理”变成实际覆盖范围和直接请求负例。当前存在 `/api/chat/completions`、`/api/keys`、`/api/stripe/webhook`、`/api/billing/auto-top-up/attempt`、`/v1/*` 与 `/api/v1/*` aliases；`api/chat/completions.ts:22` 仍会创建本地 Key 再进入 TS gateway。表中逐一写该切片下改接/禁用/保持隔离，并包含后台回调和恢复作业，不靠隐藏页面。用同一新用户直调旧入口确认不会写本地钱包/Key；保留既有功能代码与历史环境，不擅自全局删除开发者接口。

建议首个可见交付：W1a 诊断可分别展示已绑定但过期、有效、core 暂不可达，能按同一主体重登，并显示检查时间；后续 W1b/W2 才交付一次登录和可核对聊天。上述建议不改变本轮仅方案审核、未实施的状态。

## 第 10 轮：完整修订稿最终反审

时间：Asia/Shanghai 2026-09-17。本次已重新完整阅读修订后的 reassessment proposal，确认第 9 轮四项已进入实际正文与工作包，而非只在回复中承诺。

结论：没有发现阻止提交用户审核的新架构阻断。稿件保持 R01–R10、余额与订阅首期、原生后台同业务、保留既有代码/开发数据；没有把错误路径改成另一钱包扣费，没有把计划或静态研究标成已验收。W0 有第一版停止点、W1a 可独立可见、W2 的最小财务门槛先行、W4 随行、旧入口负例与 unknown 责任均已写实。L0–L3 也限定了超出整合范围的升级。

两条重要收口建议（不扩大架构）：

1. D 节“若现有规则要求硬预算”容易给执行者留下自行选择的空间。建议明确 W0 必须冻结当前已有授权上限/Reservation 不变量，未经批准默认继承，不把它们重新当未决套餐政策。依据：`src/lib/inference-billing/usage-billing-terms.ts:123` 已拒绝超过授权额度的客户收费；稿件83行又已明确不放松现有契约，应统一表达。
2. 给 V11 增加一条精确故障注入：core 扣费事务成功、usage 持久写入前进程崩溃。`gateway_usage_billing.go:856` 先 apply billing，874行后写 usage；567行 helper 的同步 fallback 不能覆盖进程直接死亡。必须验证 dedup/持久证据能恢复本人 usage 关联且不重复扣款，或明确该案仍阻断，不以“已有 dedup/有人工工单”通过。

最强残留反例：一个已授权 Generation 已完成供应执行并扣客户款，但 core 在记录 usage 前终止，BFF 又没收到关联头。此时原生后台余额下降、本地只有 dispatching；若无法找到权威持久对应关系，就算正常流、绑定、支付和十并发都通过，V05/V11 仍不能通过，商业闭环 No-Go。它可能触发 L2 持久关联/证据补丁，但不自动证明需要 L3 全面重写。

Go/No-Go：Go 是把本方案作为可审核路线交给用户，并在得到实施授权后先做 W0/W1a；不是批准上线。进入计费执行必须过 W2 写明的最小门槛；商业候选必须余额+订阅、故障恢复、旧写入口隔离及全部首期验收通过，有独立证据，未证能力不得记 passed。本轮十次实际往返至此结束，研究文件记录第1–10轮；没有业务/配置/DB改动或付费调用。
