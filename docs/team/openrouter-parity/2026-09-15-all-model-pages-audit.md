# 全量模型页面 HTTP 审计

2026-09-15。本片依据用户“每个模型都去看”的要求，对完整清单逐 URL 检查，不以样本结果外推全部模型。HTTP/SSR 检查与逐页浏览器视觉验收是不同证据；本报告不声称对 607 个页面均做了浏览器像素或交互检查。

## 清单与执行

`openRouterDiscoverySnapshot`（602 行，观测于 `2026-09-14T15:45:28.499Z`）与 `gatewayModels`（18 行）按 exact model ID 去重，共 **607 个唯一模型**，其中 5 个仅在本地 gateway 清单。

| 互斥主类型 | 数量 |
| --- | ---: |
| `~` alias | 18 |
| Router | 6 |
| 文本 | 190 |
| 多模态输入、文本输出 | 210 |
| 音频输入 | 61 |
| 音频输出 | 4 |
| 图像输出 | 52 |
| 视频输出 | 29 |
| Embedding | 37 |

每行另外保留完整 input/output modality 数组；上述主类型仅用于分组，不代表模型只能有一种能力。Router 组为已逐页观察并由模板负责人确认的 auto、auto-beta、bodybuilder、free、fusion、pareto-code 六个 ID。

运行入口：`npx tsx scripts/audit-model-pages.ts`。本地页面并发 3、官方页面并发 2；分别 15/25 秒超时、每 URL 至多 2 次尝试；429 使用共享退避，过长 Retry-After 或持续限流将剩余官方项标记为未完成。只 GET HTML，不带 cookie、session、API key，不调用推理、充值或任何写接口。重定向只允许原本地 origin 或 OpenRouter 官方主机。响应正文上限 8 MiB。

产物位于被忽略的 `preview.local/model-page-audit/`：

- `manifest.json`：每个 exact ID、名称、来源、类型、能力、本地 URL、官方 URL；运行开始冻结清单。
- `attempts.jsonl`：逐 URL 的检查时间、HTTP 状态、标题、h1、description、canonical、字节数与 SHA-256、匹配结果及错误。不会保存整页正文或秘密。
- `results.jsonl` / `results.csv`：每模型一行，分别保留本地与官方结果；`results.json` 提供同样内容的格式化数组。
- `summary.json`：汇总计数、时间、限流与未完成状态。

`--list-only` 仅列清单，`--resume` 跳过已有终态，`--local-only` 在独立 `local-only/` 子目录检查全部本地页面，`--rerun-local` 复用官方结果并再次检查全部本地页面。`--report-only` 仅从既有观察结果重写汇总，不再请求页面。`--rerun-local` 用于模板修改后的完整复检，不对官方重复施压。

## 已发现问题

初次本地 607 URL 全部 HTTP 200 且有模型详情结构；5 个标题与正文身份不一致：

| 请求 ID | 初次 title 对应模型 | h1 |
| --- | --- | --- |
| `~anthropic/claude-opus-latest` | Claude Opus 4.8 | Claude Opus Latest |
| `~anthropic/claude-sonnet-latest` | Claude Sonnet 5 | Claude Sonnet Latest |
| `~deepseek/deepseek-v4-flash-latest` | DeepSeek V4 Flash | DeepSeek V4 Flash Latest |
| `~moonshotai/kimi-latest` | Kimi K2.7 Code | Kimi Latest |
| `anthropic/claude-opus-4.1` | Claude Opus 4.8 | Claude Opus 4.1 |

另外，初次各详情页第一个 canonical 均继承 `/models`。对 GPT-4.1 Mini 的完整 head 复核确认存在两个 canonical：父 `/models` 和正确子 `/models/openai/gpt-4.1-mini`。审计脚本补充本地 canonical 唯一性与 exact path 匹配检查。两个问题已反馈模板/数据 agents。root 修复 exact discovery metadata 优先级以及父页面 head 继承后，2026-09-15T12:04:40Z 的全量本地复检 **607/607 通过**。包括 title/h1/模型 ID、普通详情与 alias/router QuickStart 结构，以及唯一且正确的 canonical；结果单独保存于 `local-only/`。

## 最终结果

完成于 **2026-09-15T12:15:58Z**。最终 `results.jsonl` 和 CSV 都是 **607 行 / 607 个唯一 ID**，所有行的 local/reference 均有实际检查时间和非零尝试数，遗漏为 0。

| 检查 | 结果 |
| --- | --- |
| 本地 HTTP | 607/607 返回 200 |
| 本地身份、标题、h1、结构与 canonical | 607/607 通过 |
| 本地模板分布 | 普通 discovery 578、仅 gateway 5、alias QuickStart 18、router QuickStart 6 |
| 官方 HTTP | 607/607 最终返回 200，包含以下需复核页面 |
| 官方身份/HTML 检查 | 600 通过，7 需复核；不能称 607 全绿 |
| 官方重试 / 429 / 未访问 | 1 / 0 / 0 |

`openai/gpt-5.6-sol:batch` 尝试两次，最终 HTTP 200 并通过。记录保存最终响应，未保留首次错误原因，因此不推断首次失败的具体网络原因。

### 官方需复核项

| ID | 逐 URL 实际结果 |
| --- | --- |
| `gemini/gemini-2.5-flash` | 同 ID 官方 URL 为通用 OpenRouter 页面，无 h1/canonical |
| `groq/openai-gpt-oss-120b` | 同 ID 官方 URL 为通用 OpenRouter 页面，无 h1/canonical |
| `mistral/mistral-medium-latest` | 同 ID 官方 URL 为通用 OpenRouter 页面，无 h1/canonical |
| `together/llama-3.3-70b` | 同 ID 官方 URL 为通用 OpenRouter 页面，无 h1/canonical |
| `xai/grok-4.3` | 同 ID 官方 URL 为通用 OpenRouter 页面，无 h1/canonical |
| `google/gemini-2.5-pro-preview` | 官方重定向到 `/google/gemini-2.5-pro`，title/h1/canonical 均为正式版 |
| `google/gemini-2.5-pro-preview-05-06` | 官方重定向到 `/google/gemini-2.5-pro`，title/h1/canonical 均为正式版 |

前五项恰是本地 gateway 独有的 ID；不能据同域名 HTTP 200 宣称存在同名官方模型详情，也没有自动猜测或改写 Provider 前缀。后两项是实际官方重定向，保留 requested/final URL，未改成本地静默跳转。

初轮审计曾将 `deepseek/deepseek-r1` 的标题 R1 和 `minimax/hailuo-3` 的标题 H3 标为需复核；两页 h1 分别是完整的 `DeepSeek: R1` 和 `MiniMax: H3`。这是审计规则原先排除两字符简称导致的误报。规则改为允许两字符名称，使用已保存的实际 title/h1 重新比较，JSON 中记录 `titleMatchReassessedAt`，没有重新访问或伪造响应。初轮原始结果仍保留在 `initial/` 与 `attempts.jsonl`。

### 验证和明确限制

- `npx tsc --project tsconfig.scripts.json --noEmit` 通过；实际全量 HTTP 审计及修复后全量本地复检已完成；CSV/JSONL 行数、唯一 ID、两侧访问记录、607 个唯一 local canonical 另行断言通过。
- 最终命令因 7 个官方 review 项返回退出码 1，这是保留未满足条件的预期结果，不能把退出状态隐藏成全部通过。
- 最终本地结果收集并核验全部 canonical 链接。官方首轮在增加多 canonical 采集前已开始，所以该轮仅记录每页第一个 canonical；CSV 的 `reference_all_canonicals_observed` 留空，未将未采集的数组补成假证据。
- 本片覆盖所有列出的 URL 的 HTTP 与 SSR 身份/结构，不证明浏览器 hydration、像素布局、所有按钮、当前账户 eligibility、上游可用性、价格/计费或真实推理。浏览器按模板族的检查由其他 agents 另行记录在模型详情布局报告。
- 无推理请求、API key、用户数据修改、生产操作、提交、推送或部署。
