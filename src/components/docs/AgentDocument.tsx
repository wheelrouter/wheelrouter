import { useI18n } from "#/lib/i18n";
import {
  DocsCodeBlock,
  DocsQuickstart,
  type DocsDocument,
} from "./DocsQuickstart";
import { agentExample } from "./docs-copy";
export function AgentDocument() {
  const { locale: currentLocale } = useI18n();
  const locale = currentLocale === "zh-CN" ? "zh-CN" : "en";
  const text = (en: string, cn: string) => (locale === "en" ? en : cn);
  const toc = [
    ["application-loop", "Application loop", "应用循环"],
    ["tools", "Tool calling", "工具调用"],
    ["streaming", "Streaming", "流式响应"],
    ["next-steps", "Next steps", "下一步"],
  ].map(([id, en, cn]) => ({ id, label: text(en, cn) }));
  const doc: DocsDocument = {
    section: "agent",
    eyebrow: text("Agent SDK", "Agent SDK"),
    title: text("Agent SDK", "Agent SDK"),
    subtitle: text(
      "Build multi-turn applications with tools, streaming, and the OpenAI-compatible API.",
      "使用工具、流式响应和兼容 OpenAI 的 API 构建多轮应用。",
    ),
    toc,
    groups: [
      {
        label: text("Agent SDK", "Agent SDK"),
        items: [
          {
            label: text("Overview", "概述"),
            href: "/docs/agent-sdk/overview",
            active: true,
          },
          {
            label: text("Usage for agents", "智能体使用指南"),
            href: "/docs#ai-assistant",
          },
        ],
      },
      {
        label: text("Call a model", "调用模型"),
        items: toc.map((item) => ({ label: item.label, href: `#${item.id}` })),
      },
    ],
    markdown: `# Agent SDK\n\nWheelRouter uses the published OpenAI SDK. Your application manages the agent loop and executes tools.\n\n${agentExample}`,
  };
  return (
    <DocsQuickstart document={doc}>
      <p>
        {text(
          "WheelRouter works with the published OpenAI client libraries. There is no separate WheelRouter agent package to install. Your application owns conversation state, tool execution, stop conditions, and approvals.",
          "WheelRouter 兼容已发布的 OpenAI 客户端库，无需安装独立的 WheelRouter 智能体包。对话状态、工具执行、停止条件和审批均由应用管理。",
        )}
      </p>
      <section id="application-loop">
        <h2>{toc[0].label}</h2>
        <DocsCodeBlock
          examples={{ TypeScript: agentExample }}
          label={toc[0].label}
          locale={locale}
        />
      </section>
      <section id="tools">
        <h2>{toc[1].label}</h2>
        <p>
          {text(
            "Send function definitions in tools. When the model returns tool_calls, validate the arguments, execute your local function, then append a role: tool message with the matching tool_call_id before requesting the next reply. Provider support varies by model.",
            "在 tools 中发送函数定义。模型返回 tool_calls 后，校验参数并执行本地函数；然后添加 role: tool 消息和对应的 tool_call_id，再请求下一轮回复。不同模型的支持情况可能不同。",
          )}
        </p>
        <a href={`/docs?guide=advanced&locale=${locale}#tool-calling`}>
          {text("Tool calling guide", "工具调用指南")} →
        </a>
      </section>
      <section id="streaming">
        <h2>{toc[2].label}</h2>
        <p>
          {text(
            "Consume streamed content and assemble incremental tool arguments by call index. Execute a tool only after the complete arguments are available.",
            "消费流式内容，并按调用索引拼接工具参数增量。仅在获得完整参数后执行工具。",
          )}
        </p>
      </section>
      <section id="next-steps">
        <h2>{toc[3].label}</h2>
        <a href={`/docs/cookbook/get-started/quickstart?locale=${locale}`}>
          {text("Quickstart: Build a Chat App", "快速开始：构建聊天应用")} →
        </a>
      </section>
    </DocsQuickstart>
  );
}
