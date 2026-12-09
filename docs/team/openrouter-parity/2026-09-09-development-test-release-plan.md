# OpenRouter 对标开发、测试与上线计划

日期：2026-09-09。版本：v2，执行用户已批准的[修订方案](./2026-09-09-plan-review-proposal.md)。输入：[104项父功能清单](./2026-09-09-feature-gap-matrix.md)、[M1交付基线](./2026-09-09-m1-delivery-baseline.md)、[来源索引](./2026-09-09-scope-register.md)、[决策台账](./2026-09-09-decision-register.md)。源码审计基线：`54ea234841d16d2c7770a07f2357837ae6493bca`。

**先验证基线与边界，尽早跑通受控内部首调，再完成资金和真实适配认证、全部M1能力及邀请观察；最终完整OpenRouter功能范围保留。** 原始v2先建立计划；滚动执行现已记录至EXEC-10。尚未进行真实支付/推理、0077/0078迁移或部署，也没有创建远程Issue或定时任务。

## 1. 滚动排期与职责

实际人员投入和可持续速度尚未确认，按用户与AI助手逐切片推进；不把AI并行阅读计作多名全职开发。用户负责产品决定、资源所有权和UAT；AI负责实现、自动化验证、配置及发布准备，执行操作遵循已有授权。当前没有已到岗独立QA或发布团队的证据。

旧版11–18周、40–69工程日及M2–M5周数退出当前交付承诺，作为旧版粗估保留于审查记录。S0完成先更新风险；至少完成两个包含实现、测试、修复的代表性切片后，再依据实际投入估下一批。文档写作速度不能当业务开发速度。每批分别列主动工作、外部等待和部署后观察，注明样本、投入假设与区间；无依据的远期写待拆分。

| 队列 | 安排 | 进入条件与输出 |
| --- | --- | --- |
| 现在 | EXEC-10：Chat/Responses TPM、账务环境隔离与邀请生命周期 | 本地实现与自动化证据已具备；具体卡见第9节，状态仍为developing |
| 下一批 | 执行0077/0078前审阅；真实数据库并发、外部服务与内部首调的单个断点 | 每次仅1–2个准备就绪任务；复用点、正反例、资源、相关政策、失败处置明确 |
| 后续 | 可控真实首调→全部M1→邀请退出；M2–M5逐能力细化 | 硬依赖解除后进入；不以父WP已分配等同可执行 |

重排触发：新增硬依赖、切片拆出独立功能、高风险验收失败、实际投入超出本批区间、资源无法按需到位。更新剩余范围/依赖及费用/日期影响，优先重排下一批，不静默把M1未完项推到M2。

## 2. 里程碑和交付检查点

| 里程碑 | 保留的范围 | 放行结果 |
| --- | --- | --- |
| M0 | 可重复依赖/构建、必要契约、来源与运行时基线 | 当前证据及可继续实施的基线，不宣称产品已上线 |
| M1 | 身份/邀请、Models/Keys/Credits/Usage/Docs/Chat/Playground、三类BYOK、首期API、基础选路、预留预算、隐私与最小恢复 | 全部M1技术门通过，再邀请20人、至少10人首调、100次真实成功、最后连续7天稳定、账单可核对 |
| M2 | 协议扩展、高级路由、cache/插件/server tools、多模态、Files/Containers/Batch、API授权 | 每种能力有真实执行、权限、费用和恢复证据 |
| M3 | 商业支付/团队组织/通知与完整账户生命周期 | 真实收款独立验收，个人/团队资金与权限明确 |
| M4 | 发现、评测、Analytics、Apps/Rankings、SDK/MCP/IaC、公开Ori能力 | 数据可追溯，发布包在独立项目实跑，候补产品持续跟踪 |
| M5 | 企业身份、区域/治理、私有模型、企业运行保障 | 按真实供应商/IdP/试点验收；合同和认证基于真实事实 |

阶段可提前准备，不是全部串行。基础恢复、清理、监控不能因最终主归属M5而后移；未定参数不阻止不依赖它的设计/受控验证。

| 检查点 | 具体出口 | 硬依赖 | 对应工作包 |
| --- | --- | --- | --- |
| S0 可信起点 | 复验当前失败、Worker构建、隔离测试DB/受控Provider；范围索引待盘点项明确 | 无业务决策依赖；缺环境如实blocked | WP01、WP02.a/c |
| S1 边界契约 | user/workspace/key归属、价格版本/授权额/付费源、关联ID、Chat/诊断类别，含失败例子 | 查清复用点；未定政策保持显式参数或假设 | WP04.a、WP13.a、WP05设计、WP10/12设计 |
| S2 内部首次成功 | 测试账户→Workspace/Key→动态模型→Chat→Activity；exact ID及权限负例 | S0/S1；同一真实认证/路由/usage/ledger代码路径，外部用fixture | WP03/04.a/07/08/10/11的最小切片 |
| S3 可控真实首调 | 预留/幂等/未知费用恢复、来源授权/预算、找回账户、M1基础选路，有限组合真实认证 | WP13.a、WP05/04.b/06、WP29.a；相关政策和调用资源可用 | WP03–08/13、WP16.a/29.a |
| S4 全部M1 | 邮箱/Google/GitHub、全部首期API和入口、三类BYOK、限额及数据清理逐项验收 | 按M1子能力表的依赖；不漏Stripe测试闭环及$5测试额度 | WP03–13、WP16.a/29.a/b |
| S5 候选与邀请 | 完整Worker候选/迁移/恢复、hosted首调核账；分批邀请、退出证据 | M1全部技术/政策门；候选验收先于部署，Alpha退出在部署后 | WP02.b、WP14、WP29.a/b |

S2仅证明隔离fixture的内部路径，不关闭预留并发、付费来源、未知费用恢复和真实适配门，也不代表商业政策已选。staging资源可用后尽早验证Worker/Hyperdrive；未可用时记录阻塞，不等到S5才发现目标运行时问题。邮件/OAuth资源准备、协议fixture和目录交互可先准备；实际集成仍服从资金/权限硬依赖。

M1的最低能力、目标组合、测试卡和四轴状态统一维护在[M1交付基线](./2026-09-09-m1-delivery-baseline.md)。上游客观不适用须有来源证据；本地未实现/未认证不能以not_supported关项；用户明确指定的Provider不能用另一条路径替代。

## 3. 决策和资源

[决策台账](./2026-09-09-decision-register.md)为唯一政策明细。DEC05是已有差异记录；DEC06拆配置/收费/发布指标/期限，DEC07记录未知成本处置。DEC01–04具体选项未因本次方案通过而自动批准。只在当批实际受阻时提出所需决定，不重做整套访谈。

| 资源 | 用途/阻断点 | 实际责任 | 当前状态/获得时间 |
| --- | --- | --- | --- |
| 正确架构工具链与隔离Postgres | S0构建和真实DB并发 | AI检查与修复准备 | 历史有阻塞，本轮未复验；时间待EXEC-01 |
| staging Worker/DB/Hyperdrive及任务入口 | WP02.a、WP29.a运行时验证 | 用户拥有账户，AI检查/配置 | 未核验，不能称已建成；时间未知 |
| 邮件与Google/GitHub各环境OAuth | WP03真实登录/验证/找回 | 用户资源，AI接入与用例 | 未核验；时间未知 |
| 三类BYOK/平台Provider测试Key及预算 | S3、各能力真实认证 | 用户额度政策，AI联调 | 未核验；时间未知；凭据不入文档 |
| Stripe test/webhook与隔离策略 | WP05测试支付闭环 | 用户账户，AI联调 | 未核验；时间未知；不视为已开Stripe live |
| 20名邀请名单/UAT时段 | WP14用户观察 | 用户 | 未核验；时间未知 |

## 4. 工作包及子包依赖

保留WP01–WP29和104父项唯一主归属；父包是主题，必须拆成一个行为、正反例及依赖清楚的任务才能进入执行。跨包子能力可协作，但不得重复计算完成。M1子集通过不关闭最终对标父项。

| WP | 阶段 | 主归属功能ID | 子包/交付与测试出口 | 硬依赖 |
| --- | --- | --- | --- | --- |
| WP01 | M0 | L01 | 当前环境复验、只修复现问题、必要契约阻断与外部漂移分离 | 无 |
| WP02 | M0→M1 | L02,L03 | .a目标构建/隔离staging；.b候选凭证/迁移/恢复/发布入口及hosted核验；.c三类范围及operation台账 | .a/c依WP01；.b候选准备依下述发布前技术集合及资源，hosted核验在实际部署后，不依赖Alpha观察 |
| WP03 | M1 | A01,A02,A03,A04,A05 | 邮箱/OAuth白名单、三类登录、验证/找回、令牌与会话失败恢复 | WP01；真实认证需邮件/OAuth资源 |
| WP04 | M1 | H01,H02,H04,H05 | .a个人多Workspace/Key作用域契约和执行；.b原子RPM/Token/金额及Workspace预算窗口 | .a依WP01；.b依WP05及DEC06.a；不让权限设计反依赖完整账本 |
| WP05 | M1 | G01,G02,G03,G04,G05,G06 | .a预留/结算不变量；.b并发/重放/未知费用恢复；.c赠送/Stripe test隔离和幂等到账 | WP13.a、WP04.a；实际策略依DEC01/02/07；.b后台依WP29.a |
| WP06 | M1 | D03,J01 | 三类BYOK加密/撤销/轮换；付费源授权与fallback约束 | WP04.a、WP13.a；实际平台费/回退依WP05、DEC03/06.b |
| WP07 | M1 | B01,B02,B03 | 目录标签及动态ID贯通Models→Chat/Playground→Activity；缓存撤权 | WP04.a及WP06作用域接口；不必等全部资金UI |
| WP08 | M1→M2 | C01,C02,C03,C04,C09,D01 | Chat/SSE/tools/structured、约束/错误/metadata逐组合认证 | 受控契约可提前；实际付费依WP04.b/05/06和真实资源 |
| WP09 | M1→M2 | C05,C06,C07 | stateless Responses及SSE、Embeddings、usage/trace/账务一致 | 与WP08相同；各自事件/费用规则独立认证 |
| WP10 | M1 | F01,F02,F03,F05 | Chat/Playground、历史归属/同步/删除、错误恢复；复用已存在历史 | WP03/04.a/07/08；实际云保存依DEC04，不将诊断期限套Chat |
| WP11 | M1 | A06,I01,K01 | .a受控首调；.b全部已支持API可复制Docs/新用户真实首调/Activity核账 | .a依S2相关入口；.b依WP03/07/08/09/10，不反阻塞内部反馈 |
| WP12 | M1→M5 | J03 | 数据分类、同类别跨API保留/物理清理、旧历史迁移/备份删除传播 | S1数据契约、WP29.a；历史依DEC04，期限依DEC06.d |
| WP13 | M1→M3 | G07,G08 | .a先定成本/售价快照、付费来源/服务费接口和授权额；.b展示、版本回溯和商业扩展 | .a依WP01及现有schema，不依赖WP05；.b依WP05/06，收费数值依DEC06.b |
| WP14 | M1 | L04 | .a发布前UAT；.b部署放量；.c Alpha退出；顺序至少10天观察 | .a依发布前技术集合及WP02.b候选验收；.b依.a及Gate0–4并完成L02.hosted；.c依.b后的观察，不作自身前置 |
| WP15 | M2 | C08,B05,B09,E09 | 按Messages/legacy、别名、各模态发现及Provider认证分别拆分 | WP08/09和对应adapter |
| WP16 | M1基础→M4 | D02,D04,D09,D10,D11,B04 | .a M1基础健康/价格/延迟选路及真实样本认证；.b高级routers/tiers/variants/Exacto逐能力 | .a依WP08/13.a及本站遥测，不依赖WP24；.b仅质量信号部分依WP24 |
| WP17 | M2 | D06,D08,H08 | prompt/response cache分别认证；presets版本；逐插件执行和隔离计费 | WP08/09/05；file-parser依WP19.files |
| WP18 | M2 | D05,D07,F06,E07 | tools、Containers、Fusion执行和历史分别拆包，含step预算/隔离/恢复 | 对应WP19.files、WP05、WP29.a及执行环境验证 |
| WP19 | M2 | E01,E02,E03,E04,E05,E06,F04 | .files持久文件；.input输入模态；.rerank；.image；.audio；.video；.ui附件，各有状态/费用/存储/取消 | WP05及对应API、对象存储/执行资源；独立rerank不强制等待Files |
| WP20 | M2 | E08 | beta inline JSON Batch生命周期、权限、24h window、取消/结果/账务 | WP05、WP29.a及持久任务/结果存储；不照搬JSONL |
| WP21 | M3 | A07,H06,H07,H09 | 复用RBAC；邀请邮件/accept、组织钱包/system keys、身份切换/生命周期 | WP03/04/05；组织资金专项规则 |
| WP22 | M2→M3 | G09,G10,G11,G12,I08 | auto-topup幂等/退款争议收据/终态收费/crypto/通知分别拆分 | WP05/13及各商业政策/资源 |
| WP23 | M4 | B06,B07,B08,I03,I04,K07 | 发现/集合/比较、真实榜单/Apps、公共入口及内容 | WP07；依使用数据部分依WP24 |
| WP24 | M4 | I02,I05,I09,I10 | Analytics、真实评测、异步Classifier、Datasets/feedback分任务 | WP08/05/29.a及合法数据源/评测预算 |
| WP25 | M2→M4 | H03,K02,K03,K04 | .a M2 API授权/PKCE认证；.b M4 SDK/Agent/Vercel/MCP/IaC分别发行 | .a依Key/Workspace边界；.b依对应成熟API，组织资源按需依WP21 |
| WP26 | M4→M5 | K05,K06,K08 | Ori公开CLI、Provider入驻和DevTools分别专项；候补能力跟踪 | WP25及公开规格/专项资源；未研究项不得隐去 |
| WP27 | M2→M5 | J02,J04,J07,J09 | ZDR/Guardrails/区域/数据再利用opt-in分能力认证 | 对应路由/权限接口；组织部分依WP21；不强制全部等企业阶段 |
| WP28 | M5 | J05,J06,J08 | SSO/SCIM/WIF、私有模型、合同/SLA材料与真实IdP试点 | WP21/27、IdP/供应商/商务事实 |
| WP29 | M1基础→M5 | I06,I07,L05 | .a M1持久恢复/清理入口、任务独立DB/幂等/重试/失败可见；.b M1监控/暂停/恢复；.c后续多sink/容量/企业保障 | .a依WP02.a及任务存储接口；业务处理器各自接入，不反依赖完整WP05；.b依基础请求遥测 |

发布前技术集合是M1子能力表中排除L02、L04父项后的必需实现及发布前验收；包括WP16.a、WP29.a/b，不要求部署轴或部署后观察已完成。WP02.b先准备L02.candidate，WP14.a在候选上UAT；部署后才完成L02.hosted，再推进WP14.b/c及L04.alpha。因此候选准备不依赖自身或Alpha退出。

后台平台与业务恢复分开：WP29.a先证明任务可持久触发，WP05.b接入财务处理器，WP12接入数据清理处理器，联合故障测试通过才算这些能力完成。不能用进程内任务或请求结束后的旧DB连接代替可靠执行。不同长期任务先测时限/资源边界，再选Worker或外部执行器。

## 5. 测试计划与证据

### 测试分层

| 层 | 运行时机 | 通过要求 |
| --- | --- | --- |
| 单元/边界 | 每个行为改动 | 针对业务不变量、权限/金额/协议边界；避免只重复实现的快照测试 |
| 契约/类型 | 对应API/配置/页面改动、PR合入 | 首发必需契约和类型检查阻断；外部未来功能漂移独立报告，不能整体continue-on-error |
| DB＋受控Provider | 资金/权限/路由每个切片 | 使用独立PostgreSQL，实际事务/会话/网络响应；fixture退出可清理且无客户数据 |
| 浏览器 | 账户、Chat、目录、付款、设置 | 登录状态下测试正向/失败/恢复；桌面和窄屏、中英文、键盘操作 |
| 真实Provider / Stripe test | 对应能力准备完毕 | 明确授权和预算的测试账户；真HTTP与测试支付回执，不以mock证明真实外部集成 |
| Worker staging / hosted | 每次发布候选 | Cloudflare目标产物、Hyperdrive、精确commit与schema、真实会话和受控失败路径 |
| UAT / 观察 | 试点开放及阶段扩容 | 用户完成真实任务；记录成功率/错误/成本和账本差异；未满足不扩容 |

### M1关键验收集

| 测试ID | 覆盖WP | 必测案例 | 失败即阻断 |
| --- | --- | --- | --- |
| T01 | WP03 | 非白名单从邮箱/OAuth进入、未验证邮箱、账号关联冲突、退出/过期 | 绕过邀请、登录串号 |
| T02 | WP03 | 验证/重置真实收信、过期token、重复使用、旧会话处理 | 无法找回已持有余额/Key的账户 |
| T03 | WP04/WP06 | 两用户×两Workspace×不同Key scope；Key撤销、BYOK轮换/删除、缓存失效 | 越权或密钥/响应泄露 |
| T04 | WP05/WP04 | 同余额并发、多个Worker、请求重复、超时/崩溃、恢复；日/月窗口切换 | 突破用户有效授权/并发可支用额、重复扣费、未知费用无限悬挂；上游损失另核账 |
| T05 | WP05/WP13 | Stripe test webhook重复/乱序/错误签名、赠送重复申请、测试事件触达真实环境 | 未支付到账、test余额进入live、价格快照改变历史账 |
| T06 | WP06/WP08 | BYOK有效/失效/无额度、shared故障、明确允许/禁止跨来源fallback | 未授权改扣平台余额或绕过Provider限制 |
| T07 | WP08 | 非流式/SSE、tools串并行、多轮tool result、JSON Schema不符、429/500 | 错误被伪装成功、泄露上游私密详情、错误计费 |
| T08 | WP08/WP09 | Chat/Responses中断、缺usage尾块、取消/重试，embedding批输入与不同参数 | usage/账本不一致；已失败请求错误标成功 |
| T09 | WP07/WP10 | 动态BYOK模型列出→选择→实际发送→Activity exact ID；撤权后不可选 | 静默改用默认模型、已撤销目录仍可越权调用 |
| T10 | WP10/WP12/WP29.a | 分Chat/诊断/usage/账本/备份验证默认、归属、物理清理与恢复删除标记 | 违反对应数据类别政策、越权、误删账本/主动保存历史、到期仅隐藏 |
| T11 | WP11 | 全新用户注册→找模型→建Key→BYOK/额度→首次调用→同一generation/账本 | 需要人工改DB才能成功或证据无法关联 |
| T12 | WP02/WP14 | 前一schema升级、Worker候选、health/readiness、回滚、旧/新版本并存 | 错commit、漏迁移、回滚后无法核账或读新数据 |

每条测试记录commit、候选产物/版本、环境、能力/模型/Provider、付费来源、脱敏输入、预期、实际与证据路径。完整给定/触发/结果及七个高风险反例见[M1交付基线](./2026-09-09-m1-delivery-baseline.md)的AC01–AC07；T01–T12仅作分类，不能以分类名代替验收。`blocked`、`skipped`、`not_supported`和`passed`分开；不允许用跳过把测试门变绿。

### 现有可复用命令与需新增项

以下命令在当前[package.json](../../../package.json)中存在，仅列作实施时使用，本轮未执行。环境先由测试配置注入，不在文档写真实密钥。

| 用途 | 现有入口 | 限制/补充 |
| --- | --- | --- |
| 依赖、类型、针对性单测 | `pnpm install --frozen-lockfile`；`pnpm typecheck:all`；`pnpm test -- <测试文件>` | M0先修架构；不因文档调整跑全套 |
| 完整契约 | `pnpm contracts:check` | 当前CI允许失败；WP01需拆必需门与外部漂移，未完成前不能当放行绿灯 |
| 受控新用户与目录 | `pnpm runtime-smokes:first-success-controlled-provider`；`pnpm runtime-smokes:openrouter-runtime-catalog` | 已有`--require-pass`/`--no-artifacts`；仍依赖测试DB，不代表真Provider认证 |
| 结算与流状态 | `pnpm smoke:non-streaming-usage-settlement`；`pnpm stream-accounting-state:smoke`；`pnpm billing-ledger-uniqueness:smoke` | 复用现有事务证据；需要新增预留/并发/崩溃恢复用例 |
| Responses/Embeddings | `pnpm smoke:responses-embeddings-billing-runtime`；`pnpm smoke:responses-embeddings-byok-runtime` | 当前不等于已有Responses SSE验收，新流式事件另加测试 |
| 浏览器首调 | `pnpm smoke:playground-first-success-browser`；`pnpm smoke:models-directory-interactions-browser` | 新增GitHub/重置邮件/白名单/隐私流后加对应场景 |
| 目标构建 | `pnpm deployment-readiness:check`；`pnpm build:cloudflare`；`pnpm cloudflare:dry-run` | dry-run不部署；还须真实staging Worker验证 |
| 迁移检查 | `pnpm migrations:runner:check` | 新migration必须更新readiness所需schema版本 |
| 里程碑回归 | `pnpm release:check` | 当前构建Node，不能代替Cloudflare门；仅里程碑用，禁止skip掩盖失败 |
| hosted核验 | `pnpm smoke:hosted-deployment`；`pnpm smoke:hosted`；`pnpm release:check:hosted` | 要提供目标URL、期望40位commit、一次性测试账户；后者当前也包含本地gate，非轻量只读探测 |

新增测试类别：reservation状态机/并发预算、TPM、多付费来源fallback、test/live隔离、Responses SSE、邀请白名单与邮件、Chat历史隐私/物理清理、Worker运行时账本/身份联调。脚本名称在实现时落地，计划不伪造当前不存在的命令。

历史smoke/contract可能写入受跟踪的`.artifacts/`，有些会创建测试DB记录。日常优先无artifact选项，回归在隔离checkout和测试DB运行；保存需要的脱敏证据，不用全局清理命令覆盖用户改动。

## 6. 环境与CI改造计划

| 环境 | 应用/数据 | 支付与Provider | 允许用途 |
| --- | --- | --- | --- |
| local/CI | 独立本地/临时DB | fake Provider、支付fixture | 单元/契约/受控集成；不能验证真实商业能力 |
| staging | 专用Worker、DB、Hyperdrive、对象存储/任务资源；待WP02创建 | Stripe test、测试邮件/OAuth应用；真实Provider测试需预算授权 | 全链路和迁移/回滚演练；不接客户生产数据 |
| invited production | 记录中现有Workers域名或用户最终选定域名；独立生产资源 | BYOK及明确预算的真实体验额度；Stripe测试交易仅留在隔离沙箱 | 5→10→20人试点；DEC01未定前不得接通测试充值到真实消费 |
| commercial production | 同一可追踪发布流程，采用正式支付配置 | Stripe live、正式Provider额度及已定商业规则 | M3独立放行后开放真实收款 |

staging域名、数据库、环境变量分层、feature flags和发布控制是计划待建能力，不假装现在已配置。生产地址当前记录为 `https://your-worker.example.com`，可用性和版本需在发布前再次实测。

### 沿用的发布差距（源码审计基线，待EXEC-01复验）

1. [.github/workflows/ci.yml](../../../.github/workflows/ci.yml)默认`pnpm build`生成Node目标，没有Cloudflare build/dry-run门。需要补目标产物检查。
2. 同一CI把`pnpm contracts:check`整个步骤设为`continue-on-error: true`。需要分开首发必需契约（阻断）与参考站新功能漂移（报告），不允许已知本地回归静默放行。
3. [release-deploy.sh](../../../scripts/release-deploy.sh)仍走Git→Render，还可能在配置存在时通知Slack。**修正并验收之前不作为Cloudflare执行入口，也不能把运行该脚本当成无副作用检查。**
4. 当前push后的hosted-smoke比较`github.sha`，但CI没有对应Cloudflare部署动作，会出现“源码已推送、线上仍旧版”。需让候选上传/部署成功后再核验对应artifact，PR检查与线上状态检查分开。
5. [deployment-health.server.ts](../../../src/lib/deployment-health.server.ts)当前readiness要求migration `0072`。新账本/保留/组织schema引入后须同步期望schema能力，不能因旧migration存在就认为新版本已就绪。

这些均列入WP01/WP02；本轮没有更改CI或发布脚本。

## 7. 每次上线的操作阶段

### 发布前放行

| Gate | 必须交付的结果 | 阻断条件 |
| --- | --- | --- |
| Gate 0 产品范围 | 发布包、已认证组合、明确不支持清单、相关DEC已定案 | 资金/隐私规则未定；把未来能力写成已支持 |
| Gate 1 代码与构建 | 明确commit、必要契约/类型/测试通过、Cloudflare候选产物记录 | 红灯、被skip掩盖、构建目标错或混入非本次改动 |
| Gate 2 数据 | schema/migration检查、现有数据升级演练、备份恢复和兼容性说明 | 财务历史丢失、没有已验证的兼容回退或停写/前向恢复路径、readiness不覆盖新schema |
| Gate 3 staging | 候选commit的Worker、Hyperdrive、真实会话与T01–T12适用项通过 | 仅Node通过、缺少必需外部认证、重复扣款/越权 |
| Gate 4 候选验收卡 | 候选产物/配置/schema、上一可恢复版本、迁移顺序、恢复方案、预算、预发维护者UAT | 缺候选证据/适用外部认证/恢复路径；不要求预先取得部署后Alpha证据 |
| Gate 5 部署放量卡 | 实际部署版本/产物/绑定符合候选记录；health/readiness、指定账户完整首调对账 | 错版本/配置、DB失败、首次调用失败或账本不一致 |
| Gate 6.a 当批扩容 | 当前批次达到下表24h/48h等观察条件，关键入口可用、账务一致 | 故障未定位、异常消费、当前批关键流程阻塞；不提前要求最终20/10/100或7天指标 |
| Gate 6.b Alpha退出卡 | 最终20人邀请、至少10人首调、100次真实成功、最后7天稳定、账单可核对 | 未达最终用户指标或稳定/账务标准；与当批扩容分别判定 |

`health=200`只是存活；`readiness=200`仍不能代替登录/调用/账本。构建、发布、功能开放分开记录。未来执行发布时，先备好Gate 0–4的具体结果，再按当时已有授权完成上线；本计划本身不代表已授权付费测试或生产变更。

### 迁移与发布顺序

1. 记录源码完整commit及工作区状态、锁文件/构建工具版本、目标/产物摘要/CI run、Worker上传与部署版本ID、公开配置/绑定资源标识、schema能力、测试证据、上一可恢复版本与限制。密钥只记录引用和存在性。优先同产物提升；环境值编入包而需重建时，分别记录摘要、允许差异和相关复验，不能声称字节相同。health中的commit配置本身不足以证明上传产物身份。
2. 采用expand→migrate→contract方式：先兼容性新增字段/表，验证回填，再部署消费新schema的代码；破坏性清理另一个版本执行。
3. 在staging完整演练，包括旧数据、金额精度、唯一约束和预留恢复。生产备份/PITR可用后再执行已审阅迁移；迁移用专用凭据，应用继续用Hyperdrive运行凭据。
4. 发布Cloudflare候选，注入对应完整`DEPLOYMENT_GIT_COMMIT`，验证环境绑定、OAuth回调和Stripe webhook环境一致；不在日志输出秘密。
5. 用专用测试用户执行hosted gate和少量获授权真实调用，核查usage/ledger/wallet。
6. 小批开放功能/白名单；通过观察后扩容。Worker版本流量切分只有在WP02验证兼容后才使用，不能假设当前已有百分比灰度。
7. 记录发布结果、版本/commit、migration、测试证据和剩余限制；成功验收后更新release notes/标签/部署事实，失败则保留失败记录，不贴成功标签。

### M1用户放量安排

| 批次 | 范围 | 最小观察及推进条件 |
| --- | --- | --- |
| 内部候选 | 维护者测试账户 | 完成所有Gate 0–5和资金/权限故障用例；没有客户真实支付 |
| 第一批 | 5名邀请用户 | 至少24小时；各关键入口可用，费用/账本一致，无阻断缺陷 |
| 第二批 | 最多10名邀请用户 | 再观察至少48小时；汇总首调失败原因，修复后复验 |
| 第三批 | 最多20名邀请用户 | 连续7天稳定窗口；至少10名完成首调、100次真实成功调用、账单全部可核对 |
| Alpha退出 | 下一阶段资格 | DEC06的SLO、观察范围和未支持能力明确；通过不等于自动开启公开注册或Stripe live |

按表中顺序，24小时＋48小时＋7天至少合计10天，招募/修复/等待另计；用户的最后连续7天目标保持不变。资金/权限或跨能力故障重启相关观察窗口；非关键文案修复不机械重启全部10天。具体稳定指标见DEC06.c，上游失败单列且计入体验报表，报告总请求分母/组合覆盖/观察时段；100次成功调用不能推导生产SLA。

## 8. 回滚与暂停条件

以下是明确故障触发的操作预案，部署时需验证开关和回滚目标已存在。

| 触发 | 首要动作 | 恢复/核验 |
| --- | --- | --- |
| 重复扣款、test/live混用、未授权跨来源消费、余额异常 | 停止扩容，关闭受影响的收费/调用入口；保存对账证据 | 核查在途请求与reservation，不盲目释放仍在运行请求的额度；用追加纠正账目处理差异 |
| 越权、Key/正文泄露 | 暂停相关入口、撤销受影响凭据，阻断进一步访问 | 识别范围、修复权限并做双用户/跨Workspace回归 |
| 新版Worker错误/认证故障/readiness不通过 | 停止推广；切回已验证且schema兼容的Worker版本 | health/readiness/登录/指定首调及账本再次验证 |
| 新schema/账本规则与旧版本不兼容 | 不盲目降级写入旧算法；冻结相关写路径 | 前向修复schema或兼容代码；不回滚删除财务历史 |
| Provider集中失败或费用骤升 | 关闭相应通道或能力，仍遵守用户fallback及金额授权 | 对照Provider响应、路由trace和预算；替代通道验证后再开放 |

回滚不是恢复旧数据库覆盖新交易。无已验证上一版本时，只能先暂停受影响能力并修复，不能虚构一键恢复。回滚后记录真实commit/版本和账本处置结果。

## 9. 近期执行卡与进度汇报

### EXEC-01：复验基线并确定首个修复切片

状态：test-passed（本地，2026-09-10）；未进入staging。负责人：主Agent集成、三个只读Agent并行复验。父包WP01；检查点S0；对应L01及必要的L02构建检查。

- 结果：历史三项红灯全部复现；确定为Chat浏览器路径、当前暂停Heartbeat意图及Cloudflare发布文档的契约漂移，修正后聚焦检查均通过。
- 环境：Node v26 arm64，arm64原生binding可解析；目标Worker build及Wrangler dry-run通过，deployment-readiness通过；dry-run不是部署或hosted验证。
- 证据：`release-deploy:check`、`discovery:check`、`automation:check`、`typecheck:scripts`和`deployment-readiness:check`通过；构建/dry-run详情见current-state。
- 剩余：逐operation/产品/SDK完整盘点在WP02.c继续；未运行DB、真实Provider、聚合contracts或部署。
- 安全边界：可能写.artifacts或测试记录的检查在隔离checkout/DB执行，或用现有无artifact选项；不清理用户改动，不执行旧Render发布脚本。

### EXEC-02：价格与授权边界（下一张开发卡）

状态：developing（内存条款/非流式结算前置校验 test-passed，2026-09-10）。父包WP13.a/05设计；检查点S1。

- 已完成：审计现有成本/售价、usage、ledger和request/attempt/generation链；以公共结算 seam 固定价格快照、Provider Funding Source、Platform Charge Authorization 及超授权/费源冲突的数据库前拒绝。BYOK上游自付与平台收费保持独立，未默认服务费率；非零BYOK平台费在成本/应收可分开持久化前明确阻断。
- 证据：focused tests 46/46、全量Vitest 1017/1017、应用与scripts类型检查通过。三个并行Agent分别给出最小兼容、三入口生命周期和高扩展接口方案；当前采用最小兼容入口，为后续完整生命周期module保留演进路径。
- 尚未完成：价格标识/快照持久化、request与稳定attempt ID、reservation、未知费用恢复、流式结算、生产Chat/Responses/Embeddings调用方迁移及真实PostgreSQL并发验证。本切片不能关闭G08或G04，也不表示真实费用已经接通。
- 下一片：以expand migration新增可恢复的billing request/attempt事实，先迁移一个受控非流式Chat路径；复用现有usage ID和ledger debit，不把诊断`routeAttempts`当财务账本。
- 第二切片进展：已准备`0073_inference_billing_contracts.sql`和Drizzle声明，覆盖request/generation/owner/surface/授权，以及attempt顺序、费源、BYOK引用、完整价格快照和已知/未知上游成本；既有结算重放补充Key/Workspace/BYOK credential比较。静态schema契约62/62、迁移runner检查、聚焦测试51/51、全量Vitest 1022/1022与`typecheck:all`通过。
- 第二切片限制：本机没有已确认安全的隔离PostgreSQL，0073尚未执行，表内尚无运行时写入；生产Chat仍走legacy结算。下一步先完成隔离DB迁移/约束验收，再接幂等prepare与原子settle，不能把声明存在当成持久化已完成。

### EXEC-03：邀请门禁、动态模型入口与 Responses SSE

状态：developing（本地实现和自动化测试通过，2026-09-10）；未进入 staging。对应 A05、B03、C06。

- A05：服务端统一拦截邮箱与 OAuth 新用户创建；名单配置 fail-closed，已有账户登录不受撤销影响。上线前必须设置 `INVITE_EMAIL_ALLOWLIST`，并完成真实 OAuth/邮箱注册验收和名单变更审计。
- B03：Chat/Playground 从会话 callable 目录选择 exact model ID；加载、登出、错误、空目录及撤权状态阻止派发，公开发现模型不进入调用入口。待真实 Workspace/BYOK/Activity 浏览器链路验证。
- C06：移除 Responses streaming 501，接入真实上游 SSE、取消传播和终态 usage 结算。取消、断流或无可靠 usage 时保留 pending；待隔离 PostgreSQL 恢复测试、Worker 和真实 Provider 认证。
- 验证基线：全量 Vitest 131 文件/1081 项和 `typecheck:all` 通过；OpenAPI、OAuth、schema、migration runner、发布、发现和自动化契约检查通过。交叉审查发现的上游流清理、帧大小、Auto Router 和动态模型估价问题均已修复。

### EXEC-04：账号恢复、Structured Outputs SSE 与动态 Embeddings

状态：developing（本地实现和自动化测试通过，2026-09-10）；未进入 staging。对应 A02–A04、C04、C07。

- 账号：GitHub verified-email 门禁与 10 秒上游超时、Resend 验证邮件、找回/重置页面及 PostgreSQL 原子密码重置已完成；匿名接口统一响应并设最小时延。真实邮件、OAuth、数据库事务和部署配置仍需验收。
- Structured Outputs：SSE delta 保持实时，成功 finish/usage/DONE 在 JSON 或受支持 Schema 子集验证后发出；失败、取消、截断、非法协议和资源上限均有测试。缺失可靠 usage 保持 pending。
- Embeddings：动态 OpenRouter BYOK embedding 模型以 exact ID 接入，执行前按 user/Workspace/API Key 重查凭据；撤权不回退共享密钥，费用区分上游估算与平台扣费。
- 合并工作区全量 Vitest 138 文件/1169 项、`typecheck:all` 和 Cloudflare 生产构建通过。尚无真实 PostgreSQL、外部认证/邮件、真实 Provider 或 Worker 证据。

### EXEC-05：Workspace 调用隔离、Messages SSE 与 Embeddings 计费接线

状态：developing（本地实现、交叉审查和自动化测试通过，2026-09-10）；未进入 staging。对应 B03、C07、C08、F01、H04，并推进 EXEC-02 第三切片。

- Workspace：Dashboard handoff、callable catalog、Provider preflight、首方内部 Key 和 Chat 派发统一使用同一个经成员权限验证的 `workspace_id`；显式非法 scope fail closed，切换时取消旧请求并阻止 stale 响应覆盖。BYOK 可用性使用与实际派发相同的 Key hash/allowlist。
- Messages：实现 Anthropic 非流式与真正 SSE、tools/tool choice、`tool_use`/`tool_result`、严格串行 content blocks、cache usage、取消和 reader 清理；缺失可靠 usage 不伪造成功或零结算。
- Embeddings 计费：平台出资调用在 Provider 派发前持久化冻结 request/attempt；`Idempotency-Key` 按 owner/scope 派生稳定身份，状态转换使用 CAS，异常进入 `pending_reconciliation`，成功后关联 generation/usage/ledger 并关账。
- 交叉审查修复了重复派发/结算窗口、结算异常补偿、providerRequestId 污染、Messages block 顺序/null usage/tool error 丢失、预取消竞态、reader lock、缓存 token 重复计算，以及 Dashboard Workspace 链接遗漏。
- 合并工作区验证：Vitest 144 文件/1233 项、`typecheck:all`、OpenAPI、OAuth、billing schema 62 项、migration runner、release、discovery、automation 契约和 Cloudflare 生产构建全部通过。
- 限制：0073 未在隔离 PostgreSQL 执行；BYOK attempt、余额 reservation、进程崩溃后的自动 reconciler、真实 Provider/SDK/浏览器/Worker 验收均未完成，因此不能进入 release-ready 或 deployed。

### EXEC-06：Embeddings 余额预留、Legacy Text SSE 与 Workspace 房间隔离

状态：developing（本地实现、故障注入与交叉审查通过，2026-09-10）；未进入 staging。对应 G04/G06、C08、F02/H04。

- 平台 Embeddings：billing prepare 与 wallet hold 同一数据库事务，钱包行锁阻止并发透支；reservation、release、实际 debit 均为追加账目和稳定幂等键。失败、取消或平台失败转 BYOK 会先释放，成功按真实 usage 原子返还差额并扣费；可靠 usage 缺失时保留 hold 与 pending 状态。
- Legacy Text Completions：现有兼容路由接入真正 SSE，严格转换 choices/usage/finish、固定流 identity、终止 `[DONE]`；畸形、截断、非 SSE、取消与预取消均清理上游且不虚构结算。
- Chat 房间：localStorage、completion evidence、failure recovery 和 Dashboard handoff 按 user+Workspace scope；默认 Workspace 的服务端同步使用队列、epoch、Abort 和严格 `updatedAt` 条件，非法或超限批次整批拒绝。非默认 Workspace 当前 local-only，旧裸数组隔离等待显式认领策略。
- 多轮交叉审查修复了 ledger 行改写、并发 replay 释放他人 hold、prepare/hold 崩溃窗、fallback 遗留 hold、伪零 usage、畸形 SSE 误结算、reader lock、跨 scope 瞬时写入、迟到 GET/POST 和批量部分写入。
- 验证：Vitest 150 文件/1282 项、`typecheck:all`、OpenAPI 76 operations、OAuth、billing schema 62 项、migration runner、release、discovery、automation 契约和 Cloudflare 生产构建通过。
- 限制：0073 未应用；没有真实 PostgreSQL 并发与进程崩溃测试、后台自动对账、真实 Provider/SDK、浏览器或 Worker 证据，不能视为 staging、release-ready 或 deployed。

### EXEC-07：Chat 余额预留、Responses Tools 与 Workspace 房间持久化

状态：developing（本地实现、交叉审查和自动化测试通过，2026-09-10）；未进入 staging。对应 G04/G06、C05、F02/H04。

- 非流式 Chat：复用通用平台 reservation 深模块，按完整请求保守估算输入与最大输出授权；平台 fallback、转 BYOK、失败、可靠 usage 和未知成本分别 release/settle/pending，清理失败不覆盖已成功 BYOK 响应。流式 Chat 尚未接入预留。
- Responses tools：function tools/tool choice、并行 function call、function call output 和返回 item 接入共享 Chat runtime；call_id 状态机拒绝 orphan/重复/未完成批次，Responses 使用独立 billing surface 与幂等 namespace，不支持的专属控制明确失败。
- Workspace 房间：新增 expand-only 0074，`workspace_id` nullable 保留历史默认 scope，显式 Workspace 每次校验 membership；`deleted_at` tombstone、严格更新时间和批量原子校验阻止乱序同步与删除复活。
- 交叉审查修复了 Chat 漏算输入成本、平台转 BYOK 的 CAS 冲突、失败 attempt 假零成本、Responses 工具序列/跨端点幂等/伪零 usage，以及 DELETE 被旧 POST 或未来时间记录复活。
- 验证：Vitest 152 文件/1319 项、`typecheck:all`、OpenAPI 76 operations、OAuth、billing schema 62 项、migration runner、release、discovery、automation 契约和 Cloudflare 生产构建通过。
- 限制：0073/0074 未应用；未做真实 PostgreSQL 并发与进程崩溃测试、Chat SSE reservation、自动 reconciler、真实 Provider/SDK、浏览器或 Worker 验收。

### EXEC-08：Chat SSE 预留、Responses 多模态与 API Key Scope

状态：developing（本地实现、交叉审查和自动化测试通过，2026-09-10）；未进入 staging。对应 G04/G06、C05、H01/H04。

- Chat SSE：派发前创建 request/attempt 与 wallet hold；完整可靠 usage 加 `[DONE]` 才原子结算。取消、截断、读取异常、缺 usage 或已派发 fallback 异常均保留 hold/pending；只有所有 attempt 明确未派发才释放。
- Responses 多模态：支持有序 `input_text` 和 user `input_image`，限制 HTTPS URL、MIME、Base64 与尺寸；输入各层使用 allowlist，未认证字段和文件/音频/图片输出明确失败，Provider 图片内容不回显。
- API Key：session `/api/keys` 与 Dashboard 创建/读取/更新/禁用/撤销均携带并校验 exact Workspace，禁止迁移 scope；membership 在写事务内重验，revoke CAS 与 audit 同事务。
- 交叉审查修复了已派发 fallback 错误释放 hold、Responses 未知嵌套字段静默丢弃、`message.images` 泄漏，以及 Dashboard 跨 Workspace Key 管理、重复 revoke audit 和撤权 TOCTOU。
- 验证：Vitest 153 文件/1364 项、`typecheck:all`、OpenAPI 76 operations、OAuth、billing schema 62 项、migration runner、release、discovery、dashboard、automation 契约和 Cloudflare 生产构建通过。
- 限制：0073/0074 未应用；未做真实 PostgreSQL 并发/崩溃测试、自动 reconciler、真实 Provider/SDK、多模态浏览器或 Worker 验收。

### EXEC-09：持久账务恢复、Evidence tiers 与 Embeddings TPM

状态：developing（本地实现、交叉审查和自动化测试通过，2026-09-10）；未进入 staging。对应 G04/WP29、B02/B09、H02。

- G04/WP29：新增 expand-only `0075_inference_billing_reconciliation.sql` 与受控 worker/CLI seam。扫描超时 open/pending request 时以数据库时间计算 stale、lease 和 backoff；多 Worker 通过 `FOR UPDATE SKIP LOCKED`、lease owner、fencing token 和 attempt count 抢占。只有所有 attempt 可证明未派发才释放；成功 usage 必须唯一绑定 Provider request、attempt identity、冻结价格和追加式 ledger 后才结算。缺失 usage、已派发成本未知、结构冲突和重试超限分别 defer 或持久隔离到 `manual_review`，不猜零成本。
- B02/B09：discovered/eligible/live_verified 严格分层；列表和详情 fail closed，cache `observed_at` 保留来源时间，count 明确过滤/输入/去重/返回口径，OpenAPI 按端点限定 tier。live receipt 绑定 model、Provider、generation、usage 与 upstream request；没有真实 receipt 时保持 null。
- H02：新增 expand-only `0076_api_key_token_reservations.sql`，Embeddings 已接固定窗口的原子 TPM reserve/settle/release/pending。BYOK include/exclude 都保留幂等派发 marker，派发前重验 Key；平台 fallback、多 attempt、撤权/过期、409/429 和 unknown usage 有测试。数据库拒绝释放已派发的 TPM 或平台余额 reservation；Chat 与 Responses TPM 尚未接入。
- 本地证据：Vitest 157 文件/1419 项、`typecheck:all`、OpenAPI 76 operations、OAuth、billing schema 70 项、TPM schema 26 项、migration runner、release、discovery、dashboard、automation、stream accounting、ledger uniqueness 契约及 Cloudflare 生产构建全部通过。
- 限制：`0073`–`0076` 均未在真实 PostgreSQL 执行；没有真实 PostgreSQL 并发/崩溃恢复、真实 Provider、浏览器或 Worker 运行证据，也没有部署。仍须经过数据库、staging 和发布门，才能提升状态。

### EXEC-10：Chat/Responses TPM、账务环境隔离与邀请生命周期

状态：developing（本地实现、交叉审查和自动化测试通过，2026-09-10）；未进入 staging。对应 H02、G05、H07。

- H02：Chat 与 Responses JSON/SSE 采用 attempt 级 TPM identity；BYOK include/exclude、派发前撤权复查、Responses 复用 Chat 且不双预留、可靠 usage settle、取消/断流/缺 usage pending、未派发 release，以及409/429 headers 已覆盖。真实 PostgreSQL 跨实例并发仍待验证。
- G05：严格解析 `BILLING_ENVIRONMENT` 与 Stripe key mode，checkout/webhook/customer/回执/幂等键按 test/live 隔离；test 事件只写 test wallet，legacy_unknown 不进入任一可花余额或汇总。新增 expand-only `0077_billing_environment_isolation.sql` 与只读 cutover audit，配置缺失或不一致 fail closed。
- H07：新增邀请 accept/reject/revoke/expire、token hash、终态约束与审计；expand-only `0078_workspace_invitation_lifecycle.sql` 增加加密版本化 outbox，delivery CLI 使用 lease/fence、重试与 supersede 语义恢复投递。
- 本地证据：Vitest 163 文件/1453 项、`typecheck:all`、OpenAPI 76 operations、billing environment schema 14 项、TPM schema 26 项、billing schema 70 项，以及 migration runner、release、deployment、discovery、dashboard、workspace、automation、stream contracts 和 Cloudflare 生产构建全部通过。
- 限制：`0077`/`0078` 未执行；没有真实 PostgreSQL、Stripe、Resend、Provider、浏览器或 Worker 证据，也没有部署。Chat/Responses TPM 真实并发待验，状态保持 `developing`。

### EXEC-11：四项 P1 审查问题修复

状态：本地 `test-passed`（2026-09-12）；尚未进入 staging。详见 [P1 修复与验证](2026-09-12-p1-review-remediation.md)。

- G05：审查确认 0077 并未实际隔离旧可消费余额，上方 EXEC-10 对此的声明不成立。追加 0079，在保留历史账本和资金快照的前提下隔离未知余额；旧 hold 未解决时阻断迁移。真实 PostgreSQL 16 已验证消费拒绝、混合环境、负债、回滚、重放和并发。
- H07：终态转换原子作废 outbox；激活不再清除终态，显式重邀使用新的版本边界。十四项真实 PostgreSQL 生命周期回归通过。
- G04/G06/H02：适配器不再隐式重试；每次发送对应一次外层 attempt。Chat 实际输出 cap 与费用/TPM 授权一致，冲突别名和多结果请求提前拒绝。
- Standards 和 Spec 分别交叉复审，本批没有新增待修阻断。原全库 P2、历史资金核验以及真实 Provider/邮件/浏览器/Worker 验收仍待完成；未操作远端数据库或部署。
- 最终证据：166 文件/1491 项测试、两套类型检查、Cloudflare 构建，以及 OpenAPI/资金/TPM/迁移契约通过；独立 PG 资金切换、十四项邀请、九场景 Chat handler+PG+loopback 回归通过。前序平台费用未知时禁止再次平台派发，保留资金/TPM hold；完整多平台 fallback 待独立授权方案。

### 进度记录

`planned → ready → developing → test-passed → staging-verified → release-ready → deployed → observed`用于执行卡；功能四轴状态独立维护。blocked记录原因/影响/所需输入，不等于passed。

每次仅报告：当前执行卡及子能力ID、已完成/待验/阻塞、证据、实际投入/等待、下一步和偏差。关闭M1必须核对交付基线全部必需子项及真实组合，不靠父WP计数。

若进入GitHub执行跟踪，按[Issue约定](../../agents/issue-tracker.md)创建父主题与单行为子任务并保留ID/验收/依赖；本轮没有远程创建。源码事实维护在功能清单及子能力记录，生产事实仍维护在[current-state](../../agents/current-state.md)，本计划的阶段名称不表示发布已经发生。
