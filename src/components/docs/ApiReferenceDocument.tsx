import type { ReactNode } from 'react'
import { useI18n } from '#/lib/i18n'
import { DocsQuickstart, DocsCodeBlock, type DocsDocument } from './DocsQuickstart'
import './api-sdk-documents.css'

const requestSchema = `type ChatRequest = {
  model: string;
  messages: Array<{
    role: "system" | "user" | "assistant" | "tool";
    content: string;
    tool_call_id?: string;
  }>;
  stream?: boolean;
  max_completion_tokens?: number;
  temperature?: number;
  tools?: Array<{
    type: "function";
    function: { name: string; description?: string; parameters: object };
  }>;
  response_format?: { type: "json_object" | "json_schema" };
};`
const requestExample = `curl --fail-with-body "\${AI_GATEWAY_BASE_URL:-http://localhost:3000/v1}/chat/completions" \
  -H "Authorization: Bearer $AI_GATEWAY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "openai/gpt-4.1-mini",
    "messages": [{ "role": "user", "content": "Say hello." }]
  }'`
const responseExample = `{
  "id": "generation-id",
  "object": "chat.completion",
  "model": "openai/gpt-4.1-mini",
  "choices": [{
    "index": 0,
    "message": { "role": "assistant", "content": "Hello." },
    "finish_reason": "stop"
  }],
  "usage": {
    "prompt_tokens": 10,
    "completion_tokens": 4,
    "total_tokens": 14
  }
}`

export function ApiReferenceDocument({ children }: { children?: ReactNode }) {
  const { locale } = useI18n()
  const zh = locale === 'zh-CN'
  const headings = zh ? ['OpenAPI 规范', '请求', '认证与请求头', '流式响应', '结构化输出', '响应', '费用与请求记录', '错误与调试'] : ['OpenAPI specification', 'Requests', 'Authentication and headers', 'Streaming', 'Structured outputs', 'Responses', 'Querying cost and stats', 'Errors and debugging']
  const ids = ['openapi-specification', 'requests', 'authentication', 'streaming', 'structured-outputs', 'responses', 'querying-cost-and-stats', 'errors']
  const document: DocsDocument = {
    section: 'api', eyebrow: zh ? 'API 指南' : 'API Guides', title: 'API Reference',
    subtitle: zh ? 'WheelRouter API 概览' : 'An overview of the WheelRouter API',
    groups: [
      { label: zh ? 'API 指南' : 'API Guides', items: [{ label: zh ? '概览' : 'Overview', href: '#overview', active: true }, ...[3, 2, 7].map(index => ({ label: headings[index], href: `#${ids[index]}` })), { label: zh ? '参数' : 'Parameters', href: '#requests' }] },
      { label: zh ? 'API 契约' : 'API Reference', items: [{ label: 'Chat', href: '#requests' }, { label: 'Responses', href: '#responses' }, { label: zh ? '端点目录' : 'Endpoint catalogue', href: '/api-reference#endpoint-catalogue' }, { label: 'OpenAPI JSON', href: '/openapi.json' }, { label: 'OpenAPI YAML', href: '/openapi.yaml' }] },
    ],
    toc: ids.map((id, i) => ({ id, label: headings[i] })),
    markdown: `# WheelRouter API Reference\n\n${headings.map((heading, i) => `## ${heading}\n${i === 0 ? '/openapi.yaml\n/openapi.json' : i === 1 ? requestExample : i === 5 ? responseExample : ''}`).join('\n\n')}`,
  }
  return <DocsQuickstart document={document}>
    <p>{zh ? 'WheelRouter 的请求与响应遵循 OpenAI 兼容格式，并将不同模型和 Provider 接入统一入口。请使用目标部署的地址、有效密钥和当前有权调用的精确模型 ID。' : 'WheelRouter uses OpenAI-compatible request and response formats, with a unified entry point across models and providers. Use your deployment URL, an active key, and the exact model ID available to that key.'}</p>
    <section id={ids[0]}><h2>{headings[0]}</h2><p>{zh ? '使用 OpenAPI 规范查看本站发布的端点、认证和数据结构。规范提供 YAML 和 JSON 两种格式：' : 'The published endpoint contracts, authentication requirements, and schemas are available in the OpenAPI specification, in YAML and JSON formats:'}</p><ul><li>YAML: <a href="/openapi.yaml">/openapi.yaml</a></li><li>JSON: <a href="/openapi.json">/openapi.json</a></li></ul><p>{zh ? '可以导入 Swagger UI、Postman 或 OpenAPI 兼容的客户端生成器，查看请求参数并生成调用代码。' : 'Import the specification into Swagger UI, Postman, or an OpenAPI-compatible client generator to explore requests and generate client code.'}</p></section>
    <section id={ids[1]}><h2>{headings[1]}</h2><h3>{zh ? 'Chat Completions 请求格式' : 'Completions request format'}</h3><p>{zh ? '发送 POST /v1/chat/completions。以下是常用字段的简化视图，完整参数及嵌套 JSON Schema 以 OpenAPI 为准。' : 'Send a POST request to /v1/chat/completions. This simplified view covers common fields; consult OpenAPI for the complete parameter and nested JSON Schema definitions.'}</p><DocsCodeBlock examples={{ 'Request Schema': requestSchema, curl: requestExample }} label={headings[1]} locale={locale} /></section>
    <section id={ids[2]}><h2>{headings[2]}</h2><p>{zh ? '使用普通推理 API key，通过 Authorization 请求头发送。管理 key 不能用于推理；请勿把密钥嵌入公开网页。' : 'Use an ordinary inference API key in the Authorization header. Management keys cannot run inference. Keep keys out of public browser bundles.'}</p><DocsCodeBlock examples={{ Headers: 'Authorization: Bearer $AI_GATEWAY_API_KEY\nContent-Type: application/json\nHTTP-Referer: https://your-app.example\nX-OpenRouter-Title: Your App' }} label={headings[2]} locale={locale} /></section>
    <section id={ids[3]}><h2>{headings[3]}</h2><p>{zh ? '设置 stream: true 使用 Server-Sent Events。逐块读取 choices[].delta，并保留末尾 usage 和终止信号；取消、缺失终态或未知费用不能当作已完整成功的零费用请求。' : 'Set stream: true to receive Server-Sent Events. Read choices[].delta incrementally and retain terminal usage and completion signals. Cancellation, missing terminal data, or unknown costs are not a completed zero-cost request.'}</p></section>
    <section id={ids[4]}><h2>{headings[4]}</h2><p>{zh ? '支持情况取决于模型能力与 Provider。选择支持 response_format 的模型，并在发送前检查具体 JSON / JSON Schema 契约。工具调用返回工具请求，由你的应用执行允许的函数。' : 'Support depends on the model and provider. Choose a model that supports response_format and check the JSON or JSON Schema contract. Function tool calls return requests for your application to execute approved functions.'}</p></section>
    <section id={ids[5]}><h2>{headings[5]}</h2><p>{zh ? '非流式响应包含 choices[].message，流式响应使用 choices[].delta。以下是一次 Chat 响应的示例结构。' : 'Non-streaming responses contain choices[].message; streamed responses use choices[].delta. Here is an example Chat response.'}</p><DocsCodeBlock examples={{ JSON: responseExample }} label={headings[5]} locale={locale} /></section>
    <section id={ids[6]}><h2>{headings[6]}</h2><p>{zh ? '保存 x-generation-id 响应头，用相同的授权范围查询 generation 和 Activity。平台 credits 扣款与 BYOK 上游自付不同；缺失 Token 或费用应保持未知，而不是补成零。' : 'Save the x-generation-id response header and query generation or Activity within the same authorized scope. Platform credits and upstream BYOK charges are distinct. Missing tokens or costs remain unknown rather than being filled with zero.'}</p><DocsCodeBlock examples={{ curl: 'curl --fail-with-body "${AI_GATEWAY_APP_URL:-http://localhost:3000}/api/v1/generation?id=$GENERATION_ID" \\\n  -H "Authorization: Bearer $AI_GATEWAY_API_KEY"' }} label={headings[6]} locale={locale} /></section>
    <section id={ids[7]}><h2>{headings[7]}</h2><p>{zh ? '检查 HTTP 状态和 error.code。401 表示认证失败，402 需要检查可消费余额，429 需要检查速率或预算限制。故障排查保留 generation ID，不复制 bearer key。' : 'Check the HTTP status and error.code. A 401 indicates authentication failure; for 402, inspect spendable credits; for 429, inspect rate or budget limits. Keep the generation ID for investigation without copying your bearer key.'}</p></section>
    {children}
  </DocsQuickstart>
}
