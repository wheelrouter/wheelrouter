# API Reference / Client SDKs 文档结构对照

2026-09-15。实施前使用 Safari 实际查看 `https://openrouter.ai/docs/api_reference/overview` 和 `https://openrouter.ai/docs/client-sdks/overview`，读取 AX、截图，验证 SDK npm→pnpm 切换。Chrome extension 本次认证不可用，未据此推断参考不可访问。

## 实施前参考模型

两页共享顶部品牌/搜索/产品导航和 Docs、API Reference、Client SDKs、Agent SDK、Cookbook 第二层选项卡。左侧是当前栏目的分组导航，正文居中，右侧 On this page 是独立文章锚点导航；主导航、上下文导航、文章目录不能合并成大卡片。

API 首屏：API Guides eyebrow、API Reference h1、简短副标题和 Copy page，然后一段请求/响应说明；接 OpenAPI specification、YAML/JSON 两个链接、Requests、Completions request format 和代码。下文按请求/响应、Headers、Structured outputs、Finish reason、成本查询组织。左侧 API Guides、Versioning、API Reference 是三个分组，部分端点家族可展开；右侧目录区分 h2/h3 层次。

SDK 首屏：Client SDKs eyebrow/h1、轻量客户端副标题、一段解释，随后 Installation 两列 Language/Package 表及 npm/pnpm/yarn/bun/deno/pip/go 标签代码。包管理器 tabs 独立于下面 Quick example 的 TypeScript/Python tabs。后文依次何时使用、Quick example、Client vs Agent 比较表、Next steps。默认 npm；实际切 pnpm 显示 pnpm add。

目标保持本站真实 API、模型ID及 OpenAI `openai` 客户端包；不复制 OpenRouter 自有包名/发布状态，不声称全部参考 endpoint 已实现。共享 shell 由另一 agent 管理；本片仅提供 API/SDK article 与旧路由/canonical wrapper 接入。已有详细端点契约保留为文档附录，旧的大卡片落地页不再作为默认首屏。

## 实现与验证

- 新增独立 `ApiReferenceDocument` / `ClientSdkDocument`，复用共同 docs shell；旧 `/api-reference`、`/sdk` 和 canonical `/docs/api_reference/overview`、`/docs/client-sdks/overview` 都进入同一文章结构。
- API 首屏按规范链接、请求 schema、认证、流式、结构化输出、响应、费用与错误组织。既有详细端点内容保留为可展开附录；指向附录内的旧 hash 会自动展开。
- SDK 使用真实官方 `openai` npm/PyPI 包、本站 base URL 和模型 ID。安装 npm/pnpm/yarn/bun/pip tabs 与 TypeScript/Python 示例 tabs 独立。左导航语言入口与直接语言 hash 会选中对应代码；不再两个入口都落到默认 TypeScript。
- EN/ZH 正文随现有 locale 切换；不引入本品牌未发布客户端包。
- 聚焦验证：`npm test -- src/components/docs/ApiSdkDocuments.test.tsx`，3/3 通过；覆盖页面结构、API schema/curl 切换、SDK 安装和示例独立切换、侧栏语言实际切换、中文正文和真实包链接。`git diff --check` 通过。
- Node 集成构建由 root 统一执行；SDK runtime/public-discovery 源码契约由 shell agent 随移动后的组件调整。

## 边界

本片是 API/SDK 文档信息结构与交互改造，不代表参考站所有端点或 SDK 产品已实现。本站继续使用 OpenAI 客户端和已有网关协议；Agent 运行时仍由应用侧控制。桌面浏览器验收与组件测试不替代所有移动端、所有端点协议或外部 SDK 商业调用验收。

## Safari 实际验收

2026-09-15，本地 `127.0.0.1:3000`，Safari 截图尺寸 1132×768：

- `/api-reference?locale=en`、`/sdk?locale=en` 已确认只显示一套双层 docs header，三栏分别为分组侧栏、正文、On this page。
- SDK 实际点击 pnpm 后显示 `pnpm add openai`；点击侧栏 Python 后 URL 为 `#python-example`、Python tab selected、正文含 `from openai import OpenAI`；再点 TypeScript 后选中 TypeScript 并恢复其代码。安装选中的 pnpm 在语言切换后保持。
- canonical `/docs/client-sdks/overview?locale=zh-CN` 显示中文正文、安装表格和同一真实 `openai` 包。另协助 shell agent 截取了 Cookbook 中文正文。
- 截图：`/tmp/agw-api-reference-desktop.png`、`/tmp/agw-sdk-desktop.png`、`/tmp/agw-sdk-python-desktop.png`、`/tmp/agw-sdk-zh-desktop.png`；协作截图 `/tmp/agw-cookbook-zh-desktop.png`。这些是当前页面直接截图，未拼接或重绘。
- 本次 Safari 未启用 Develop 菜单，尝试响应式快捷键及窗口缩窄未得到窄屏。因此仅确认上述桌面状态；未将 CSS 断点或组件测试冒充真实移动端验收。未修改浏览器系统设置。

## Final integrated verification

Root verified application and script typechecks, Node and Cloudflare builds, and 115 focused UI/auth/account tests. The three Docs/SDK contracts pass. Seven old/canonical/Ori page URLs return HTTP 200 with one header. No production release was performed.

Final Safari responsive checks completed at 390×844 CSS pixels: SDK English, API Chinese, and Cookbook English show no visible horizontal page overflow. SDK mobile navigation opens/closes, on-page contents expand and jump to Quick example, and the horizontally scrolling five-tab navigation reaches Cookbook. Screenshots (1132×768 whole-window captures): `/tmp/agw-docs-sdk-mobile-en.jpg`, `/tmp/agw-docs-api-mobile-zh.jpg`, `/tmp/agw-docs-cookbook-mobile-en.jpg`, `/tmp/agw-docs-sdk-mobile-menu.jpg`, `/tmp/agw-docs-sdk-mobile-toc.jpg`, `/tmp/agw-docs-cookbook-mobile-nav-end.jpg`. Root independently inspected all three mobile screenshots. Safari responsive mode was exited and its developer-menu setting restored to its original off state. This supersedes the earlier handoff note that narrow-screen validation was pending.
