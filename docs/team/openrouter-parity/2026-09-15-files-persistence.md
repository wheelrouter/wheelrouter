# Files PostgreSQL 持久化最小切片

日期：2026-09-15。接续 [Files 来源与访问语义](./2026-09-15-files-access-semantics.md)，覆盖 E06 / API-06 的跨进程持久化。R35 上传不可直接下载、现有 user/key/original workspace 隔离与原 file/list/delete 响应结构均保留。

## 实现与边界

`file-storage.server.ts` 经当前公共 Drizzle/PG 数据库上下文操作新增 `gateway_file` 表，替代业务模块的进程内 Map。0085 将 metadata 和 `bytea` 放在同一行，上传只执行单条 INSERT；数据库错误不可能留下只有 metadata 或只有 blob 的半条记录。bytea 采用 `Uint8Array`/Buffer 的 PG driver 映射，不保存 base64 副本。元数据、列表和删除只读取需要的列，不从数据库传输文件 bytes。

数据库约束固定 `source=user_upload`，`size_bytes` 为 integer、0–104,857,600，且必须等于 `octet_length(bytes)`。保留原 100 MiB 上限和零字节上传，没有扩大限制或新增商业配额。列表使用 `(created_at, id)` keyset、limit+1 和 user/key/workspace 索引；时间保存为毫秒，保证 Date 游标精度与同毫秒分页稳定。

每次读取、列表和删除的 SQL 都携带认证 user、key、original workspace 条件。DELETE 原子删除完整行并返回实际删除 id；并发重复删除的一方返回 404。key 和 workspace 保存不可变归属快照，不使用 `ON DELETE SET NULL` 或 cascade，避免资源删除导致文件转入空 scope 或因撤销而静默删除文件。正常 API key lookup 的真实撤销检查仍先于文件访问。用户 FK 使用既有普通用户资源的 `ON DELETE CASCADE`；这是所有者账户硬删除时的资源处理，不新增自动到期政策。

上传、列表、metadata、删除和 content 授权读取中的 storage 异常统一为 HTTP 500 / `file_storage_unavailable`，不暴露 SQL、连接或原始数据库错误。用户上传仍返回 `downloadable=false`；授权者 content 请求为 400。生成文件的可信创建与下载尚未提供。

**持久化只适用于本次迁移后上传的文件。** 旧进程 Map 没有可恢复的数据迁移来源，不能宣称旧上传自动转入 PostgreSQL。

## 真实执行证据

独立数据库 `agw_files_20260915_test`，本机 PostgreSQL 16 / loopback 55479。完整 0000–0085 新库迁移及相同迁移重放均退出 0；不修改预览数据库。

```sh
MIGRATION_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_files_20260915_test node --import tsx scripts/apply-sql-migrations.ts
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55479/agw_files_20260915_test node --import tsx scripts/check-files-postgres.ts
npm test -- src/lib/files-api.server.test.ts
node --import tsx scripts/check-files-openapi-contract.ts
```

PG harness 的每个 API 操作均使用新 Node 子进程和新 PG 请求连接，真实执行 bearer key 数据库 lookup、handler 和 storage，进程退出后再发起下一次操作，不以 mock 证明持久化。六组验收全部通过：

1. 上传进程退出后，独立进程 metadata/list 回读完全相同；直接 SQL 读取 bytea 与原始内容、size/source/workspace 一致，content 仍不可下载。
2. 真实不同 user、同 user 不同 key 的列表为空，metadata/content/delete 均 404；数据库移动 key workspace 后原文件不可见，恢复原 workspace 才恢复访问。
3. 数据库设置 `revoked_at` 后，五个 handler 全部 401，文件仍存在；只恢复本次 fixture 的授权后可继续访问。
4. 零字节上传成功；三文件设置相同毫秒，跨进程 SQL 游标分页无重叠、has_more 与末页一致。
5. 专用库 trigger 主动拒绝一个上传，真实 handler 返回脱敏 500；总行数不变。直接发送 size/bytea 不匹配 INSERT 触发 DB CHECK，也没有半条记录。
6. 两个独立进程并发删除同一文件，实际结果一份 200、一份 404；删除其余 fixture 后，新进程 metadata 为 404，SQL 文件数为 0。

聚焦 handler 契约测试 35 项、Files OpenAPI 契约及 diff check 通过；unit 测试为速度隔离 storage，以上独立 PG harness 才是实际持久化和撤权证据。脱敏结果在 `/tmp/agw-files-postgres.json`，迁移/重放输出在 `/tmp/agw-files-migrations.log`、`/tmp/agw-files-migrations-replay.log`。数据库 fixture 和临时 trigger/function 已清理，最终 user/api_key/workspace/gateway_file 计数均为 0。共享 PostgreSQL 与预览保持运行。

主 agent 已完成应用/脚本类型检查、Node/Cloudflare 构建及 runner/readiness/OpenAPI/package 接入。0085 已应用到本地预览库，readiness 返回 ready；未更改预览账户或钱包记录。本片不据构建成功声称真实 Worker 大文件容量认证。

## 仍未完成

100 MiB 仍是整包 multipart/bytes 缓冲上限；bytea 会增加数据库存储、WAL/备份体积，未做真实 Worker 内存或大文件压力认证。R2、流式上传、商业配额、保留/到期回收、key 永久删除后的孤立文件管理、Workspace 跨 key 正式共享、文件名/类型/路径完整参考约束和生成文件下载均待后续。未提供完整网页 Files 上传交互或 SDK 集成验收，不能宣称 E06 已全部生产就绪。

没有外部账户操作、生产迁移、提交、推送或部署；本片未读取/变更用户预览中的文件、账号或其他数据。
