import { useState } from "react";
import { AlertTriangle, Check, Copy, KeyRound, Terminal } from "lucide-react";

import { Button } from "#/components/ui/button";
import {
  resolveModelRuntimeCapability,
  type ModelRuntimeCapability,
} from "#/lib/model-runtime-capabilities";

export const MODEL_QUICK_START_ENDPOINT = "/api/v1/chat/completions";
export const MODEL_EMBEDDINGS_QUICK_START_ENDPOINT = "/api/v1/embeddings";

type ModelQuickStartLocale = "en" | "zh-CN";

type ModelQuickStartProps = {
  inputModalities: readonly string[] | null;
  isCallable: boolean;
  locale: ModelQuickStartLocale;
  modelId: string;
  outputModalities: readonly string[] | null;
};

type QuickStartSnippet = {
  code: string;
  id: "curl" | "javascript";
  label: string;
};

type CopyState =
  | { id: QuickStartSnippet["id"]; status: "error" | "success" }
  | { id: null; status: "idle" };

const copy = {
  en: {
    apiKeyNote:
      "Set AI_GATEWAY_API_KEY in your environment. Never paste a secret into source code.",
    callable:
      "This model is currently eligible for gateway requests. The examples call this deployment directly.",
    copy: "Copy",
    copyFailed: "Copy failed. Select the code and copy it manually.",
    copied: "Copied",
    curl: "curl",
    embeddingsDescription:
      "OpenAI-compatible examples for the WheelRouter embeddings endpoint.",
    javascript: "JavaScript",
    notCallable:
      "This catalog model is not currently eligible for requests from this gateway.",
    planned: "Runtime support is planned",
    plannedImage:
      "Image generation is not executable yet because this deployment has no certified production adapter.",
    plannedRerank:
      "Reranking is not executable yet because this deployment has no certified production adapter.",
    plannedSpeech:
      "Speech generation is not executable yet because this deployment has no certified production adapter.",
    plannedTranscription:
      "Transcription is not executable yet because this deployment has no certified production adapter.",
    plannedVideo:
      "Video generation is not executable yet because this deployment has no certified production adapter or job store.",
    recoveryByok: "Configure BYOK",
    recoveryKeys: "Review API keys",
    recoveryModels: "Choose a callable model",
    recoveryTitle: "Model eligibility required",
    textDescription:
      "OpenAI-compatible examples for the WheelRouter chat completions endpoint.",
    title: "Quick Start",
    unavailable: "Runtime support unavailable",
    unavailableAudio:
      "Audio output is not executable because this deployment has no certified production audio adapter.",
    unavailableMetadata:
      "Runtime modality metadata is missing, so no executable request can be generated.",
    unavailableUnknown:
      "No executable runtime endpoint matches this model's published modalities.",
  },
  "zh-CN": {
    apiKeyNote: "请在环境变量中设置 AI_GATEWAY_API_KEY，不要把密钥写入源代码。",
    callable: "此模型当前已满足网关调用条件，下列示例会直接请求本站部署。",
    copy: "复制",
    copyFailed: "复制失败，请选中代码后手动复制。",
    copied: "已复制",
    curl: "curl",
    embeddingsDescription:
      "使用 WheelRouter Embeddings 接口的 OpenAI 兼容示例。",
    javascript: "JavaScript",
    notCallable: "此目录模型当前不满足本站调用条件。",
    planned: "运行时支持尚在计划中",
    plannedImage: "图片生成目前不可执行，本站部署尚无已认证的生产适配器。",
    plannedRerank: "重排序目前不可执行，本站部署尚无已认证的生产适配器。",
    plannedSpeech: "语音生成目前不可执行，本站部署尚无已认证的生产适配器。",
    plannedTranscription:
      "语音转写目前不可执行，本站部署尚无已认证的生产适配器。",
    plannedVideo:
      "视频生成目前不可执行，本站部署尚无已认证的生产适配器或任务存储。",
    recoveryByok: "配置 BYOK",
    recoveryKeys: "检查 API Key",
    recoveryModels: "选择可调用模型",
    recoveryTitle: "需要先满足模型调用条件",
    textDescription:
      "使用 WheelRouter Chat Completions 接口的 OpenAI 兼容示例。",
    title: "快速开始",
    unavailable: "运行时支持不可用",
    unavailableAudio:
      "音频输出目前不可执行，本站部署尚无已认证的生产音频适配器。",
    unavailableMetadata: "缺少运行时模态元数据，因此无法生成可执行请求。",
    unavailableUnknown: "本站没有与该模型已发布模态匹配的可执行端点。",
  },
} satisfies Record<ModelQuickStartLocale, Record<string, string>>;

function shellSingleQuote(value: string) {
  return `'${value.replaceAll("'", `'\"'\"'`)}'`;
}

export function buildModelQuickStartSnippets(
  modelId: string,
  kind: "chat-completions" | "embeddings",
): QuickStartSnippet[] {
  const endpoint =
    kind === "embeddings"
      ? MODEL_EMBEDDINGS_QUICK_START_ENDPOINT
      : MODEL_QUICK_START_ENDPOINT;
  const requestBody =
    kind === "embeddings"
      ? { input: "Hello from WheelRouter", model: modelId }
      : {
          messages: [{ content: "Hello from WheelRouter", role: "user" }],
          model: modelId,
        };
  const curl = [
    `curl "\${AI_GATEWAY_BASE_URL:-http://localhost:3000}${endpoint}" \\`,
    '  -H "Authorization: Bearer ${AI_GATEWAY_API_KEY}" \\',
    '  -H "Content-Type: application/json" \\',
    `  -d ${shellSingleQuote(JSON.stringify(requestBody))}`,
  ].join("\n");
  const javascript =
    kind === "embeddings"
      ? [
          "import OpenAI from 'openai'",
          "",
          "const client = new OpenAI({",
          "  apiKey: process.env.AI_GATEWAY_API_KEY,",
          "  baseURL: `${process.env.AI_GATEWAY_BASE_URL ?? 'http://localhost:3000'}/api/v1`,",
          "})",
          "",
          "const response = await client.embeddings.create({",
          `  model: ${JSON.stringify(modelId)},`,
          "  input: 'Hello from WheelRouter',",
          "})",
          "",
          "console.log(response.data[0]?.embedding)",
        ].join("\n")
      : [
          "import OpenAI from 'openai'",
          "",
          "const client = new OpenAI({",
          "  apiKey: process.env.AI_GATEWAY_API_KEY,",
          "  baseURL: `${process.env.AI_GATEWAY_BASE_URL ?? 'http://localhost:3000'}/api/v1`,",
          "})",
          "",
          "const completion = await client.chat.completions.create({",
          `  model: ${JSON.stringify(modelId)},`,
          "  messages: [{ role: 'user', content: 'Hello from WheelRouter' }],",
          "})",
          "",
          "console.log(completion.choices[0]?.message?.content)",
        ].join("\n");

  return [
    { code: curl, id: "curl", label: "curl" },
    { code: javascript, id: "javascript", label: "JavaScript" },
  ];
}

function getUnavailableReason(
  capability: Exclude<ModelRuntimeCapability, { status: "executable" }>,
  locale: ModelQuickStartLocale,
) {
  const c = copy[locale];

  if (capability.status === "planned") {
    const reasonByKind = {
      "image-generation": c.plannedImage,
      rerank: c.plannedRerank,
      speech: c.plannedSpeech,
      transcription: c.plannedTranscription,
      "video-generation": c.plannedVideo,
    };
    return reasonByKind[capability.kind];
  }

  if (capability.reason.includes("Audio output")) {
    return c.unavailableAudio;
  }
  if (capability.reason.includes("metadata is missing")) {
    return c.unavailableMetadata;
  }
  if (capability.reason.includes("not configured")) {
    return c.notCallable;
  }
  return c.unavailableUnknown;
}

export function ModelQuickStart({
  inputModalities,
  isCallable,
  locale,
  modelId,
  outputModalities,
}: ModelQuickStartProps) {
  const c = copy[locale];
  const capability = resolveModelRuntimeCapability({
    callable: isCallable,
    inputModalities,
    outputModalities,
  });
  const executable = capability.status === "executable";
  const snippets = executable
    ? buildModelQuickStartSnippets(modelId, capability.kind)
    : [];
  const [copyState, setCopyState] = useState<CopyState>({
    id: null,
    status: "idle",
  });

  async function copySnippet(snippet: QuickStartSnippet) {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopyState({ id: snippet.id, status: "success" });
    } catch {
      setCopyState({ id: snippet.id, status: "error" });
    }
  }

  const copyStatus =
    copyState.status === "success"
      ? `${snippets.find((snippet) => snippet.id === copyState.id)?.label ?? ""} ${c.copied}`
      : copyState.status === "error"
        ? c.copyFailed
        : "";

  return (
    <section
      aria-labelledby="model-quick-start-title"
      className="model-detail-sdk"
      data-model-quick-start="true"
      id="quick-start"
    >
      <header className="model-detail-sdk-header">
        <div>
          <h2 id="model-quick-start-title">
            <Terminal aria-hidden="true" size={18} /> {c.title}
          </h2>
          {executable ? (
            <p>
              {capability.kind === "embeddings"
                ? c.embeddingsDescription
                : c.textDescription}
            </p>
          ) : null}
        </div>
      </header>

      <div
        className="model-endpoint-preflight"
        data-model-callable={executable ? "true" : "false"}
        data-runtime-status={capability.status}
        role={executable ? "status" : "alert"}
      >
        {executable ? (
          <Check aria-hidden="true" size={16} />
        ) : (
          <AlertTriangle aria-hidden="true" size={16} />
        )}
        <div>
          <strong>
            {executable
              ? c.callable
              : capability.status === "planned"
                ? c.planned
                : c.unavailable}
          </strong>
          {!executable ? (
            <p>{getUnavailableReason(capability, locale)}</p>
          ) : null}
        </div>
        {!executable ? (
          <nav aria-label={c.recoveryTitle}>
            <a href="/models">{c.recoveryModels}</a>
            <a href="/dashboard#byok">{c.recoveryByok}</a>
            <a href="/dashboard#api-keys">{c.recoveryKeys}</a>
          </nav>
        ) : null}
      </div>

      {executable ? (
        <>
          <p>
            <KeyRound aria-hidden="true" size={15} /> {c.apiKeyNote}
          </p>

          <div className="model-sdk-grid">
            {snippets.map((snippet) => {
              const copied =
                copyState.id === snippet.id && copyState.status === "success";
              return (
                <div key={snippet.id}>
                  <span>{snippet.id === "curl" ? c.curl : c.javascript}</span>
                  <div className="onboarding-code-block-wrap">
                    <pre className="onboarding-code-block">
                      <code>{snippet.code}</code>
                    </pre>
                    <Button
                      aria-label={`${copied ? c.copied : c.copy} ${snippet.label}`}
                      onClick={() => void copySnippet(snippet)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {copied ? (
                        <Check aria-hidden="true" />
                      ) : (
                        <Copy aria-hidden="true" />
                      )}
                      {copied ? c.copied : c.copy}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <p
            aria-live="polite"
            data-model-quick-start-copy-status="true"
            role="status"
          >
            {copyStatus}
          </p>
        </>
      ) : null}
    </section>
  );
}
