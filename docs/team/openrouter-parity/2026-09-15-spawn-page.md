# Spawn 页面参考与实现

2026-09-15，使用 ui-reference-fidelity。先实地 Safari 观察官网，之后才修改目标页面。当前目标原来只有 Labs 外链，没有 `/spawn` 路由。共享 header/layout 由 root 管理。

## 实施前参考模型

官方 `https://openrouter.ai/spawn`，Safari 1132×768，首屏为全局单行产品导航；居中紫色像素 SPAWN + BETA；副标题 `any agent, on any cloud`。内容宽约 624px，第一步圆形编号 + Pick an Agent，整行搜索框，三列可选 Agent 卡（约200×166px）；每卡有品牌图标、名称、两行描述、底栏作者/公开 stars。默认没有选中项。

10 个 Agent：Claude Code、OpenClaw、Codex CLI、OpenCode、Kilo Code、Hermes Agent、Junie、Pi、Cursor CLI、T3 Code。搜索是当前步骤的局部状态。

选择 Claude Code 后 URL 为 `/spawn/claude`；副标题/Agent 网格收起，出现居中的已选 Agent 卡，点击可回到 Agent 选择。第二步 Pick a Cloud 有独立搜索，二列卡片按 Recommended（DigitalOcean、Sprite）和 More（Local Machine、Local Sandbox、Hetzner Cloud、AWS Lightsail、GCP Compute Engine、Daytona）分组。

选 DigitalOcean 后 URL 为 `/spawn/claude/digitalocean`，顶部是两个可返回的 Agent/Cloud 选择卡，中间 on；第三步 Spawn 显示官方安装脚本和 `spawn claude digitalocean`，底部黑色整行 Copy 按钮。点击 Agent 卡回 `/spawn`，已选 Claude 卡仍标记；改选 Codex→Local Machine 实际命令为 `spawn codex local`。这些操作仅改变选择/展示命令，不创建云资源。

步骤下方保留 Under the Hood：Provision→Install→Authenticate→Configure→Connect 五步及两段官方 CLI/script 示例；Why Spawn 四项；Install Spawn 命令与官方 GitHub 仓库链接。没有页面侧云密码表单，也没有浏览器内真实部署按钮。

状态模型：`agent`、`cloud`、`step`、`agentSearch`、`cloudSearch`、`copyStatus` 独立；切换 Agent 要重置 Cloud 与已复制状态。选择步骤影响内容而非全局导航；默认页正常文档滚动，共享顶栏固定，截图未见独立侧栏。

原始截图：`/tmp/agw-spawn-reference-desktop.png`、`/tmp/agw-spawn-reference-cloud.png`、`/tmp/agw-spawn-reference-command.png`。

## 目标映射

保留 SPAWN 三步选择/命令模式。显示并复制真实官方 OpenRouter Spawn CLI 命令，明确工具归属；不把它改名为未发布的 AI Gateway 云部署服务。无需浏览器收集 API/cloud secrets，不执行安装、OAuth、provision 或 SSH。另提供本站 API 文档入口，避免声称官方 Spawn CLI 会自动使用本站余额或凭据。

仅在权威公开仓库/实际页面能确认的 agent/cloud ID 组合上生成命令；不能猜测脚本路径。URL 选择状态在本站使用查询参数，避免新增未支持的深层部署路由。代码依赖先落盘，最后新增 route，避免热更新破坏运行站。

## 实现与证据

新增 `src/routes/spawn.tsx`、`src/components/spawn/SpawnPage.tsx`、`spawn-data.ts`、`spawn-copy.ts`、`spawn.css`。薄路由负责经过白名单校验的 query state；组件负责步骤、搜索、已选卡片回退和复制反馈。CSS 隔离于 Spawn，路由 head 提供 stylesheet URL，避免客户端注入前的无样式首屏。共享导航/Labs/sitemap 由 root 接线。

展示数据来自官网实际页面及官网链接的 `OpenRouterTeam/spawn` 公开仓库 `manifest.json`。只提取展示字段与支持矩阵，不使用安装配置或环境变量。10 agents × 8 clouds 中 79 个组合具有实现；T3 Code + Local Sandbox 不支持，UI 禁用该项，解析和命令生成同时拒绝。Stars 是 manifest 中 2026-05-28 的公开快照，tooltip 明确日期，不称实时。原始公开 manifest 保存于 ignored `preview.local/spawn-reference/manifest.json`。

聚焦验证：`npm test -- src/components/spawn/SpawnPage.test.tsx`，6 tests，通过全部目录、局部搜索/空状态、换 Agent 清空 Cloud、返回选择保留选择标记、复制状态重置、79/80 矩阵、恶意/未知 query 拒绝、中文、剪贴板失败不假报成功。浏览器实际验证 Claude Code → DigitalOcean → 命令 → Copy 显示 Copied；query 同步保留 locale。HTTP `/spawn` 返回 200。root 完成集成 app/scripts typechecks、39 tests、Node build，Workers build由root独立汇总。

Safari 桌面截图为 1132×768 原生窗口，最终已将 localhost 的 85% 站点缩放调到 100%，使约 624px 主体与参考一致。第一轮发现全局默认 button 样式覆盖卡片，已通过本组件 data-slot 隔离修复。实际 390×844 响应式模式观察 EN/ZH、两列 Agent、命令局部横向滚动；发现下方 grid 的 min-content 导致页面水平溢出，已改 `minmax(0,1fr)` 与 `min-width:0`，复查无页面水平滚动条。最终交给 Cost agent 继续响应式验收，由其退出并恢复临时 developer 菜单设置。

最终本地截图：

- `/tmp/agw-spawn-desktop.png`
- `/tmp/agw-spawn-cloud.png`
- `/tmp/agw-spawn-command.png`
- `/tmp/agw-spawn-390-en.png`
- `/tmp/agw-spawn-390-zh.png`

附加官网窄屏参考：`/tmp/agw-spawn-reference-390.png`。

## 明确差异与限制

- SPAWN 字标是代码绘制的像素 SVG，字形比官网更细，非官方原始 wordmark，不能称 pixel-perfect。公开 manifest 未提供 wordmark 资产。
- 本站使用 `/spawn?agent=...&cloud=...`，官方为深层路径；操作模型相同，但 URL 形状有意不同。
- 窄屏本站复用共享双行导航，官方是单行图标/搜索/菜单，造成首屏内容整体更靠下；该共享布局由 root 负责。本组件已按窄屏官网改为双列 Agent、较小字标及单列 Cloud。
- 10 个 Agent 的资料和支持矩阵为公开快照，未逐组合执行 CLI。浏览器操作和自动测试均未安装 Agent、执行 shell、创建云资源或调用付费推理。
- 命令属于官方 OpenRouter Spawn；它不会自动使用 AI Gateway 用户余额、API key 或 BYOK 配置。产品文案明确来源并提供本站 API docs 入口。
- 图标使用 manifest 的公开 GitHub 图片 URL，加载失败有本地图形 fallback；依赖外部资源可达性。
