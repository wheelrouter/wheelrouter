# RoadRouter 品牌名初筛

核查日期：2026-09-18（Asia/Shanghai）。用途：独立多模型 API 网关品牌候选。

## 初步结论

**不作为独立 AI 品牌首选**：RoadRouter / roadRouteR 已有道路路线规划软件使用，完整 `.com` 也已注册。本轮未据此判定存在同名 AI 网关、同名商业厂商或商标侵权。Road + Router 本身容易让人想到公路路线规划，和实际搜索结果一致。

## 第一方证据

| 项目 | 核实事实与来源 | 解释边界 |
| --- | --- | --- |
| `.com` 域名 | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/roadrouter.com) 返回 HTTP 200。注册时间 `2017-10-24T16:28:15Z`，到期时间 `2026-10-24T16:28:15Z`，状态 `active`，注册商 Domain.com - Network Solutions, LLC。 | 已注册，不是普通新注册状态。到期时间不意味着届时一定释放或可以买到。未核实持有者身份、售价或经营用途。 |
| GitHub 查询 | [公开仓库搜索 API](https://api.github.com/search/repositories?q=roadrouter&per_page=10) 返回 `total_count: 7`，`incomplete_results: false`。 | 7 个是搜索结果数，不是 7 家独立公司或 7 个商业品牌；包含派生项目和空仓库。 |
| RoadRouter 路线规划程序 | [Dschorim/RoadRouter](https://github.com/Dschorim/RoadRouter) 仓库描述为面向 road bikes、基于 OSRM 的路由器；作者 README 定义为交互式 route planning application，使用 OSRM 路由和 Photon 反向地理编码，具备多点路线、地图、距离与时长等功能。 | 是完整同名的软件仓库，有具体用途证据；不是模型 API 网关。未运行或审计其实现。 |
| roadRouteR 包 | [ridout-m/roadRouteR](https://github.com/ridout-m/roadRouteR) 作者 README 写明 “Calculate and plot real road routes using OpenStreetMap and OSRM”，安装示例为 `pak::pak("ridout-m/roadRouteR")`、`library(roadRouteR)`。 | 是仅大小写不同的实际 R 包名称，已有软件领域重名。不能凭不同字母大小写视为完全独立名称。 |
| RoadRouter iPad 应用项目 | [jojopapanana/NC2_RoadRouter](https://github.com/jojopapanana/NC2_RoadRouter) 作者仓库描述称 RoadRouter 是帮助旅客寻找优化路线的 iPad 应用；README 说明用 Apple MapKit 展示地图及 Google Maps Directions API 计算多地点路线。 | 又一软件项目使用痕迹；未确认 App Store 发布或商业运营情况。 |
| RoadRouter 机器学习研究 | 主线程核实 [IEEE 第一方论文页面](https://ieeexplore.ieee.org/document/9203922/)：*RoadRouter: Multi-Task Learning of Road Network Extraction with Graph Representation*，CTISC 2020，[DOI](https://doi.org/10.1109/CTISC49998.2020.00031)。摘要明确提出名为 RoadRouter 的道路网络提取系统，使用 SpaceNet 标注及影像，通过多任务学习等方法将道路分为 7 类。 | 完整同名的 AI / 深度学习研究用名，但用途是道路提取，不是 LLM 路由平台。不能把这一研究误报成同名 AI 网关公司。 |
| 占位仓库 | [Benb91/roadrouter-landing](https://github.com/Benb91/roadrouter-landing) 查询时树结构只有 README，正文为项目标题；[hujf2/roadrouter](https://github.com/hujf2/roadrouter) README 仅为名称。 | 仅说明公开仓库使用字符串，不能当成成熟产品或同业公司证据。 |

上述 README、仓库描述、树结构由研究子代理通过 GitHub 第一方 API 获取；没有执行仓库代码。IEEE 页面由主线程浏览器核实后汇入。主线程还检索到 [SourceForge 的 RoadRouter 页面](https://sourceforge.net/projects/roadrouter/)，但直接打开遇安全验证，未取得正文，因此不将其搜索摘要作为已核实产品证据，亦未绕过验证。

## 限制

- 未检索 CNIPA、USPTO、EUIPO、WIPO 商标数据库，本次不是法律可用性意见。公开同名存在与能否注册某地区某类别商标是不同问题。
- 未查询 `.ai` / `.io` 等其他域名后缀，未购买、询价或注册域名。
- GitHub 搜索不是全网穷尽检查；未确认同名 AI 网关不等于全网不存在。普通短语 road routing 或 road router 的搜索噪音不能自行证明存在该品牌。
- 只新增研究记录，未修改产品代码、品牌配置或线上服务。
