# Chat 模型目录由 443 文本模型变为 18：身份范围只读诊断

2026-09-15。用户截图显示 localhost:3000/chat 仅 18 个模型；root 的当前浏览器 AX 确认个人菜单为钱包 `0x7f74…26fA`、默认工作区、1 个会话。本片使用 diagnosing-bugs 的可重复对照方法，只读本地 preview 数据及执行无运行时凭据的实际目录函数。没有修改代码、用户、workspace、钱包、成员或凭据，没有读取凭据密文/明文或解密，也没有对外发起模型/API 请求。

## 结论

当前钱包身份与此前邮箱身份是两个不同用户，各自有名为 default 的工作区。钱包用户没有 OpenRouter BYOK，且不是邮箱工作区成员，因此该身份只得到本地静态目录；对同一目录应用 Chat 的文本输入/输出过滤，结果恰好为 18。此前的 OpenRouter 配置及免费模型聊天证据仍存在于邮箱工作区，并未被删除。

以下 ref 是数据库 ID 的 MD5 前 8 字符，仅用于脱敏关联，不是可登录标识。

| 项目 | 当前钱包身份 | 此前邮箱身份 |
| --- | --- | --- |
| 可见身份 | 0x7f74…26fA | ar…@gmail.com |
| user ref | c533d4c2 | 58874a39 |
| default workspace ref | 9c49a801 | 2b9a0359 |
| 启用且未撤销 OpenRouter 凭据 | 0 | 2；其中一条不限模型，均无 key/user allowlist |
| workspace 成员关系 | 仅自己工作区的 admin | 仅自己工作区的 admin |
| account provider | siwe | github、google |
| Chat room 数 | 1 | 8 |

历史免费聊天报告中的成功 generation `009ea961-3ea2-46eb-a1ad-43e8f679f5d0` 和 room `39acd3a1-485c-46f3-aac9-02641b3f226b` 的 DB user/workspace ref 均为 `58874a39 / 2b9a0359`。该 generation 保留 `is_byok=true`、HTTP 200、159 tokens、cost 0。此前的 444 总模型、443 文本模型、19 免费模型来自此身份当时的真实目录验收；本片没有重新访问该上游，因此不保证它此刻仍精确为 444。

## 实际路径与可重复信号

- `/api/models/callable` 必须读取 session.user.id；显式 workspace_id 通过成员/owner解析，否则选该用户 default workspace。浏览器请求带 same-origin session 并禁用缓存，hook 对 userId/workspaceId 的变化重新读取。
- `findByokCatalogCredentials` 对非空 workspace 使用精确 workspace 匹配，再应用 user/key allowlist；不存在符合范围的凭据时，OpenRouter 目录源直接返回空 runtime，不发生上游请求。
- `listCallableGatewayModelCatalog(null)` 执行真实本地目录代码；按 `useCallableModels` 相同的 text input/output 谓词过滤，实际输出：`{"source":"actual_local_catalog_no_runtime_credentials","total":19,"chatText":18,"runtime":0,"free":1}`。此计数不代表 live verification，也不证明免费自动路由能实际成功。
- PostgreSQL 对照使用 `docker --context colima-agw-p1-review exec agw-p1-postgres psql -U postgres -d agw_local_preview`，每批查询均 `BEGIN READ ONLY` / `ROLLBACK`。只选脱敏 user/workspace ref、provider、启用/撤销与限制布尔值、已有验收记录的计数/状态。
- 模型数反馈命令使用 `npx tsx -e` 导入 `src/lib/ai/runtime-model-catalog.server.ts` 的 `listCallableGatewayModelCatalog` 并传 null，断言 text=18/runtime=0，已执行通过。此命令不读取 preview 凭据、不解密、不调用远程模型。

## 恢复策略与限制

恢复此前范围应打开 `http://127.0.0.1:3000/chat` 并使用原 Google/GitHub 邮箱身份登录。数据库显示该身份已关联 GitHub 和 Google。root 另行实测 127 登录入口能够到达 Google 的 AI Gateway Local 授权页，而 localhost 回调 URI 未在 Google 登记；到达授权页不等于完成回调登录。本片未替用户登录。登录后确认进入原工作区，再读取当前目录；上游可见模型数会随发布与账户权限动态变化。

若希望同一个钱包也进入原账户，需要有验证两个身份控制权、明确冲突处理和授权的账户链接流程。不能通过复制 BYOK、直接给钱包账户授信、自动合并 user 或把所有 default workspace 视为同一个来修复显示。当前证据只能说明两个身份尚未关联，不代表账户链接 UI 已实现或已获授权。

本片无代码修改，无账户切换、密钥迁移、权限扩张、额度变更、外部调用、生产操作、提交或推送。
