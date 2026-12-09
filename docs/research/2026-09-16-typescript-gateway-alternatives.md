# TypeScript + React 开源网关候选

核验日期：2026-09-16。仅核对官方 GitHub 的 README、许可证、包清单和目录结构；未部署、未执行安装脚本、未审计支付与并发计费安全。本轮暂停 sub2api 集成，不修改应用。

## 结论

优先研究 **LLMGateway** 和 **Keyaos**，它们同时公开 TypeScript 网关及 React 前端。若保留我们的控制台，只复用转发核心，则评估 **Portkey Gateway**。Helicone 适合作为观测补充；Manifest 前端是 SolidJS，不属于全栈 React 候选。

| 项目 | 已核实技术栈 | 公开范围与边界 | 适合用途 |
|---|---|---|---|
| LLMGateway | Next/React、TS/Hono、Drizzle/Postgres | 核心 AGPLv3，`ee/` 商业许可；高级计费、团队组织等有企业边界 | 完整产品架构首要对照；复用前处理许可边界 |
| Keyaos | React19/Vite、TS/Hono、Workers/D1/Cron | MIT；Core 凭据池与网关，Platform 增加 Clerk/Stripe | 最接近当前部署技术，优先验证模块复用 |
| Portkey Gateway | TS/Hono，Node/Workers 入口 | MIT 转发核心；该包无 React 依赖，不能等同完整运营平台 | 使用我方 React 控制台，复用 Provider 与路由模块 |
| Helicone | 主仓 Next14/React18、TS Worker/Express；独立 gateway 为 Rust | 主仓 Apache2；独立 Rust 仓许可元数据冲突 | 观测、日志、费用分析与调试界面 |
| Manifest | TS/NestJS、TypeORM；SolidJS/Vite 前端 | MIT；不是 React UI | 后端设计参考 |

## LLMGateway

固定提交：`92a9016be000c75586e52fbf899b3d8395f79177`。

[README](https://github.com/theopenco/llmgateway/blob/92a9016be000c75586e52fbf899b3d8395f79177/README.md) 列出 `apps/ui`、`apps/api`、`apps/gateway`、`packages/db`、`packages/models`，支持 Provider Key 管理、多提供商路由、token/费用及性能分析。技术证据：[UI package](https://github.com/theopenco/llmgateway/blob/92a9016be000c75586e52fbf899b3d8395f79177/apps/ui/package.json)、[gateway package](https://github.com/theopenco/llmgateway/blob/92a9016be000c75586e52fbf899b3d8395f79177/apps/gateway/package.json)、[数据库 package](https://github.com/theopenco/llmgateway/blob/92a9016be000c75586e52fbf899b3d8395f79177/packages/db/package.json)。

[根 LICENSE](https://github.com/theopenco/llmgateway/blob/92a9016be000c75586e52fbf899b3d8395f79177/LICENSE) 将适用核心置于 AGPLv3；[ee/LICENSE](https://github.com/theopenco/llmgateway/blob/92a9016be000c75586e52fbf899b3d8395f79177/ee/LICENSE) 要求该目录生产使用具有有效企业许可，开发测试许可不等于生产许可。README 将高级计费/订阅、团队组织等列作企业能力，并说明多组织管理需要白标许可。

不能把公开仓库等同免费闭源商用成品。AGPL 网络交互源码义务与修改/组合边界应按实际采用方式审查，拆成独立服务不自动免责；也不能将 README 商业说明扩大解释为覆盖所有 AGPL 核心文件的额外限制。适合先研究 Provider 注册表、模型定义、请求适配和用量管线。是否直接采用充值、组织管理等功能，要继续逐目录核验。

## Keyaos

固定提交：`e29e02bd49b8e440904c14553296b0c96444c5a8`。

[README](https://github.com/BingoWon/keyaos/blob/e29e02bd49b8e440904c14553296b0c96444c5a8/README.md)、[package.json](https://github.com/BingoWon/keyaos/blob/e29e02bd49b8e440904c14553296b0c96444c5a8/package.json)、[LICENSE](https://github.com/BingoWon/keyaos/blob/e29e02bd49b8e440904c14553296b0c96444c5a8/LICENSE) 确认 React19/Vite/Hono/TypeScript/Workers/D1 和 MIT。

官方能力划分：Core 包括凭据池、成本路由、多协议代理、熔断、目录同步、API Key 模型/到期/额度/IP 限制和单管理员认证；Platform 增加 Clerk 多用户、Stripe 计费与自动充值、共享凭据市场、礼品卡/兑换码、管理控制台及分析。以上是上游公开说明，本轮未验证支付回调幂等、并发余额预留、断流结算、零 usage、退款和数据库迁移的正确性。

上游列表既有 OpenAI/Anthropic 等 API Provider，也有 Qwen Code、Gemini CLI、Antigravity、Kiro 等接入。不能将“凭据池”一概解释为可商业转售的官方 API 账号池；必须按认证方式、服务条款、续期机制与风控逐项筛选。我们的主路径应优先使用自有合法 API Key，OpenRouter 仅补充选定模型。

## Portkey Gateway

固定提交：`669825cbe89ee51569918b8f78a9db486fd69dd4`。

[package.json](https://github.com/Portkey-AI/gateway/blob/669825cbe89ee51569918b8f78a9db486fd69dd4/package.json) 版本为 `1.15.2`，包含 Hono、Node server、Redis 等依赖及 Node/workerd 入口，无 React 依赖。[LICENSE](https://github.com/Portkey-AI/gateway/blob/669825cbe89ee51569918b8f78a9db486fd69dd4/LICENSE) 为 MIT。[README](https://github.com/Portkey-AI/gateway/blob/669825cbe89ee51569918b8f78a9db486fd69dd4/README.md) 展示 Provider 适配、路由、重试、回退、负载分配、缓存等，也区分托管与企业能力。

README 顶部 Gateway 2.0 企业核心开源合并公告指向 `2.0.0` 分支，不能作为该固定主分支已经包含所有新能力的证据。它适合我方 React 控制台下的推理转发服务；本轮没有证据证明这个仓库直接交付完整终端客户注册、钱包充值、用户账本、运营后台和订阅 OAuth 账号池。

## Helicone

主仓固定提交：`1da15220a86ea5b5bb5ab88a108897d39196a6fb`。

[web/package.json](https://github.com/Helicone/helicone/blob/1da15220a86ea5b5bb5ab88a108897d39196a6fb/web/package.json) 明确 React18.3.1、Next14；[worker/package.json](https://github.com/Helicone/helicone/blob/1da15220a86ea5b5bb5ab88a108897d39196a6fb/worker/package.json) 和 [Jawn package](https://github.com/Helicone/helicone/blob/1da15220a86ea5b5bb5ab88a108897d39196a6fb/valhalla/jawn/package.json) 对应 Workers 与 Express 服务。[README](https://github.com/Helicone/helicone/blob/1da15220a86ea5b5bb5ab88a108897d39196a6fb/README.md) 的自托管观测架构包含 Next UI、日志代理、Jawn、Supabase、ClickHouse、MinIO，部署复杂度高于单个 Workers 网关。主仓 [LICENSE](https://github.com/Helicone/helicone/blob/1da15220a86ea5b5bb5ab88a108897d39196a6fb/LICENSE) 为 Apache2。

独立 `Helicone/ai-gateway` 固定提交 `9649b27bdc9fb0907d359e899894102a15f3a085`：[README](https://github.com/Helicone/ai-gateway/blob/9649b27bdc9fb0907d359e899894102a15f3a085/README.md) 与 [Cargo.toml](https://github.com/Helicone/ai-gateway/blob/9649b27bdc9fb0907d359e899894102a15f3a085/Cargo.toml) 确认 Rust。**根 [LICENSE](https://github.com/Helicone/ai-gateway/blob/9649b27bdc9fb0907d359e899894102a15f3a085/LICENSE) 是 GPLv3，但 README 徽章、Cargo 元数据写 Apache2，存在许可冲突，复用前应确认，不能直接按 Apache2 处理。**

主仓适合观测、成本分析、请求会话和调试 UI。云产品“充值后统一调用”文案不能证明自托管观测镜像具备完整转售平台。本轮没有验证其财务闭环与订阅 OAuth 账号池。

## Manifest

固定提交：`77792bc621ec4ac9f375840cc9793ed01c84b80a`。

[前端 package](https://github.com/mnfst/llm-gateway/blob/77792bc621ec4ac9f375840cc9793ed01c84b80a/packages/frontend/package.json) 明确依赖 `solid-js`、`@solidjs/router`、`vite-plugin-solid`。[后端 package](https://github.com/mnfst/llm-gateway/blob/77792bc621ec4ac9f375840cc9793ed01c84b80a/packages/backend/package.json) 是 NestJS/TypeORM；其中邮件模板使用 React 不等于产品 UI 使用 React。[LICENSE](https://github.com/mnfst/llm-gateway/blob/77792bc621ec4ac9f375840cc9793ed01c84b80a/LICENSE) 为 MIT。可研究后端模块，不应当作 React 前端可直接复用的同栈成品。

## 下一步最小验证

只选择一个候选，隔离验证：官方 API Key 直连；Chat/Responses/Messages 协议；SSE 取消与错误；凭据轮换/禁用；同用户并发额度预留；真实 usage 结算；重试幂等；支付回调/退款；Key 哈希/凭据加密；租户隔离与 SSRF。模型数量、项目介绍、存在 Stripe 依赖均不能替代这些证据。

需要完整产品架构时优先研究 LLMGateway；偏向宽松许可、Workers 和现有界面渐进复用时优先验证 Keyaos；仅增强 Provider 转发时评估 Portkey。本轮没有决定替换当前代码，也没有继续 sub2api 集成。
