import { useState } from "react";
import { ArrowRight, Check, Lightbulb } from "lucide-react";
import { useI18n } from "#/lib/i18n";
import {
  DocsCodeBlock,
  DocsQuickstart,
  type DocsDocument,
} from "./DocsQuickstart";

const setup =
  'mkdir gateway-chat && cd gateway-chat\nnpm init -y\nnpm pkg set type=module\nnpm install openai\nnpm install --save-dev typescript tsx @types/node\nexport AI_GATEWAY_API_KEY="your-api-key"\nexport AI_GATEWAY_BASE_URL="http://localhost:3000/v1"';
const first = `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AI_GATEWAY_API_KEY,
  baseURL: process.env.AI_GATEWAY_BASE_URL,
});

const response = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages: [{ role: "user", content: "Hello! Tell me a short story." }],
});
console.log(response.choices[0]?.message.content);`;
const stream = `const stream = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages: [{ role: "user", content: "Tell me a short story." }],
  stream: true,
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta.content ?? "");
}`;
const conversation = `import { createInterface } from "node:readline/promises";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

const input = createInterface({ input: process.stdin, output: process.stdout });
const messages: ChatCompletionMessageParam[] = [];
try {
  while (true) {
    const question = await input.question("You: ");
    if (question.trim() === "exit") break;
    messages.push({ role: "user", content: question });
    const stream = await client.chat.completions.create({
      model: "openai/gpt-4.1-mini", messages, stream: true,
    });
    let answer = "";
    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta.content ?? "";
      answer += text;
      process.stdout.write(text);
    }
    process.stdout.write("\\n");
    messages.push({ role: "assistant", content: answer });
  }
} finally {
  input.close();
}`;
const steps = [
  ["prerequisites", "Prerequisites", "准备工作"],
  [
    "create-project",
    "1. Create a project and install the SDK",
    "1. 创建项目并安装 SDK",
  ],
  ["first-message", "2. Send your first message", "2. 发送第一条消息"],
  ["stream-response", "3. Stream the response", "3. 流式输出回复"],
  ["multi-turn", "4. Add multi-turn conversation", "4. 添加多轮对话"],
  ["swap-models", "5. Swap models", "5. 切换模型"],
  ["check-work", "Check your work", "检查运行结果"],
  ["next-steps", "Next steps", "下一步"],
] as const;

export function CookbookDocument() {
  const { locale: currentLocale } = useI18n();
  const locale = currentLocale === "zh-CN" ? "zh-CN" : "en";
  const zh = locale === "zh-CN";
  const text = (en: string, cn: string) => (zh ? cn : en);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const prompt = text(
    "Build a TypeScript terminal chat app using the published openai npm package. Read AI_GATEWAY_API_KEY and AI_GATEWAY_BASE_URL from environment variables. Use the WheelRouter OpenAI-compatible /v1 endpoint with model openai/gpt-4.1-mini. Stream chat completion deltas, keep user and assistant messages for follow-up turns, and allow exit. Never put API keys in browser code. Handle request errors without automatically retrying.",
    "使用已发布的 openai npm 包构建 TypeScript 终端聊天应用。从环境变量读取 AI_GATEWAY_API_KEY 和 AI_GATEWAY_BASE_URL，通过 WheelRouter 兼容 OpenAI 的 /v1 端点调用 openai/gpt-4.1-mini。流式显示回复，保留用户与助手消息以支持多轮对话，允许输入 exit 退出。不要将 API 密钥放入浏览器代码。处理请求错误，不自动重试。",
  );
  const title = text("Quickstart: Build a Chat App", "快速开始：构建聊天应用");
  const doc: DocsDocument = {
    section: "cookbook",
    eyebrow: text("Get Started", "开始使用"),
    title,
    subtitle: text(
      "Send your first message and stream a response with the OpenAI SDK",
      "使用 OpenAI SDK 发送第一条消息并流式接收回复",
    ),
    groups: [
      {
        label: text("Get Started", "开始使用"),
        items: [
          {
            label: title,
            href: "/docs/cookbook/get-started/quickstart",
            active: true,
          },
          {
            label: text("Migrate to WheelRouter", "迁移到 WheelRouter"),
            href: "/docs/client-sdks/overview",
          },
          {
            label: text("API authentication", "API 身份验证"),
            href: "/docs?guide=advanced#key-limit-recovery",
          },
          {
            label: text("Free Models Router", "免费模型路由"),
            href: "/docs?guide=advanced#routing",
          },
        ],
      },
      {
        label: text("Working with Coding Agents", "与编程助手协作"),
        items: [
          {
            label: text("Build with an AI assistant", "使用 AI 助手构建"),
            href: "/docs#ai-assistant",
          },
          {
            label: text("OpenAI-compatible clients", "兼容 OpenAI 的客户端"),
            href: "/docs/client-sdks/overview",
          },
          {
            label: text("Documentation for agents", "面向智能体的文档"),
            href: "/llms.txt",
          },
        ],
      },
      {
        label: text("Building Agents", "构建智能体"),
        items: [
          {
            label: text("Multi-turn conversations", "多轮对话"),
            href: "#multi-turn",
          },
          {
            label: text("Tool calling", "工具调用"),
            href: "/docs/agent-sdk/overview#tools",
          },
          { label: text("Streaming", "流式响应"), href: "#stream-response" },
        ],
      },
      {
        label: text("Evaluate & Optimize", "评估与优化"),
        items: [
          {
            label: text("Model routing", "模型路由"),
            href: "/docs?guide=advanced#routing",
          },
          {
            label: text("Usage & costs", "用量与费用"),
            href: "/dashboard#usage",
          },
        ],
      },
    ],
    toc: steps.map(([id, en, cn]) => ({ id, label: text(en, cn) })),
    markdown: `# ${title}\n\n${prompt}\n\n${steps.map(([, en, cn], i) => `## ${text(en, cn)}\n\n${["Node.js 20+; WheelRouter API key", setup, first, stream, conversation, "Choose an available model from /v1/models.", "Run npx tsx chat.ts. Ask a follow-up question.", "See /docs/api_reference/overview and /docs/agent-sdk/overview"][i]}`).join("\n\n")}`,
  };
  const heading = (index: number) => (
    <h2>
      <a href={`#${steps[index][0]}`}>{doc.toc[index].label}</a>
    </h2>
  );
  return (
    <DocsQuickstart document={doc}>
      <div className="dq-cookbook-intro">
        <p>
          <strong>{text("Goal:", "目标：")}</strong>{" "}
          {text(
            "Learn the fundamentals of WheelRouter by building a TypeScript chat app that sends messages and streams responses through WheelRouter.",
            "通过构建 TypeScript 聊天应用，掌握 WheelRouter 的基本用法：发送消息并流式接收回复。",
          )}
        </p>
        <p>
          <strong>{text("Outcome:", "成果：")}</strong>{" "}
          {text(
            "A working multi-turn conversation loop that can switch between available models by changing a single string.",
            "一个可运行的多轮对话程序，只需修改模型 ID，即可切换当前可用的模型。",
          )}
        </p>
        <div className="dq-prompt-callout">
          <Lightbulb size={19} />
          <div>
            <p>
              {text(
                "Want to get started faster? Copy this prompt into your coding agent.",
                "想更快开始？将此提示词复制给你的编程助手。",
              )}
            </p>
            <button
              type="button"
              data-slot="docs-control"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(prompt);
                  setCopied("done");
                } catch {
                  setCopied("failed");
                }
              }}
            >
              {copied === "done" && <Check size={15} />}{" "}
              {copied === "done"
                ? text("Copied", "已复制")
                : text("Copy prompt", "复制提示词")}
            </button>
            {copied === "failed" && (
              <span role="status">
                {text("Copy failed. Try again.", "复制失败，请重试。")}
              </span>
            )}
          </div>
        </div>
      </div>
      <section id="prerequisites">
        {heading(0)}
        <ul>
          <li>
            <strong>Node.js 20+</strong> {text("installed", "已安装")}
          </li>
          <li>
            {text(
              "An WheelRouter API key. Create one in",
              "WheelRouter API 密钥，可在此创建：",
            )}{" "}
            <a href={`/dashboard?locale=${locale}#api-keys`}>
              {text("API keys", "API 密钥")}
            </a>
            .
          </li>
        </ul>
      </section>
      <section id="create-project">
        {heading(1)}
        <p>
          {text(
            "Create a project and install the official OpenAI client. Keep the key in your server environment.",
            "创建项目并安装官方 OpenAI 客户端。将密钥保存在服务端环境中。",
          )}
        </p>
        <DocsCodeBlock
          examples={{ Shell: setup }}
          label={doc.toc[1].label}
          locale={locale}
        />
      </section>
      <section id="first-message">
        {heading(2)}
        <p>
          {text(
            "Create chat.ts with the following code, then run npx tsx chat.ts. Set the base URL to your running gateway, including /v1.",
            "创建 chat.ts 并写入以下代码，然后运行 npx tsx chat.ts。将 base URL 设置为运行中的网关地址，并包含 /v1。",
          )}
        </p>
        <DocsCodeBlock
          examples={{ TypeScript: first }}
          label={doc.toc[2].label}
          locale={locale}
        />
      </section>
      <section id="stream-response">
        {heading(3)}
        <p>
          {text(
            "Replace the request with a stream and print each content delta as it arrives.",
            "将请求替换为流式请求，并实时打印每个内容增量。",
          )}
        </p>
        <DocsCodeBlock
          examples={{ TypeScript: stream }}
          label={doc.toc[3].label}
          locale={locale}
        />
      </section>
      <section id="multi-turn">
        {heading(4)}
        <p>
          {text(
            "Reuse the client above. Keep the full message history and send it with each turn. Enter exit to finish.",
            "复用上方客户端。保留完整消息历史，每轮请求都发送历史消息。输入 exit 退出。",
          )}
        </p>
        <DocsCodeBlock
          examples={{ TypeScript: conversation }}
          label={doc.toc[4].label}
          locale={locale}
        />
      </section>
      <section id="swap-models">
        {heading(5)}
        <p>
          {text(
            "Browse the model catalog or GET /v1/models and replace the model string with an available ID. Availability and pricing depend on your configured providers.",
            "浏览模型目录或请求 GET /v1/models，将 model 字符串替换为可用 ID。可用性和价格取决于配置的提供商。",
          )}
        </p>
        <a href={`/models?locale=${locale}`}>
          {text("Explore models", "浏览模型")} →
        </a>
      </section>
      <section id="check-work">
        {heading(6)}
        <ul>
          <li>
            {text(
              "Your first message returns an assistant reply.",
              "第一条消息返回助手回复。",
            )}
          </li>
          <li>
            {text(
              "Streaming prints text progressively.",
              "流式响应逐步输出文本。",
            )}
          </li>
          <li>
            {text(
              "A follow-up question can refer to earlier messages.",
              "追问能够引用前文。",
            )}
          </li>
        </ul>
        <p>
          {text(
            "If the request fails, check the base URL, key permissions, model availability, and account balance. Requests may incur provider charges.",
            "如请求失败，请检查 base URL、密钥权限、模型可用性和账户余额。请求可能产生提供商费用。",
          )}
        </p>
      </section>
      <section id="next-steps">
        {heading(7)}
        <p>
          {text(
            "Add tools to your application loop, or explore request parameters in the API reference.",
            "为应用循环添加工具，或在 API 参考中了解请求参数。",
          )}
        </p>
        <a href={`/docs/agent-sdk/overview?locale=${locale}`}>
          {text("Build an agent", "构建智能体")} <ArrowRight size={15} />
        </a>
      </section>
    </DocsQuickstart>
  );
}
