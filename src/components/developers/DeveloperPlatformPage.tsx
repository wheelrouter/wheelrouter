import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Code2,
  Route,
  KeyRound,
  Activity,
  BookOpen,
  Terminal,
  Layers,
} from "lucide-react";
import { useI18n } from "#/lib/i18n";

type Language = "typescript" | "python";
type ExampleMode = "request" | "stream" | "tools";

export function developerExample(
  language: Language,
  mode: ExampleMode,
  baseUrl: string,
) {
  const stream = mode === "stream";
  const tools = mode === "tools";
  if (language === "python")
    return `import os\nfrom openai import OpenAI\n\nclient = OpenAI(\n    api_key=os.environ["WHEELROUTER_API_KEY"],\n    base_url="${baseUrl}",\n)\n\nresponse = client.chat.completions.create(\n    model="openai/gpt-5.6-sol",\n    messages=[{"role": "user", "content": "${tools ? "What is the weather in Shanghai?" : "Hello!"}"}],${stream ? "\n    stream=True," : ""}${tools ? '\n    tools=[{\n        "type": "function",\n        "function": {\n            "name": "get_weather",\n            "description": "Get weather for a city",\n            "parameters": {\n                "type": "object",\n                "properties": {"city": {"type": "string"}},\n                "required": ["city"],\n            },\n        },\n    }],' : ""}\n)\n\n${stream ? 'for chunk in response:\n    if chunk.choices:\n        print(chunk.choices[0].delta.content or "", end="")' : tools ? "print(response.choices[0].message.tool_calls)\n# Execute approved tools in your application and return tool results." : "print(response.choices[0].message.content)"}`;
  return `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  apiKey: process.env.WHEELROUTER_API_KEY,\n  baseURL: "${baseUrl}",\n});\n\nconst response = await client.chat.completions.create({\n  model: "openai/gpt-5.6-sol",\n  messages: [{ role: "user", content: "${tools ? "What is the weather in Shanghai?" : "Hello!"}" }],${stream ? "\n  stream: true," : ""}${tools ? '\n  tools: [{\n    type: "function",\n    function: {\n      name: "get_weather",\n      description: "Get weather for a city",\n      parameters: {\n        type: "object",\n        properties: { city: { type: "string" } },\n        required: ["city"],\n      },\n    },\n  }],' : ""}\n});\n\n${stream ? 'for await (const chunk of response) {\n  process.stdout.write(chunk.choices[0]?.delta.content ?? "");\n}' : tools ? "console.log(response.choices[0].message.tool_calls);\n// Execute approved tools in your application and return tool results." : "console.log(response.choices[0].message.content);"}`;
}

function CopyButton({ value }: { value: string }) {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    setStatus("idle");
  }, [value]);
  return (
    <button
      type="button"
      className="developer-copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setStatus("copied");
        } catch {
          setStatus("failed");
        }
      }}
      aria-label={zh ? "复制代码" : "Copy code"}
    >
      {status === "copied" ? <Check size={16} /> : <Copy size={16} />}
      <span role="status">
        {status === "copied"
          ? zh
            ? "已复制"
            : "Copied"
          : status === "failed"
            ? zh
              ? "请选择代码复制"
              : "Select code to copy"
            : zh
              ? "复制"
              : "Copy"}
      </span>
    </button>
  );
}

export function DeveloperPlatformPage() {
  const { locale } = useI18n();
  const zh = locale.startsWith("zh");
  const [language, setLanguage] = useState<Language>("typescript");
  const [installLanguage, setInstallLanguage] =
    useState<Language>("typescript");
  const [mode, setMode] = useState<ExampleMode>("request");
  const [baseUrl, setBaseUrl] = useState("http://localhost:3000/v1");
  useEffect(() => {
    setBaseUrl(`${window.location.origin}/v1`);
  }, []);
  const localHref = (path: string) => {
    const [pathname, hash] = path.split("#");
    return `${pathname}?locale=${locale}${hash ? "#" + hash : ""}`;
  };
  const ctas = (
    <div className="developer-ctas">
      <a className="developer-primary" href={localHref("/dashboard#api-keys")}>
        {zh ? "获取 API 密钥" : "Get an API key"}
      </a>
      <a className="developer-secondary" href={localHref("/docs")}>
        {zh ? "阅读文档" : "Read the docs"}
      </a>
    </div>
  );
  const snippet = developerExample(language, mode, baseUrl);
  const install =
    installLanguage === "typescript"
      ? "npm install openai"
      : "pip install openai";
  const products = [
    {
      title: "API",
      icon: Route,
      path: "/api-reference",
      text: zh
        ? "通过 OpenAI 兼容的端点连接已配置模型，统一请求格式与提供商路由。"
        : "One OpenAI-compatible endpoint for configured models, consistent requests, and provider routing.",
      command: baseUrl,
    },
    {
      title: zh ? "客户端 SDK" : "Client SDKs",
      icon: Code2,
      path: "/sdk",
      text: zh
        ? "使用熟悉的 OpenAI TypeScript 和 Python 客户端，支持流式输出与工具调用。"
        : "Use familiar OpenAI TypeScript and Python clients for streaming responses and tool calls.",
      command: install,
      install: true,
    },
    {
      title: zh ? "模型路由" : "Model routing",
      icon: Layers,
      path: "/docs#routing",
      text: zh
        ? "通过提供商顺序、回退和数据策略控制请求路径。"
        : "Control request paths with provider ordering, fallbacks, and data-policy filters.",
    },
    {
      title: "Playground",
      icon: Terminal,
      path: "/playground",
      text: zh
        ? "在浏览器中调整参数、比较回复，并生成可分享的配置链接。"
        : "Tune parameters, compare responses, and share model configurations from your browser.",
    },
    {
      title: zh ? "API 密钥与工作空间" : "Keys & workspaces",
      icon: KeyRound,
      path: "/dashboard#api-keys",
      text: zh
        ? "管理工作空间密钥、模型访问与使用限制。"
        : "Manage workspace API keys, model access, and usage limits.",
    },
    {
      title: zh ? "用量与账单" : "Usage & billing",
      icon: Activity,
      path: "/dashboard",
      text: zh
        ? "查看请求用量与费用，追踪网关请求的实际结果。"
        : "Inspect request usage and costs, and track actual gateway outcomes.",
    },
    {
      title: zh ? "示例与集成" : "Examples & recipes",
      icon: BookOpen,
      path: "/examples",
      text: zh
        ? "从实际集成示例开始，了解流式输出、工具调用和错误处理。"
        : "Start with integration examples for streaming, tool calling, and error handling.",
    },
  ];
  return (
    <main className="developer-page">
      <section className="developer-hero">
        <div className="developer-hero-content">
          <p className="developer-eyebrow">
            {zh ? "开发者平台" : "DEVELOPER PLATFORM"}
          </p>
          <h1>
            {zh ? (
              <>
                连接多种模型。
                <br />
                只需一个平台。
              </>
            ) : (
              <>
                Build with every model.
                <br />
                From one platform.
              </>
            )}
          </h1>
          <p className="developer-lead">
            {zh
              ? "一个 OpenAI 兼容 API，熟悉的客户端 SDK、灵活的模型路由和浏览器开发工具。通过 WheelRouter 连接你的模型与应用。"
              : "One OpenAI-compatible API, familiar client SDKs, flexible model routing, and browser developer tools. Connect your models and applications through WheelRouter."}
          </p>
          {ctas}
        </div>
        <div className="developer-horizon" aria-hidden="true">
          <svg viewBox="0 0 1280 180" preserveAspectRatio="none">
            {[-1920, -1280, -640, 0, 320, 640, 960, 1280, 1920, 2560, 3200].map(
              (x) => (
                <line key={x} x1="640" y1="-30" x2={x} y2="180" />
              ),
            )}
            {[8, 18, 32, 54, 86, 130, 178].map((y) => (
              <line key={y} x1="0" y1={y} x2="1280" y2={y} />
            ))}
          </svg>
        </div>
      </section>
      <section className="developer-section">
        <header>
          <h2>
            {zh ? "从开发到上线，一站齐备" : "Everything you need to ship"}
          </h2>
          <p>
            {zh
              ? "从单个请求开始，逐步构建你的 AI 应用。"
              : "Start with a single request and grow into your next AI application."}
          </p>
        </header>
        <div className="developer-products">
          {products.map((product) => (
            <article key={product.title}>
              <product.icon size={25} />
              <h3>
                <a href={localHref(product.path)}>
                  {product.title}
                  <ArrowRight size={16} />
                </a>
              </h3>
              <p>{product.text}</p>
              {product.install && (
                <div
                  className="developer-small-tabs"
                  role="group"
                  aria-label={zh ? "安装语言" : "Install language"}
                >
                  {(["typescript", "python"] as const).map((lang) => (
                    <button
                      key={lang}
                      aria-pressed={lang === installLanguage}
                      onClick={() => setInstallLanguage(lang)}
                    >
                      {lang === "typescript" ? "TypeScript" : "Python"}
                    </button>
                  ))}
                </div>
              )}
              {product.command && (
                <div className="developer-command">
                  <code>{product.command}</code>
                  <CopyButton value={product.command} />
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
      <section className="developer-section">
        <header>
          <h2>{zh ? "几行代码，开始构建" : "A few lines to production"}</h2>
          <p>
            {zh
              ? "更换模型标识即可切换模型。请确认账户已配置访问权限与计费方式。"
              : "Swap the model string to change models. Confirm account access and billing configuration before sending requests."}
          </p>
        </header>
        <div
          className="developer-example-modes"
          role="group"
          aria-label={zh ? "示例类型" : "Example type"}
        >
          {(
            [
              ["request", zh ? "调用模型" : "Call a model"],
              ["stream", zh ? "流式输出" : "Stream tokens"],
              ["tools", zh ? "调用工具" : "Call a tool"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="developer-code">
          <div className="developer-code-toolbar">
            <div role="tablist" aria-label={zh ? "代码语言" : "Code language"}>
              {(["typescript", "python"] as const).map((lang) => (
                <button
                  role="tab"
                  id={`example-tab-${lang}`}
                  aria-selected={lang === language}
                  aria-controls="developer-code-panel"
                  key={lang}
                  onClick={() => setLanguage(lang)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      const next = lang === "python" ? "typescript" : "python";
                      setLanguage(next);
                      document.getElementById(`example-tab-${next}`)?.focus();
                    }
                  }}
                  tabIndex={lang === language ? 0 : -1}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
            <CopyButton value={snippet} />
          </div>
          <pre
            id="developer-code-panel"
            role="tabpanel"
            aria-labelledby={`example-tab-${language}`}
            tabIndex={0}
          >
            <code>{snippet}</code>
          </pre>
        </div>
      </section>
      <section className="developer-section">
        <header>
          <h2>{zh ? "三步开始使用" : "Live in three steps"}</h2>
          <p>
            {zh
              ? "从创建密钥到发出你的第一个请求。"
              : "From creating a key to sending your first request."}
          </p>
        </header>
        <ol className="developer-steps">
          {[
            [
              zh ? "获取 API 密钥" : "Get an API key",
              zh
                ? "登录工作空间并创建密钥，配置账户的模型访问与费用覆盖。"
                : "Sign in to your workspace, create a key, and configure model access and payment coverage.",
            ],
            [
              zh ? "连接 WheelRouter" : "Point your client at WheelRouter",
              zh
                ? "设置网关的 /v1 地址和密钥，复用已有的 OpenAI 兼容客户端。"
                : "Set the gateway /v1 base URL and your key. Reuse your existing OpenAI-compatible client.",
            ],
            [
              zh ? "选择可用模型" : "Pick an available model",
              zh
                ? "使用 author/model 标识，并在 Playground 中验证账户可调用的模型。"
                : "Use an author/model identifier and verify account availability in Playground.",
            ],
          ].map(([title, text], index) => (
            <li key={title}>
              <span>{index + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="developer-final">
        <h2>{zh ? "现在开始构建" : "Start building today"}</h2>
        <p>
          {zh
            ? "从文档和一个 API 密钥开始。"
            : "Start with the docs and one API key."}
        </p>
        {ctas}
      </section>
    </main>
  );
}
