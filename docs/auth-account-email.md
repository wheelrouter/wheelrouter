# 账号认证与邮件配置

邮箱注册、验证和密码找回使用服务端邮件投递器。当前支持 Resend HTTPS API；没有 SMTP、控制台输出 token 或假发送模式。GitHub 与 Google OAuth 不依赖邮件投递器，但新账号仍必须通过邀请邮箱白名单。GitHub 登录只接受 `/user/emails` 明确标记为 verified 的邮箱；没有已验证邮箱时终止回调且不创建会话。

## 必需配置

| 服务端变量 | 配置 |
| --- | --- |
| `BETTER_AUTH_URL` | 实际站点 origin；生产必须为 HTTPS。用于认证与邮件链接，不能使用用户提供的 Host。 |
| `BETTER_AUTH_SECRET` | 稳定的随机服务端 secret；变更会影响已有 token。 |
| `INVITE_EMAIL_ALLOWLIST` | 允许创建账号的精确邮箱，逗号或换行分隔。空/非法名单拒绝新账号；移除名单不阻断已有账号登录和密码找回。 |
| `AUTH_EMAIL_PROVIDER` | 显式设置为 `resend`。 |
| `AUTH_EMAIL_FROM` | Resend 已验证域名下的发件邮箱，例如 `accounts@example.com`；这里填写纯邮箱地址。 |
| `RESEND_API_KEY` | 通过部署环境 secret 配置具有邮件发送权限的 API key。不要提交真实值。 |

邮件配置缺失/非法时，注册、验证重发、找回请求在账号查询前统一返回 `503 AUTH_EMAIL_UNAVAILABLE`。投递器最多等待 10 秒，仅服务返回接受 ID 才认定接受投递；这仍不代表收件箱成功送达，应在邮件服务控制台监控退信与投递失败。

## OAuth

GitHub 配置 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`，回调 URL 必须是 `<BETTER_AUTH_URL>/api/auth/callback/github`。两项均有效才启用服务端 Provider。Google 使用对应的 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` 及 `/api/auth/callback/google`。

本地开发可使用 `localhost` 或 `127.0.0.1`，但 Google OAuth 客户端的“已获授权的重定向 URI”必须逐项登记实际使用的完整回调地址：

```text
http://localhost:3000/api/auth/callback/google
http://127.0.0.1:3000/api/auth/callback/google
```

仅添加 JavaScript 来源不够；协议、主机、端口、路径必须匹配，不能用通配符代替。Google 显示 `redirect_uri_mismatch` 时，在 Google Auth Platform → Clients 中修改与本机 `GOOGLE_CLIENT_ID` 对应的客户端，然后从登录按钮发起新请求；不要重用旧错误页。2026-09-15 已在 Google Cloud 的 AI Gateway Local 客户端补登记 localhost 回调，保留原 127.0.0.1 回调。Chrome 从 localhost 登录按钮重新发起 Google OAuth，选择原有账号后成功回到本站，并显示原账户菜单；实际回调已通过。此项独立于本站 trustedOrigins 校验。

前端构建变量 `VITE_AUTH_SOCIAL_PROVIDERS="google,github"` 控制登录按钮；仅在相应服务端配置齐全后启用，并重建前端。该变量不是认证权限依据。测试使用受控 OAuth token 交换，真实第三方回调仍须使用部署域名和测试账号验收。

## 邮箱与密码生命周期

- 注册发送有效期 1 小时的验证链接；验证前不创建登录会话，密码登录返回 `EMAIL_NOT_VERIFIED`。登录表单提供重新发送验证邮件的操作。
- 注册和邮件投递在启用事务的 Better Auth Drizzle 适配器内等待完成；投递失败会失败返回并回滚注册。已有账号的验证重发失败保持未验证状态，不开放登录。
- 验证后跳回 `/login?verified=1`，用户自行登录。重复验证是幂等操作，不生成新会话；过期/非法链接给出可访问的状态提示。
- `/forgot-password` 发送找回请求；链接通过认证端点跳到同站点 `/reset-password`。外部重定向目标被拒绝。
- 密码重置 token 有效期 1 小时。生产路径在同一 PostgreSQL 事务内锁定账户、消费 token、使该账户其他重置链接失效、改密并删除全部旧会话；任何一步失败都会回滚。账号 ID 及账号资产保持原归属。
- 找回与未登录的验证重发接口对不存在邮箱和投递失败返回相同通用响应，并使用 750ms 有界响应时延下限降低时序枚举；通用响应不证明已投递。投递失败仅记录 `auth_email_delivery_failed` 与邮件用途，不记录收件人、token、URL 或上游诊断。未配置时仍对所有邮箱统一返回 503。外部邮件投递超过该下限时仍可能产生时序差异，生产应配合网关限流与异步邮件队列继续加固。
- 现有未验证的邮箱密码账号也需要验证后才能再次密码登录；已有已验证账号不因邀请名单变化被封锁。不要批量将历史账号标记为已验证来绕过门禁。

## 本地验证与上线前证据

`pnpm exec vitest run src/lib/account-password-reset.server.test.ts src/lib/auth-email.server.test.ts src/lib/account-auth-options.server.test.ts src/lib/github-auth.server.test.ts src/lib/invitation-policy.server.test.ts src/components/auth/email-notice.test.tsx`

本地测试覆盖邮件接受/拒绝、未配置错误、真实 Better Auth handler 的注册/验证/重置、过期和重放、旧会话撤销、邀请共存、GitHub 已验证邮箱选择及未验证回调拒绝。原子重置通过事务故障注入验证删会话失败时完整回滚；尚未连接真实 PostgreSQL，也没有发送真实邮件或部署。

上线前仍需配置验证发件域、服务密钥、GitHub OAuth App、前端 Provider 列表，并在隔离环境用真实 PostgreSQL 验证事务回滚，再用真实邮箱和第三方回调验收。还需确认邮件服务投递/退信告警；本切片未提供后台重发队列、自动重试或严格恒定时延保证。

### GitHub 本地回调登记（2026-09-15）

当前 GitHub OAuth App 支持最多 10 个 Redirect URI。本地应用同时保留
`http://127.0.0.1:3000/api/auth/callback/github` 和
`http://localhost:3000/api/auth/callback/github`，两项均关闭 wildcard。
Chrome 从 localhost 发起新 GitHub 登录并成功回到带账户菜单的首页；
不需要跨主机改写回调或复制凭据。Google 与 GitHub 的完整本地回调验证见
[本地登录诊断记录](team/openrouter-parity/2026-09-15-auth-local-origins.md)。
