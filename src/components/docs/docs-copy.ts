export type DocsLanguage = "en" | "zh-CN";
export const quickstartSections = [
  ["api", "Using the gateway API", "使用网关 API"],
  ["client-sdks", "Using Client SDKs", "使用客户端 SDK"],
  ["agent-sdk", "Using the Agent SDK", "构建 Agent"],
  ["openai-sdk", "Using the OpenAI SDK", "使用 OpenAI SDK"],
  ["third-party-sdks", "Using third-party SDKs", "使用第三方 SDK"],
  ["ai-assistant", "Building with an AI assistant", "借助 AI 助手开发"],
] as const;
export const docsCopy = {
  en: {
    overview: "Overview",
    quickstart: "Quickstart",
    subtitle: "Get started with WheelRouter",
    intro:
      "WheelRouter provides a unified API that gives you access to AI models through a single endpoint. It handles provider routing, usage, and billing so you can focus on building your application.",
    methods: "There are three ways to integrate:",
    tableHeaders: ["Approach", "Best for"],
    integration: [
      "Direct HTTP requests in any language.",
      "Use familiar clients with type-safe requests.",
      "Build agents with tool use, loops, and state.",
    ],
    assistantTip: "Building with an AI assistant? Give it our ",
    assistantLink: "LLM-friendly documentation",
    assistantEnd: " to help it understand the API and write your integration.",
    freeTip: "You can explore available free models in the ",
    freeLink: "model catalog",
    freeEnd:
      ". Availability and rate limits depend on the model and provider. See ",
    faq: "pricing and FAQ",
    apiIntro:
      "Start by creating an API key. Use your gateway key to authenticate requests and choose a model connected to your gateway.",
    key: "Create an API key",
    model: "Explore models",
    apiNote:
      "Set AI_GATEWAY_API_KEY to your key and AI_GATEWAY_BASE_URL to your gateway’s /v1 URL. These examples use the local development server. Keep secret keys on your server.",
    clientIntro:
      "Use the OpenAI Python or TypeScript client with the gateway base URL. Existing request and response types work with the supported OpenAI-compatible API.",
    sdkLink: "Explore Client SDK examples",
    agentIntro:
      "Build an agent on the same OpenAI-compatible API. Your application executes tools and manages the conversation; the gateway handles model routing and usage.",
    agentNote:
      "A standalone WheelRouter Agent SDK package is not published yet. The example below uses the available OpenAI SDK and tool-calling contract.",
    agentMore: "Read the full agent and tool-calling guide",
    openaiIntro:
      "Already using the OpenAI SDK? Change the API key and base URL, then use a model ID from your gateway catalog.",
    thirdIntro:
      "Frameworks that accept an OpenAI-compatible base URL can connect to this gateway. Configure these values in the framework’s OpenAI-compatible provider settings.",
    thirdLabels: ["Base URL", "API key", "Model"],
    thirdNote:
      "Feature support varies by framework and model. Check streaming, tool calling, and structured output support before using them in production.",
    integrations: "Browse integration examples",
    aiIntro:
      "Add these documentation links to your coding assistant’s context. They describe the gateway endpoints, authentication, supported features, and error handling.",
    aiNote:
      "For a focused context use llms.txt; for the full documentation use llms-full.txt. You can also copy this page as Markdown.",
    onPage: "On this page",
    search: "Search documentation...",
    searchTitle: "Search documentation",
    noResults:
      "No matching documentation. Try “API key”, “routing”, or “tools”.",
    ask: "Ask Assistant",
    assistantTitle: "Documentation assistant",
    assistantUnavailable:
      "AI answers are not connected to this documentation page. Search the guides below, or open Chat with a configured model.",
    chat: "Open Chat",
    copyPage: "Copy page",
    copy: "Copy code",
    copied: "Copied",
    copyFailed: "Copy failed. Select and copy the text manually.",
    options: "Page options",
    download: "Download Markdown",
    markdown: "Copy as Markdown",
    close: "Close",
    menu: "Documentation menu",
    theme: "Toggle color theme",
    next: "Next",
    advanced: "Advanced guides",
    edit: "API reference",
    footer: "WheelRouter documentation",
    searchHelp:
      "Searches local documentation titles and descriptions. No request is sent to an AI model.",
    group: [
      "Overview",
      "Models & Routing",
      "Tool Calling",
      "Features",
      "Privacy",
      "Best Practices",
      "Community",
    ],
    nav: ["Docs", "API Reference", "Client SDKs", "Agent SDK", "Cookbook"],
  },
  "zh-CN": {
    overview: "概览",
    quickstart: "快速开始",
    subtitle: "开始使用 WheelRouter",
    intro:
      "WheelRouter 提供统一 API，通过一个端点访问多种 AI 模型。网关负责服务商路由、用量和计费，让你专注于应用开发。",
    methods: "你可以通过以下三种方式接入：",
    tableHeaders: ["接入方式", "适用场景"],
    integration: [
      "使用任意语言直接发送 HTTP 请求。",
      "使用熟悉的客户端与类型安全请求。",
      "构建支持工具、循环和状态的 Agent。",
    ],
    assistantTip: "正在使用 AI 助手开发？将我们的 ",
    assistantLink: "面向 LLM 的文档",
    assistantEnd: " 加入上下文，帮助它理解 API 并编写集成代码。",
    freeTip: "你可以在 ",
    freeLink: "模型目录",
    freeEnd:
      " 中探索可用的免费模型。可用性和速率限制取决于模型及服务商。另请参阅 ",
    faq: "定价与常见问题",
    apiIntro:
      "首先创建 API 密钥，使用网关密钥认证请求，并选择已在网关接通的模型。",
    key: "创建 API 密钥",
    model: "浏览模型",
    apiNote:
      "将 AI_GATEWAY_API_KEY 设为你的密钥，将 AI_GATEWAY_BASE_URL 设为网关的 /v1 地址。以下示例使用本地开发服务器。请将私钥保存在服务端。",
    clientIntro:
      "将 OpenAI Python 或 TypeScript 客户端指向网关地址，即可使用兼容 API 支持的请求与响应类型。",
    sdkLink: "查看客户端 SDK 示例",
    agentIntro:
      "通过同一套 OpenAI 兼容 API 构建 Agent。你的应用执行工具并管理对话；网关负责模型路由和用量。",
    agentNote:
      "独立的 WheelRouter Agent SDK 软件包尚未发布。以下示例使用现有 OpenAI SDK 和工具调用协议。",
    agentMore: "阅读完整 Agent 与工具调用指南",
    openaiIntro:
      "已经在使用 OpenAI SDK？修改 API 密钥和基础地址，再选择网关目录中的模型 ID 即可。",
    thirdIntro:
      "支持 OpenAI 兼容地址的框架可以接入此网关。在框架的 OpenAI 兼容服务商设置中填写以下内容。",
    thirdLabels: ["基础地址", "API 密钥", "模型"],
    thirdNote:
      "功能支持取决于框架与模型。在生产环境使用前，请核对流式响应、工具调用和结构化输出支持情况。",
    integrations: "浏览集成示例",
    aiIntro:
      "将以下文档链接加入编程助手上下文，了解网关端点、认证、支持的功能和错误处理。",
    aiNote:
      "精简上下文使用 llms.txt，完整文档使用 llms-full.txt。也可以将本页复制为 Markdown。",
    onPage: "本页目录",
    search: "搜索文档...",
    searchTitle: "搜索文档",
    noResults: "没有匹配文档。试试“密钥”“路由”或“工具”。",
    ask: "询问助手",
    assistantTitle: "文档助手",
    assistantUnavailable:
      "文档页面尚未连接 AI 问答。你可以搜索下方指南，或打开 Chat 并选择已配置的模型。",
    chat: "打开 Chat",
    copyPage: "复制页面",
    copy: "复制代码",
    copied: "已复制",
    copyFailed: "复制失败，请选中文本后手动复制。",
    options: "页面选项",
    download: "下载 Markdown",
    markdown: "复制为 Markdown",
    close: "关闭",
    menu: "文档菜单",
    theme: "切换颜色主题",
    next: "下一篇",
    advanced: "进阶指南",
    edit: "API 参考",
    footer: "WheelRouter 文档",
    searchHelp: "搜索本地文档标题和说明，不会向 AI 模型发送请求。",
    group: [
      "概览",
      "模型与路由",
      "工具调用",
      "功能",
      "隐私",
      "最佳实践",
      "社区",
    ],
    nav: ["文档", "API 参考", "客户端 SDK", "Agent SDK", "示例"],
  },
} as const;

export type DocsTopic = { label: string; href: string; description: string };
export function documentationGroups(locale: DocsLanguage) {
  const zh = locale === "zh-CN";
  const topic = (
    en: string,
    cn: string,
    id: string,
    description = "",
  ): DocsTopic => ({
    label: zh ? cn : en,
    href:
      id.startsWith("/") || id.startsWith("#")
        ? id
        : `/docs?guide=advanced#${id}`,
    description,
  });
  return [
    [
      topic("Quickstart", "快速开始", "#overview"),
      topic("Principles", "使用原则", "journey"),
      topic("Models", "模型", "/models", "模型 model catalog"),
      topic("MCP", "MCP", "mcp"),
      topic("Multimodal", "多模态", "/api-reference"),
      topic(
        "Authentication",
        "身份验证",
        "key-limit-recovery",
        "API key 密钥 authentication limits",
      ),
      topic("Credits & billing", "余额与计费", "/dashboard#credits"),
      topic("Integration tiers", "集成方式", "tiers"),
      topic("FAQ", "常见问题", "/pricing#faq"),
      topic("Errors & feedback", "错误与反馈", "errors"),
    ],
    [
      topic("Model Fallbacks", "模型回退", "routing"),
      topic(
        "Provider Selection",
        "服务商选择",
        "byok",
        "BYOK provider credentials 服务商凭据",
      ),
      topic("Model Variants", "模型变体", "aliases"),
      topic("Router Metadata", "路由元数据", "router-metadata"),
    ],
    [
      topic(
        "Client Tools",
        "客户端工具",
        "tool-calling",
        "tool calls function 工具调用",
      ),
      topic("Plugins", "插件", "plugins"),
    ],
    [
      topic("Workspaces", "工作区", "workspaces"),
      topic("Presets", "预设", "presets"),
      topic(
        "Structured Outputs",
        "结构化输出",
        "structured-outputs",
        "JSON schema",
      ),
      topic("Message Transforms", "消息转换", "message-transforms"),
      topic("Guardrails", "防护规则", "guardrails"),
      topic("Service Tiers", "服务等级", "service-tiers"),
      topic("Broadcast", "日志广播", "logging-broadcast"),
    ],
    [
      topic("Zero Data Retention", "零数据保留", "zdr"),
      topic("Provider Logging", "服务商日志", "logging-broadcast"),
    ],
    [
      topic("Production checklist", "生产环境检查", "checklist"),
      topic("Request Builder", "请求构建器", "request-builder"),
    ],
    [
      topic("Frameworks & integrations", "框架与集成", "/examples"),
      topic("Advanced guides", "进阶指南", "advanced-guides"),
    ],
  ];
}
export const apiExamples = {
  Python: `import os
import requests

response = requests.post(
    os.getenv("AI_GATEWAY_BASE_URL", "http://localhost:3000/v1")
    + "/chat/completions",
    headers={
        "Authorization": f"Bearer {os.environ['AI_GATEWAY_API_KEY']}",
        "Content-Type": "application/json",
    },
    json={
        "model": "openai/gpt-4.1-mini",
        "messages": [{"role": "user", "content": "Hello!"}],
    },
)
response.raise_for_status()
print(response.json()["choices"][0]["message"]["content"])`,
  "TypeScript (fetch)": `const baseURL = process.env.AI_GATEWAY_BASE_URL
  ?? "http://localhost:3000/v1";

const response = await fetch(baseURL + "/chat/completions", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.AI_GATEWAY_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "openai/gpt-4.1-mini",
    messages: [{ role: "user", content: "Hello!" }],
  }),
});
if (!response.ok) throw new Error(await response.text());
console.log((await response.json()).choices[0].message.content);`,
  Shell: `curl --fail-with-body "\${AI_GATEWAY_BASE_URL:-http://localhost:3000/v1}/chat/completions" \\
  -H "Authorization: Bearer $AI_GATEWAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`,
};
export const sdkExamples = {
  Python: `# pip install openai
import os
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["AI_GATEWAY_API_KEY"],
    base_url=os.getenv("AI_GATEWAY_BASE_URL", "http://localhost:3000/v1"),
)

response = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "Hello!"}],
)
print(response.choices[0].message.content)`,
  TypeScript: `// npm install openai
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: process.env.AI_GATEWAY_BASE_URL ?? "http://localhost:3000/v1",
});

const response = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(response.choices[0]?.message.content);`,
};
export const agentExample = `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: process.env.AI_GATEWAY_BASE_URL ?? "http://localhost:3000/v1",
});
const messages: OpenAI.ChatCompletionMessageParam[] = [
  { role: "user", content: "What time is it in Tokyo?" },
];
const first = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages,
  tools: [{
    type: "function",
    function: {
      name: "get_time",
      description: "Get the current time in Tokyo.",
      parameters: { type: "object", properties: {} },
    },
  }],
  tool_choice: "auto",
});
const message = first.choices[0]?.message;
if (message?.tool_calls?.length) {
  messages.push(message);
  for (const call of message.tool_calls) {
    if (call.type !== "function") continue;
    const result = call.function.name === "get_time"
      ? new Date().toLocaleString("en-US", { timeZone: "Asia/Tokyo" })
      : "Unknown tool";
    messages.push({ role: "tool", tool_call_id: call.id, content: result });
  }
  const final = await client.chat.completions.create({
    model: "openai/gpt-4.1-mini", messages,
  });
  console.log(final.choices[0]?.message.content);
} else {
  console.log(message?.content);
}`;

export function quickstartMarkdown(locale: DocsLanguage): string {
  const c = docsCopy[locale];
  return (
    `# ${c.quickstart}\n\n${c.subtitle}\n\n${c.intro}\n\n${c.apiNote}\n\n` +
    quickstartSections
      .map(([id, en, cn]) => {
        const snippets =
          id === "api"
            ? apiExamples
            : id === "client-sdks" || id === "openai-sdk"
              ? sdkExamples
              : id === "agent-sdk"
                ? { TypeScript: agentExample }
                : {};
        const body = {
          api: c.apiIntro,
          "client-sdks": c.clientIntro,
          "agent-sdk": `${c.agentIntro}\n\n${c.agentNote}`,
          "openai-sdk": c.openaiIntro,
          "third-party-sdks": `${c.thirdIntro}\n\n${c.thirdNote}`,
          "ai-assistant": `${c.aiIntro}\n\n/llms.txt\n/llms-full.txt`,
        }[id];
        return (
          `## ${locale === "zh-CN" ? cn : en}\n\n${body}\n\n` +
          Object.entries(snippets)
            .map(
              ([language, code]) =>
                `### ${language}\n\n\`\`\`\n${code}\n\`\`\`\n`,
            )
            .join("\n")
        );
      })
      .join("\n")
  );
}
