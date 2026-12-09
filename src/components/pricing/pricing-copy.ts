export const pricingCopy = {
  en: {
    title: "Pricing",
    subtitle:
      "Plans for indie hackers, AI native startups, growing teams, and enterprises.",
    getStarted: "Get Started",
    talkSales: "Talk To Sales",
    free: "Free",
    payg: "Pay-as-you-go",
    business: "Business",
    enterprise: "Enterprise",
    notOffered: "Not yet offered",
    feature: "Feature",
    included: "Included",
    excluded: "Not included",
    learnMore: "Learn more",
    viewModels: "Explore models",
    viewProviders: "Explore providers",
    modelSuffix: "registered models",
    freeModelSuffix: "registered free models",
    providerSuffix: "providers",
    platformFees: "Platform Fees",
    models: "Models",
    providers: "Providers",
    chat: "Chat and API Access",
    activity: "Activity Logs & Export",
    routing: "Auto-routing, preferred vendor selections",
    budgets: "Budgets & Spend Controls",
    caching: "Prompt Caching",
    management: "Management API key",
    admin: "Admin Controls",
    dataPolicy: "Data Policy-Based Routing",
    eu: "EU In-region Routing",
    us: "US In-region Routing",
    workspaces: "Workspace Limit",
    dpa: "Data Processing Agreement",
    policy: "Managed Policy Enforcement",
    sso: "SSO / SAML",
    sla: "Contractual SLAs",
    payment: "Payment Options",
    byok: "BYOK Limits",
    limits: "Rate Limits",
    support: "Support",
    noAdditionalFee: "No separate top-up fee",
    perModel: "Per-model pricing",
    providerDependent: "Provider-dependent",
    accountControls: "Workspace controls",
    configured: "As configured",
    notGuaranteed: "Not guaranteed",
    noPublishedLimit: "No published plan limit",
    supportedMethods: "Available checkout methods",
    docs: "Documentation",
    notApplicable: "—",
    byokAllowance: "{count} free requests/month, then {fee}% of provider cost",
    footnote:
      "Counts describe the gateway registry. Actual model access depends on provider configuration, credentials, and account policies. Business and Enterprise plans are not currently offered; contact us to discuss requirements.",
    freeCta: "Get Started",
    paygCta: "Buy Credits",
    salesCta: "Contact Sales",
    faq: "Frequently Asked Questions",
    final: "Ready to get started?",
    finalBody: "Explore models, create a workspace, and build with one API.",
    signup: "Sign Up",
    groups: [
      {
        id: "billing",
        title: "Billing & Pricing",
        items: [
          [
            "How does pricing work?",
            "Requests are priced using the gateway’s model and routing prices. Credits are prepaid in USD; metered costs are recorded with the generation. Check model pricing before sending a request.",
          ],
          [
            "Are there any platform fees?",
            "Credit top-ups use the displayed USD pack amount, without a separate platform surcharge in the current checkout configuration. BYOK has its own platform-fee policy; it is not a fee on every credit purchase.",
          ],
          [
            "How do I buy credits?",
            "Open Credits in your account, choose a supported amount, and complete checkout. Available packs are {packs}. Credits are added after confirmed payment.",
          ],
          [
            "What payment methods are supported?",
            "Checkout displays payment methods available for the configured merchant, region, and environment. Card, wallet, crypto, and invoice availability must not be assumed from the plan table.",
          ],
          [
            "Is there a monthly subscription?",
            "The current product uses prepaid credits and usage billing. Business and Enterprise subscriptions are not currently offered.",
          ],
          [
            "Can I get an invoice?",
            "Receipts and any available invoice options depend on the payment integration and your account. Review the transaction record and contact support about procurement requirements.",
          ],
          [
            "Can I set up automatic top-ups?",
            "The Credits page includes automatic top-up settings. Availability requires a configured payment integration and a payment method supporting offline charging.",
          ],
          [
            "Do unused credits expire?",
            "Credits and adjustments are recorded in your account ledger. Review the terms for the specific purchase or promotional grant; this page does not promise a universal expiration policy.",
          ],
          [
            "Can I get a refund?",
            "Refund eligibility depends on the payment, usage, and applicable terms. Keep your transaction reference when contacting support. A refund is not automatically created by this page.",
          ],
          [
            "How is BYOK priced?",
            "Bring your own provider key to route requests using your provider account. The first {count} requests each month have no gateway BYOK fee; subsequent requests incur {fee}% of provider cost. Your provider bills its own charges separately.",
          ],
          [
            "What happens when model prices change?",
            "Published catalog prices can change. Requests use the applicable pricing terms at authorization, and generation activity records the resulting charge. Check the current catalog for input, output, and other pricing units.",
          ],
        ],
      },
      {
        id: "usage",
        title: "Usage & Rate Limits",
        items: [
          [
            "What are the rate limits?",
            "Limits depend on the gateway configuration, API key, and upstream provider. There is no published 50-requests-per-day plan guarantee for this deployment. Handle 429 responses and retry guidance.",
          ],
          [
            "How can I control spending?",
            "Use workspace budgets and API key limits, monitor credits, and inspect activity. Budget enforcement and model prices apply to requests independently of this comparison table.",
          ],
          [
            "Can I export my usage?",
            "Activity and logs provide request records and available export controls. Use the correct workspace and time range for the data you need.",
          ],
        ],
      },
      {
        id: "routing",
        title: "Routing & Latency",
        items: [
          [
            "How does model routing work?",
            "The gateway applies the requested model, provider preferences, credentials, and routing policy to find an eligible route. A model appearing in the public catalog does not guarantee an available route.",
          ],
          [
            "Can I choose a specific provider?",
            "Supported requests can specify provider order and routing constraints. Available providers depend on configured integrations and your workspace credentials.",
          ],
          [
            "What happens when a provider fails?",
            "Where supported and enabled, routing can try a permitted fallback provider. A request may still fail if no eligible route remains; fallbacks do not guarantee completion.",
          ],
          [
            "Does routing add latency?",
            "Gateway processing and upstream availability affect latency. Inspect your own generation timings; no fixed latency or throughput guarantee is offered by this page.",
          ],
        ],
      },
      {
        id: "privacy",
        title: "Privacy & Security",
        items: [
          [
            "How is my data handled?",
            "Account privacy and routing preferences control applicable gateway behavior. Upstream providers have their own terms; review those policies before sending sensitive data.",
          ],
          [
            "Can I require zero data retention?",
            "Data policy routing can filter for supporting providers. Availability depends on the route and published provider capabilities; this is not a blanket zero-retention guarantee for every model.",
          ],
        ],
      },
      {
        id: "models",
        title: "Models & Features",
        items: [
          [
            "Which models can I use?",
            "Explore the public model catalog, then check account and workspace availability. A callable model needs a configured provider route and suitable credentials, credits, or provider quota.",
          ],
          [
            "Is prompt caching supported?",
            "Caching support and cached-token pricing depend on the model and provider. Consult the model’s supported parameters and pricing before relying on it.",
          ],
        ],
      },
      {
        id: "reliability",
        title: "Reliability & Uptime",
        items: [
          [
            "Do you offer an SLA?",
            "A contractual uptime or support SLA is not currently offered by this deployment. Enterprise requirements must be discussed and agreed separately.",
          ],
          [
            "Where can I check availability?",
            "Use the Status page and your request activity to investigate availability. A healthy gateway alone does not prove every upstream model is available to your account.",
          ],
        ],
      },
    ],
  },
  "zh-CN": {
    title: "价格",
    subtitle: "面向独立开发者、AI 原生初创公司、成长团队与企业。",
    getStarted: "开始使用",
    talkSales: "联系销售",
    free: "免费",
    payg: "按量付费",
    business: "商业版",
    enterprise: "企业版",
    notOffered: "暂未提供",
    feature: "功能",
    included: "包含",
    excluded: "不包含",
    learnMore: "了解更多",
    viewModels: "浏览模型",
    viewProviders: "浏览服务商",
    modelSuffix: "个已登记模型",
    freeModelSuffix: "个已登记免费模型",
    providerSuffix: "个服务商",
    platformFees: "平台费",
    models: "模型",
    providers: "服务商",
    chat: "聊天与 API 访问",
    activity: "活动日志与导出",
    routing: "自动路由、首选服务商",
    budgets: "预算与支出管理",
    caching: "提示词缓存",
    management: "管理 API 密钥",
    admin: "管理控制",
    dataPolicy: "数据策略路由",
    eu: "欧盟区域内路由",
    us: "美国区域内路由",
    workspaces: "工作区数量限制",
    dpa: "数据处理协议",
    policy: "托管策略执行",
    sso: "SSO / SAML",
    sla: "合同服务等级协议",
    payment: "付款方式",
    byok: "BYOK 限制",
    limits: "速率限制",
    support: "支持",
    noAdditionalFee: "无单独充值附加费",
    perModel: "按模型定价",
    providerDependent: "取决于服务商",
    accountControls: "工作区管理",
    configured: "按实际配置",
    notGuaranteed: "无保证",
    noPublishedLimit: "未公布套餐数量上限",
    supportedMethods: "结账时可用的方式",
    docs: "文档",
    notApplicable: "—",
    byokAllowance: "每月 {count} 次免费请求，超出后收取服务商成本的 {fee}%",
    footnote:
      "数量基于网关登记目录。实际模型访问取决于服务商配置、凭据和账户策略。目前未提供商业版和企业版套餐，可联系沟通需求。",
    freeCta: "开始使用",
    paygCta: "购买额度",
    salesCta: "联系销售",
    faq: "常见问题",
    final: "准备好开始了吗？",
    finalBody: "探索模型、创建工作区，通过一个 API 构建应用。",
    signup: "注册",
    groups: [
      {
        id: "billing",
        title: "账单与价格",
        items: [
          [
            "如何计费？",
            "请求根据网关模型和路由价格计费。额度以美元预付，实际用量成本记入生成记录。发送请求前请查看模型价格。",
          ],
          [
            "是否收取平台费？",
            "当前结账配置按显示的美元充值金额收费，不另加充值平台费。BYOK 有独立的平台费政策，并非每次充值都收取该费用。",
          ],
          [
            "如何购买额度？",
            "进入账户的额度页面，选择支持的金额并完成结账。目前充值档位为 {packs}。付款确认后才会增加额度。",
          ],
          [
            "支持哪些付款方式？",
            "结账页显示当前商户、地区和环境支持的付款方式。不能根据套餐表假定银行卡、钱包、加密货币或发票一定可用。",
          ],
          [
            "是否需要月度订阅？",
            "当前产品采用预付额度和按量计费。商业版和企业版订阅暂未提供。",
          ],
          [
            "能否开具发票？",
            "收据和可用发票选项取决于支付集成与账户情况。请查看交易记录，并就采购需求联系支持。",
          ],
          [
            "能否自动充值？",
            "额度页面提供自动充值设置。启用需要已配置的支付集成，以及支持离线扣款的支付方式。",
          ],
          [
            "未使用的额度会过期吗？",
            "额度及调整会记录在账户账本中。请查看具体购买或赠送额度的条款；此页面不承诺统一的过期政策。",
          ],
          [
            "可以退款吗？",
            "退款资格取决于付款、使用情况和适用条款。联系支持时请保留交易编号，此页面不会自动发起退款。",
          ],
          [
            "BYOK 如何收费？",
            "BYOK 使用您自己的服务商密钥。每月前 {count} 次请求免网关 BYOK 平台费，超出后按服务商成本的 {fee}% 收费。服务商自身费用另行计收。",
          ],
          [
            "模型价格变化时如何处理？",
            "目录价格可能变化。请求采用授权时适用的计价条款，最终费用记录在生成活动中。输入、输出及其他计价单位以当前目录为准。",
          ],
        ],
      },
      {
        id: "usage",
        title: "用量与速率限制",
        items: [
          [
            "有哪些速率限制？",
            "限制取决于网关配置、API 密钥和上游服务商。当前部署并未承诺每日 50 次的套餐限制。请处理 429 响应与重试提示。",
          ],
          [
            "如何控制支出？",
            "设置工作区预算与 API 密钥限额，并查看余额和活动。请求的预算校验及模型价格独立于此比较表执行。",
          ],
          [
            "可以导出用量吗？",
            "活动和日志提供请求记录及可用的导出操作。请选择正确的工作区与时间范围。",
          ],
        ],
      },
      {
        id: "routing",
        title: "路由与延迟",
        items: [
          [
            "模型路由如何工作？",
            "网关结合请求的模型、服务商偏好、凭据与路由策略选择符合条件的路径。公开目录中的模型不一定已有可用路由。",
          ],
          [
            "能否选择特定服务商？",
            "支持的请求可指定服务商顺序和路由限制。可用服务商取决于已配置的集成与工作区凭据。",
          ],
          [
            "服务商失败后会怎样？",
            "在支持且启用回退时，路由可尝试允许的备用服务商。没有合适的路径时，请求仍会失败，回退不保证完成。",
          ],
          [
            "路由会增加延迟吗？",
            "网关处理和上游可用性都会影响延迟。请查看自己的生成耗时；此页面不提供固定延迟或吞吐量保证。",
          ],
        ],
      },
      {
        id: "privacy",
        title: "隐私与安全",
        items: [
          [
            "如何处理我的数据？",
            "账户隐私和路由偏好控制相应的网关行为。上游服务商有各自条款，发送敏感数据前请先查看。",
          ],
          [
            "能否要求零数据保留？",
            "数据策略路由可筛选支持该能力的服务商。可用性取决于路由与公布的服务商能力，并非所有模型都保证零保留。",
          ],
        ],
      },
      {
        id: "models",
        title: "模型与功能",
        items: [
          [
            "可以使用哪些模型？",
            "浏览公开模型目录，再查看账户和工作区可用性。实际调用需要已配置的服务商路由及适当的凭据、额度或服务商配额。",
          ],
          [
            "支持提示词缓存吗？",
            "缓存能力与缓存 token 价格取决于模型和服务商。使用前请查看模型支持的参数和价格。",
          ],
        ],
      },
      {
        id: "reliability",
        title: "可靠性与可用性",
        items: [
          [
            "提供 SLA 吗？",
            "当前部署暂未提供合同性质的可用性或支持 SLA。企业需求需要另行沟通并达成协议。",
          ],
          [
            "在哪里查看可用性？",
            "通过状态页面和请求活动排查可用性。网关运行正常并不意味着每个上游模型都可供您的账户使用。",
          ],
        ],
      },
    ],
  },
} as const;
