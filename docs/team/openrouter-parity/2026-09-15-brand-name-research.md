# 既有品牌候选重名初筛

核查日期：2026-09-15。范围：ModelPort、ModelMesh、Infera、ModelBridge、AnyRoute，面向独立多模型 API 网关 / AI 中转站的品牌选择。

## 结论

这五个名字都不建议直接采用。ModelPort、ModelMesh、ModelBridge 已有模型网关或模型服务相关同名项目；Infera 已有 AI 平台；AnyRoute 已有 AnyRoute AI 的公开组织和平台仓库。后者产品现状证据较少，但不足以当作干净的新品牌推荐。此次没有得出可放心继续使用的老候选。

| 候选 | 第一方证据 | 命名判断 |
| --- | --- | --- |
| ModelPort | [tiammomo/ModelPort](https://github.com/tiammomo/ModelPort) README 自称供 20–50 人团队使用的自托管 model gateway，具备统一 endpoint、模型目录、provider routing、API keys、usage/billing。[tg111/modelport](https://github.com/tg111/modelport) README 也明确写明“面向 Codex 和 OpenAI 兼容平台的本地 AI API 网关”。 | 与本项目非常接近，不建议使用。 |
| ModelMesh | [KServe ModelMesh](https://github.com/kserve/modelmesh) README 定义为 model serving management/routing layer，服务大规模、高密度、频繁变化的模型场景。读取时仓库已归档，并指向主 KServe 仓库。 | 模型基础设施领域已有名称；归档不代表名称空出，不建议使用。 |
| Infera | [infera.ai](https://infera.ai) 首页 HTML 标题为 “Infera AI - Reliable and data-efficient industrial AI platform”。 | 已有 AI 平台同名，不建议使用。本次仅确认其公开定位，未验证业务规模。 |
| ModelBridge | [modelbridge.ai](https://modelbridge.ai) 首页标题为 “ModelBridge \| AI-Native Data Architecture Platform”；更直接的 [SH-YYZ/modelbridge](https://github.com/SH-YYZ/modelbridge) README 自称统一访问 GPT、Claude、Gemini、DeepSeek、Qwen 的 OpenAI-compatible API gateway。 | 有 AI 平台和同类网关项目同时使用，不建议使用。 |
| AnyRoute | [AnyRoute-AI](https://github.com/AnyRoute-AI) 的 [GitHub 第一方组织元数据](https://api.github.com/orgs/AnyRoute-AI) 显示名称 “AnyRoute AI”，链接 anyrouteai.com；其 [anyroute-ai-platform](https://github.com/AnyRoute-AI/anyroute-ai-platform) 仓库描述为主应用、API 和 services 的 core platform。[anyroute-ai-models](https://github.com/AnyRoute-AI/anyroute-ai-models) 描述为 “AI Models”。 | 已有 AI 品牌使用痕迹；平台仓库 README 未获取到，官网返回 403，不能确认是否仍在经营、是否同类网关。仍不宜作为新品牌首选。 |

## 核查方式与限制

- 通过公开 HTTP 获取官网 HTML、GitHub API 搜索结果及项目作者 README。结论依据上表第一方页面，不依赖搜索摘要。
- 搜索引擎尝试中，Google 未返回可用正文，DuckDuckGo 返回验证页，Bing RSS 返回与关键词不符的内容；这些结果均未用于判断“无人使用”。GitHub 搜索和官网检查不是全网穷尽检索。
- 同名存在只能证明公开使用和潜在混淆；不直接等同商标侵权或权利归属结论。仓库描述和 README 只证明作者宣称的定位，并未审计实现质量。
- 未做商标数据库检索、WHOIS/RDAP 或注册商域名可注册性查询；没有声明任何域名可注册。HTTP 403、证书错误、空页面或未发现搜索结果均不能证明名称或域名可用。
- 未修改产品代码、现有品牌或线上配置。

## 新候选与行业命名参照（主线程补充）

以下来自主线程于 2026-09-15 的 Google 浏览器查询及官网核实，由研究子代理汇入，未再次独立联网复核。搜索范围有限，“未发现明确同名”不代表全网无人使用，也不是商标或域名可用结论。

| 候选 | 主线程观察 | 判断 |
| --- | --- | --- |
| 模津 | [Google 精确组合查询](https://www.google.com/search?q=%22%E6%A8%A1%E6%B4%A5%22+%22AI%22) 首屏仅见无关文本，未发现明确同名 AI 网关。 | 可继续考虑，待正式名称核查。 |
| 万模港 | [Google 精确查询](https://www.google.com/search?q=%22%E4%B8%87%E6%A8%A1%E6%B8%AF%22) 明确显示未找到符合引号词的结果；降级无引号结果不相关。 | 可继续考虑，不能据此推断商标可用。 |
| TokenPier | [Google 精确查询](https://www.google.com/search?q=%22TokenPier%22) 仅见 [BuiltWith 历史关系页](https://builtwith.com/relationships/tokenpier) 和 2018 年 NamePros 域名列表中的 tokenpier.com 痕迹，未发现明确同名 AI 产品。 | 可继续考虑品牌方向；存在域名历史痕迹，当前可注册性未知。 |
| ModelQuay | [Google 精确查询](https://www.google.com/search?q=%22ModelQuay%22) 仅见 WhoisFreaks 查询页和无关人名，未确认同名 AI 产品。 | 可继续考虑品牌方向；域名状态未知。 |
| 模渡 | 查询命中 [modeldu.cn](https://modeldu.cn)，直接打开官网确认 H1 为“模渡API”，定位为模型中转站。 | 与目标产品同业，不建议使用。 |

第一方命名风格参照：主线程通过 HTTP 核实 [云雾 API](https://yunwu.ai)、[API易](https://docs.apiyi.com)、[硅基流动](https://www.siliconflow.cn) 的品牌用法。它们分别展示意象词加品类、易用性表达、科技意象命名的方向；仅作为命名方式参照，不建议仿用现有品牌。

本轮可进一步评估的四个候选为 **模津、万模港、TokenPier、ModelQuay**；这里的“可继续考虑”仅指本次有限检索没有确认到明确同名 AI 产品，不代表推荐注册或已取得名称权利。
