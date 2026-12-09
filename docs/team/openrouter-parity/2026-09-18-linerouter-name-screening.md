# LineRouter 品牌名初筛

核查日期：2026-09-18（Asia/Shanghai）。目标名称为 **LineRouter**，不是前一轮的 LaneRouter。用途：独立多模型 API 网关品牌候选。

## 初步结论

不作为干净新品牌首选：完整 `.com` 已注册，且公开软件项目明确使用 LineRouter。它们不直接等于 AI 网关同业冲突或商标侵权，但会增加独立品牌的辨识和域名获取成本。

## 第一方证据

| 检查项 | 结果与来源 | 可以得出的结论 |
| --- | --- | --- |
| `.com` 注册状态 | [Verisign RDAP](https://rdap.verisign.com/com/v1/domain/linerouter.com) 返回 HTTP 200，注册日 `2026-07-23T01:39:34Z`，到期日 `2027-07-23T01:39:34Z`；注册商 Spaceship, Inc.，状态 `client transfer prohibited`。 | `linerouter.com` 已有注册记录，不是普通新注册状态。未确认持有者身份、购买意愿或价格。 |
| 域名服务器 | 同一 RDAP 响应列出 `NS1.AFTERNIC.COM` 与 `NS2.AFTERNIC.COM`。 | 指向 Afternic 的域名服务器；单凭这一点不能确认正在出售或有可成交报价。 |
| GitHub 名称查询 | [公开仓库搜索 API](https://api.github.com/search/repositories?q=linerouter&per_page=10) 返回 `total_count: 1`、`incomplete_results: false`，命中 [async-lab/LineRouter](https://github.com/async-lab/LineRouter)。 | 确有完整同名软件仓库，而非仅搜索摘要猜测。 |
| 项目实际名称与用途 | [作者源码 LineRouter.kt](https://github.com/async-lab/LineRouter/blob/main/src/main/kotlin/club/asynclab/linerouter/LineRouter.kt) 声明 `@Plugin(id = "linerouter", name = "LineRouter", ...)`；监听 Velocity 的 `PreLoginEvent`，查询玩家 UUID 并选择 online/offline 登录模式。[build.gradle.kts](https://github.com/async-lab/LineRouter/blob/main/build.gradle.kts) 依赖 `com.velocitypowered:velocity-api`。 | 是实际声明名称的 Velocity 代理插件，不是 AI 模型网关；属于同名软件使用，不能把不同领域直接定为侵权。源码经 GitHub contents API 获取并读取，未运行。 |
| 软件项目时间 | [仓库元数据 API](https://api.github.com/repos/async-lab/LineRouter) 返回创建日 `2025-08-10`、主要语言 Kotlin、`archived: false`。 | 项目公开存在。更新日期与未归档状态不证明商业运营或用户规模。 |
| 邻近品牌联想 | 主线程浏览器核实 [LINE 官网](https://www.line.me/en/) 使用 LINE 即时通讯品牌及 “LINE—always at your side” 文案。 | LineRouter 可能让部分用户联想到 LINE 的路由/消息产品；这只是品牌联想判断，不是商标禁用结论。 |
| LINE 开发者示例 | 主线程核实 [ExLine 项目文档](https://hexdocs.pm/ex_line/)，该 LINE 消息 SDK 示例使用 `defmodule MyApp.LineRouter do` 和 `use ExLine.EventRouter`，路由文本及 webhook 事件。 | 是示例模块名称，不是独立 LineRouter 产品品牌；说明 LINE + Router 的开发者语义关联已经出现。 |

## 网页搜索范围

主线程查询 [连续拼写全名](https://www.google.com/search?q=%22LineRouter%22) 及 [带空格组合](https://www.google.com/search?q=%22Line+Router%22)。全名结果首先命中上述软件仓库；带空格结果多为 leased-line router 等通用网络词或木工工具词。ExLine 示例已按第一方文档核实并列入上表；搜索还命中 Syncfusion 属性名，但未复核正文，不作为独立品牌结论。

搜索结果中的 BhashSMS 对比营销页面提及一个所谓 LineRouter 消息平台，但本次未取得该平台自身证据，未用它判定存在同名商业厂商。未找到同名 AI 网关不代表不存在。

## 限制与下一步

- 这是有限公开使用、代码和域名检查，不是商标核准或法律意见；未查询 CNIPA、USPTO、EUIPO、WIPO 等商标数据库。
- 未查询 `.ai`、`.io` 等后缀；域名注册状态是查询时快照，未替用户询价、购买或注册。
- GitHub 搜索不覆盖全部源代码、私有仓库及名称变体；未直接把搜索结果数量当成可用性证明。
- 未修改产品代码、当前品牌、线上配置；本次仅新增研究记录。
