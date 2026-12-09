# 上线前修复与验收 — 2026-09-16

> 后续更新：完整测试计划与修复轮已将14个失败组收敛至2组，全量239文件/1977测试通过。见 [2026-09-16后续执行结果](../../testing/2026-09-16-execution-results.md)。以下保留本报告形成时的历史证据，不覆盖为新候选结果。

## 当前结论

本轮完成 2026-09-15 全代码审查的修复和本地上线前验证，尚未部署、提交或推送。**当前不能据此宣布线上付费业务验收通过。** 完整契约门禁仍有 14 组未通过；真实线上域名、OAuth 回调、商业 Provider、真实 Stripe 流程及生产运行环境仍需验证。

基点仍是 `d2d7667911ae91c22a1fe0fc06700e3c259b887c`，包含大量既有未提交变更。本报告只描述本轮明确修改与验证，不把整个脏工作树都归为本轮开发。原始发现与复现见 [全代码审查](2026-09-15-full-code-review.md)。

## 修复矩阵

| 发现 | 处理 | 证据 |
| --- | --- | --- |
| N1：撤权/降级成员仍能撤销共享 BYOK | 按凭据工作区重新校验当前 owner/admin；写事务锁定工作区与成员，覆盖创建、更新、撤销；保留个人作用域 | 6 个 PostgreSQL 场景：移出、降级、锁竞争、个人凭据与密文清除 |
| N2：原始 DB 错误包含敏感参数 | 授权码、缓存、内容存储错误改为安全日志摘要，不输出 SQL 参数与原始异常 | 合成敏感参数回归测试 |
| N3：Webhook 出站边界 | 仅公共 HTTPS/443，拒绝凭据、私有地址及混合 DNS；Node 固定已验证 IP；Worker 使用原生域名 TLS 和平台连接时私网限制；拒绝重定向与连接覆盖头 | 私有 IPv4/IPv6、混合 DNS、固定 IP、重定向、DNS 超时测试；实际 workerd 地址分类/拒绝/模块加载烟测通过，未发送外部 Webhook |
| S0：Auto-router 绕过模型白名单 | 自动选模先与 Key policy 求交，实际派发前再次读取当前白名单；自动选择后移除可覆盖它的 fallback models | 原完整 handler + PostgreSQL 复现：两条路径均 403、零派发；3 个选模测试 |
| S1：Responses 未预授权钱包 | 原生 JSON/SSE 使用资金预留、派发状态和幂等结算；失败/取消/未知用量保留待核账 | 9 组真实 PostgreSQL 验收，零余额 JSON/SSE 无派发，已知账单只扣一次 |
| S2：并发请求绕过金额预算 | Key/Workspace 范围 advisory transaction lock，将在途金额计入预算；token 已结算但 usage 未落库仍占用金额 | 并发同 Key、不同 Key 共享工作区均只放行一个请求；未派发失败释放占用 |
| S3：Responses 丢失 Provider 控制 | 支持 only/ignore/order/allow_fallbacks/max_price；其余未支持策略明确 400 | 策略拒绝与零派发测试 |
| S4：Responses 未知 usage 归零 | 缺失 usage 写 null 并保留 pending reconciliation；已知零仍为零 | JSON/SSE 缺失用量、取消、断线检查，钱包与账本一致 |
| S5：BYOK 忽略 include-in-limits | 平台钱包收费与 Key 统计预算分开；计入 BYOK 时实施预算，未知费用有限预算拒绝 | handler 回归与实际 PostgreSQL include/exclude 场景 |
| S6：Responses 默认输出上限未发上游 | 使用同一个默认 max_output_tokens 归一化请求进行估算和派发 | 上游 payload 回归 |
| S7：并发 RPM 无原子准入 | 上游请求与缓存命中均按 admission ID 在锁内计数；同一请求 fallback 不重复计 RPM；缓存每次新建 admission，零 TPM/金额占用 | RPM=1 的 cache/cache、cache/live 并发均一个成功、一个 429；fallback 复用 admission；未知/耗尽金额不阻断零费缓存 |
| S8：慢 Webhook 阻塞推理回复 | 请求内读取配置快照，只将网络工作排入后台；Worker waitUntil 保留任务；流 read/cancel 重新绑定运行上下文 | 待完成网络 promise 不阻塞返回；context 重入与非致命错误测试 |

追加预算修复：三种推理接口的 BYOK usage ID 与 admission generation ID 统一，避免成功后真实 usage 与 settled 预估 hold 重复计数。TPM 在锁内读取最新 BYOK include 设置，防止鉴权后配置变化仍按旧值豁免。实际 PostgreSQL 验证 70 万预估→10 万真实用量后可再预留 90 万，额外增加 1 则拒绝；两种设置变更方向均有回归测试。

额外修复：Chat 的分栏历史以持久化模型实例为准，失去可调用资格的模型仍显示既有回复，派发仍受当前权限限制。Responses 无状态限制也已落实：不接受远程 prompt、previous_response_id、conversation、background:true 或 store:true，默认 store:false；OpenAPI 请求定义同步，响应定义保持不变。

## 已完成验收

| 项目 | 结果 | 本机日志 |
| --- | --- | --- |
| 全量 Vitest（含 PostgreSQL 邀请测试） | 236 文件 / 1967 测试通过，无跳过；最终源码及安全依赖版本 | `/tmp/agw-prelaunch-verified-vitest.log` |
| 应用 + scripts TypeScript | 通过 | `/tmp/agw-prelaunch-verified-types.log` |
| Node / Cloudflare 生产构建 | 均通过；构建不代替 Worker API 运行时验证 | `/tmp/agw-prelaunch-verified-node.log`、`/tmp/agw-prelaunch-verified-cloudflare.log` |
| Node 生产模式 HTTP smoke | 11 项通过：SSR、会话、未登录拦截、就绪及断库 503 | `/tmp/agw-prelaunch-production.log` |
| 生产产物与 diff whitespace | 通过 | `/tmp/agw-prelaunch-artifacts.log`、`/tmp/agw-prelaunch-diff-check.log` |
| Chat 计费 PostgreSQL | 10 场景，包括并发 16 次结算重放 | `/tmp/agw-prelaunch-verified-chat-pg.log` |
| Responses 计费 PostgreSQL | 9 组 | `/tmp/agw-prelaunch-verified-responses-pg.log` |
| 原子金额/RPM/最终模型授权 | 10 场景，含 BYOK 成功后释放预估占用及缓存原子限流 | `/tmp/agw-cache-admission-pg.log` |
| 流式生命周期 PostgreSQL | 5 场景 | `/tmp/agw-fix-stream.log` |
| 工具调用 PostgreSQL | 12 场景 | `/tmp/agw-fix-tools.log` |
| BYOK 权限 PostgreSQL | 6 场景 | agent 验收结果，脚本 `scripts/check-byok-workspace-access-postgres.ts` |
| Stripe Webhook | 11 场景：签名、重复/乱序、环境隔离、租约与崩溃恢复 | `/tmp/agw-fix-stripe-webhook.log` |
| Stripe 审计 | 4 检查 / 15 合成事件 | `/tmp/agw-fix-stripe-audit.log` |
| Files PostgreSQL | 6 场景：跨进程、权限、撤权、分页、回滚、删除 | `/tmp/agw-fix-files-postgres.log` |
| HTTP 安全边界 | 6 项通过：异源邮箱登录、带 Cookie 的异源社交登录、不可信回调拒绝；三种推理接口无 Key 拒绝 | `/tmp/agw-prelaunch-http-boundaries.json` |
| 本地 HTTP 检查 | 首页、Models、Chat、Docs、API Reference、SDK、Fusion、Spawn、Cost Simulator 均 HTML 200；health/readiness/session 200；未登录 keys 401 | 本轮工具输出，未记录响应中的用户数据 |

数据库只在专用本地测试库运行场景。新增迁移 `0086_inference_admission.sql`、`0087_responses_unknown_cost.sql` 已应用至验收库及实际本地预览库 `agw_local_preview`；未接触生产库。Node smoke 使用临时密钥、隔离 DB、合成 HTTPS 配置域名，不使用真实商业凭据。Stripe 测试构造签名事件并拦截网络，没有真实付款。

## Webhook 运行时边界

Node 出站检查全部 DNS 结果，再用已验证 IP 建连并验证原始域名证书。Workers 不支持 Node 的 `dns.lookup`/`https.servername`，也不能依赖内部 STARTTLS hostname override，因此使用独立实现：支持的 A/AAAA DNS 预检、原生域名 TLS、Cloudflare 在实际连接时拒绝 localhost/private network 的平台边界。**Worker 不宣称与 Node 一样固定单个已检查 IP**；平台还禁止连接 Cloudflare IP，部分第三方 webhook 因此不能在 Worker 直接投递。

32 个受控出站/后台测试通过，实际 Miniflare/workerd 烟测验证动态 sockets 导入、BlockList、IPv4/IPv6 以及私网 URL 在网络发送前拒绝。未向真实外部 webhook 发消息，也未将上述结果等同于实际生产网络投递验收。旧 smoke 已改为明确隔离 DB 的控制面/拒绝验收，15/15 通过：`/tmp/agw-fix-observability-control-plane.log`。

## 数据库与依赖

新增空库 `agw_prelaunch_20260916_test` 从 0000 全量迁移至 0087，再执行一次全部跳过已应用迁移，均成功。日志：`/tmp/agw-prelaunch-fresh-migrations.log`、`/tmp/agw-prelaunch-repeat-migrations.log`。

依赖扫描最初生产依赖图 24 条公告（11 高危、13 中危），兼容安全更新后生产依赖扫描为 0。开发依赖也已补兼容补丁，最终完整依赖图 844 项依赖、所有严重程度均 0，`pnpm peers check` 无兼容问题。证据：`/tmp/agw-prelaunch-dependency-audit-all-after.json`、`/tmp/agw-prelaunch-dependency-peers.log`。更新未跨主要应用框架大版本，四个原本浮动的 TanStack 工具依赖固定回此前实际使用版本，避免附带升级与新增 peer 冲突。Node fallback 的 engines 与实际 undici 8 要求统一为 `>=22.19.0`，不再声明 Node 20 兼容。Sharp 实际图片编码、Drizzle CLI 加载已验证。

## 尚未通过的契约门禁

完整 `scripts/check-contracts.ts` 日志：`/tmp/agw-fix-contracts.log`。未通过组保留如下，不通过删除断言来制造绿色结果：

| 分类 | 检查组 | 后续处理 |
| --- | --- | --- |
| 页面/导航/流程差异 | Incident、Public discovery、Workspaces home、Pricing FAQ、State of AI、Chat first-request layout、Onboarding wizard | 对照当前产品界面逐项核验，真实缺失补实现；已调整设计的断言需同步到行为证据 |
| 与重构后的源码不一致的断言 | First call recovery shared、Chat usage ledger result、Dashboard API key Chat handoff、Workspace budgets | 更新为有效行为验证，保留资金预留与实际结算的要求 |
| 自动化证据不完整 | Automation heartbeat、Automation operator execution archive | 补真实操作和完成证据，不能把 pending 记录改成完成 |
| 完整 OpenRouter 对齐尚未完成 | OpenRouter OpenAPI parity | 包括容器文件、session-cost、工作负载 OAuth、部分 SCIM/预算路径及 schema 差异；不等同于当前核心推理接口全部失效 |

默认完整发布门禁因此仍未全绿。是否发布一个缩减功能范围的版本，需要明确产品支持范围；本轮没有默许省略失败检查。

## 真实上线仍待验收

- 指定预发布/生产 URL 后验证 HTTPS、实际部署 commit、health/readiness、静态资源、登录/退出与权限边界；当前没有该目标。
- Google/GitHub 生产域名的精确回调、Google 发布/测试用户状态、邀请注册限制；过去 localhost 登录成功不能代替这些检查。钱包签名由用户本人完成。
- 使用授权测试账号验证真实商业 Provider 和真实 Stripe 测试环境端到端，并核对 generation ID、Provider request ID、usage、wallet、ledger 和回调证据。合成回调不代替真实 Checkout。
- Cloudflare 真实运行环境的网络投递/取消与 Hyperdrive 生命周期、持续负载、压力、恢复/回滚演练。本轮并发资金验收不是容量基准。
- 当前仅验证已有目标模型和受控上游，不宣称几百个目录模型均可调用或逐一验证。

执行说明：同时跑构建、类型检查和全量 UI 测试时，曾出现两个 Models jsdom 测试超时；未删除断言或继续提高超时。让全量测试独立执行后通过，最终类型检查与两种构建另行执行。无 Cookie、无浏览器 Fetch Metadata 的社交登录启动请求可以返回授权 URL，这不等同于建立会话；本轮针对有 Cookie 的异源请求及不可信 callbackURL 验证拒绝，未错误地把前一种请求当成已证实 CSRF。
