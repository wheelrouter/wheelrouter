import type { SpawnAgentId, SpawnCloudId } from './spawn-data'

export const spawnCopy = {
  en: {
    any: 'any', agent: 'agent', onAny: 'on any', cloud: 'cloud',
    pickAgent: 'Pick an Agent', pickCloud: 'Pick a Cloud', searchAgents: 'Search agents...', searchClouds: 'Search clouds...', recommended: 'Recommended', more: 'More', noAgents: 'No agents match your search.', noClouds: 'No clouds match your search.', clear: 'Clear search', missingAgent: 'Missing an agent?', missingCloud: 'Missing a cloud provider?', request: 'Request it on GitHub', unsupported: 'Not supported', copy: 'Copy', copied: 'Copied', copyFailed: 'Could not copy. Select and copy the command.', copyCommand: 'Copy spawn command', changeAgent: 'Change agent', changeCloud: 'Change cloud', on: 'on', agentLabel: 'Agent', cloudLabel: 'Cloud',
    official: 'Uses the official OpenRouter Spawn CLI.', officialLink: 'View official setup', gatewayDocs: 'WheelRouter API docs', attribution: 'The CLI authenticates with OpenRouter and your cloud provider. Run it in your terminal to start setup.',
    underHood: 'Under the Hood', underIntro: 'Each agent + cloud combination uses an OpenRouter Spawn script.',
    stages: [ ['Provision', 'Creates a VM or sandbox on your chosen provider. Local Machine runs on your computer.'], ['Install', 'Sets up the selected agent and its dependencies.'], ['Authenticate', 'Connects to OpenRouter and your cloud provider through the CLI.'], ['Configure', 'Configures the agent, endpoints, and model routing.'], ['Connect', 'Opens the agent session in the selected environment.'] ],
    why: 'Why Spawn?', whyIntro: 'One starting point for agents on your infrastructure',
    benefits: [ ['Agent Agnostic', 'Explore different agents in one place. Choose the workflow that fits your project.'], ['Bring Your Own Cloud', 'Use your own provider account and infrastructure.'], ['Choose Your Environment', 'Pick a cloud server or local sandbox. Local Machine runs directly on your computer.'], ['OpenRouter Inference', 'The official CLI connects agents to OpenRouter. For this gateway’s API, use our integration docs.'] ],
    install: 'Install Spawn', repository: 'Made by agents, for agents', stars: 'GitHub stars in the official manifest, as of', beta: 'BETA',
  },
  'zh-CN': {
    any: '任意', agent: 'Agent', onAny: '运行于任意', cloud: 'Cloud',
    pickAgent: '选择 Agent', pickCloud: '选择 Cloud', searchAgents: '搜索 Agent...', searchClouds: '搜索 Cloud...', recommended: '推荐', more: '更多', noAgents: '没有匹配的 Agent。', noClouds: '没有匹配的 Cloud。', clear: '清除搜索', missingAgent: '缺少你想用的 Agent？', missingCloud: '缺少云服务商？', request: '在 GitHub 提出请求', unsupported: '暂不支持', copy: '复制', copied: '已复制', copyFailed: '复制失败，请选中并复制命令。', copyCommand: '复制 Spawn 命令', changeAgent: '更换 Agent', changeCloud: '更换 Cloud', on: '运行于', agentLabel: 'Agent', cloudLabel: 'Cloud',
    official: '使用 OpenRouter 官方 Spawn CLI。', officialLink: '查看官方配置', gatewayDocs: 'WheelRouter API 文档', attribution: 'CLI 将连接 OpenRouter 和你的云服务商。在终端运行命令后开始配置。',
    underHood: '工作原理', underIntro: '每个 Agent + Cloud 组合使用独立的 OpenRouter Spawn 脚本。',
    stages: [ ['创建环境', '在所选服务商创建虚拟机或沙箱；Local Machine 直接在你的电脑运行。'], ['安装', '安装所选 Agent 及其依赖。'], ['认证', '通过 CLI 连接 OpenRouter 和你的云服务商。'], ['配置', '配置 Agent、API 端点和模型路由。'], ['连接', '在所选环境中打开 Agent 会话。'] ],
    why: '为什么使用 Spawn？', whyIntro: '在自己的基础设施上探索不同 Agent',
    benefits: [ ['自由选择 Agent', '在一个地方了解不同 Agent，选择适合项目的工作方式。'], ['使用自己的 Cloud', '连接你自己的服务商账户与基础设施。'], ['选择运行环境', '选择云服务器或本地沙箱。Local Machine 直接在你的电脑运行。'], ['OpenRouter 推理', '官方 CLI 将 Agent 连接至 OpenRouter；接入本站 API 请查看集成文档。'] ],
    install: '安装 Spawn', repository: '由 Agent 构建，为 Agent 而生', stars: '官方清单中的 GitHub stars，数据日期', beta: 'BETA',
  },
} as const

export const agentDescriptionsZh: Record<SpawnAgentId, string> = {
  claude: 'Anthropic 的 AI 编程 Agent——规划、构建并交付整个代码库',
  openclaw: '你的个人 AI——任意频道、任意模型，从终端开始',
  codex: 'OpenAI 面向终端的轻量编程 Agent', opencode: '开源 AI 编程 Agent',
  kilocode: '一站式 AI 编程平台——一个 CLI，连接 100 多个服务商',
  hermes: '具备记忆、工具与跨平台消息能力的持久化 AI Agent',
  junie: 'JetBrains AI 编程 Agent——通过 OpenRouter BYOK 连接模型',
  pi: '精简终端编程工具——多服务商、可扩展、树形会话',
  cursor: 'Cursor AI 编程 Agent——在终端规划、构建和交付',
  t3code: '精简的编程 Agent 网页界面——通过 Claude 或 Codex 编程',
}
export const cloudDescriptionsZh: Record<SpawnCloudId, string> = {
  digitalocean: '云服务器（需要账户和付款方式）', sprite: '托管云服务器——使用一条命令部署',
  local: '你的电脑——无需云账户或云服务付款', sandbox: '本机的临时 Docker 容器——无需云账户',
  hetzner: '欧洲云服务器（需要账户）', aws: 'Amazon 云服务器（需要 AWS 账户）',
  gcp: 'Google 云服务器（需要 Google Cloud 账户）', daytona: '托管开发沙箱（需要 Daytona 账户）',
}
