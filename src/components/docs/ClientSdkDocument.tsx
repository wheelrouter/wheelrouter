import { useI18n } from '#/lib/i18n'
import { buildDeveloperQuickstart } from '#/lib/developer-quickstart'
import { useEffect, useState } from 'react'
import { DocsQuickstart, DocsCodeBlock, type DocsDocument } from './DocsQuickstart'
import './api-sdk-documents.css'

const quickstart = buildDeveloperQuickstart()
const examples = {
  TypeScript: quickstart.snippets.typescript,
  Python: quickstart.snippets.python,
}
const install = { npm: 'npm install openai', pnpm: 'pnpm add openai', yarn: 'yarn add openai', bun: 'bun add openai', pip: 'pip install openai' }
const agentExample = `const run = await client.chat.completions.create({
  model: "openai/gpt-4.1-mini",
  messages,
  tools,
  tool_choice: "auto",
});

const toolCalls = run.choices[0]?.message?.tool_calls ?? [];
// Validate and execute approved toolCalls in your application.
// Append role:"tool" results, then send the next turn.
// Enforce your own step, time, and spending limits.`

export function ClientSdkDocument() {
  const { locale } = useI18n()
  const zh = locale === 'zh-CN'
  const [quickTab, setQuickTab] = useState({ name: 'TypeScript', version: 0 })
  useEffect(() => {
    function selectLanguage(hash: string) {
      const name = hash === '#python-example' ? 'Python' : hash === '#typescript-example' ? 'TypeScript' : null
      if (name) setQuickTab(previous => ({ name, version: previous.version + 1 }))
    }
    function onHash() { selectLanguage(window.location.hash) }
    function onLink(event: MouseEvent) {
      if (event.target instanceof Element) selectLanguage(event.target.closest('a')?.getAttribute('href') ?? '')
    }
    onHash()
    window.addEventListener('hashchange', onHash)
    window.document.addEventListener('click', onLink)
    return () => { window.removeEventListener('hashchange', onHash); window.document.removeEventListener('click', onLink) }
  }, [])
  const headings = zh ? ['安装', '何时使用客户端 SDK', '快速示例', '客户端与 Agent 运行时', '下一步'] : ['Installation', 'When to use the Client SDKs', 'Quick example', 'Client SDKs vs Agent runtime', 'Next steps']
  const ids = ['installation', 'when-to-use-the-client-sdks', 'quick-example', 'agent-runtime', 'next-steps']
  const document: DocsDocument = {
    section: 'client', eyebrow: 'Client SDKs', title: 'Client SDKs',
    subtitle: zh ? '使用轻量客户端调用 WheelRouter API' : 'Lightweight clients for the WheelRouter API',
    groups: [{ label: 'Client SDKs', items: [{ label: zh ? '概览' : 'Overview', href: '#overview', active: true }, { label: zh ? '安装' : 'Installation', href: '#installation' }, { label: 'TypeScript', href: '#typescript-example' }, { label: 'Python', href: '#python-example' }, { label: zh ? 'Agent 运行时' : 'Agent runtime', href: '/docs/agent-sdk/overview' }, { label: 'API Reference', href: '/docs/api_reference/overview' }] }],
    toc: ids.map((id, i) => ({ id, label: headings[i] })),
    markdown: `# Client SDKs\n\nUse the official OpenAI clients with your WheelRouter base URL.\n\n## Installation\n${Object.values(install).join('\n')}\n\n## Quick example\n${examples.TypeScript}\n\n${examples.Python}\n\n## Agent runtime\n${agentExample}`,
  }
  return <DocsQuickstart document={document}>
    <p>{zh ? '通过官方 OpenAI 客户端连接本站的兼容 API，只需配置部署地址和 API key。客户端处理请求和响应，你的应用仍负责会话、工具执行与业务逻辑。' : 'Connect the official OpenAI clients to this gateway’s compatible API by setting your deployment URL and API key. The clients handle requests and responses while your application owns conversation state, tool execution, and business logic.'}</p>
    <section id={ids[0]}><h2>{headings[0]}</h2><table className="dq-document-table"><thead><tr><th>{zh ? '语言' : 'Language'}</th><th>{zh ? '软件包' : 'Package'}</th></tr></thead><tbody><tr><td>TypeScript / JavaScript</td><td><a href="https://www.npmjs.com/package/openai"><code>openai</code></a></td></tr><tr><td>Python</td><td><a href="https://pypi.org/project/openai/"><code>openai</code></a></td></tr></tbody></table><DocsCodeBlock examples={install} label={headings[0]} locale={locale} /><p>{zh ? '使用官方 OpenAI 客户端，将 base URL 指向你的 WheelRouter 部署即可。' : 'Use the official OpenAI clients and point the base URL to your WheelRouter deployment.'}</p></section>
    <section id={ids[1]}><h2>{headings[1]}</h2><p>{zh ? '当你需要直接调用模型，并希望自己管理应用编排时，使用客户端 SDK：' : 'Use a client SDK when you need direct model calls and want to manage your application’s orchestration:'}</p><ul><li>{zh ? '发送单次 Chat 请求并读取响应。' : 'Send a Chat request and read its response.'}</li><li>{zh ? '流式读取模型输出。' : 'Read model output incrementally with streaming.'}</li><li>{zh ? '按已公布的模型能力使用工具调用和结构化输出。' : 'Use tool calls and structured outputs within the model’s published capabilities.'}</li><li>{zh ? '在应用中管理多轮会话、允许的工具和终止条件。' : 'Manage turns, approved tools, and stop conditions in your application.'}</li></ul></section>
    <section id={ids[2]}><span id="typescript-example" /><span id="python-example" /><h2>{headings[2]}</h2><DocsCodeBlock key={quickTab.version} examples={quickTab.name === 'Python' ? { Python: examples.Python, TypeScript: examples.TypeScript } : examples} label={headings[2]} locale={locale} /><p>{zh ? '示例默认连接本地开发服务；部署后请将基础地址替换为你的 /v1 地址，并选择当前密钥可调用的模型。密钥应保存在服务器环境变量中。' : 'The examples default to the local development server. For a deployment, replace the base URL with its /v1 URL and select a model available to your key. Keep the key in a server-side environment variable.'}</p></section>
    <section id="agent-runtime" data-sdk-agent-runtime="true"><h2>{headings[3]}</h2><table className="dq-document-table"><thead><tr><th /> <th>{zh ? '客户端 SDK' : 'Client SDK'}</th><th>{zh ? '应用 Agent 运行时' : 'Application agent runtime'}</th></tr></thead><tbody><tr><td>{zh ? '职责' : 'Focus'}</td><td>{zh ? '调用兼容 API' : 'Call the compatible API'}</td><td>{zh ? '组织多步任务与工具' : 'Orchestrate turns and tools'}</td></tr><tr><td>{zh ? '会话状态' : 'Conversation state'}</td><td>{zh ? '由应用提供消息' : 'Messages supplied by your app'}</td><td>{zh ? '由应用保存和更新' : 'Stored and updated by your app'}</td></tr><tr><td>{zh ? '工具执行' : 'Tool execution'}</td><td>{zh ? '返回 tool_calls' : 'Returns tool_calls'}</td><td>{zh ? '校验、执行并回传结果' : 'Validate, execute, return results'}</td></tr></tbody></table><div data-sdk-agent-runtime-example="true"><DocsCodeBlock examples={{ TypeScript: agentExample }} label={headings[3]} locale={locale} /></div><p>{zh ? '独立 Agent SDK 包仍在计划中。当前请使用应用侧循环，不把网关返回的工具请求当成工具已被执行。' : 'The standalone Agent SDK package is still planned. Use an application-side loop; a returned tool call does not mean the gateway executed it.'} <a href="/docs/agent-sdk/overview">{zh ? '查看 Agent 指南' : 'Read the Agent guide'}</a></p></section>
    <section id={ids[4]}><h2>{headings[4]}</h2><ul><li><a href="/models">{zh ? '查找可用模型' : 'Find a model'}</a></li><li><a href="/playground">{zh ? '在 Playground 验证请求' : 'Test a request in Playground'}</a></li><li><a href="/examples">{zh ? '查看示例' : 'Browse examples'}</a></li><li><a href="/api-reference">API Reference</a></li><li><a href="/datasets">{zh ? '数据与用量' : 'Datasets and usage'}</a></li><li><a href="/openapi.json">OpenAPI JSON</a> · <a href="/openapi.yaml">OpenAPI YAML</a></li></ul></section>
  </DocsQuickstart>
}
