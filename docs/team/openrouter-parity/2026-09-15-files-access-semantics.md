# Files 上传来源、下载与访问边界

日期：2026-09-15。范围：E06 / 范围索引 API-06 的本地契约修正。参考为已保存的 [R35 Files API 证据](./2026-09-09-reference-evidence.md)及 [E06 缺口记录](./2026-09-09-feature-gap-matrix.md)，本轮未重新抓取官网。R35 明确用户上传文件不能直接下载，沙箱生成文件另有下载路径；不能把上传接口当成网盘。

## 已修正行为

原 `files-api.server.ts` 对每次上传保存 `downloadable=true` 并允许下载原始 bytes，与已保存参考语义冲突。现在内部记录明确 `source=user_upload`；上传、列表、元数据均返回 `downloadable=false`。访问 `/files/{file_id}/content` 先执行正常认证和文件归属检查：本人本 key 上传返回 HTTP 400 / `file_not_downloadable`；他人或不存在的文件均返回 404 / `file_not_found`。错误响应不包含原始内容和下载 header。

没有增加生成文件注册入口，客户端 multipart 中的 `source=generated`、`downloadable=true`、`owner_key`、`workspace_id` 等额外字段不能把上传变成生成文件或改变归属。生成文件下载的后端能力仍未实现。公开 file/list/delete JSON 字段和路由保持原结构，400 已在原 content OpenAPI 状态集合内；400 错误码是本站明确拒绝方式，未宣称等同官方完整错误协议。

当前隔离仍为 bearer key，不提供 Workspace 内跨 key 共享。内部归属同时保存 user、key、认证时的 workspace，防止同 key 迁移 scope 后访问旧 workspace 的文件。列表显式 `workspace_id` 只接受当前认证 key 对应的 workspace；不匹配或空值返回 400 / `unsupported_workspace_scope`，不再忽略参数后伪装已切换空间。不传参数继续按当前 key 范围读取。正式 Workspace 共享、管理角色和成员生命周期需后续专项实现。

分页按创建时间倒序并以 id 打破同毫秒平局。`cursor` 和既有 `after` 别名保留；外部 key、已删除或不存在的 cursor 统一返回 400 / `invalid_cursor`，不会静默重启第一页。显式 limit 必须是 1–1000 的整数字符串；缺省继续为 20。新增拒绝语义使用已发布 list 400 状态，不声称其具体错误文本来自官方。

## 验证与证据边界

```sh
npm test -- src/lib/files-api.server.test.ts
node --import tsx scripts/check-files-openapi-contract.ts
git diff --check -- src/lib/files-api.server.ts src/lib/files-api.server.test.ts scripts/check-files-openapi-contract.ts
```

34 项 focused 测试及 Files OpenAPI 检查、diff check 通过。测试调用真实上传/列表/元数据/删除/content handler 和真实 `authenticateApiRequest`；仅 key 数据库 lookup 为受控 fixture，没有 mock 掉认证函数。覆盖：

- 上传 metadata 的稳定结构、来源/可下载字段伪造、本人 content 拒绝且无内容泄露。
- 五个 handler 分别验证缺失、撤销、停用、过期凭据，并检查被拒绝的操作未删除原文件。
- 跨用户、同用户跨 key、同 key 不同 workspace 的列表隔离和 404 访问/删除拒绝。
- 显式 Workspace 范围、同毫秒分页无重叠、cursor/after、末页/空页、失效 cursor 和非法 limit。
- 删除响应与删除后的 metadata/content/delete 404。

这里的撤销/停用/过期通过 lookup 返回真实认证函数所使用的状态核验，不构成真实数据库 API key 撤销、成员撤权或完整 HTTP 服务器集成认证。没有浏览器 Files 页面验收。

应用 typecheck 本次只报告同时进行的 Stripe 修改 `stripe-webhook-event.test.ts:4` 暂缺 `claimFailedStripeWebhookEvent` 导出，Files 文件无类型错误；最终集成检查由主 agent 在各分支修改收齐后执行。

## 保留缺口

仍使用进程内 Map：重启丢失、跨实例不共享，不能宣称 Files 生产可用。数据库/R2 存储、Workspace 正式共享、配额、上传流式大小限制、保留/到期清理、文件名/路径/类型完整参考约束、生成文件可信注册和下载均未在本片实现。未改 schema、未操作外部账户或生产、未提交/推送/部署；原付款和账本研发改动全部保留。
