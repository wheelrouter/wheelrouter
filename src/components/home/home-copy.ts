export const homeCopy = {
  en: {
    title: ['The Unified Interface', 'For AI Models'],
    subtitle: 'One API. Flexible routing. Clear usage.',
    discover: 'Discover Models',
    evidence: {
      label: 'Catalog count sources',
      summary: 'Public catalog metadata, not deployment readiness.',
      snapshot: 'Catalog snapshot',
      credentials: 'Provider counts describe the registry, not credentials configured for this deployment.',
      models: 'Inspect model sources',
      providers: 'Inspect provider catalog',
    },
    stats: {
      sdk: 'Compatible SDK',
      providers: 'Providers in registry',
      models: 'Catalog models',
      byok: 'Encrypted vault',
    },
    features: [
      ['Models for Every Use Case', 'Explore text, image, audio, and more in one public model directory.', 'Browse all'],
      ['Flexible Provider Routing', 'Choose providers and configure fallback routes for your requests.', 'Learn more'],
      ['Understand Your Usage', 'Track token usage and recorded costs across your models and workspaces.', 'View usage'],
      ['Bring Your Own Keys', 'Connect provider credentials with an encrypted vault and workspace controls.', 'Explore BYOK'],
    ],
  },
  'zh-CN': {
    title: ['统一接口', '连接 AI 模型'],
    subtitle: '一个 API，灵活路由，清晰用量。',
    discover: '探索模型',
    evidence: {
      label: '目录数量来源',
      summary: '这些数量来自公开目录元数据，不代表部署就绪。',
      snapshot: '目录快照',
      credentials: '服务商数量代表路由注册表，不代表当前部署已配置相应凭据。',
      models: '查看模型来源',
      providers: '查看服务商目录',
    },
    stats: {
      sdk: '兼容 SDK',
      providers: '路由注册表服务商',
      models: '目录模型',
      byok: '加密密钥库',
    },
    features: [
      ['满足多种场景的模型', '在同一公开模型目录中探索文本、图像、音频等多种能力。', '浏览全部'],
      ['灵活的供应商路由', '选择供应商，为请求配置路由与故障回退。', '了解更多'],
      ['掌握你的使用情况', '查看不同模型和工作区的 token 用量与记录成本。', '查看用量'],
      ['使用自己的密钥', '通过加密密钥库和工作区控制，连接自己的供应商凭据。', '了解 BYOK'],
    ],
  },
} as const
