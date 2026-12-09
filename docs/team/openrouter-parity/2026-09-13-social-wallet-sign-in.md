# Social and wallet sign-in — local verification

User requested working Google, GitHub, and MetaMask login, not decorative
buttons. Work remains local; no GitHub push or production deployment.

## MetaMask

Implemented Better Auth SIWE with a database-backed single-use nonce, a
five-minute signed HttpOnly browser cookie, exact origin/domain/URI/chain
validation, expiry checks, and cryptographic EIP-191 signature verification.
The browser requests `eth_requestAccounts` and `personal_sign` only. Private
keys and seed phrases never enter this application. Both injected MetaMask and
EIP-6963 provider discovery are supported. Errors distinguish missing wallets,
cancelled prompts, already-pending prompts, and failed authentication.

Migration `0083_wallet_sign_in.sql` adds wallet identities and a unique
case-insensitive address/chain index. The migration runners and readiness
minimum are updated. New wallets require an exact `INVITE_WALLET_ALLOWLIST`
entry; ordinary email registration cannot create reserved wallet identities.
Wallet login never treats an unverified supplied email as identity evidence.
Ethereum EOA wallets are supported; contract wallet verification is not yet
implemented. Wallet and email accounts are separate unless a future explicit,
authenticated account-linking flow is added.

Real browser acceptance on 2026-09-13: the user's installed MetaMask connected
to `http://127.0.0.1:3000`, displayed a SIWE login request with no asset changes,
signed it, and reached authenticated `/onboarding`. A read-only PostgreSQL
query confirmed `provider_id=siwe`, the matching wallet identity and one valid
session. No wallet secrets were accessed, no transaction was requested, and no
test balance was added to this real wallet account.

Checks: six focused files / 48 tests passed, application typecheck passed,
migration runner and deployment readiness contracts passed, onboarding
contract 16/16 passed. Tests use ephemeral generated test wallets for valid
and forged signatures, replay, wrong browser/origin/domain/URI/chain, expiry,
invitation refusal and repeat login. Real migration applied only to the
isolated `agw_local_preview` database.

## Google and GitHub — configuration still pending

Existing backend implements both OAuth providers; GitHub selects a verified
email from the provider. Current preview has no OAuth client credentials.
Google initiation was reproduced returning `PROVIDER_NOT_FOUND`.

The user supplied the same Google/GitHub test email; it is now in the ignored
local preview launcher's invitation list. Google Cloud was opened under that
account. The currently selected `My First Project` has no OAuth clients and
needs consent/branding setup. Browser configuration paused when macOS locked;
the user has been asked to unlock. No Google/GitHub real login success claimed.

Local OAuth configuration to finish:

- Name: AI Gateway Local; homepage/origin: `http://127.0.0.1:3000`.
- Google web application redirect: `http://127.0.0.1:3000/api/auth/callback/google`.
- GitHub OAuth application callback: `http://127.0.0.1:3000/api/auth/callback/github`.
- Google `openid email profile`; GitHub identity and verified email only.
- Keep each client secret in the ignored `preview.local/config.json` (0600),
  never in a `VITE_` variable or checked-in file. Set
  `VITE_AUTH_SOCIAL_PROVIDERS=google,github` only when both are configured.
- Restart `node preview.local/start.mjs` without stopping the database, then
  verify each real redirect/callback, account identity and authenticated session.

Creating new OAuth access or accepting provider terms in the browser requires
the applicable browser action-time confirmation. Prepare the exact app and
scopes before requesting that confirmation.

## Follow-up: OAuth setup and recovery UX

Google branding and GitHub OAuth registration forms are prepared but await
user confirmation for the policy acceptance and app creation. No OAuth
credentials have been created or injected yet. Google policy URL was opened
and verified after the user accidentally included question text in the URL.

Direct callbacks without OAuth state remain rejected. They now redirect to
the sign-in form with a restart explanation instead of the generic Better Auth
error page. Cancellation and email-token errors have distinct messages. Three
new red tests reproduced the prior behavior; all 23 focused tests and app
typecheck passed after the change. HTTP and browser recovery were verified.

The local Node runtime needs the existing loopback proxy to reach Google. An
ignored preview-only EnvHttpProxyAgent bootstrap is ready for the next restart,
with loopback excluded. Both provider endpoints and the local preview returned
200 in the proxy preflight. No production network or credentials were changed.

## OAuth 本地配置与 GitHub 真实验收（追加）

- Google Web 客户端与 GitHub OAuth app 已创建，两组凭据仅存于忽略的 0600 本机预览配置。临时凭据输入服务已停止。
- GitHub consent 已由用户确认。首次回调因本地代理丢失压缩响应标记失败；provider 实际 token 交换路径的最小诊断复现 gzip 被当文本，指定 OAuth 请求接受未压缩响应后通过。代理处理仅在 preview bootstrap 中生效。
- 修复后重新发起 GitHub 登录，Chrome 进入 /dashboard，数据库确认 github 身份、已验证邮箱与有效会话。
- Google 已完成姓名/头像/邮箱 consent，浏览器回到本地 Dashboard，数据库确认 Google 账户和有效会话；与 GitHub 关联到同一用户。MetaMask 既有真实验收保留。
- 未提交、推送或部署。
