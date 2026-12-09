# WheelRouter：Sub2API 后端全功能继承盘点

日期：2026-09-18。状态：源码静态核查，供架构审核；不是实现完成或商业验收报告。

## 基线与口径

- 用户目标是自主 WheelRouter 产品，不再让终端客户通过 Connect 绑定另一套 Sub2API 账号；Sub2API 的全部功能纳入最终继承范围，不因迁移成本先行删减。
- 本次源目录为 `integrations/sub2api/.source/backend/`（下文简称 **B/**）；源 checkout HEAD 为 `881f3202694c6bc932446931a30c27d9675178b9`。读取时该 checkout 没有 tracked 修改；未获取远程最新版本，不能把此基线等同于上游最新发行版。
- 一级能力按产品职责归并为 **31 个功能族**，依据全部主要路由注册器、handler 聚合、服务与实体/SQL 迁移交叉盘点，不以 README 菜单代替源码。一个功能族并不等于一个独立服务或一次交付。
- 已检查入口：`B/internal/server/router.go:126`、`B/internal/handler/handler.go:9`、`B/internal/server/routes/{auth,user,admin,payment,gateway,model_plaza,common}.go`，以及 router 额外挂载的 `B/internal/handler/page_handler.go`、首次安装入口 `B/internal/setup/handler.go`。
- 表内“复用”指在 WheelRouter 自有源码和发布链中保留并维护实现，不指继续把 Sub2API 当外部运行系统调用；“重构”指明确边界/契约/迁移，不能误解为全部翻译成 TypeScript。
- 本次没有读取运行配置或秘密，没有启动服务、安装依赖、执行测试/迁移、发起模型/支付/备份请求。所有功能均为 **静态发现、运行未验证**；测试文件存在也不代表测试通过。

## 当前产品冲突索引

| 编号 | 必须统一的事实与约束 | 当前源码证据 |
| --- | --- | --- |
| C1 身份 | WheelRouter 现有 Better Auth 字符串用户 ID/会话；Sub2API 为整型 user ID、JWT/refresh token 与自身身份表。现存绑定表是过渡桥，不能成为最终主体模型。禁止按相同邮箱自动合并。 | `src/db/schema.ts:45`、`:150`、`:164`；`B/ent/schema/user.go`、`B/internal/server/middleware/jwt_auth.go`、`B/ent/schema/auth_identity.go` |
| C2 所有权 | WheelRouter Key/内容带 workspace/creator；Sub2API Key 主要指向 user/group。Group 是供给与计费分组，不能直接当团队 Workspace。 | `src/db/schema.ts:210`；`B/ent/schema/api_key.go:39`、`B/ent/schema/group.go` |
| C3 财务 | 当前钱包/账本用 micro-USD 且区分 test/live/legacy；Sub2API balance/quota 用 NUMERIC(20,8)，结算命令有请求指纹和量化。不能双写两套余额，不能把小数 8 位直接截到 6 位，也不能把测试资金迁成可消费真金。 | `src/db/schema.ts:1265`、`:1319`；`B/ent/schema/user.go:42`、`B/internal/service/usage_billing.go:19`、`B/internal/repository/usage_billing_repo.go:22` |
| C4 协议与产品 | WheelRouter 已有 OpenRouter 风格目录、BYOK、路由、归因、workspace policy；Sub2API 采用不同 DTO/模型映射/渠道及账号池。需一个产品契约和一条实际执行链，不能仅给旧 API 换 URL。 | `src/lib/gateway-core/`、`src/lib/provider-adapters/`、`src/lib/ai/`；`B/internal/server/routes/gateway.go` |
| C5 运行方式 | 项目目前以 Workers 为生产目标；Sub2API 的 Go 服务含常驻任务、Redis、WebSocket 池、本机插件进程、文件及 pg_dump/psql。不是只迁几个 HTTP handler 就能等价运行。 | `AGENTS.md` Current Stack；`B/go.mod`、`B/cmd/server/main.go:130`、`B/cmd/server/wire.go:145`、`B/internal/service/plugin_runtime.go:34`、`B/internal/service/backup_service.go:763` |
| C6 安全与发布 | 品牌独立不能移除版权/许可证，不能继续使用上游更新源覆盖自有构建；安全日志、凭证、提示词、备份、插件需同一权限及审计边界。 | `B/internal/service/update_service.go:29`、`B/internal/server/routes/admin.go:626`、`:752`；许可证由主架构/许可核查另行判定 |

## 全部一级功能族

所有行状态相同：**源码已发现；运行、供应商可用性及完整功能等价均未验收**。引用路径均相对本仓库；B/ 展开见上文。

| # | 功能族及纳入范围 | 主要源码证据 | 推荐继承/重构方向；当前冲突 |
| --- | --- | --- | --- |
| 01 | 客户注册、登录、密码找回、邮箱验证、OAuth/OIDC、待完成注册及身份解绑；已见 GitHub、Google、LinuxDo、微信、钉钉入口 | `B/internal/server/routes/auth.go:33`；`B/internal/service/auth_service.go`、`identity_service.go`、`auth_pending_identity_service.go`；`B/ent/schema/auth_identity.go` | 保留身份验证流程，统一成一个 WheelRouter 主体与会话体系；补齐现有 SIWE/钱包身份迁移，不能另留 Connect。C1 |
| 02 | TOTP、Passkey、敏感操作 step-up、会话绑定、刷新/撤销与认证入口限流 | `B/internal/server/routes/user.go:51`；`B/internal/service/{totp_service,passkey,session_binding}.go`；`B/internal/server/middleware/{step_up,session_binding}.go`；`B/migrations/191_passkey_credentials.sql` | 复用安全机制及测试语义；统一浏览器 cookie/JWT、RP ID/origin、撤销与管理员提升权限，不降级为“只要已登录”。C1/C6 |
| 03 | 客户资料、启停/软删除、角色、用户并发/RPM/平台额度、允许分组、自定义属性、通知邮箱 | `B/internal/server/routes/user.go:30`、`admin.go:300`；`B/internal/service/{user_service,user_attribute_service}.go`；`B/ent/schema/{user,user_platform_quota,user_attribute_definition}.go` | 保留全部运营能力；新增/映射 workspace 成员角色及所有权，区分客户身份和上游供给账号。C1/C2 |
| 04 | API Key CRUD、有效期、IP 白/黑名单、额度、多时间窗消费限制、Key 认证缓存及管理员改组 | `B/internal/server/routes/user.go:80`、`admin.go:186`；`B/internal/service/api_key_service.go`；`B/internal/server/middleware/api_key_auth.go`；`B/ent/schema/api_key.go` | 统一 Key 发放/撤销/哈希与兼容策略，保留现有 `sk-agw_` 客户使用路径及 workspace 隔离；不得同时由两套 Key 权威验证。C1/C2/C4 |
| 05 | 分组、专属/公开权限、排序/复制、容量、模型白名单、用户倍率/RPM、复合模型路由 | `B/internal/server/routes/admin.go:327`；`B/internal/service/{group_service,group_capacity_service,composite_route_resolver,group_model_allowlist}.go`；`B/ent/schema/{group,composite_model_route,user_allowed_group}.go` | 保留为供给/计费域对象，复合路由需一并保留；显式与 Workspace/套餐的关联，不能强行一一同义。C2/C4 |
| 06 | 渠道管理、平台/模型价格、默认价格同步、上下文分档/时段价格与可用渠道视图 | `B/internal/server/routes/admin.go:768`；`B/internal/service/{channel_service,model_pricing_resolver,custom_channel_time_pricing}.go`；`B/internal/repository/channel_repo_pricing.go`；`B/migrations/081_create_channels.sql` | 复用价格解析规则，统一目录展示价、预估价、实际结算价；历史交易保存采用的价格版本。C3/C4 |
| 07 | 上游账号池 CRUD/复制/批量导入导出、凭证更新、测试、健康恢复、调度开关、影子账号、CRS 同步 | `B/internal/server/routes/admin.go:357`；`B/internal/service/{account_service,admin_account,account_test_service,crs_sync_service,credential_shadow}.go`；`B/ent/schema/{account,account_group}.go` | 作为 WheelRouter 自有供给管理复用；凭证迁移/导出保持 step-up、加密、脱敏，不能与普通用户 OAuth account 表混淆。C1/C4/C6 |
| 08 | 供应商 OAuth/令牌刷新、套餐等级/隐私、余额/配额探测、额度重置与账号过期；Claude/OpenAI/Gemini/Antigravity/Grok、国产平台及 Ollama 特例 | `B/internal/server/routes/admin.go:445`；`B/internal/service/{token_refresh_service,openai_oauth_service,gemini_oauth_service,antigravity_oauth_service,grok_oauth_service,cn_provider_quota_service,ollama_cloud_usage}.go` | 保留适配与续期任务接口；供应商协议、账号授权和条款逐项验收，不把源码存在等于账号允许商业转售。C4/C5/C6 |
| 09 | 上游代理池、导入导出、延迟/质量测试、过期与回退、TLS 指纹模板、上游 Header/传输配置 | `B/internal/server/routes/admin.go:508`、`:741`；`B/internal/service/{proxy_service,proxy_fallback,tls_fingerprint_profile_service,http_upstream_profile}.go`；`B/ent/schema/{proxy,tls_fingerprint_profile}.go` | 复用传输能力并统一出口与 SSRF/秘密保护；Workers 不能被假定具有相同底层网络能力。C5/C6 |
| 10 | 账号选择、粘性会话、并发槽、负载/容量、限流冷却、失败切换、短时不可调度、盈利门槛、调度快照/outbox | `B/internal/service/{gateway_scheduling,openai_account_scheduler,concurrency_service,ratelimit_service,gateway_profit_control,scheduler_snapshot_service,scheduler_outbox}.go` | 优先原样继承复杂算法与故障语义，做 provider-neutral 调度边界；与当前 fallback/router 合并为唯一决策链，明确不得重复付费的重试条件。C3/C4/C5 |
| 11 | 文本协议兼容/模型发现/token 计数：Messages、Chat Completions、Responses、Embeddings、Gemini 原生、Codex/Antigravity 别名、工具/思考/缓存转换、搜索转发与错误透传规则 | `B/internal/server/routes/gateway.go:185`、`:341`、`:380`；`B/internal/service/{gateway_service,openai_gateway_service,gemini_messages_compat_service,openai_embeddings,openai_alpha_search,gateway_websearch_emulation,error_passthrough_service}.go` | 复用适配器及细节回归，用 WheelRouter 对外规范收口；建立协议×供应商×模型矩阵，不宣称全部协议对所有账号都支持。C4 |
| 12 | SSE/断流处理、Responses WebSocket、WS 池/状态/抢占、HTTP↔WS 桥、Live/realtime 与 sideband | `B/internal/server/routes/gateway.go:215`、`:233`、`:315`；`B/internal/service/{openai_ws_forwarder_v2,openai_ws_pool,openai_ws_state_store,openai_ws_http_bridge,openai_live}.go` | 复用状态机，不做未经验证的逐行 TS 翻译；前后端统一 session/取消/usage 归属，验收断线、重连、多副本及费用不确定状态。C1/C3/C5 |
| 13 | 图片生成/编辑、视频生成/编辑/延展/任务查询/内容、Grok TTS/STT/自定义声音/realtime/search 与多媒体计费 | `B/internal/server/routes/gateway.go:257`、`:272`、`:287`；`B/internal/service/{openai_images,grok_media,grok_audio,video_billing,image_output_accounting}.go` | 全部纳入兼容范围但明确平台 gate；现有 WheelRouter 创建中心/文件域与输出存储统一，不将转发接口冒充完整 UI。C2/C3/C4 |
| 14 | 异步图片任务、批量生图、逐项结果/下载、取消/清理、后台 worker/租约、余额冻结与恢复 | `B/internal/server/routes/gateway.go:259`；`B/internal/handler/{image_task_handler,batch_image_handler}.go`；`B/internal/service/{batch_image_worker,batch_image_billing_hold,batch_image_billing_recovery,image_storage}.go`；`B/ent/schema/{batch_image_job,batch_image_item,batch_image_event}.go` | 将 job/item/资金状态机整体继承，保留任务恢复；纳入 workspace/用户隔离，测试重启、取消竞态、输出清理与冻结款对账。C2/C3/C5 |
| 15 | 统一用量计价、tokens/cache/image/audio/video/service tier、倍率/利润、余额与冻结额、Key/账号额度、幂等结算 | `B/internal/service/{billing_service,usage_billing,gateway_usage_billing,service_tier_billing,video_billing_resolution}.go`；`B/internal/repository/usage_billing_repo.go:22`；`B/ent/schema/usage_log.go` | 唯一账务权威；继承请求指纹/事务去重/小数规则并审核 ledger 完整性。先确定 8 位资金与当前 micro-USD 的无损规范，再迁移，保留 test/live 隔离。C3 |
| 16 | 套餐定义、用户订阅、分组额度/周期进度、分配/续期/撤销/恢复/批量操作与过期维护 | `B/internal/server/routes/admin.go:670`、`user.go:133`；`B/internal/service/{subscription_service,subscription_bulk_action,subscription_expiry_service}.go`；`B/ent/schema/{subscription_plan,user_subscription}.go` | 保留额度和生命周期规则，与客户/Workspace 购买归属及付款履约统一；禁止新旧订阅各扣一次。C1/C2/C3 |
| 17 | 充值/订阅订单、商户实例/限额/手续费/币种、签名回调、履约租约/重试、恢复 token、取消/退款及对账；Stripe/易支付/支付宝/微信/Airwallex | `B/internal/server/routes/payment.go:32`、`:64`；`B/internal/service/{payment_order,payment_fulfillment,payment_refund,payment_resume_service}.go`；`B/internal/payment/provider/`；`B/ent/schema/{payment_order,payment_provider_instance,payment_audit_log}.go` | 复用多支付供应商与订单状态机，合并当前 Stripe 流程；回调、外部订单号、退款和账本只由一个所有者处理。路由存在不代表商户已开通。C3/C6 |
| 18 | 兑换码、批量发放/导出/失效、兑换历史、优惠码/注册邀请码验证、优惠使用记录 | `B/internal/server/routes/admin.go:529`、`:545`；`B/internal/server/routes/user.go:126`；`B/internal/service/{redeem_service,promo_service}.go`；`B/ent/schema/{redeem_code,promo_code,promo_code_usage}.go` | 保留运营功能及幂等约束；全部余额/订阅变动走唯一财务域，邀请资格与团队邀请不混淆。C2/C3 |
| 19 | 邀请返利、专属用户费率、邀请/返佣/划转记录、冻结及账本快照 | `B/internal/server/routes/user.go:34`、`admin.go:810`；`B/internal/service/affiliate_service.go`、`payment_fulfillment.go:662`；`B/migrations/{130_add_user_affiliates,131_affiliate_rebate_hardening,134_affiliate_ledger_audit_snapshots}.sql` | 继承为独立佣金子域，明确充值退款后的返佣冲正和冻结转余额规则，禁止仅同步一个累计数字。C1/C3 |
| 20 | 客户/管理员用量列表、错误明细、Key/模型/分组/用户统计、排行榜、仪表盘、聚合回填与清理任务 | `B/internal/server/routes/user.go:108`、`admin.go:281`、`:693`；`B/internal/service/{usage_service,dashboard_service,dashboard_aggregation_service,usage_cleanup_service}.go`；`B/ent/schema/{usage_log,usage_cleanup_task}.go` | 复用查询/聚合能力并统一 generation/request ID；保留账本与可清理明细的独立保留规则，增加 workspace 范围。C2/C3/C4 |
| 21 | 主动渠道监控、模板/复制/手动运行/历史、V2 被动维度/模型矩阵、用户只读状态、账号定时测试 | `B/internal/server/routes/admin.go:718`、`:781`、`:829`；`B/internal/service/{channel_monitor_runner,channel_monitor_v2_aggregator,scheduled_test_runner_service}.go`；`B/ent/schema/channel_monitor.go` | V1/V2 开关和观测口径一并继承，保留模板/SSRF/配额/防探测规则；主动测试可能产生真实成本，不默认启动。C3/C5/C6 |
| 22 | Ops 实时并发/可用性/QPS、流量与延迟、上下游/入口拒绝错误、日志健康、告警规则/静默/事件、邮件和定时报表 | `B/internal/server/routes/admin.go:191`；`B/internal/service/{ops_service,ops_alert_evaluator_service,ops_metrics_collector,ops_scheduled_report_service,ops_system_log_service}.go`；`B/internal/repository/ops_repo.go` | 保留排障深度，合并 WheelRouter request trace 和租户维度；日志/重放数据权限、采样与保留期统一。C2/C5/C6 |
| 23 | 风控/内容审核、关键词与内容 hash、外部审核调用、封禁/解封、审计通知与脱敏 | `B/internal/server/routes/admin.go:170`；`B/internal/service/{content_moderation,content_moderation_input,content_moderation_keyword_matcher,content_moderation_redact}.go` | 保留规则和控制能力，明确拦截与记录策略、供应商数据外送告知及误报处置；不能把全部提示词默认存日志。C2/C6 |
| 24 | 独立提示词输入审计、阻断/异步扫描、事件详情/筛选清理、任务队列与负载存储、审核 endpoint 安全 | `B/internal/server/routes/admin.go:136`；`B/internal/securityaudit/{prompt_service,prompt_worker,prompt_outbound_security,prompt_module}.go`；`B/migrations/181_prompt_audit.sql` | 与旧 moderation 都纳入，不误合并为同一开关；继承 PG/Redis 队列与 fail-closed 语义，统一隐私政策和 scope。C5/C6 |
| 25 | 管理/用户敏感操作审计、认证事件、合规确认、管理员 API Key 与权限门 | `B/internal/server/routes/admin.go:14`、`:153`、`:163`；`B/internal/server/middleware/{audit_log,admin_auth,admin_compliance,backend_mode_guard}.go`；`B/internal/service/{audit_log_service,admin_compliance}.go` | 保留审计与现场 TOTP 清空限制，所有自有后台路由接入同一权限链；审核合规文本与法律义务，不能机械替换名字。C1/C6 |
| 26 | 系统/公开设置、feature gate、站点注入/菜单、自定义 Markdown 页面及图片、公告已读、SMTP/邮件模板/语言/退订/余额通知、验证码供应商 | `B/internal/server/routes/admin.go:433`、`:557`；`B/internal/handler/page_handler.go:28`；`B/internal/service/{setting_service,setting_public,notification_email_service,announcement_service,turnstile_service,tencent_captcha_service,aliyun_captcha_service}.go` | 合并为 WheelRouter 自有设置/通知域，保留 EN/ZH 和细粒度可见性；动态 HTML/CSP、文件存储、模板版权及秘密需专门审核。C1/C5/C6 |
| 27 | 模型广场、分组/个人费率展示、官方/渠道价格、账号模型同步、Codex 模型 manifest/版本与别名 | `B/internal/server/routes/model_plaza.go:16`；`B/internal/service/{model_plaza_service,upstream_models,openai_codex_models_service,openai_codex_version_sync_service,group_codex_models_manifest}.go` | 与现有公共发现、实际可调用目录统一，但保持“公开模型信息”与“此用户可调用”分离；不可覆盖第三方原始模型 ID。C2/C4 |
| 28 | 本机传输插件安装/校验、启停/配置/测试、能力 UI、gRPC streaming 与请求排空 | `B/internal/server/routes/admin.go:752`；`B/internal/service/{plugin_package,plugin_manifest,plugin_manager,plugin_runtime}.go`；`B/migrations/229_plugins.sql` | 保留扩展能力但改为 WheelRouter 自主管理的签名/分发链；插件会启动本机二进制和 Unix socket，不是 Workers 内可直接运行的 JS 插件。C5/C6 |
| 29 | 数据管理 agent/gRPC、来源 profile、S3 配置/备份作业、定时加密备份、下载、整库恢复、图片对象存储 | `B/internal/server/routes/admin.go:602`、`:626`；`B/internal/service/{data_management_service,data_management_grpc,backup_service,backup_archive,image_storage}.go` | 复用能力，但重定 WheelRouter schema/密钥/备份格式与恢复编排；自有发布链需演练恢复，不能直接恢复旧整库覆盖新权限与财务。C1/C3/C5/C6 |
| 30 | 横切可靠性：Redis/认证缓存失效 outbox、调度快照、leader/advisory lock、后台用量写入、邮件队列、配额 flush、token/账号/订阅/支付过期与清理 | `B/internal/service/wire.go`；`B/cmd/server/wire.go:145`；`B/internal/service/{leader_lock,auth_cache_invalidation_outbox,usage_record_worker_pool,user_platform_quota_flusher,idempotency_cleanup_service,timing_wheel_service}.go` | 全部任务明确 owner/并发/lease/退出/重试/告警/恢复；迁移进程模型时保留故障语义，不将 goroutine 简化为请求结束即丢弃的后台调用。C3/C5 |
| 31 | 安装向导/自动初始化、PostgreSQL/Redis 引导、构建版本、健康检查、常驻服务/优雅退出、自更新/回滚/重启、清理/利润预览等 CLI | `B/cmd/server/main.go:57`；`B/internal/setup/{handler,setup,cli}.go`；`B/internal/server/routes/common.go:10`、`admin.go:658`；`B/internal/service/update_service.go:29`；`B/cmd/{cleanup-ingress-reject-logs,profit-preview,jwtgen}/main.go` | 保留管理能力，重写发布/迁移/回滚入口指向 WheelRouter 自有构建；上游 GitHub 自动更新必须移除或换成自有审核发布源。C5/C6 |

## 不能漏掉的继承边界

1. **“独立”不是“不用任何第三方库”。** 可以继续维护继承的 Go 核心、Ent、Redis/PostgreSQL 和 React 前台；关键是不再由另一套 Sub2API 用户/账本/部署替产品作主。语言统一与产品统一是两个不同决策。
2. **API 注册不等于每种供给都可运行。** Grok 声音/视频、Codex Live、Gemini/Antigravity、国产平台、插件等存在平台、账号类型、配额、feature gate、网络或外部服务限制。必须由协议×供给×账号类型×功能开关矩阵验收。
3. **非 Ent 数据也要迁。** Passkey、返佣 ledger、插件、提示词任务、Ops 聚合、调度 outbox 等部分通过原生 SQL/仓储管理；只导出 `ent/schema/` 不完整。`B/migrations/` 是与 schema 同级的审查来源。
4. **旧的 group 不等于 workspace。** 保留 Sub2API 全部功能仍不足以覆盖 WheelRouter 已有团队、BYOK、产品归因等扩展；这些要纳入统一领域模型，不允许借迁移删掉。
5. **资金、身份、输出三类迁移不能靠名字连接。** ID 映射、账务精度、密钥保护、旧请求幂等键、对象所有权及历史引用必须有可回滚方案；旧 bridge 仅可作为有界迁移证据，不能继续成为产品操作。

## 尚未证明及下一轮盲点

- **版本边界：** 这是本地固定源码快照，不含未来上游新增功能。实施前需冻结来源、校验许可证/notice、记录补丁与第三方依赖清单。
- **深层质量：** 本轮未逐个审完所有 handler/服务分支，未验证并发/故障路径或数据库事务正确性。31 功能族是范围基线，不是“所有方法安全正确”的声明。
- **金额行为：** 发现原生请求指纹、事务、8 位量化、付款履约 lease；仍需证明完整恢复/退款/返佣冲正与新旧账本相符，特别是流量未知费用、批处理冻结及历史 test/live 资金。
- **迁移覆盖：** 未读取实际用户、余额、凭证、历史数据或配置，不能估算真实行数/冲突数量、自动认领身份或假定余额为零。
- **外部依赖：** 上游账号/供应商授权、支付商户、邮件、验证码、S3、gRPC agent 与插件可用性均未验证；保留能力不代表可以免配置商用。
- **运行模型：** 尚未压测长连接、多实例调度、队列恢复、备份恢复、升级回滚；若坚持 Workers 单一运行环境，需要另做功能逐项可移植性证明，不能默认为零成本。
- **前端完整性：** 本文是后端盘点，不证明 React 已有全部后台/客户 UI。由前端清单把每个能力映射到路由、权限、可见状态、错误状态和验收用例。

建议把这 31 个功能族作为主方案的全量范围附件，再逐族落成“源码基线 → 自有模块 → 数据所有者 → 页面/API → 用例 → 运行证据”的追踪矩阵；当前不在本文件中决定语言、工期或删减范围。
