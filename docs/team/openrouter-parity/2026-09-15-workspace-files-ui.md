# Workspace Files 页面与 session 访问

日期：2026-09-15。接续 [Files 持久化](./2026-09-15-files-persistence.md)，本片将已有上传、列表、分页和删除接入 Workspace Files 页面，不变更存储 schema 或 bearer Files API 的归属语义。

## 功能与权限

新增 `WorkspaceFilesPanel`，Dashboard 传入当前 workspace ID。页面展示实际 API key 选择器、文件选择/上传、刷新、文件名/大小/上传时间、分页，以及两步确认删除。组件使用独立 EN/ZH copy 和紧凑表格；用户上传文件仍不可直接下载。没有创建隐藏 key，也不要求浏览器粘贴、读取或保存 API secret。

新 `/api/workspace-files` session API：GET 查询可选 key 和该 key 的文件，POST 接收 multipart 上传，DELETE 删除指定文件。POST/DELETE 先使用项目已有 `requireSameOriginMutation` 检查精确 Origin；全部方法读取真实 session，忽略客户端提供的 user/owner 字段。后端错误脱敏，不返回 SQL、凭据或文件 bytes。

服务器每次操作重新检查 workspace owner/member 权限，并只接受如下实际 key：

- `api_key.user_id` 必须等于 session user，workspace 必须精确等于当前 workspace；null legacy scope 不自动映射到默认 workspace。
- `creator_user_id` 必须为本人或 null；非 management、非 `__` 内部保留名称、未撤销/停用/过期。
- 使用上述 user、key、workspace 构建精确 `FileOwner`，复用持久化 storage，不因成员角色而读取他人的文件。

`user_id` 是现有 key 的归属主体，`creator_user_id` 是可由管理员设置的归因字段，不能互换。特殊管理员代建/归因给其他成员的 key 本片保守排除；“暂无符合条件的 key”不等于 workspace 没有任何 key。空状态提供已有 API Keys 页面入口；没有符合条件的 key 时不可上传。

## 切换与竞态处理

workspace 变化会重挂载整个文件作用域；key 变化重挂载文件列表，立即清除旧文件、待删除确认及所选上传文件。异步响应检查请求版本/组件生命周期，防止旧 workspace/key 响应覆盖当前列表。上传/删除请求绑定点击时的 workspace/key；切换之后其回包不修改新作用域。删除使用实际 file ID，不根据表格行位置推导目标。

## 已执行验证

```sh
npm test -- src/components/workspace-files-panel.test.tsx src/lib/workspace-files-api.server.test.ts src/lib/files-api.server.test.ts
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_files_20260915_test node --import tsx scripts/check-workspace-files-postgres.ts
npm run typecheck:all
```

46 项聚焦测试通过：组件验证无 key 引导、旧 workspace/key 延迟响应忽略、切 key 清除删除确认、上传/删除传递精确 key ID；session API 验证未登录、跨域/缺 Origin 拒绝、客户端伪造 user 忽略与错误脱敏；此前 bearer Files 的 35 项契约继续通过。应用及 scripts 类型检查均退出 0。

独立 PostgreSQL 四组验收通过：真实 key 状态/归属筛选及其他成员拒绝；session facade 使用精确 FileOwner 上传并回读 bytea；数据库 key 撤销和成员移除使访问/删除失败；本人删除实际清除存储行。该脚本把测试 actor 传给 `ForUser` 领域函数，真实查 PG 权限与文件，不冒充完整浏览器 cookie/session HTTP 认证；session/Origin 边界由 handler 聚焦测试验证。

脱敏结果 `/tmp/agw-workspace-files-postgres.json`，类型检查 `/tmp/agw-workspace-files-types.log`。独立库 user/key/workspace/file 最终计数均为 0。未读取或修改预览用户文件，没有生产、提交、推送或部署。

## 保留限制

本片没有浏览器登录后真实上传操作或手机截图验收；不能据组件测试宣称像素级参考一致。100 MiB 仍采用整包缓冲，Worker 大文件压力、配额、到期回收、特殊管理员归因 key 的产品流程、Workspace 正式跨 key 共享、生成文件下载、文件用途/路径完整参考规则继续待办。页面只展示当前 key 文件，不扩大为共享网盘。
