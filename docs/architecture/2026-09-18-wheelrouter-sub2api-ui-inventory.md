# WheelRouter：Sub2API 全功能 UI 范围盘点（评估稿）

日期：2026-09-18。状态：**仅静态源码评估、待审核；未开发、未运行验收**。

目标依据：WheelRouter 是独立自营产品，不依赖另一个 Sub2API 产品及账号 Connect；以其全部现有功能为范围，复用或移植源码，避免从零实现同类能力。本文不批准具体迁移路线，不变更业务代码、配置、数据库或服务。

## 1. 样本与计数口径

- 本地 Sub2API 源码 HEAD：`881f3202694c6bc932446931a30c27d9675178b9`。这是本地样本，不声明为上游最新版本。
- [原生路由定义](../../integrations/sub2api/.source/frontend/src/router/index.ts)静态统计：**64 个路由记录、60 个页面组件路由、4 个重定向**；含 **27 个 `/admin` 路径**（24 个页面、3 个重定向）。别名、模态框、设置页签不是额外一级页面；404 不是业务功能。
- 将初始化、用户端、管理端整理为 **37 个一级功能族：1 个初始化 + 14 个公共/用户族 + 22 个管理族**。这是可见业务范围分组，**不是 37 个接口，也不是全部原子需求数**。
- [README Features](../../integrations/sub2api/.source/README.md)只概括账号、Key、计费、调度、并发、限流、支付和管理等，不足以代表完整范围。路由、页面、API 客户端、设置和模态框共同构成基线。
- 当前 WheelRouter 对应项主要定位于 [React dashboard](../../src/routes/dashboard.tsx)、`src/routes/`、`src/components/` 及相关业务模块。“部分对应”只证明源码有相关入口/逻辑，**不证明行为、数据口径、权限、异常恢复或生产可用性等价**；“未见等价”指本次定向核对未发现，并非对所有文件作不存在证明。

表中原生路径以 `integrations/sub2api/.source/frontend/src/` 为根；WheelRouter 路径以应用根为根。每项均为 **S（静态待验证）**。

## 2. 初始化与公共/用户功能：15 族

| ID | 功能族（均为 S） | 原生源码证据 | WheelRouter 当前对应 / 待补范围 |
|---|---|---|---|
| P01 | 首次安装与初始化 | `views/setup/SetupWizardView.vue`，`api/setup.ts`；路由 `/setup` | 现有部署与数据库 readiness 不是同等安装向导；管理员初始化、已安装状态、失败恢复需保留 |
| U01 | 首页与模型广场 | `views/HomeView.vue`、`ModelPlazaView.vue`，`api/modelPlaza.ts` | 已有 React 首页、Models、模型详情、Providers；需统一可调用目录、价格及可见权限，不把公开目录视作已接入 |
| U02 | 注册、登录、验证与找回 | `views/auth/`，`api/auth.ts`，`router/index.ts` | `src/lib/auth.ts` 已有 Better Auth、Google/GitHub，另有钱包认证；不是原生所有身份方式等价迁移，且仍存在 Sub2API link 流程 |
| U03 | 资料、账号安全与身份管理 | `views/user/ProfileView.vue`，`api/user.ts`、`totp.ts`、`passkey.ts` | `account-profile-editor.tsx`、dashboard profile/preferences 有部分资料能力；原生 TOTP、Passkey、通知邮箱、身份增删与敏感操作重认证需逐项映射 |
| U04 | 用户仪表盘、余额/额度、公告 | `views/user/DashboardView.vue`，`api/announcements.ts`、`user.ts` | dashboard overview/credits/notifications 和 `sub2api-account-summary.tsx` 有部分对应；后者仍依赖外部核心身份，不是统一账户完成 |
| U05 | API Key 全生命周期及 Key 用量查询 | `views/user/KeysView.vue`、`views/KeyUsageView.vue`，`api/keys.ts` | React api-keys/mgmt-keys、`src/routes/api/keys.ts` 等已有实现；须比对分组、额度、过期、限额、IP/模型约束以及独立 Key 查询权限 |
| U06 | 用户调用记录与统计 | `views/user/UsageView.vue`，`api/usage.ts` | Activity/Logs、`activity-analytics-panel.tsx` 已有；调用状态、费用、缓存/推理 token、失败记录可见性等需同源验收 |
| U07 | 兑换码兑换 | `views/user/RedeemView.vue`，`api/redeem.ts` | `src/routes/redeem.tsx`、`src/lib/credit-promo.server.ts` 有相关能力；码类型、余额/订阅发放及幂等需比对 |
| U08 | 邀请推广、返利与转余额 | `views/user/AffiliateView.vue`，`api/user.ts` 的 affiliate/transfer 方法 | Workspace 成员邀请不是商业返利；未见同等用户推广及返利转余额界面 |
| U09 | 可用渠道及渠道状态 | `views/user/AvailableChannelsView.vue`、`ChannelStatusView.vue`，`api/channelMonitor*.ts` | Providers/Status 和 provider health 有相关能力；不等价于按用户可用分组展示及原生主动探测历史 |
| U10 | 我的订阅与额度周期 | `views/user/SubscriptionsView.vue`，`api/subscriptions.ts` | Credits/billing 与外部核心摘要不是同等订阅管理；需完整保留有效期、窗口用量、分组权益 |
| U11 | 购买/充值和多支付交互 | `views/user/PaymentView.vue`、`PaymentQRCodeView.vue`、`StripePaymentView.vue`、`StripePopupView.vue`、`AirwallexPaymentView.vue`，`api/payment.ts` | `credits-payment-actions.tsx` 与 Stripe checkout 有部分对应；易支付/直连支付宝/微信、Airwallex、扫码/JSAPI/弹窗、渠道限额及币种不可漏掉 |
| U12 | 我的订单、支付结果及状态恢复 | `views/user/UserOrdersView.vue`、`PaymentResultView.vue`，`components/payment/paymentFlow.ts` | billing history/receipts 有部分对应；订单状态机、等待/取消/超时、支付回跳、补单结果需等价，不能只保留成功页 |
| U13 | 批量图片任务 | `views/user/BatchImageGuideView.vue`，`api/batchImage.ts` | 当前图片/Files 能力不能视为此任务系统的替代；原生页面虽叫 Guide，实际有创建任务、父子任务、详情、ZIP 下载、批量选择与删除记录 |
| U14 | 法律文档与自定义页面 | `views/public/LegalDocumentView.vue`、`views/user/CustomPageView.vue`，设置中的协议和 custom menu | 已有 Terms/Privacy/Docs；动态法律文档、登录协议确认、配置化自定义菜单/页面/iframe 扩展需迁移或明确等价实现 |

## 3. 管理端功能：22 族

| ID | 功能族（均为 S） | 原生源码证据 | WheelRouter 当前对应 / 待补范围 |
|---|---|---|---|
| A01 | 全平台经营仪表盘 | `views/admin/DashboardView.vue`，`api/admin/dashboard.ts` | 用户/Workspace 概览不能替代全平台管理；未见等价管理员概览入口 |
| A02 | 实时运维、告警与运行配置 | `views/admin/ops/OpsDashboard.vue` 及 `components/`，`api/admin/ops.ts` | React observability、Status 有相关展示；原生吞吐/延迟/并发/错误/切换率、请求详情、系统日志、告警规则与邮件、runtime 设置仍需承接 |
| A03 | 管理操作审计 | `views/admin/AuditLogView.vue`，`api/admin/audit.ts` | 存在部分 key/billing audit；未见覆盖全平台操作者、对象、敏感动作的等价管理 UI |
| A04 | 用户运营管理 | `views/admin/UsersView.vue`，`components/admin/user/`，`api/admin/users.ts`、`userAttributes.ts` | Workspace 成员/RBAC 不等价；创建/批量编辑、余额调账历史、API Keys、允许分组/替换、平台配额、用户属性需保留 |
| A05 | 分组、权益、费率与调度策略 | `views/admin/GroupsView.vue`，`components/admin/group/`，`views/admin/groups*.ts` | Workspace routing/presets/guardrails 有交集；复合平台分组、专属倍率/RPM、利润控制、模型范围、推理策略、Codex manifest 等未见完整等价管理面 |
| A06 | 渠道、模型映射及价格配置 | `views/admin/ChannelsView.vue`，`components/admin/channel/`，`api/admin/channels.ts` | Providers/BYOK/模型价格展示部分对应；不能替代渠道编辑、时间价格区间、模型计价和多模态价格规则 |
| A07 | 主动渠道监控与模板 | `views/admin/ChannelMonitorView.vue`，`components/admin/monitor/`，`api/admin/channelMonitor*.ts` | provider health/preflight 部分对应；计划探测、选 Key/账号、请求模板、检查模式、运行结果和公开展示需承接 |
| A08 | 上游账号池完整生命周期 | `views/admin/AccountsView.vue`，`components/account/`、`components/admin/account/`，`api/admin/accounts.ts` | React BYOK 是用户/Workspace 凭证管理，不是完整平台账号池；批量创建/编辑、导入/导出/OAuth、刷新/重新授权、配额探测、暂停调度与恢复、测试和统计需移植 |
| A09 | 代理/IP 管理 | `views/admin/ProxiesView.vue`，`components/admin/proxy/ImportDataModal.vue`，`api/admin/proxies.ts` | 未见等价平台代理池 UI；协议、IPv6、鉴权、测试、导入导出、账号关联与回退恢复需覆盖 |
| A10 | 订阅分配及批量维护 | `views/admin/SubscriptionsView.vue`，`components/admin/subscription/` | 用户钱包/Workspace budget 不等价；分配、续期/变更、批量动作及用户用量关联需保留 |
| A11 | 公告编辑、定向投放、阅读状态 | `views/admin/AnnouncementsView.vue`，`components/admin/announcements/` | Notifications 偏好不等价于运营公告发布；未见等价平台编辑与阅读追踪 UI |
| A12 | 兑换码发行与管理 | `views/admin/RedeemView.vue`，`api/admin/redeem.ts` | 用户兑换已有相关能力；管理员批量发行、更新、查询与权益类型需单独承接 |
| A13 | 优惠/促销码管理 | `views/admin/PromoCodesView.vue`，`api/admin/promo.ts` | `credit-promo*` 有相关机制；发行条件、限制、奖励和管理页面须逐项核对，不能与兑换码合并丢失语义 |
| A14 | 风控策略与处置 | `views/admin/RiskControlView.vue`，`api/admin/riskControl.ts` | Workspace guardrails/Key 风险处理有交集；全平台风控主体、事件、封禁/恢复与配置不是现有页面的同义功能 |
| A15 | 提示词审计 | `features/prompt-audit/PromptAuditView.vue`、`components/{PolicyPanel,EndpointPool,EventWorkspace,RuntimeOverview}.vue` | 未见等价平台 Prompt 审计控制台；策略、审计端点池、事件明细、删除/保留及运行状态需纳入，而非只复制菜单 |
| A16 | 全平台用量检索、导出与清理 | `views/admin/UsageView.vue`，`components/admin/usage/`，`api/admin/usage.ts` | Activity/Logs/export 有用户侧交集；全平台多条件检索、排名、导出进度、清理权限与保留策略需承接 |
| A17 | 推广邀请、返利及转账管理 | `views/admin/affiliates/`，`api/admin/affiliates.ts` | Workspace invitation 不是 affiliate；未见等价管理 UI。三个子路由都应保留 |
| A18 | 支付经营分析 | `views/admin/orders/AdminPaymentDashboardView.vue`，`components/admin/payment/*Chart.vue` | 用户 billing-ops 不等价；全平台收入、方式分布、Top users 与多币种汇总需保留 |
| A19 | 订单管理、补单和退款 | `views/admin/orders/AdminOrdersView.vue`，`components/admin/payment/AdminRefundDialog.vue`，`api/admin/payment.ts` | Stripe webhook audit/用户 receipts 有相关底层逻辑；管理员取消、retryRecharge、退款/查询、扣余额选项与失败恢复需明确迁移 |
| A20 | 可售套餐管理 | `views/admin/orders/AdminPaymentPlansView.vue`、`PlanEditDialog.vue` | 未见等价平台套餐编辑 UI；权益、价格/币种、有效期、展示及排序不能只留静态 Pricing 页 |
| A21 | 扩展插件安装与运行管理 | `views/admin/PluginsView.vue`，`api/admin/plugins.ts` | React dashboard plugins/`gateway-core/plugins.ts` 为另一套扩展概念；原生 `.s2plugin` 包上传、版本/兼容性、配置、启停及状态需兼容性决策 |
| A22 | 系统设置及备份恢复 | `views/admin/SettingsView.vue`、`BackupView.vue`，`api/admin/settings.ts`、`backup.ts` | React preferences/settings 是用户或 Workspace 设置；不是原生 9 页签平台控制台，细项见下节 |

## 4. 容易漏掉的功能与状态

### 4.1 系统设置不能计为“一个表单已迁移”

[SettingsView](../../integrations/sub2api/.source/frontend/src/views/admin/SettingsView.vue) 的 9 个页签明确为 `general / agreement / features / security / users / gateway / payment / email / backup`（源码约 8928 行起）。必须分别建立字段与行为清单：

- 通用品牌、首页内容、后端模式、API/前端 URL、自定义菜单/端点与表格设置。
- 登录协议的多文档、版本/更新时间、确认方式；动态法律页。
- 功能开关：订阅、模型广场、可用渠道、监控及其可见数据、插件、返利、错误请求可见性。
- 注册开关/邮箱域名白名单与配额、邀请码、密码重置；TOTP、Passkey RP/origin、session binding、step-up、审计保留。
- 身份提供方：GitHub、Google、LinuxDo、钉钉、微信多场景、OIDC；验证组件还包括 Turnstile、腾讯、阿里验证码。只有配置和源码，不代表租户凭证有效或平台已批准上线。
- 默认余额、并发、用户 RPM、平台配额、初始订阅；返利比例、冻结、期限、单邀请人上限与管理员充值政策。
- 调度权重/粘性/订阅优先、fallback、模型映射、客户端版本限制、Codex manifest/指纹字段、请求 metadata/headers、Claude 系统提示/cache control、失败处理与 TLS 指纹配置。
- 支付供应商实例/渠道、负载策略、币种与汇率、费率、限额、订单超时/待支付上限、取消频率、二维码/跳转行为。
- SMTP、邮件模板、测试/通知；低余额、订阅到期、账号额度提醒。
- 备份不是仅下载按钮：[backup API](../../integrations/sub2api/.source/frontend/src/api/admin/backup.ts) 含 S3 配置/连接测试、定时计划、创建/列表/下载/删除、密码确认恢复，以及**图片存储配置**。

以上字段是迁移兼容性评估对象，未建议默认启用所有敏感功能；对外开放需要安全、数据保留及上游服务条款评审。

### 4.2 “账号 OAuth”与“用户登录”是两类功能

[OAuthAuthorizationFlow](../../integrations/sub2api/.source/frontend/src/components/account/OAuthAuthorizationFlow.vue) 为**运营方管理上游账号凭证**，不是客户连接 WheelRouter 账号。静态源码包含手工授权、cookie、refresh token、移动 refresh token、session/access token、Codex session/agent identity/PAT 等分支；各平台适用分支不同，不可视为每个平台全部支持。

[admin/accounts API](../../integrations/sub2api/.source/frontend/src/api/admin/accounts.ts) 还包含 CRS 预览/同步、导入导出、批量凭证更新、重新授权、隐私设置、主动/被动配额刷新、OpenAI quota/reset、Spark shadow、上游计价探测、Ollama Cloud 用量 session 等。客户界面取消 Connect，**不等于删除合法的运营方上游 OAuth/导入功能**。复制凭证处理代码前必须复核加密、日志脱敏、授权、导出与撤销；本次未读取实际凭证。

### 4.3 路由、菜单和可见性不是完整验收

- 原生路由含 `requiresPayment / requiresRiskControl / requiresSubscription` 和后台模式检查；不能从当前截图没菜单推断功能不存在，也不能只恢复菜单就视为权限完成。
- `BatchImageGuideView` 是任务管理页，不应被误归类为一篇文档。
- `/payment/result`、Stripe/Airwallex/popup 回跳不要求普通页面登录的分支需要独立访问授权/订单归属审核，不能机械套统一登录重定向。
- 复制、批量全选、部分导入成功、禁用/过期、重认证、配额重置、退款待定、请求失败、告警确认、备份恢复等状态必须进入验收。所有外部回调与付费/发送副作用当前均未测试。
- WheelRouter 现有公开发现、OpenRouter 风格页面、Workspace、Chat/Fusion/Files、钱包登录等是已有增量能力；“覆盖 Sub2API 全功能”不应自动删除这些自身资产。

## 5. 两种 UI 路线的评估边界（均未批准）

| 维度 | 暂时保留所继承的 Vue UI | 迁移到现有 React UI |
|---|---|---|
| 可复用范围 | 直接保留页面、表单、状态处理、API 客户端、测试及语言包，功能遗失风险较低 | 复用业务语义、契约、数据模型和测试场景；`.vue` 不是可直接作为 React 组件使用的资产 |
| 必须改的工作 | 自有源码/构建/发布、统一品牌/导航、单一身份和权限、地址/回调及路由归属；不能靠用户 Connect 拼接 | 同左；额外重写 60 个路由页面的交互对应、37 功能族及隐藏状态，拆解大表单与组件；页面数不是工作量估算 |
| 集成成本 | 两套前端运行时/路由/设计系统可暂存，但需要明确隔离与一致体验；同域反向代理不自动完成数据/身份融合 | 同一 React/TanStack 交互体系较一致，但身份与账务融合仍是独立后端工程，换 UI 框架本身解决不了 |
| 验证成本 | 继承测试仅作为基线，仍重测自有部署和统一身份后的完整流程 | 除同等业务回归，还需组件/键盘/响应式/中英文/加载失败等重写回归 |
| 何时可称独立产品 | 源码、构建、发布、数据和认证由 WheelRouter 管理，运行时不再调用一个独立原版 Sub2API 产品；需同时履行源码许可证义务 | 同左；全 React 不是“独立”的必要法律/技术条件，但可作为最终产品技术栈目标 |

无法根据静态页面数给可靠工期。若决定全 React，建议先把本清单展开为逐功能契约和状态验收，再估算；若决定 Vue 暂态，也要明确用户可接受的界面边界和退出条件，**不能当作已同意的长期方案**。

## 6. 下一步评估交付（不是开发指令）

1. 每族登记：原生入口/操作 → API/权限 → 数据表/任务 → 当前对应 → 迁移策略 → 正常/异常验收；特别补全 A08/A22 隐藏分支。
2. 确认一套产品身份与账务事实源，再决定前端调用契约；当前 `sub2apiUserLink`/双会话结构仅是待替换现状，不应延伸成目标架构。
3. UI 迁移与核心源码继承分开估算；用户决定“全部功能范围”不等于已经选择“全部重写成 TypeScript/React”。
4. 将全范围标为已盘点、未验收；切勿用已有 Vue 页面、React 相似文案或单次登录成功替代功能完成证据。

本次只读源码并写本文档；未运行服务、测试、付款/上游请求或备份，未改业务实现。源码许可、后端全量协议/任务及数据库迁移由并行架构评估补充，本清单不代替它们。
