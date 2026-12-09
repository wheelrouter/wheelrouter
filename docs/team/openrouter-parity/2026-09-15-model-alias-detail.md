# Model alias 详情参考模型（2026-09-15）

## 实现前 live 观察

来源：用户 DeepSeek Pro Latest 截图，以及 Safari 独立标签的 https://openrouter.ai/~deepseek/deepseek-pro-latest、https://openrouter.ai/openai/gpt-4o-mini、https://openrouter.ai/meta/muse-voice-transcribe-1.0。不操作 Chrome 或钱包；普通页模板观察已同步 root。

Alias 不使用普通模型 Providers 导航模板。固定全局导航下：紧凑 logo/name/LATEST/目标 chip 横排，右 Compare/Playground；下一行 API slug + copy + pin；一行 alias 描述；分隔线。正文左约 2/3 为 Quick Start（取得 key、首次请求、多 SDK 切换、流式、endpoint/参数/FAQ），右约 1/3 为 Top models used by alias。没有普通模型的 context/pricing facts 卡或 Providers 左导航。

实际状态操作：LATEST 点击会显示 COPIED!，不是筛选；Pin 在未登录时 off→on→off（已恢复）；Playground 开启固定右侧面板、正文缩窄，未登录显示 Sign in to try this model，关闭后恢复。Compare 导航至 /compare/~deepseek/deepseek-pro-latest，预选该 alias。Quick Start 由 TypeScript SDK 切换 cURL 后代码替换，alias ID 保留。没有发送请求、创建 key 或登录。

目标 chip 当前实地显示 DeepSeek V4 Pro 0813，链接 /deepseek/deepseek-v4-pro-0813；Top models 同名目标链接 /deepseek/deepseek-v4-pro-20260813，显示 3.6B / 100.0%。这些是瞬时观察，不会硬编码为本站实时数据。数据 agent 从官方 detail alias_target 映射 target；没有结构化统计就显示明确空状态。

普通文本模型为 compact hero + 截断 description/Show more + 5张低高度 facts（Modalities、Price、Context、Released、Knowledge cutoff），下方左侧竖向 Providers/Pricing/Performance/Uptime/Benchmarks/Apps/Activity/FAQ/Explore，右连续 sections。音频转写只有 Modalities/Price per hour/Released 三张 facts，左导航无 Benchmarks，Provider 表不显示 token input/output/cache/throughput。不是所有模型都适用 alias 模板。

截图：/tmp/agw-model-alias-reference-desktop.jpg、/tmp/agw-model-text-reference-desktop.jpg、/tmp/agw-model-audio-reference-desktop.jpg（1132×768 原生整窗截图）。

## 本地映射

ModelAliasDetail 为独立组件，root 接入路由。保留 AI Gateway 品牌、实际兼容 OpenAI SDK 与 /api/v1 端点；所有命令保留原 alias ID，仅复制不运行。target 只采用经过校验的官方 alias fact；未知 target 与缺失 Top models 统计不能伪装已解析。收藏复用模型目录本地存储；Compare 使用本站现有路由。Playground 采用可关闭侧板，提供既有运行时入口与真实可调用状态，不放置假的发送框。参数详情通过真实 API 文档，不把 alias 普通模型的空 providers 当作有效固定 endpoint。

Independent state: copied item / selected SDK / pinned alias / playground expanded；目标 metadata 与排行 availability 为只读外部事实。窄屏折行为单列，右面板为独立 overlay，关闭与 Escape 必须可达；长模型 ID 与代码不能撑宽页面。EN/ZH 均验证。


## 路由与多模态 live 分类补验

Safari 逐个观察 openrouter/auto、openrouter/free、openrouter/auto-beta、openrouter/bodybuilder、openrouter/fusion、openrouter/pareto-code：全部是 Quick Start + Top models 双栏，没有 LATEST/目标 chip/普通 Providers 首节。auto-beta 有 Chat Completions / Image API 次级切换；free/fusion/pareto-code 有成员折叠列表。部分排名先显示暂无数据，随后异步加载，不能把初始空态视为完整官方数据。组件可选 kind=router 隐藏别名专用文案，root 已按观察集合接入六页。本站未得到结构化成员与排行事实，未复制瞬时成员数、Token/流量比例。

新增实际浏览器首屏覆盖：

| 类型与 URL | 官方结构 | 本地差异 |
| --- | --- | --- |
| black-forest-labs/flux.2-pro 图像 | 4 facts：模态、每 MP 价格、47K context、发布日期；首节图片 Playground，后接 Providers | 已使用真实每 MP 价格；尚未有官方交互生成区 |
| openai/text-embedding-3-small 嵌入 | 4 facts；仅 Get API Key CTA；Providers 表 Input/M、Latency、Uptime | root 已隐藏 Compare/Playground 和无意义 throughput；未接入官方图表 |
| alibaba/happyhorse-1.0 视频 | 3 facts：模态、每秒价格、发布日期；无 context，首节视频 Playground | 每秒费率未进入已校验结构化事实，保持未知；未实现交互生成区 |

这些属于逐类型 live 视觉抽样；独立 agent 的 607 URL HTTP/数据审计不等价于 607 页视觉一致验收。

## 本地验收与修复证据

- `npm test -- src/components/models/ModelAliasDetail.test.tsx`：7 tests 通过。覆盖匹配/不匹配目标事实、无虚构统计、别名精确复制与 pin、四种 SDK 保留 ID/实际 API 地址、键盘 End 切换、侧板 Escape 焦点恢复、中文复制失败、Router 无别名标签/目标/FAQ。
- 浏览器实操：LATEST → COPIED；pin off → on → off（恢复）；SDK Tab 的 End 切到 cURL，保留真实 alias 与 localhost:3000/api/v1；侧板关闭按钮/ Escape，窄屏关闭按钮不再被语言控件遮挡。Compare 与既有 Playground/Chat 为实际 href，不执行付款、推理或任何消息。
- Alias 桌面 1132×768 整窗，以及 Safari 精确 CSS viewport 390×844（UI 标示、81%缩放）的 EN/ZH 均无页面水平溢出。移动按钮固定底部、长代码内部滚动、Top models 下移，侧板可独立关闭。
- text/audio 桌面与 390 EN/ZH 复验完成。发现 root 新规则覆盖固定 header 的56px补偿，标题被遮挡；root 修复后 image/video/embedding/text/audio h1与CTA完整可见。移动 facts 两列，章节 select 实际切换到 Quick Start 锚点，Provider 表内部横滚。文本完成态确认3个 provider endpoints，而非 loading 截图作为ready依据。
- Safari 响应式退出，临时“显示网页开发者功能”已确认由1恢复为原始0，关闭设置窗口；未操作 Chrome/钱包。

最终截图（均为 JPEG 原生整窗1132×768，mobile文件包含390×844画布）：

- `/tmp/agw-model-alias-local-desktop-en.jpg`、`/tmp/agw-model-alias-local-desktop-zh.jpg`
- `/tmp/agw-model-alias-mobile-en.jpg`、`/tmp/agw-model-alias-mobile-zh.jpg`、`/tmp/agw-model-alias-mobile-panel.jpg`
- `/tmp/agw-model-text-local-desktop-en.jpg`（3端点完成态）、`/tmp/agw-model-audio-local-desktop-en.jpg`（拍摄时初始加载；其后mobile已完成1端点）
- `/tmp/agw-model-text-mobile-en.jpg`、`/tmp/agw-model-text-mobile-zh.jpg`、`/tmp/agw-model-audio-mobile-en.jpg`、`/tmp/agw-model-audio-mobile-zh.jpg`
- `/tmp/agw-model-image-local-desktop.jpg`、`/tmp/agw-model-video-local-desktop.jpg`、`/tmp/agw-model-embedding-local-desktop.jpg`（后者拍摄早于 root 隐藏两个CTA的最后调整）
- `/tmp/agw-model-router-local-desktop-en.jpg`
- 对应新增官方截图 `/tmp/agw-model-{image,embedding,video,auto,free,auto-beta,bodybuilder,fusion,pareto-code}-reference-desktop.jpg`。

剩余 fidelity 范围：AI Gateway 自有品牌/全局导航与官方有差异；公开摘要不是完整说明；官方图片/视频 Form+Preview 与示例资产未复刻；Router Image API 次级页签、成员折叠列表和实时 Top models 待真实事实与运行时；Provider 表列密度及价格细项与官方仍不同。没有宣称目录模型都已可调用或已完成全站像素一致。

### 最后三项定点复验

root 收尾调整后，Safari 再次确认：

1. `meta/muse-voice-transcribe-1.0?locale=zh-CN` 在390×844中，价格标签“输入”横排，不再逐字竖排；显示 `$0.18 / 小时`，AX同步确认单位。截图已覆盖 `/tmp/agw-model-audio-mobile-zh.jpg`。
2. Muse Voice 的 hour 单位来自此前官方 live 页面确认，本次本地浏览器正确显示小时，未将该单位推广给其他转写模型。
3. `openai/text-embedding-3-small?locale=en` 桌面右侧仅 Get API Key，Compare/Playground 不显示，provider表没有Throughput。最终截图已覆盖 `/tmp/agw-model-embedding-local-desktop.jpg`，取代上面提到的调整前版本。

本次最小复验后已退出responsive，并再次确认“显示网页开发者功能”为0，关闭设置窗。无新增代码修改。
