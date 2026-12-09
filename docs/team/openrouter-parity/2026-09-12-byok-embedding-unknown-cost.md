# EXEC-12：BYOK Embeddings 未知费用修复

状态：本地开发与验证，尚未提交或部署。基于 `5223669`，关闭全库审查中“BYOK Embeddings 缺 usage 被记成零费用”的 P2；不代表完整 OpenRouter 对齐。

## 最终行为

- 上游 usage 缺失、不完整或不是可靠的非负整数时，持久费用为 `null`；可靠的零 token 用量仍为 `0`。保留请求记录、已知 token、Provider request ID、用户与 Workspace 归属。
- BYOK 响应中的平台费用仍为已知的 `0`；`estimated_upstream_cost_micro_usd` 为未知时返回 `null`。两者含义不同，钱包和账本不会因为此变更扣除 BYOK 费用。
- Generation 元数据保留 `null`，CSV 费用列留空。汇总同时提供已知费用小计与未知请求数；Activity、Dashboard、Billing、Apps、Rankings 区分“未知”和“已知费用小计”。公开模型的有效价格在费用证据不完整时显示不可用。
- 将 BYOK 计入有限预算时，未知成本不能被当作免费请求继续放行；排除 BYOK 的 Key 仍按其配置计算。展示层不把证据不足伪装成准确余额或已确定的预算消耗，也不据此建议增加预算或充值。
- TPM 维持未知用量待对账状态。平台余额结算不能使用未知 usage 费用作为零扣款依据。
- OpenAPI 同步 nullable 费用与汇总字段；客户端应区分未知、已知零费用和部分已知小计。

## 数据迁移与上线边界

新增 `0080_usage_event_unknown_embedding_cost.sql`，已登记两个迁移入口：允许 `usage_event.cost_micro_usd` 为空，并用数据库 CHECK 将空值限定为 BYOK Embeddings。非 BYOK 与其他 API surface 继续要求明确费用；已有记录和默认值保持不变。

迁移仅在隔离本地 PostgreSQL 16 执行，没有操作生产数据库。上线须先迁移后发布代码。应用回退不得将未知行批量改成 `0` 或盲目恢复 `NOT NULL`；旧应用读取新空值的兼容性需要在预发布演练。

历史上已经误记为 `0` 的行没有自动回填，因为旧记录未必保留了足够上游证据。此批也没有新增 BYOK 成本证据补录/对账操作界面；有未知费用且计入有限预算的 Key 可能持续受限，直到取得可靠证据或进入下一预算窗口。后续处理必须保留证据与审计记录。

## 验证

真实集成入口：`TEST_DATABASE_URL=<已迁移到0080的本地专用测试库> pnpm exec tsx scripts/check-embedding-unknown-cost-postgres.ts`。

脚本只接受 loopback 上名为 `agw_embedding_unknown_test`（或其测试后缀）的数据库，拒绝 URL 参数覆盖，不读取环境文件、不执行迁移。调用真实 Embeddings handler、鉴权、BYOK 选择、本地 HTTP 上游与 PostgreSQL，测试数据在 `finally` 清理。

已验证可靠正费用、可靠零费用、缺 usage、部分 usage；Generation/CSV/Analytics、跨用户/Workspace/API Key 隔离、包含与排除 BYOK 的预算、TPM pending、无钱包扣款及数据库空值范围约束。管理 Key 额度元数据和公开有效价格 `cost_unavailable` 也通过真实数据库断言。

最终检查：172 个 Vitest 文件、1511 项通过；十四项邀请 PostgreSQL 用例因本轮未配置其专用连接而跳过。应用及脚本类型检查、Cloudflare 构建、OpenAPI 76 operations、Analytics、Dashboard、Workspace home、Discovery 和迁移 runner 通过。旧 runtime 验收脚本同步明确断言费用非空，未知值不会默认为零。专用 Colima profile 已停止，原 Docker context 已恢复。

没有真实 Provider、浏览器、Worker 或线上新版本证据。下一优先项为财务记录级联删除风险，其后再处理结算逻辑复用与工单路由职责。
