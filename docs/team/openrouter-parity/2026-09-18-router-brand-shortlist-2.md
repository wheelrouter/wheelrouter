# Router 品牌新候选第二轮初筛

核查日期：2026-09-18（Asia/Shanghai）。范围：GustRouter、VaneRouter、TernRouter、FaroRouter、CairnRouter、ZephRouter，后补 GlenRouter、ValeRouter。用途：独立多模型 API 网关品牌。

用户明确关注完整的 **XRouter 拼接名称**，本轮以完整名称、空格/连字符变体和实际软件用法为主，不因为普通词根在无关领域存在，就自动宣布整个名称不能用。商标的整体判断及近似风险仍需正式专业检索，本次不作法律结论。

## 第一方域名与仓库检查

| 完整名称 | Verisign .com RDAP | GitHub 连续拼写仓库查询 |
| --- | --- | --- |
| GustRouter | [gustrouter.com](https://rdap.verisign.com/com/v1/domain/gustrouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=gustrouter&per_page=5) |
| VaneRouter | [vanerouter.com](https://rdap.verisign.com/com/v1/domain/vanerouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=vanerouter&per_page=5) |
| TernRouter | [ternrouter.com](https://rdap.verisign.com/com/v1/domain/ternrouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=ternrouter&per_page=5) |
| FaroRouter | [farorouter.com](https://rdap.verisign.com/com/v1/domain/farorouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=farorouter&per_page=5) |
| CairnRouter | [cairnrouter.com](https://rdap.verisign.com/com/v1/domain/cairnrouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=cairnrouter&per_page=5) |
| ZephRouter | [zephrouter.com](https://rdap.verisign.com/com/v1/domain/zephrouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=zephrouter&per_page=5) |
| GlenRouter | [glenrouter.com](https://rdap.verisign.com/com/v1/domain/glenrouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=glenrouter&per_page=5) |
| ValeRouter | [valerouter.com](https://rdap.verisign.com/com/v1/domain/valerouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=valerouter&per_page=5) |

8 个 .com 最终均返回 HTTP 404，表示本次未查到注册局记录，**不保证注册商可注册**。ValeRouter 首次网络超时、随后正常重试得到 404；没有把超时算作未注册。8 个 GitHub 查询均返回 `total_count: 0`、`incomplete_results: false`，不覆盖全部源码和空格/连字符变体，不能推导为没有相关使用。

## 已核实的实际软件用法

| 候选 | 第一方证据 | 初筛判断 |
| --- | --- | --- |
| GustRouter | [Packagist 作者包资料](https://packagist.org/packages/luigu/gust-router)及[第一方 API](https://packagist.org/packages/luigu/gust-router.json)确认包名 `luigu/gust-router`，描述 “Fast request router for PHP”。 | 有仅连字符差异的 PHP 请求路由库，作为新独立软件品牌不优先推荐。不是断言商标侵权。 |
| CairnRouter | [Nouman-Amjad/cairn](https://github.com/Nouman-Amjad/cairn) 作者 README 明确列出 `services/cairn-router/`：model routing、cost accounting、vLLM + Anthropic clients；描述按成本及敏感度在本地 8B 和前沿模型之间分配工作。 | 已有几乎同名的模型路由组件，用途高度接近本项目，降低优先级。不能把组件直接说成独立商业厂商。 |
| ZephRouter | [bug-ops/zeph](https://github.com/bug-ops/zeph) 作者 README 明确提供 `zeph router stats` 命令，解释为 “inspect adaptive provider routing”；另介绍把简单任务分给便宜模型。[zeph-llm crate 元数据](https://crates.io/api/v1/crates/zeph-llm)描述 Ollama、Claude、OpenAI、Candle provider abstraction。 | Zeph 的 router 已是实际模型路由命令/功能，存在紧邻用途和组合用法；不把它误称为已确认的合写 ZephRouter 商标。 |

以上第一方 API 与作者 README 由研究子代理直接读取，没有执行仓库代码。连续拼写仓库查询全为 0，但仍发现这三条真实用法，说明只查 GitHub 仓库名不能完成品牌查重。

## 网页观察与待核实线索

本节来自主线程对完整连续拼写和空格变体的浏览器查询，未将搜索片段直接升级为已确认的商业品牌。

- VaneRouter：仅见 weather vane 与 woodworking/router 组合等无关词组，未确认完整同名软件产品。
- TernRouter：主线程核实 [Hugging Face 第一方模型卡](https://huggingface.co/toolathlonEval/Tern-Incident-Triage-004366)，标题为 “Tern Incident Router”，描述为用于 incident first-responder queues 的紧凑分类器，含 `tern-router-build-17` 制品名称。这是公开模型卡中的相关用名，因此降低优先级；未证明商业运营，也不擅自判定它是真实部署或虚构内容。
- FaroRouter：结果包含 Grafana Faro 与 router integration 的组合引用，未据此确认存在完整同名品牌。
- GlenRouter：空格变体主要是人名、OCR 或 `glen-router.moreland.vicnet.net.au` 主机名等，不足以证明存在完整同名产品。
- ValeRouter：空格变体主要是葡萄牙语/西班牙语通用词组和代码路径，未确认完整同名品牌。

主线程随后单独精确检索连续拼写：[GlenRouter](https://www.google.com/search?q=%22GlenRouter%22) 与 [ValeRouter](https://www.google.com/search?q=%22ValeRouter%22) 均提示没有匹配结果；Vale 查询建议的 ValueRouter 不是本候选，未拿来替代判断。[VaneRouter](https://www.google.com/search?q=%22VaneRouter%22) 仅出现两条挪威语 Google Play 应用描述中的小写 `vanerouter` 文本，未发现对应产品名称。这些仅是本次查询观察，不保证全网无使用。

## 最终保留的三项候选

本轮推荐继续评估 **VaneRouter、ValeRouter、GlenRouter**，完整名称均为 10 个英文字母。Vane 的意象是风向标；Vale 是偏文学用法的山谷；Glen 是狭长山谷。后两者不具有“高速”的词源含义。

推荐基于完整名称的有限查重、易读性与域名初筛，不把泛用词根的异业使用自动判成冲突。这三项都没有获得注册商可注册性确认或商标法律清查；“保留候选”不等于承诺可注册、可独占或可无风险商用。

## 限制

- 未检索 CNIPA、USPTO、EUIPO、WIPO 商标数据库，未宣称任何候选已取得商标权或法律可用性确认。
- 未查询 .ai / .io 或注册商的实时可注册性及价格，未购买、询价或注册域名。
- 普通词根的异业品牌不自动否决完整拼接名称；相反，完整名称暂未找到也不消除近似商标或同类服务混淆风险。
- 只新增研究记录，未改产品代码、当前品牌或线上配置。
