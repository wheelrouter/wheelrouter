# sub2api 重构再审：本轮真实讨论记录

日期：2026-09-16 开始，2026-09-17 完成。状态：**本轮十次真实往返完成，方案待用户审核，未批准实施。**

参与者：主 agent `/root`；独立挑战者 `/root/typescript_feasibility`。针对用户质疑上一版重构建议，本次重新进行十轮逐轮问答；仓库其他十轮纪要不计入本轮。以下是实际工具消息的摘要，不是预先编写的模拟对话。另一方逐轮证据见 [挑战者研究记录](2026-09-16-sub2api-refactor-red-team-evidence.md)。

范围：只读源码、修改评审文档。不修改应用、依赖、配置或数据库，不运行推理、支付或部署。历史测试结果不视为本方案验收。

## 第 1 轮：是否把三个选择绑在了一起

- 主 agent 质疑：仅因“自己的品牌、对外服务”，是否足以推出受控 fork、Go 客户账务和 Better Auth 登录？要求提出竞争方案。
- 挑战者反驳：core 业务权威来自既有 R03，而非自营这句话；Better Auth 是上一版新建议。Go 当前耦合账务不证明领域上必须如此；TS 已有真实财务资产。提出 TS 客户业务 + Go 执行的 B0 候选，但内部重试证据与双重准入是致命风险。
- 主 agent 处理：保留 B0 为需要显式改变产品方向的备选，不作为默认；它不能让原生 Vue 直接管理同一客户订单和余额。
- 证据：consumer implementation plan 的 R03；`src/lib/sub2api.server.ts:23`；core `openai_gateway_service.go:443`；TS Reservation/Settlement 源码。

## 第 2 轮：原生登录是否真的改动更小

- 主 agent 主张：先完成原生 core 整合，不预设 fork。询问原生登录、Better Auth + OIDC、自造 exchange 的修改面及选择规则。
- 挑战者反驳：core 少改不代表全产品少改。`session.server.ts:5` 和产品外键仍依赖本地主体；原生路线必须兼容历史、权限和已有登录方式。OIDC 尚未装配，自造 exchange 增加独立安全协议。
- 共识：原生路线作为首个验证候选，以同一“登录→历史→Chat→后台停用→过期恢复”场景衡量；具体身份兼容失败才对比标准 OIDC。自造 exchange 退出默认计划，不能按邮箱认领历史或共享密码。
- 证据：`src/lib/auth.ts:61`、`src/lib/session.server.ts:5`、core `server/routes/auth.go:181`。

## 第 3 轮：不能把客户收费当供应商实付

- 主 agent 质疑：`ActualCost` 是倍率后的收费额，缺价记零不能证明上游成本为零；已知客户价目和用量时，上游成本 unknown 是否一定阻塞客户扣费？
- 挑战者回应：独立客户定价原则上可以与供应成本分别确认，成本加成定价则不能；但现有 TS reconciler 要求 Attempt 成本已知，改变它属于待审核契约变更。指出缺价、金额语义、并发预算、任务持久恢复、订阅/余额互扣五处需有验收。
- 主 agent 处理：接受语义纠正；本期不自动分离结算终态、不放松 Unknown Cost/Reservation 要求。不复制整套 TS 账本到 Go；也不直接删除负余额 UPDATE 掩盖已发生费用。
- 证据：core `billing_service.go:201`、`:1616`、`usage_billing_repo.go:243`、`openai_gateway_record_usage_test.go:346`；TS `reconciliation.server.ts:174`、`:253`。

## 第 4 轮：BFF 会不会重新长成一套网关

- 主 agent 质疑：聊天历史、内部 Key、双击防重和失联恢复都放 BFF，会否再造网关？追加证据：core 不直接采纳入站 `X-Client-Request-ID`，不能假设传头就能查询失联请求。
- 挑战者回应：Identity 管会话；ProductInteraction 管历史、发送指纹、Key 引用；core 管授权、执行和财务。Key 创建幂等有装配/TTL限制，不是推理幂等；头前断线需可信持久关联，否则只能如实 unknown。撤销 Key 不自动补发，派发 lease 过期不重发。
- 主 agent 处理：接受职责和状态原则；预存随机 custom_key 只是待验证候选，不写入既定设计。原生关联先验证，有缺口才补最小 Interface；无法精确恢复不能宣称商业链路验收完成。
- 证据：core `api_key_handler.go:220`、`idempotency_helper.go:24`、`client_request_id.go:19`、`gateway_usage_billing.go:206`。BFF 状态拟为 accepted / dispatching / streaming / completed / failed_known / unknown；状态名不是现成实现。

## 第 5 轮：用户选模型，后台却按组收费

- 主 agent 质疑：同一模型可能有余额/订阅两条路径；不让用户选 group，如何不因缓存、Composite 和在途改价错账？订阅不可后置。
- 挑战者反驳：model→group 不足，必须带资格、收费政策及版本。Composite 不是订阅合并器，请求时间不等于完整 Price Snapshot。原生 PaymentIntent 不证明周期扣款；固定期手动续购也只能作待批准建议。
- 共识：core 每次裁决资格，前台显示套餐包含/按量价，隐藏内部组；验同模型双路径、临界额度并发、缓存过期、改价、Composite 和重复续购/退款。缺失规则先回溯已确认记录，不重新询问全部需求，也不自定钱包兜底。
- 证据：core `api_key_auth.go:193`、`gateway_request_pricing.go:14`、`gateway_usage_billing.go:742`、`:768`、`stripe.go:94`。

## 第 6 轮：隐藏设置不是权限控制

- 主 agent 质疑：保留排障入口和 Vue，仅做小型运营查询；隐藏按钮、通配代理、原生 DTO、停用与故障时读历史分别有什么风险？
- 挑战者回应：服务器必须验证环境/操作者/对象归属；原始 DTO 可含完整 Key 和供应凭据。通配代理不可接受。产品不能把持久 link 当实时权限；停用不删除证据，故障不冒充正常或已停用。
- 主 agent 处理：采纳固定路径/方法/字段白名单和角色隔离；敏感历史读取也不得绕过已知停用。权限策略无法确认时 fail-closed；保留数据不等于允许读取。
- 证据：`sub2api-user-link.server.ts:175`；core `dto/mappers.go:80`、`jwt_auth.go:71`、`api_key_auth.go:148`。

## 第 7 轮：写进数据库不等于远端也原子提交

- 主 agent 主张：沿用 Node 本地与 Workers 目标，独立 core；用现有数据库管理会话版本和待处理关联。要求用两个崩溃窗口反驳“有 DB/CAS 就可靠”。
- 挑战者回应：core 已轮转但 BFF 未保存新 Token 时，CAS 找不回凭据，未验证 receipt 前只能重登；新 Token 已落库而浏览器丢响应才可自动恢复。core 已接收、BFF 丢头时只能查询精确证据或 unknown，outbox 不保证恰好一次。
- 共识：明确自动恢复、重登和人工处理边界；10 并发按首期模型/长度/收费组合测首 token、SSE、取消、隔离、槽位和账务，Node 与真实 Workers HTTPS 路径分别验，不能承诺全模型容量或可用性 SLO。
- 证据：core `auth_service.go:1847`；此前关联和计费源码。

## 第 8 轮：为“重写”提出最强反方论点

- 主 agent 要求：挑战保留两种语言与两套 schema 的长期成本，提出何时值得 fork/抽内核/全 TS，不能无期限搁置。
- 挑战者反驳：若每个需求都同步两套主体/报价/恢复状态，Adapter 就泄露 core 细节，保留 Go 也必须证明收益。提出 L0 配置、L1 产品适配、L2 明确 core 缺口补丁、L3 结构改造的证据门槛。
- 共识：在身份切片、完整商业切片及首次升级演练各复评一次。原始 `.source` 保持可复现；首个必要 core 修改再建立可追踪补丁/fork，固定版本、schema 与镜像并保留许可说明。换品牌或语言不消除许可义务。
- 证据：`integrations/sub2api/fetch-source.py:16`、`:25`；固定源码 LICENSE/README。不是法律意见，也不是已创建 fork。

## 第 9 轮：直接反审实施包，避免无限调研

- 主 agent 提交实际 proposal，要求找依赖循环、资金补丁晚于聊天、人工 unknown 责任和旧接口遗漏，不再泛列风险。
- 挑战者指出四项：W0 缺收口条件；W1 首个可见交付等全部身份选型；W2 只要求 usage 可能让零计费错误过关；人工处理缺责任，旧入口含自动充值/API aliases/恢复作业未显式列全。
- 主 agent 已修改：W0 每项分类并标责任/V编号即交首版；W1a 当前诊断与 W1b 统一登录拆开；W2 先用隔离资金/受控上游证明授权、唯一付款、pending 与扣款，再和 W3 支付集成；W4 随行阻断补丁。补旧入口直调负例，unknown 记录 owner、下次核对、证据和结案依据，不以工单冒充财务结案。
- 第一个可见交付：W1a 的准确连接状态和同主体恢复，不冒充普通用户统一登录已完成。
- 证据：本版方案 W0–W4/V01–V12；`src/routes/api/chat/completions.ts:22`、`src/routes/api/keys.ts`、`src/routes/api/billing/auto-top-up/attempt.ts` 与既有写账入口。

## 第 10 轮：完整修改稿最终反审

- 主 agent 回传第九轮实际修改后的整稿，请挑战者重新阅读，检查越过已定需求、放宽收费、删除功能或把未证能力写成完成；要求给最强残留反例及 Go/No-Go。
- 挑战者结论：可交用户审核，不可视为可上线。前四项已落入正文，未发现擅改 R01–R10/后置订阅/换钱包兜底。要求两项收口：明确继承现有授权上限与 Reservation；在 V11 注入“core 扣费已提交但 usage 未落库即崩溃”。
- 主 agent 已核对源码并纳入：`usage-billing-terms.ts:123` 的授权上限不重开成可选政策；core `gateway_usage_billing.go:856` 应用扣费、`:874` 写 usage 的窗口必须验证。同步 fallback 不等于进程崩溃恢复。
- 最强残留反例：上述崩溃再遇 BFF 丢失关联头，客户余额已下降、本地仅有 dispatching。找不到可信持久关联则 V05/V11 不通过，不能以正常聊天/支付/10 并发或工单生成代替；这可触发 L2，不直接证明需全量重写。
- 最终交付：[修改与优化方案](2026-09-16-sub2api-refactor-reassessment-proposal.md)。Go 是交用户审核路线；No-Go 是关键计费/权限/恢复没有证据仍进入商业发布。本轮到此结束，只修改研究与方案文档。
