# sub2api 用户业务契约：计划附件

日期：2026-09-16。仅只读源码核查与规划文档，**全部运行验证未执行**；用户最新要求是先制定计划，未启动服务、测试、支付或推理，未改应用或配置。

对照固定版本 `881f3202694c6bc932446931a30c27d9675178b9`，本地目录 `/tmp/agw-sub2api-source-20260916`。以下行号均指该版本；路径以注册路由为准，部分 handler 注释存在旧路径。

## 计划先决条件与复用划分

| 分类 | 内容 | 依赖/边界 |
|---|---|---|
| 直接复用，先验证原生行为 | core 用户、分组/费率、Key、支付订单、用量与原生运营台；原生 Key 创建幂等 | M1 隔离验证证明配置、授权、幂等和金额语义，不能据路由存在判定成功 |
| 适配既有产品 | React 注册登录弹窗、充值/余额/消费页面、模型列表、SSE 与聊天历史；统一 core principal | 先锁定会话、金额、组与错误契约；身份/支付与 Chat 可按同一 fixture 并行 |
| 最少新建 | BFF 安全会话桥、专用聊天 Key 的持久归属引用、消息与 core usage 的关联、必要运营关联查询 | 不新增客户钱包、支付回调履约器或模型调度引擎；优先使用原生 Key 幂等 |
| 暂不作实现决定 | Composite 默认普通组、原生 session Chat、SIWE 对应能力、价格冻结与费用上限 | 形成差异后确定方案；不强迫普通用户选择组/创建 Key，不擅自删既有登录方式 |

M0 保存基线与现有数据/入口清单；M1 才验证下表契约及最短链。M1 拟 1–2 工作日为投入/报告检查点，不是完成承诺；后续工期依其结果确定。

## 基础响应与鉴权

- 业务路由前缀 `/api/v1`：[router.go:120](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/router.go#L120)。普通用户业务与推理 `/v1` 不可用同一通配转发混合。
- 成功通常 HTTP 200，`{code:0,message:"success",data:...}`；分页 `data:{items,total,page,page_size,pages}`。失败包含 HTTP 状态、`code/message`，可能有 `reason/metadata`。见 [response.go:15](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/pkg/response/response.go#L15)。不能将业务 envelope 套到 SSE 推理流。
- 用户接口使用 `Authorization: Bearer <用户 access token>`。JWT 中间件校验当前用户、active、TokenVersion 与可选会话绑定：[jwt_auth.go:36](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/middleware/jwt_auth.go#L36)。错误包括 `TOKEN_EXPIRED`、`INVALID_TOKEN`、`USER_INACTIVE`、`TOKEN_REVOKED`；BFF 不得用管理员 Token 替代。
- IP/UA 绑定由设置控制，无 binding hash 的会话跳过该检查；不匹配尝试撤销会话 family 并返回 401 `SESSION_BINDING_MISMATCH`：[session_binding.go:61](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/middleware/session_binding.go#L61)。BFF 的真实代理链、来源头剥离与刷新并发需实测。
- 用户业务 routes 使用 BackendModeUserGuard：[user.go:20](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/user.go#L20)。计划采用 standard 正常业务模式，不启用阻断普通用户自助接口的 BackendMode，不使用 simple 跳过计费验收。

## 注册、登录与会话

路由证据：[auth.go:35](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/auth.go#L35)、[auth.go:257](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/auth.go#L257)。

| 方法与路径 | 请求/返回要点 | 计划注意事项 |
|---|---|---|
| POST `/api/v1/auth/register` | `email`、`password` 必填；可有 `verify_code`、captcha 字段、`promo_code/invitation_code/aff_code`；成功 AuthResponse | 密码绑定最低 6 字符是源码校验，并非我们的最终密码政策承诺；邮箱/captcha/邀请设置决定额外条件 |
| POST `/api/v1/auth/login` | `email/password` 与可选 captcha；成功返回 token pair+user，或 `requires_2fa:true,temp_token,user_email_masked` | 不能把所有 HTTP 200 都视为已登录 |
| GET `/api/v1/auth/me` | 用户 profile 与 `run_mode` | 经过当前用户鉴权，可作 BFF 会话核验候选；不是仅解 JWT |
| POST `/api/v1/auth/refresh` | `{refresh_token}`；返回 `access_token,refresh_token,expires_in,token_type` | 服务端串行刷新和旋转持久化；BackendMode 非管理员刷新会拒绝 |
| POST `/api/v1/auth/logout` | 可选 `{refresh_token}`；返回 message | 空请求仍返回成功；刷新撤销失败只记录日志，不能凭 200 宣称所有旧会话立即失效 |
| POST `/api/v1/auth/revoke-all-sessions` | 受用户 JWT 保护 | 用于单独验证全部会话撤销行为 |
| POST `/api/v1/auth/send-verify-code`、`forgot-password`、`reset-password` | 验证码/恢复原生入口 | 邮件渠道与最终 origin 未运行验证，不伪造发送成功 |

结构及实现证据：[auth_handler.go:50](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/auth_handler.go#L50)、[登录:239](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/auth_handler.go#L239)、[me:424](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/auth_handler.go#L424)、[refresh/logout:671](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/auth_handler.go#L671)。AuthResponse 含 `access_token,refresh_token?,expires_in?,token_type,user`，不得原样写入日志。

## 用户余额、组、Key 与用量

真实路由见 [user.go:31](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/user.go#L31)、[Key 与组:80](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/user.go#L80)、[Usage:98](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/user.go#L98)。

| 方法与路径 | 精简契约 |
|---|---|
| GET `/api/v1/user/profile` | User +身份绑定资料；User 有数字 `id`、`balance/frozen_balance`、`concurrency/status/allowed_groups`；不是本地 micro-USD 字段 |
| GET `/api/v1/groups/available` | `data` 为 Group 数组，含 `id/platform/rate_multiplier/is_exclusive/status/subscription_type` 及相关限制 |
| GET `/api/v1/groups/rates` | 专属倍率 `map[groupID]float64`；repo 未配置时可返回 nil；不是完整逐模型单价表 |
| GET `/api/v1/keys`、GET `/api/v1/keys/:id` | 列表分页或 APIKey；详情核 user_id 不匹配返回 404，不泄漏他人 Key |
| POST `/api/v1/keys` | `name` 必填，`group_id` 可空，另支持 `quota,expires_in_days,rate_limit_5h/1d/7d,ip_whitelist/ip_blacklist,custom_key`；创建归当前 JWT 用户 |
| PUT `/api/v1/keys/:id` | 可更新 `status:"active"\|"inactive"` 等；`expires_at` RFC3339、空串可清过期时间；quota/rate 0 表示无限，不能用于默认规避额度 |
| DELETE `/api/v1/keys/:id` | 当前用户所有权校验，成功 message；不等于允许 Chat 自动再造替代凭据 |
| GET `/api/v1/usage`、`/usage/:id`、`/usage/stats` | 分页用量、单条与统计；还含 `/usage/dashboard/{stats,trend,models,snapshot-v2}`；BFF 只按已核对 DTO 映射 |

User/APIKey/Group 定义：[dto/types.go:12](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/dto/types.go#L12)、[UsageLog:587](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/dto/types.go#L587)。Key 请求与所有权：[api_key_handler.go:34](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/api_key_handler.go#L34)、[详情:152](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/api_key_handler.go#L152)。handler 注释 `/api-keys` 与 `/users/me` 为旧注释，**不是本计划应调用的路径**。

APIKey DTO 含 `key`，mapper 直接取 `k.Key`：[mappers.go:80](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/dto/mappers.go#L80)。BFF 管理内部聊天 Key 时必须过滤响应，不将原始 Key DTO 交普通聊天浏览器或日志。仅源码读取，没有取任何实际密钥。

### 已发现可复用的原生创建幂等

创建在 [api_key_handler.go:220](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/api_key_handler.go#L220) 调用 `executeUserIdempotentJSON("user.api_keys.create",...)`。helper 使用当前 user actor、method、route、payload 及 `Idempotency-Key`，RequireKey=true，回放时 `X-Idempotency-Replayed:true`，错误可能带 Retry-After：[idempotency_helper.go:17](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/idempotency_helper.go#L17)。TTL 来自运行配置：[idempotency.go:122](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/idempotency.go#L122)。

**限定**：coordinator 为 nil 时 helper 直接执行（24–32 行），所以必须验证运行装配、TTL、重复 body 回放、同 key 异 payload、并发创建与断网窗口。原生实现减少另造幂等服务的必要，但不证明恢复已通过。Key 创建幂等也不是推理执行幂等。

专用 Chat Key 计划：持久保存用户/授权组到 core Key 的引用与创建幂等标识；新建、已撤销、过期状态分开；不按名称猜唯一，不每次发送创建。原生 session Chat 未在本次路由检查确认；先核对，不能据未找到就强称不存在。

Composite 的分流代码存在，但 `/groups/rates` 只返回用户组倍率：[api_key_service.go:1100](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/api_key_service.go#L1100)。默认 Composite 普通组、实际目标模型定价、改价时生效点仍列 M1 差异，不能把倍率当完整报价/锁价承诺。

## 支付订单的最小接口与状态

路由来源：[payment.go:26](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/routes/payment.go#L26)。

- GET `/api/v1/payment/config`、`checkout-info`、`plans`、`limits`：读取可用支付配置与约束，不假定所有支付方式开启。
- POST `/api/v1/payment/orders`：`payment_type` 必填，另有 `amount/order_type/plan_id/return_url/payment_source/is_mobile` 等。user_id 来自当前用户。结构见 [payment_handler.go:230](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/payment_handler.go#L230)。
- 创建返回 `order_id,amount,pay_amount,fee_rate,status,payment_type` 和支付方式相关 `pay_url/qr_code/client_secret/currency/payment_env/resume_token` 等；字段不是所有方式都存在：[payment_service.go:90](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/payment_service.go#L90)。BFF 必须按实际支付 UI 过滤，不输出完整敏感返回到日志。
- GET `/api/v1/payment/orders/my`、`/:id` 为本人订单；POST `/:id/cancel`、`/:id/refund-request` 走原生业务；退款申请不等退款完成。
- POST `/api/v1/payment/orders/verify` 请求 `{out_trade_no}`，会查询支付提供商并可能处理付款，**不是纯只读状态查询**：[payment_handler.go:445](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/handler/payment_handler.go#L445)。计划阶段不调用。
- `/api/v1/payment/webhook/stripe` 等由 core 履约；React 不保留第二套入账 webhook。创建订单 handler 此处未调用与 Key 同样的幂等 helper，不能把 Key 创建幂等外推到支付下单。

原生状态是大写：`PENDING,PAID,RECHARGING,COMPLETED,EXPIRED,CANCELLED,FAILED,REFUND_REQUESTED,REFUNDING,REFUND_PENDING,PARTIALLY_REFUNDED,REFUNDED,REFUND_FAILED`：[payment/types.go:25](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/payment/types.go#L25)。前台必须区分 PAID 与 COMPLETED；跳回网站不等于到账。币种、实际到账与手续费按配置核验，不用 amount/pay_amount 名字自行猜单位。

## M1 退出证据（均未执行）

1. 一组新合成普通用户完成注册、登录、me/profile、刷新与退出；禁用/撤销/代理绑定实际结果记录。
2. 同一用户可取得授权组及费率；专用 Key 创建、回放、读取、停用、跨用户拒绝与创建失联恢复；证明不需普通用户操作 Key。
3. 至少一条已配置模型非流/流调用可归同用户/Key/usage；Composite 若作为默认路径，另证模型与费率正确。
4. 支付测试配置、下单、确认、重复回调与退款的原生路径和实际字段清楚；未具备支付条件则报告阻塞，不伪造通过。
5. 输出可供 React 并行开发的脱敏 fixture、差异清单及最小适配范围。认证、金额、主体归属失败时停在报告，不用共享 Key/旧钱包兜底。

本附件完成的是计划依据；M1 需在用户允许开始实施后执行。未产生任何身份、支付、模型或部署成功证据。

## 补充：余额与订阅同时首发的原生语义

用户已确认首期个人闭环、余额和订阅都支持、10 并发聊天。以下仍是只读契约核查，**没有决定套餐价格、超额收费、自动续费或退款商业规则，也未运行测试**。

| 议题 | 固定版本源码事实 | 产品计划中的限制 |
|---|---|---|
| 套餐商品 | SubscriptionPlan 含 `group_id,price,currency,validity_days,validity_unit,for_sale`；支付订阅订单要求对应组为 subscription 类型 | 原生是购买某组的限时订阅资格，不是每周期向钱包赠金 |
| 额度 | UserSubscription 保存日/周/月使用金额；限额取 Group 配置；按计价倍率后的 ActualCost 消耗订阅额度 | 不等于固定消息次数或无限调用，套餐价格和每日等额度应分别说明 |
| 余额和订阅优先级 | 当前 API Key 的组决定订阅分支；正常订阅更新 SubscriptionCost，否则 BalanceCost | 没有“用户有订阅便自动优先用、用尽切余额”的统一产品规则；Chat 内部选组需要业务决定 |
| 超限/到期 | 订阅日/周/月超限返回 429 `USAGE_LIMIT_EXCEEDED`；到期/暂停被拒绝；没有在这些拒绝后自动进入余额分支 | 可以建议用尽提示、经用户确认另选按量路径；不能宣称原生已自动余额兜底 |
| 额度重置 | 日窗口按配置时区日历日零点；周/月窗口为期限锚点的 7 天/30 天周期，另有一次性日额度例外 | 不能笼统宣传“每自然月 1 日全部刷新”；前台应展示原生 reset 时间与实际设置 |
| 续购 | 同 user/group 已有订阅时延长到期时间；已过期从当前时间开始新周期并重置使用窗口 | 可复用手动购买续期；同组不同名称套餐不是当然的权益升级 |
| 自动支付续费 | 本次 Stripe provider 创建 PaymentIntent，处理 payment_intent 事件；未确认 Stripe Billing Subscription/周期扣款实现 | “订阅”不能自动等同银行卡按月自动扣费；首发可建议固定期手动续购，自动续费需另定需求和验证 |
| 升级/降级 | 已核查的是按组开通/续期；未发现据此可承诺跨组迁移、按剩余时间折价、补差价/降级生效排程 | 不承诺原生支持无缝升级或 prorating；单独列为差异而非后台改个 plan_id |
| 退款 | 用户自助退款申请仅 balance 订单；管理员退款支持订阅扣天数/必要时撤销，带强制处理与回滚分支 | 订阅退款不能直接复用余额自助按钮；部分退款是否对应比例权益扣减必须验证，不默认可按比例计算 |

精确证据：

- 商品定义：[subscription_plan.go:32](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/ent/schema/subscription_plan.go#L32)；订阅订单要求：[payment_order.go:134](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/payment_order.go#L134)。
- 订阅组身份/限额与余额分支：[api_key_auth.go:193](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/server/middleware/api_key_auth.go#L193)。262 行“回退到余额检查”指没有订阅对象/服务未注入等分支，**不是订阅超限后余额兜底**。
- 实际记账命令选择：[gateway_usage_billing.go:309](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/gateway_usage_billing.go#L309)；预检：[subscription_service.go:1005](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/subscription_service.go#L1005)。预检不能证明并发硬上限，应验证运行原子计费路径。
- 日与周/月重置：[user_subscription.go:113](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/user_subscription.go#L113)；三个限额分别检查：[user_subscription.go:207](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/user_subscription.go#L207)。
- 同组续期与过期重开：[subscription_service.go:290](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/subscription_service.go#L290)、[重置窗口:382](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/subscription_service.go#L382)。付款履约通过订单关联审计防重复授予：[payment_fulfillment.go:556](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/payment_fulfillment.go#L556)，仍须重复回调验证。
- Stripe 一次支付路径：[provider/stripe.go:94](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/payment/provider/stripe.go#L94)。
- 仅余额自助退款：[payment_refund.go:182](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/payment_refund.go#L182)；订阅管理员扣天数：[payment_refund.go:257](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/payment_refund.go#L257)、[执行/撤销:321](https://github.com/Wei-Shaw/sub2api/blob/881f3202694c6bc932446931a30c27d9675178b9/backend/internal/service/payment_refund.go#L321)。

**供用户选择的原生优先建议，未获商业规则批准**：余额按量 + 固定有效期/明确额度订阅；手动续购；订阅超限/到期明确提示，不静默改扣余额。若希望“默认先用订阅、用尽自动扣余额”，应单独确认自动收费授权、费用展示和 core 所需适配，不能把它当已支持。订阅退款先规划运营审核入口，待明确政策及权益回收验证后开放。

追加 M1 证据要求：同用户余额和订阅并存时分别走正确组、订阅消耗不重复扣余额、超限不自动改收费主体、续期不重复加天数、过期/窗口刷新、10 并发下额度行为、退款扣权益与失败恢复。以上全部未执行。
