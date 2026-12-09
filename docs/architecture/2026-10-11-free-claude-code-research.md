# Free Claude Code 对 WheelRouter 的功能借鉴

日期：2026-10-11。参考仓库：[alanchan2024/free-claude-code](https://github.com/alanchan2024/free-claude-code)，固定提交 [`fa6adde24f1dae9b3e9d265435c1de43b2711075`](https://github.com/alanchan2024/free-claude-code/commit/fa6adde24f1dae9b3e9d265435c1de43b2711075)。该仓库是 Alishahryar1/free-claude-code 的 fork。

最值得借鉴的是把模型网关变成容易接入的编程工具入口：选择客户端、选择兼容模型、生成配置、验证连接。其次是模型档位映射、故障回退和自定义 Provider 配置。浏览器编程工作区是更大的后续产品方向；参考项目的本地运行方式不能直接成为商业网站的多租户执行环境。

## 功能与落地优先级

| 优先级 | 参考项目中的事实 | WheelRouter 可以做什么 |
|---|---|---|
| P0 客户端快速接入 | Claude launcher 设置 `ANTHROPIC_BASE_URL` 与认证；Codex launcher 设置 Responses Provider、模型和模型目录。[Claude 配置](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/harnesses/claude.py#L10)、[Codex 配置](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/harnesses/codex.py#L35) | 在 API Key 创建成功页增加 Claude Code、Codex、OpenCode、Cline 的接入入口，生成当前网站地址和所选模型的命令或配置文件，并提供连接检查。先选两个已有协议支持充分的客户端。 |
| P1 按客户端选兼容模型 | 模型 API 区分 Claude、Messages、Responses 等视图，并返回推理支持、输入模态、上下文及其来源、最大输出。[模型 API](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/api/model_catalog.py#L28) | 从“模型很多”进一步做到“这个客户端可用”：在接入页过滤不兼容模型，展示工具调用、视觉、上下文等能力及已验证状态；不能把接口列出的模型等同于完成实测。 |
| P1 模型档位和回退配置 | Router 支持 Fable、Opus、Sonnet、Haiku 档位分别映射，构建有序 fallback；执行层确实遍历候选模型，并记录 fallback 事件。[档位及路由](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/application/routing.py#L36)、[执行候选](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/application/execution.py#L345) | 提供“主力／快速／复杂任务”映射和可排序备用模型表，配合现有路由预设；请求详情说明实际使用模型和切换原因。档位映射是明确配置，不应宣传成自动理解任务难度。 |
| P1 自定义 Provider 向导 | README 提供 API 地址、可选 Key、协议及模型 ID 配置；模型可自动发现或手填。源码有增删改、密钥掩码处理及被模型配置引用时禁止删除。[使用说明](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/README.md#L190)、[配置合并](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/config/admin/custom_providers.py#L24) | 在现有 BYOK／渠道管理基础上，增加“填写端点 → 检查配置 → 拉取模型 → 选择导入”的完整体验，减少手工填模型 ID；沿用现有 Workspace 权限和服务端网络边界。 |
| P1 故障恢复说明 | Provider admission 统一协调速率、并发和恢复探测，重试延迟兼顾退避及 `Retry-After`。[状态协调](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/providers/admission.py#L414)、[延迟计算](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/providers/admission.py#L954) | 给现有渠道状态补充容易理解的限流原因、恢复时间和本次 fallback 轨迹。参考代码证明的是 Provider 级恢复协调，不能据此声称它已有跨账号 Key 轮换或准确的剩余额度面板。 |
| P2 浏览器编程会话 | API 支持建会话、设置模型、发送、停止、回答交互提示、读取历史及 SSE 事件；创建参数只允许 `codex`，全部路由要求 loopback admin。[会话 API](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/src/free_claude_code/api/code_sessions_routes.py#L34) | 未来可探索浏览器任务工作区，展示运行、输出、模型切换和确认操作；需要另建隔离执行环境、文件／仓库权限及资源计量。当前不能当作简单 Chat 页面扩展。 |

## 与现有网站的衔接

- [Spawn 数据](../../src/components/spawn/spawn-data.ts)和 [Spawn 页面](../../src/components/spawn/SpawnPage.tsx)已有客户端选择与命令复制，但当前安装入口指向 OpenRouter；优先改进为 WheelRouter 自身的快速接入闭环。[API Key 引导](../../src/components/onboarding/StepApiKey.tsx)是另一处自然入口。
- [模型筛选](../../src/components/chat/model-picker-filters.ts)已有免费及隐藏不可用筛选；增量应是客户端兼容性、免费条件和状态来源，避免再造相同筛选器。
- [路由预设](../../src/lib/routing-presets.ts)、[Messages 协议入口](../../src/lib/ai/messages-api.server.ts)及 [渠道运营面板](../../src/components/provider-channels/ProviderChannelOperator.tsx)已有基础；重点是让用户理解和配置这些能力。

## 需要保留的边界

README 的“61 家 Provider”“每月 1.3B+ 免费 tokens”“最多节省 90% tokens”属于项目说明中的宣传数字，不能作为 WheelRouter 的可交付额度或效果。README 本身也注明免费额度由各 Provider 决定且可能变化；重试可能使一次请求消耗多个 Provider 的额度。可考虑免费模型入口，但应展示实际价格、限制、可用性与来源。[README](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/README.md#L26)

RTK 命令输出过滤和 Headroom 工具结果压缩适合作为后续可选优化，先测节省量与任务成功率，再决定产品默认值；本次未独立验证其节省效果。浏览器同一会话切换不同 harness 在 README 中仍是 coming soon，不能算已具备。免费层、付费 API、个人订阅与本地模型也不具有相同的商用分发条件。

实际 [LICENSE](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/LICENSE#L1) 明确是 **AGPL-3.0-only**，尽管 GitHub API 归类为 Other。第 13 条要求修改后的受覆盖程序向远程交互用户提供对应源码获取机会；代码复制或集成应按实际形成的受覆盖作品处理，不能当作 MIT，也不能简单推断所有独立网站模块自动受同一许可覆盖。[第 13 条](https://github.com/alanchan2024/free-claude-code/blob/fa6adde24f1dae9b3e9d265435c1de43b2711075/LICENSE#L190) 本轮建议优先借鉴功能和交互，再用现有架构实现。

本轮依据 README 与固定提交源码判断功能范围，未运行参考项目；新增本研究笔记，没有实施应用修改。
