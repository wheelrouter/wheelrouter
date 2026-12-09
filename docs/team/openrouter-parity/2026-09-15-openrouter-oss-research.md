# OpenRouter 公开仓库、可复用边界与架构追赶建议

观测时间：2026-09-15 14:44:25 UTC（北京时间 22:44:25）起。本轮为只读研究，未安装依赖、执行外部仓库代码、调用模型、创建云资源或修改产品代码。

## 结论

应把 OpenRouter 的公开资产拆成“客户端与 Agent 编排”“工具/部署集成”“协议与运行架构文档”三层使用。SDK 能减少客户端兼容工作，Agent SDK 能提供客户端工具循环的参考实现，但导入它们不会带来本项目尚待实现的 server tools、云执行器、资金准入、结算或商业提供商运维能力。

本次完整枚举 OpenRouterTeam 得到 **40 个公开仓库：21 个非 fork、19 个 fork、0 个 archived**。多数可直接复用的库采用 Apache-2.0/MIT；公开可见不等于已经给出完整开源许可。`docs` 同时公开用户文档和部分服务架构 Markdown，但所读核心服务目录不是可部署源码树。本次没有在这 40 个公开仓库中找到可独立部署的完整 OpenRouter 商业网关；这只是限定范围的发现，**不能推出核心“必定私有”、不存在于其他组织或以后不会发布**。

## awesome-openrouter 是核心功能吗？

**不是。它是生态应用目录。** 本次读取的 [README](https://github.com/OpenRouterTeam/awesome-openrouter/blob/main/README.md) 标题为 `OpenRouter App Directory`，开头定义为“a curated list of apps and tools that work with OpenRouter”。其“automatic failover / load balancing”是在介绍 OpenRouter 服务本身，不是宣称这个目录仓库实现了路由引擎。

列表混合第三方商业服务、源码可见项目和开源应用；例如包含 GitHub Copilot、Cloudflare AI Gateway、Agent Zero、LibreChat、Cline 等，部分条目另有 `Open Source` 链接。**一个条目链接不代表该项目源码归 OpenRouter 所有，也不代表整个列表均有可移植的开源许可证。** 实际代码与许可需前往该条目对应仓库逐一核实。本轮未审计这些第三方项目的代码，不以badge替代许可证判断。

对本站可借的是应用分类、贡献资料结构、目录自动生成机制，以及挑选真实兼容性客户端的名单。要借“实际实现”，优先看已核对源码的 [ai-sdk-provider](https://github.com/OpenRouterTeam/ai-sdk-provider)、[typescript-sdk](https://github.com/OpenRouterTeam/typescript-sdk)、[typescript-agent](https://github.com/OpenRouterTeam/typescript-agent)、[openrouter-examples](https://github.com/OpenRouterTeam/openrouter-examples) 与 [Spawn](https://github.com/OpenRouterLabs/spawn)，并遵守下文各自的许可/后端边界。不要把 awesome 列表复制进来就记作完成相应核心能力。

## 枚举方式与覆盖边界

来源：[GitHub 组织 API，第 1 页](https://api.github.com/orgs/OpenRouterTeam/repos?type=public&per_page=100&page=1&sort=full_name&direction=asc)。设置 `type=public, per_page=100`，按名称排序；第 1 页返回 40 条，响应没有 `Link rel=next`，因此本次分页已到末尾。没有用搜索结果页代替全量清单。原始响应、时间、分页 Link 和树/README/许可证记录位于 ignored `preview.local/openrouter-oss-research/`。

重点仓库以 default branch `main` 的 commit SHA 固定证据，读取递归树确认 `truncated=false`，再读取该 SHA 的原始文件。没有把 README 声称的测试覆盖或 benchmark 分数当成本次亲自验证结果。40 个仓库均完成 inventory 元数据审计；下文重点仓库完成 README/许可证/选定入口源码阅读，其余不冒充逐行代码审计。首次部分 raw 文件请求失败后只补读所需文件；Terraform README 补读成功。Spawn 旧路径的 API 重定向使初次解析失败，已按返回仓库元数据纠正到 OpenRouterLabs。

## 全部公开仓库清单

许可证列是 GitHub inventory 的 SPDX 分类，`未识别`不等于无许可证；随后实际文件核对的差异在重点分析中说明。所有行均为未归档仓库；fork 单列以防误认成 OpenRouter 原创基础设施。

| 仓库 | fork | API 许可证 | 默认分支 | 最近 push（UTC） |
|---|---|---|---|---|
| [.github](https://github.com/OpenRouterTeam/.github) | 否 | 未识别 | main | 2026-09-15T06:46:43Z |
| [ai](https://github.com/OpenRouterTeam/ai) | 是 | NOASSERTION | main | 2024-11-15T23:50:00Z |
| [ai-sdk-provider](https://github.com/OpenRouterTeam/ai-sdk-provider) | 否 | Apache-2.0 | main | 2026-07-23T22:21:35Z |
| [amica](https://github.com/OpenRouterTeam/amica) | 是 | MIT | master | 2024-12-10T22:16:52Z |
| [awesome-openrouter](https://github.com/OpenRouterTeam/awesome-openrouter) | 否 | 未识别 | main | 2026-09-01T21:19:09Z |
| [benchmark-harness](https://github.com/OpenRouterTeam/benchmark-harness) | 否 | Apache-2.0 | main | 2026-09-14T21:11:51Z |
| [cc-test-mastra](https://github.com/OpenRouterTeam/cc-test-mastra) | 否 | 未识别 | main | 2025-12-09T19:39:14Z |
| [cdp-agentkit](https://github.com/OpenRouterTeam/cdp-agentkit) | 是 | NOASSERTION | master | 2024-11-08T22:14:32Z |
| [deepclaude](https://github.com/OpenRouterTeam/deepclaude) | 是 | MIT | main | 2025-02-05T14:25:21Z |
| [docs](https://github.com/OpenRouterTeam/docs) | 否 | 未识别 | main | 2026-09-15T06:32:51Z |
| [fern-platform](https://github.com/OpenRouterTeam/fern-platform) | 是 | Apache-2.0 | app | 2025-06-23T20:12:13Z |
| [go-agent](https://github.com/OpenRouterTeam/go-agent) | 否 | Apache-2.0 | main | 2026-08-31T08:26:49Z |
| [go-sdk](https://github.com/OpenRouterTeam/go-sdk) | 否 | Apache-2.0 | main | 2026-09-15T03:23:27Z |
| [hermes-llava](https://github.com/OpenRouterTeam/hermes-llava) | 是 | Apache-2.0 | main | 2023-12-07T15:42:19Z |
| [llama-stack-evals](https://github.com/OpenRouterTeam/llama-stack-evals) | 是 | MIT | main | 2025-05-16T16:12:07Z |
| [lux](https://github.com/OpenRouterTeam/lux) | 是 | MIT | main | 2025-02-25T19:37:45Z |
| [make-real](https://github.com/OpenRouterTeam/make-real) | 是 | AGPL-3.0 | main | 2023-12-02T01:50:34Z |
| [markdown-wasm](https://github.com/OpenRouterTeam/markdown-wasm) | 否 | Apache-2.0 | main | 2025-06-16T17:21:47Z |
| [mindcraft](https://github.com/OpenRouterTeam/mindcraft) | 是 | MIT | main | 2024-10-17T01:11:51Z |
| [multimedia-explorer](https://github.com/OpenRouterTeam/multimedia-explorer) | 否 | 未识别 | main | 2026-04-21T21:43:58Z |
| [nanoclaw](https://github.com/OpenRouterTeam/nanoclaw) | 是 | MIT | main | 2026-02-02T13:54:31Z |
| [open-deep-research](https://github.com/OpenRouterTeam/open-deep-research) | 是 | NOASSERTION | main | 2025-02-12T23:12:53Z |
| [open-webui](https://github.com/OpenRouterTeam/open-webui) | 是 | MIT | main | 2024-09-23T19:58:11Z |
| [openclaw](https://github.com/OpenRouterTeam/openclaw) | 是 | MIT | main | 2026-01-31T01:33:59Z |
| [openrouter-examples](https://github.com/OpenRouterTeam/openrouter-examples) | 否 | MIT | main | 2026-03-30T15:18:26Z |
| [openrouter-examples-python](https://github.com/OpenRouterTeam/openrouter-examples-python) | 否 | 未识别 | main | 2025-04-16T14:00:22Z |
| [openrouter-tool-check](https://github.com/OpenRouterTeam/openrouter-tool-check) | 是 | Apache-2.0 | master | 2025-06-02T14:52:27Z |
| [opik](https://github.com/OpenRouterTeam/opik) | 是 | Apache-2.0 | main | 2025-02-15T04:03:21Z |
| [persona-hub](https://github.com/OpenRouterTeam/persona-hub) | 是 | 未识别 | main | 2024-10-15T19:18:40Z |
| [python-agent](https://github.com/OpenRouterTeam/python-agent) | 否 | NOASSERTION | main | 2026-08-26T01:13:37Z |
| [python-sdk](https://github.com/OpenRouterTeam/python-sdk) | 否 | Apache-2.0 | main | 2026-09-15T03:19:28Z |
| [search-benchmarks](https://github.com/OpenRouterTeam/search-benchmarks) | 否 | MIT | main | 2026-08-09T20:11:54Z |
| [sign-in-with-openrouter](https://github.com/OpenRouterTeam/sign-in-with-openrouter) | 否 | MIT | main | 2026-08-25T18:45:24Z |
| [skills](https://github.com/OpenRouterTeam/skills) | 否 | 未识别 | main | 2026-09-14T14:04:57Z |
| [SnitchScript](https://github.com/OpenRouterTeam/SnitchScript) | 是 | 未识别 | main | 2025-05-31T21:06:53Z |
| [Switchyard](https://github.com/OpenRouterTeam/Switchyard) | 是 | Apache-2.0 | main | 2026-09-11T21:15:27Z |
| [terraform-provider-openrouter](https://github.com/OpenRouterTeam/terraform-provider-openrouter) | 否 | 未识别 | main | 2026-09-15T03:25:00Z |
| [tool-calling](https://github.com/OpenRouterTeam/tool-calling) | 否 | Apache-2.0 | main | 2025-02-18T21:32:37Z |
| [typescript-agent](https://github.com/OpenRouterTeam/typescript-agent) | 否 | 未识别 | main | 2026-09-15T06:50:00Z |
| [typescript-sdk](https://github.com/OpenRouterTeam/typescript-sdk) | 否 | Apache-2.0 | main | 2026-09-15T03:20:13Z |

## 重点仓库固定版本

以下短 SHA 对应链接中的完整 commit；本次未锁 npm/PyPI/Go registry 最新版，package version 只代表该源码 commit 中的声明。

| 仓库 | 固定 commit | 实际读取与许可证边界 |
|---|---|---|
| [typescript-sdk](https://github.com/OpenRouterTeam/typescript-sdk) | [`05098ea60cf2`](https://github.com/OpenRouterTeam/typescript-sdk/tree/05098ea60cf265e23dffce865e80ef4a5ddad6dd) | README、LICENSE.md、package.json、src/lib/config.ts；Apache-2.0，源码 package @openrouter/sdk 1.2.123。 |
| [python-sdk](https://github.com/OpenRouterTeam/python-sdk) | [`e3d22eeebaa7`](https://github.com/OpenRouterTeam/python-sdk/tree/e3d22eeebaa7e9ac50a2a589d11377fb2b21fc10) | README、LICENSE、pyproject、sdkconfiguration.py；Apache-2.0，源码 package openrouter 1.1.143；README称 v1 稳定。 |
| [go-sdk](https://github.com/OpenRouterTeam/go-sdk) | [`87fe6e54b7ce`](https://github.com/OpenRouterTeam/go-sdk/tree/87fe6e54b7cec66de0270e454692878c9350a4ff) | README、LICENSE、go.mod 与完整文件树；Apache-2.0；README仍标 beta（不与 Python 稳定状态混称）。 |
| [typescript-agent](https://github.com/OpenRouterTeam/typescript-agent) | [`e31b50e3f087`](https://github.com/OpenRouterTeam/typescript-agent/tree/e31b50e3f087abf7a05b09de14ae50749da5d827) | 根与 packages/agent README、package.json、call-model.ts；package声明 Apache-2.0，但本次完整树无 LICENSE 文件，分发前应核对许可文本/NOTICE。 |
| [python-agent](https://github.com/OpenRouterTeam/python-agent) | [`a5251c463c14`](https://github.com/OpenRouterTeam/python-agent/tree/a5251c463c14ca7709fc5a5a28ef5ada3f0933b3) | README、pyproject、LICENSE、call_model.py；API为 NOASSERTION，但实际 LICENSE 是 Apache License Version 2.0。 |
| [go-agent](https://github.com/OpenRouterTeam/go-agent) | [`a3649886ec02`](https://github.com/OpenRouterTeam/go-agent/tree/a3649886ec021bc6c4ca493e7721dee2ccfbbcdd) | README、LICENSE、go.mod；Apache-2.0，README明确它是 TS Agent 的 port。 |
| [ai-sdk-provider](https://github.com/OpenRouterTeam/ai-sdk-provider) | [`b96b20799ead`](https://github.com/OpenRouterTeam/ai-sdk-provider/tree/b96b20799eadeb72a180ef021b85254fc1500746) | README、LICENSE、package.json、src/provider.ts；Apache-2.0，源码 package 3.0.0。 |
| [benchmark-harness](https://github.com/OpenRouterTeam/benchmark-harness) | [`903d21e843f6`](https://github.com/OpenRouterTeam/benchmark-harness/tree/903d21e843f634dae896e5694d07425f9b74b686) | README、LICENSE、package.json、openrouter-model.ts、responses-client.ts；Apache-2.0。 |
| [terraform-provider-openrouter](https://github.com/OpenRouterTeam/terraform-provider-openrouter) | [`2b7f6c4ef986`](https://github.com/OpenRouterTeam/terraform-provider-openrouter/tree/2b7f6c4ef986bd03d71ce55d0d6e2d0fa9a3f291) | README、go.mod、internal/provider/provider.go、完整树；README标 MIT，但树无 LICENSE 文件、GitHub未识别，不能把badge当完整法律文件。 |
| [sign-in-with-openrouter](https://github.com/OpenRouterTeam/sign-in-with-openrouter) | [`872aaa56b2df`](https://github.com/OpenRouterTeam/sign-in-with-openrouter/tree/872aaa56b2df753b6ff3812f71a6964870e2ff30) | README、LICENSE、package.json、browser/server auth modules；MIT。 |
| [docs](https://github.com/OpenRouterTeam/docs) | [`4480d29ef3e3`](https://github.com/OpenRouterTeam/docs/tree/4480d29ef3e31853a9f45db497f9fd728d5433df) | README、完整树、Ori 与七份后端架构 Markdown；未找到明确根 LICENSE，按文档来源参考，不默认整库可复制。 |
| [skills](https://github.com/OpenRouterTeam/skills) | [`012c823da319`](https://github.com/OpenRouterTeam/skills/tree/012c823da319ef10ee899a64aacd10e83ce39c74) | README、完整树；GitHub未识别许可，未安装其中技能或执行指令。 |
| [Switchyard](https://github.com/OpenRouterTeam/Switchyard) | [`1e9124826a26`](https://github.com/OpenRouterTeam/Switchyard/tree/1e9124826a261697c906982f1302c23dbbd69639) | README、LICENSE/pyproject、完整树；Apache-2.0，fork，不是 OpenRouter 商业网关的开源版本。 |
| [openrouter-examples](https://github.com/OpenRouterTeam/openrouter-examples) | [`dec727b5cfd9`](https://github.com/OpenRouterTeam/openrouter-examples/tree/dec727b5cfd93767c1c16058b6fb2bc2f7f3d15a) | README、LICENSE、完整树；MIT，多生态示例。 |
| [multimedia-explorer](https://github.com/OpenRouterTeam/multimedia-explorer) | [`9c948bcd76c0`](https://github.com/OpenRouterTeam/multimedia-explorer/tree/9c948bcd76c08bbb7f144426b9ca1fb60a9029cc) | README、package.json、完整树；未找到 LICENSE，示例展示图像/视频/API集成。 |
| [spawn（OpenRouterLabs）](https://github.com/OpenRouterLabs/spawn) | [`1bec53ef9976`](https://github.com/OpenRouterLabs/spawn/tree/1bec53ef997634e3e7cc63f8414a702aa1d4c82e) | 旧 OpenRouterTeam/spawn URL/API 重定向至此；README、LICENSE、manifest、完整树；Apache-2.0；不计入上面的40个。 |

## 可复用能力与不能直接移植的部分

| 资产 | 值得复用或借鉴 | 后端依赖与本项目边界 |
|---|---|---|
| TypeScript / Python / Go SDK | 类型、序列化、错误分类、重试和 OpenAPI 生成流程；可作为兼容性客户端测试工具 | 默认访问 OpenRouter API。TS `serverURL` 可覆盖，说明有技术接入点，但仅换 URL 不能保证 gateway 实现全部 OpenRouter 私有扩展、管理接口或 Responses 事件。[TS 配置源码](https://github.com/OpenRouterTeam/typescript-sdk/blob/05098ea60cf265e23dffce865e80ef4a5ddad6dd/src/lib/config.ts)、[Python 配置](https://github.com/OpenRouterTeam/python-sdk/blob/e3d22eeebaa7e9ac50a2a589d11377fb2b21fc10/src/openrouter/sdkconfiguration.py)。 |
| Vercel AI SDK provider | `createOpenRouter`、流式转换、工具/结构化输出、provider options 的客户端适配测试；当前源允许 `baseURL` | 默认 `https://openrouter.ai/api/v1`，且扩展功能要求对应服务端能力。可做本地 fake upstream/contract target，不能把 provider 参数类型当成 router 实现。[provider.ts](https://github.com/OpenRouterTeam/ai-sdk-provider/blob/b96b20799eadeb72a180ef021b85254fc1500746/src/provider.ts)。 |
| TypeScript Agent | `callModel`、多轮消息、client tools、approval、stop conditions、tool timeout/concurrency、doom-loop 检测；React UI不应自己重复实现这些状态机 | `callModel`接受 OpenRouterCore，将 server tools 保留给远端；README说 SDK中的 callModel 已迁出至独立 agent 包。Go/Python是此 API 的 port，仍经官方 SDK Responses 调用。不能把 client tool execute 回调误当 server sandbox。[TS入口](https://github.com/OpenRouterTeam/typescript-agent/blob/e31b50e3f087abf7a05b09de14ae50749da5d827/packages/agent/src/inner-loop/call-model.ts)、[Agent README](https://github.com/OpenRouterTeam/typescript-agent/blob/e31b50e3f087abf7a05b09de14ae50749da5d827/packages/agent/README.md)、[Go说明](https://github.com/OpenRouterTeam/go-agent/blob/a3649886ec021bc6c4ca493e7721dee2ccfbbcdd/README.md)。 |
| Spawn | manifest驱动 agent/cloud矩阵、显式配置、dry-run、headless、历史和云适配模块拆分；Apache2适合有界集成 | 它是**客户端云部署工具**：创建用户云服务器、安装外部 Agent、注入 OpenRouter key；源码 README明确10×8中79 working combinations与 ALPHA。不是 gateway服务器路由器，也不是点击本站页面就已有云产品。本地当前只显示/复制命令，未运行。[README](https://github.com/OpenRouterLabs/spawn/blob/1bec53ef997634e3e7cc63f8414a702aa1d4c82e/README.md)、[manifest](https://github.com/OpenRouterLabs/spawn/blob/1bec53ef997634e3e7cc63f8414a702aa1d4c82e/manifest.json)、[CLI源码目录](https://github.com/OpenRouterLabs/spawn/tree/1bec53ef997634e3e7cc63f8414a702aa1d4c82e/packages/cli/src)。 |
| Ori | 文档明确 Harness安装、OAuth PKCE、现有Agent代理和模型配置；可借鉴接入和验收流程 | 本次40仓库没有名为Ori的仓库；docs/skills和benchmark harness中有Ori相关内容，但这不能说明完整实现私有或无其他公开来源。本轮没有读安装脚本/二进制，不能推定其许可或可移植性。[Harness文档](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/guides/ori/harness.mdx)、[配置文档](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/guides/ori/configuration.mdx)、[Skills README](https://github.com/OpenRouterTeam/skills/blob/012c823da319ef10ee899a64aacd10e83ce39c74/README.md)。 |
| Sign In with OpenRouter | PKCE verifier/challenge、OAuth callback、跨标签状态通知，适合作为可选 BYOK授予入口参考 | 实际流程换回**OpenRouter API key**，浏览器示例将它放 localStorage；不是本站 Better Auth session，也不是用户账户自动合并。源码 `getUserEmail` 还带 TODO，不能将它当已证实身份协议。本项目应保留自身session、workspace授权和服务端加密credential边界。[browser module](https://github.com/OpenRouterTeam/sign-in-with-openrouter/blob/872aaa56b2df753b6ff3812f71a6964870e2ff30/src/lib/openrouter-auth.ts)、[README](https://github.com/OpenRouterTeam/sign-in-with-openrouter/blob/872aaa56b2df753b6ff3812f71a6964870e2ff30/README.md)。 |
| Terraform provider | resource生命周期、import/drift、管理Key/BYOK/workspace/guardrail/observability资源的契约清单 | `provider.go`默认OpenRouter backend，用 `OPENROUTER_MANAGEMENT_KEY`，支持 `server_url`；这些只是管理API消费者。将它指本站之前需完整实现对应权限、资源和更新语义；不能先把未完成资源包装成“Terraform支持”。许可证文本待核实。[provider.go](https://github.com/OpenRouterTeam/terraform-provider-openrouter/blob/2b7f6c4ef986bd03d71ce55d0d6e2d0fa9a3f291/internal/provider/provider.go)。 |
| benchmark-harness | benchmark数据/solver/scorer、模型adapter、trace/request标识、可复现实验配置；可补目前“只跑HTTP成功”的验收空白 | README明确内部harness外部化用于透明度，某些场景需要OpenRouter key/远端sandbox。适合另设评测进程，不放进生产请求热路径。本轮未重跑分数。[README](https://github.com/OpenRouterTeam/benchmark-harness/blob/903d21e843f634dae896e5694d07425f9b74b686/README.md)、[模型层](https://github.com/OpenRouterTeam/benchmark-harness/blob/903d21e843f634dae896e5694d07425f9b74b686/src/providers/openrouter-model.ts)。 |
| Switchyard | 模型选择算法与transport分离、按成本/质量选模型的组合路由；有独立库/NeMo Relay/LiteLLM集成 | inventory标为fork，GitHub API的parent/source均为[NVIDIA-NeMo/Switchyard](https://api.github.com/repos/OpenRouterTeam/Switchyard)，pyproject作者是NVIDIA，Rust/Python生态，不能当OpenRouter原创或其线上auto-router源码。算法选择结果仍要由本项目执行凭据、策略、重试、结算；不建议为它重写TS网关。[README](https://github.com/OpenRouterTeam/Switchyard/blob/1e9124826a261697c906982f1302c23dbbd69639/README.md)、[pyproject](https://github.com/OpenRouterTeam/Switchyard/blob/1e9124826a261697c906982f1302c23dbbd69639/pyproject.toml)。 |
| examples / multimedia-explorer | SDK消费案例、prompt-cache对照、异步视频job UX、动态modality发现 | 是OpenRouter客户端示例。媒体例子需要 `/videos`、轮询与视频模型能力API；本地已有接口并不意味着拥有全部异步job执行。示例代码许可证也应分别核实。[examples](https://github.com/OpenRouterTeam/openrouter-examples)、[multimedia README](https://github.com/OpenRouterTeam/multimedia-explorer/blob/9c948bcd76c08bbb7f144426b9ca1fb60a9029cc/README.md)。 |

### 已公开的核心架构说明，不能当源码仓库

`docs` 在固定commit的完整树有568个文件。`services/cfw-api`、`services/cfw-spend-guard`、`services/usage-record`及`packages/router`所见为架构说明/审查文档；README描述了未包含在该目录中的 TypeScript 文件。以下结论指文档表达的设计，不证明当前生产运行状态或完整实现已经开源。

1. **推理服务与页面分离。** cfw-api README描述Cloudflare Workers/Hono、薄route、auth、Chat/API路由和Router→Upstream Providers边界。它证明可以借鉴职责划分，不要求把本项目TanStack/Drizzle推倒重来。[cfw-api README](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/cfw-api/README.md)。
2. **流内容与最终用量分离。** Router文档将 provider SSE/JSON正规化成内部chunks，另有router lifecycle；`generatorToResponse`返回body、adapter Promise和usage Promise。`UsageComplete`必须先于`StreamClosed`；出错或取消后也需abort/drain。对本站的直接启示是“客户端流结束”不能自动等同“账务生命周期完成”。[STREAMING.md](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/packages/router/STREAMING.md)。
3. **并发资金准入单独持有状态。** spend-guard文档按billable entity维护DO-local SQLite ledger，计入open reservations与尚未反映到余额的actual spend；通过非公开service binding提供原子准入，不直接读写账务数据库。本站可先在现有Postgres事务实现相同不变量，不能因为文档用DO就提前复制生产拓扑。[Spend Guard README](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/cfw-spend-guard/README.md)。
4. **用量写入与查询/异步任务补偿分离。** usage-record文档包含Spanner、Pub/Sub/Dataflow、generation与pending charges、异步job stale-charge reconciliation及不同写入lane。可借鉴可靠事件、对账与补偿边界；它不是本站需要立即新增Spanner的证据。[usage-record README](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/usage-record/README.md)。
5. **server tools必须具备执行和文件隔离。** cfw-sandbox文档描述Cloudflare Sandbox容器、DO执行、按session挂载R2中选中的file_ids，源文件不被修改。本站Files持久化不等于已经实现该执行面。[sandbox README](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/services/cfw-sandbox/README.md)。
6. **策略组合次序是产品契约。** routing审查文档明确地区/隐私/ZDR/BYOK拷贝需要前置过滤与后置重新校验，某些输入输出能力例外必须显式处理。本站不能只接受同名JSON字段就宣称策略完成。[routing REVIEW](https://github.com/OpenRouterTeam/docs/blob/4480d29ef3e31853a9f45db497f9fd728d5433df/packages/routing/REVIEW.md)。

## 针对本项目的追赶顺序（建议，尚未实施）

**先把客户端协议资产变成真实验收工具。** 固定 SDK/provider/Agent 的版本，针对本站已声明的Chat、Responses和tools子集建立本地fixture与真实HTTP contract；同一测试分别走OpenAI client、AI SDK provider及Agent client，明确哪一条不支持。不要为追完整SDK清单立刻暴露未经实现的管理或server-tool endpoint。现有架构已划分`gateway-core`、`provider-adapters`和server业务层，应复用这些边界。[本站AGENTS](../../../AGENTS.md)、[本地架构差距报告](2026-09-15-gateway-architecture-gap.md)。

**随后交付一条工具执行与账务闭环。** 从已有client-tool roundtrip进入一个有授权边界的server-tool/attachment切片：精确文件owner、任务状态、取消和超时、最终usage、幂等settlement，再增加支持矩阵。官方Agent SDK的tool状态机适合参考；生产执行权限、文件隔离和账本仍由本站负责。

**再加强并发资金与故障补偿。** 保持既有Postgres reservation/ledger作为事实源，明确异步pending、上游失败/客户端断流的最终状态与重放条件；先用隔离数据库证明不超扣、不漏结算，再决定是否需队列或按用户串行的专门服务。不要照搬DO+Spanner+Dataflow所代表的规模成本。

**最后将独立评测引入路由选择。** 借benchmark-harness的运行记录结构与Switchyard的“选择算法不拥有transport”分界，为provider/model策略建立可复现质量/成本/延迟数据。先固定小样本与免费/授权fixture；正式付费外部评测须单独授权和记录预算。官网benchmark展示、README结果和本项目实测应分别标注。

**营销与产品承诺跟随可验证能力。** 当前607是公开snapshot+gateway去重目录，不是607个可调用或均已验收模型；Spawn页面是官方命令入口，不是本站云资源管理；Ori文档入口不等于本站已有桌面/Slack运行时。所有客户端开源资产都不能补齐支付、额度、工作区隔离或提供商商业接入的真实验收。

## 本轮未覆盖

未读取任何非公开repo、secret、云凭据；未执行仓库脚本；未完整审计每个fork及依赖的传递许可证；未验证registry发布包与源码tag一致性；未重跑benchmark、登录外部应用或Provision。公开仓库清单是该时点的组织可见性结果。引用的源码SHA会让读者复现本轮观察，但不能保证将来的接口保持不变。
