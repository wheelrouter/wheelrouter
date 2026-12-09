# Router 品牌新候选短名单初筛

核查日期：2026-09-18（Asia/Shanghai）。候选：BrioRouter、ZestRouter、VeyroRouter、OrvioRouter、AuvraRouter、VeltoRouter，后补 AvenRouter。用途：独立多模型 API 网关品牌。

## 注册局与公开仓库检查

| 候选 | Verisign .com RDAP | GitHub 全名仓库查询 |
| --- | --- | --- |
| BrioRouter | [briorouter.com](https://rdap.verisign.com/com/v1/domain/briorouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=briorouter&per_page=5) |
| ZestRouter | [zestrouter.com](https://rdap.verisign.com/com/v1/domain/zestrouter.com)：HTTP 404 | [1 个结果，已核实同名 PHP 路由库](https://api.github.com/search/repositories?q=zestrouter&per_page=5) |
| VeyroRouter | [veyrorouter.com](https://rdap.verisign.com/com/v1/domain/veyrorouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=veyrorouter&per_page=5) |
| OrvioRouter | [orviorouter.com](https://rdap.verisign.com/com/v1/domain/orviorouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=orviorouter&per_page=5) |
| AuvraRouter | [auvrarouter.com](https://rdap.verisign.com/com/v1/domain/auvrarouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=auvrarouter&per_page=5) |
| VeltoRouter | [veltorouter.com](https://rdap.verisign.com/com/v1/domain/veltorouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=veltorouter&per_page=5) |
| AvenRouter | [avenrouter.com](https://rdap.verisign.com/com/v1/domain/avenrouter.com)：HTTP 404 | [0 个结果](https://api.github.com/search/repositories?q=avenrouter&per_page=5) |

以上 7 个注册局请求均成功取得 HTTP 404；这意味着本次未查到相应 .com 注册局记录，**不是注册商可注册性确认，更不是商标可用证明**。GitHub 7 次请求均返回 `incomplete_results: false`，未遇限流；0 仅是该连续拼写名称的公开仓库查询结果，不覆盖全部代码、私有项目、名称变体或商业使用。

## 已确认的重名

**ZestRouter 不列入优先推荐。** 第一方 [lablnet/ZestRouter](https://github.com/lablnet/ZestRouter) README 自称 “ZestRouter is a small but powerful routing class for php”，提供 `composer require lablnet/zestrouter` 安装命令及 HTTP 路由 API 示例。研究子代理通过作者 [README API](https://api.github.com/repos/lablnet/ZestRouter/readme) 获取并读取正文。这是完整同名软件项目，不是模型网关；域名没有注册记录不抵消既有名称使用。

其余名称尚不能仅凭 RDAP 和 GitHub 零结果宣布可用。

## 网页初筛

主线程分别查询连续拼写全名及带空格变体，下列观察由主线程提供后汇入，不代表全网穷尽检索。

- [VeyroRouter](https://www.google.com/search?q=%22VeyroRouter%22+OR+%22Veyro+Router%22)、[OrvioRouter](https://www.google.com/search?q=%22OrvioRouter%22+OR+%22Orvio+Router%22)、[AuvraRouter](https://www.google.com/search?q=%22AuvraRouter%22+OR+%22Auvra+Router%22) 的查询未发现匹配结果。仍需核查词根及相近品牌，不直接称为无人使用。
- BrioRouter 查询出现 Brio router 木工产品及 NIST BRIO router/cache 等词组。此处仅记录搜索线索，不将未核实的片段当作完整同名商标或独立 AI 产品证据；作为新品牌优先级先降低。
- [AvenRouter](https://www.google.com/search?q=%22AvenRouter%22+OR+%22Aven+Router%22) 全名与空格组合查询仅见不相关法语社交文本，没有确认同名品牌；不能据此排除 Aven 词根已有使用。

### 词根与相关软件补查

以下第一方页面由主线程浏览器打开核实后汇入。Router 拼接全名暂未发现命中，不代表词根独占；这些发现用于降低推荐优先级，不直接作商标禁用结论。

| 候选 | 已有词根使用的第一方证据 | 本轮判断 |
| --- | --- | --- |
| VeyroRouter | [Veyro](https://veyro-tech.com) 德语网站提供 AI Shopify 邮件客服并展示价格。 | Veyro 已在 AI 软件业务中使用，不优先作为新独立品牌推荐。 |
| OrvioRouter | [Orvio](https://www.orvio.io) 官网标题为 “Consulting & Custom Services and Solutions including AI…” 等，定位软件咨询及定制服务。 | Orvio 已有软件/AI 邻近领域使用，降低优先级。 |
| AuvraRouter | [Auvra](https://www.hormoneinsight.ai) 官网提供 AI hormonal health support。 | Auvra 已有 AI 健康产品使用，降低优先级。 |
| VeltoRouter | 搜索命中 [Velto Rust router 模块文档](https://docs.rs/velto/latest/velto/router)，主线程直接打开超时。 | 仅作为尚未核实的相关软件线索，不声称已证实同名产品；暂不列首选。 |

主线程尝试打开 `https://www.aven.com` 遇到连接关闭，不能据此认为该域名不存在、Aven 没有其他品牌使用，或词根已通过清查。对 AvenRouter 的推荐仅基于完整拼接名称的有限初筛。

补充词根线索：主线程查询 “Aven company software” 时，搜索结果中来自 [aven.com](https://www.aven.com) 的品牌博客及招聘页面片段描述 machine banking / consumer credit；另有 [avenerp.com](https://avenerp.com) 结果标题 “AVEN ERP — Enterprise Transformation Platform”，片段涉及 finance、operations、analytics、AI。此处只记录搜索结果线索，未直接打开并独立核实 ERP 业务，不能将摘要升级为已核实产品事实。但这些线索已足以提醒：**不能把 Aven 当成独有词根推荐**；本报告只把完整的 AvenRouter 拼接名列为进一步核查候选，未取得法律清查结论。

## 回看旧候选与本日域名刷新

为了不因新造词听起来独特就贸然推荐，本次也回看 [2026-09-17 核查记录](./2026-09-17-star-wars-router-name-screening.md) 中的 AurekRouter 和 BoontaRouter。

- [aurekrouter.com](https://rdap.verisign.com/com/v1/domain/aurekrouter.com)：2026-09-18 再次查询返回 HTTP 404。
- [boontarouter.com](https://rdap.verisign.com/com/v1/domain/boontarouter.com)：2026-09-18 再次查询返回 HTTP 404。
- 两者的公开全名网页与 GitHub 检查沿用 2026-09-17 记录，未声称在本日重新跑过全套检索。仍是候选，不是已清查商标。虚构专名与星战的关联需另行评估。

## 推荐进入下一步核查的短名单

以完整品牌名的易读性、现有查重结果和域名初筛为依据，本轮主观排序为 **AvenRouter、AurekRouter、BoontaRouter**。这是推荐进一步核查，不是宣称“肯定可用”：Aven 词根没有被证明独占；后两者还有星战虚构术语关联；三者均未取得商标法律清查或注册商可注册性确认。

## 限制

- 本次尚未做 CNIPA、USPTO、EUIPO、WIPO 商标检索，不是法律清查意见。
- 未查询 .ai / .io 等后缀或注册商报价，未购买、询价、注册域名。
- 造词或完整拼接词没有搜索结果，不自动排除词根、近似拼写、近似读音的既有商标风险。
- 只新增研究记录，未修改产品代码、线上配置或现有品牌。
