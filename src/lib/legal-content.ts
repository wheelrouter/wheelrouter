export type LegalDocumentId = 'terms' | 'privacy' | 'models'
type Section = { id: string; title: string; paragraphs: string[] }
type LegalDocument = { title: string; intro: string; sections: Section[] }
export const legalVersion = '2026-09-13'

// Product-specific copy: provider contracts stay with their providers. Do not
// copy another operator's corporate identity, refund windows, or jurisdiction.
const documents: Record<'en' | 'zh-CN', Record<LegalDocumentId, LegalDocument>> = {
  en: {
    terms: {
      title: 'Terms of Service',
      intro: 'These terms describe the use of WheelRouter, including its website, model gateway, API keys, workspaces, and credits. By creating an account or using the service, you agree to these terms and the applicable Model Terms. The Privacy Policy explains how information is handled.',
      sections: [
        { id: 'service', title: '1. The service', paragraphs: ['WheelRouter provides a unified interface to models operated by third-party providers. Available models, routes, prices, and features can change. A model listed in the public catalog is not a guarantee that it is available to every account or in every region.'] },
        { id: 'accounts', title: '2. Accounts and credentials', paragraphs: ['Provide accurate account information and use only accounts and credentials you are authorized to access. You must be legally able to enter into an agreement. If you act for an organization, you must have its permission to use the service on its behalf.', 'Keep passwords, API keys, and provider credentials secure. Review workspace membership and key permissions, and disable a compromised key promptly. Account access may require an invitation and a verified email address.'] },
        { id: 'acceptable-use', title: '3. Acceptable use', paragraphs: ['Use the service in accordance with applicable law and provider policies. Do not infringe intellectual property or privacy rights, distribute unlawful content or malware, attempt unauthorized access, or disrupt the service.', 'Do not bypass provider eligibility, geographic restrictions, account limits, or security controls. You are responsible for ensuring that people using your application have the necessary rights to submit their content.'] },
        { id: 'models-content', title: '4. Models, inputs, and outputs', paragraphs: ['You retain the rights you hold in your inputs. You authorize the processing and transmission needed to deliver your requests and the storage associated with features you use. Model providers determine the licenses and restrictions that apply to their outputs.', 'AI output can be inaccurate, incomplete, or unsuitable for your intended use. Evaluate results and apply appropriate human review before relying on or sharing them. The gateway does not guarantee model accuracy, uninterrupted availability, or suitability for a particular purpose.'] },
        { id: 'billing', title: '5. Credits and billing', paragraphs: ['Review the current price and any fees before purchasing credits or making a request. Usage charges follow the applicable model pricing and the billing information shown for your account. Bring-your-own-key requests may also incur charges directly with your provider.', 'Credits may be reserved while a request is in progress. A cancelled or interrupted stream can still incur upstream costs; an unresolved amount may remain pending until reconciliation. Test balances are separate from paid balances and do not represent cash.', 'Enable automatic top-ups only if you intend to authorize the recurring charges described in the billing controls. Questions about a charge, unused credits, or a refund should be raised through Support with the relevant receipt or request identifier. Statutory refund and consumer rights remain applicable.'] },
        { id: 'suspension', title: '6. Access restrictions and account closure', paragraphs: ['Access may be restricted to respond to security incidents, abuse, unpaid charges, or provider requirements. You can stop using the service and revoke your API keys. Contact Support for account closure and any outstanding balance questions.', 'Closing an account does not automatically erase records needed for financial reconciliation, security, dispute resolution, or legal obligations. See the Privacy Policy for retention and deletion information.'] },
        { id: 'changes', title: '7. Changes and your rights', paragraphs: ['This page identifies the current version of the terms. Review material changes before continuing to use affected features. Any separate written agreement for your organization governs where it expressly changes these terms.', 'Nothing in these terms excludes rights or liabilities that cannot be excluded under applicable law. Questions or disputes should first be raised through Support so the relevant account and request records can be reviewed.'] },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      intro: 'This policy explains the information processed when you use WheelRouter. Model providers have their own data practices; the provider selected for a request may process information outside the gateway.',
      sections: [
        { id: 'collection', title: '1. Information processed', paragraphs: ['Account information includes your email address, any name you provide, verification state, authentication records, and workspace membership. Passwords are stored as hashes. When you choose a social sign-in provider, account information needed to authenticate you is received from that provider.', 'Request records can include the model and provider, token counts, cost, status, timing, request identifiers, workspace, API key identifiers, and application attribution. Billing records include wallet movements, receipts, and payment-provider references.', 'Prompts, outputs, and conversation history are processed to provide inference and the storage features you choose to use. Chat history, saved sessions, response caching, and configured input/output logging can retain content independently of usage metadata.'] },
        { id: 'purposes', title: '2. How information is used', paragraphs: ['Information is used to authenticate users, route model requests, apply account and workspace permissions, calculate usage and charges, diagnose failures, respond to support requests, and protect the service.', 'Verification and password-recovery messages are sent to the email address associated with the account. Public app listings and aggregate usage displays may show information that you choose to publish or attribute to a public application.'] },
        { id: 'sharing', title: '3. Providers and service partners', paragraphs: ['Inputs and the request context needed for inference are sent to the selected model provider. Automatic routing or fallback can select a different eligible provider. Review provider terms and set allowlists or other available routing controls before sending sensitive information.', 'Hosting, database, authentication, email-delivery, observability, and payment services may process information needed to operate the features they provide. For example, the hosted stack supports Cloudflare, Neon, Resend, and Stripe when those integrations are enabled. Configured observability destinations may receive request information.', 'Workspace owners and authorized members can access information within their assigned permissions. Information may also be disclosed when required by law, to address abuse or a security incident, or at your authorized direction.'] },
        { id: 'browser', title: '4. Cookies and browser storage', paragraphs: ['Session cookies support sign-in and account security. Browser storage can remember language, preferences, and chat-related state. Removing this storage may sign you out or remove locally saved information.', 'Review the Preferences and Privacy controls for the options available to your account. A browser preference does not change a model provider’s own retention policy.'] },
        { id: 'retention', title: '5. Storage and retention', paragraphs: ['Account and operational records are retained for the operation of your account, security, support, and applicable obligations. Content retention depends on the feature, workspace settings, and the selected provider; there is no universal zero-retention promise.', 'Configured input/output logging uses its retention and sampling policy. Saved chat history and caches have separate lifecycles. Removing a chat or usage entry does not automatically erase financial ledger records or copies held by a provider.', 'Financial records and unresolved charges may need to remain available for reconciliation, disputes, and legal obligations. Deletion requests are assessed against those requirements rather than triggering an indiscriminate deletion of account and financial history.'] },
        { id: 'choices', title: '6. Your choices and requests', paragraphs: ['You can review account information, manage workspace access, revoke keys, and adjust available privacy and logging settings. Depending on applicable law, you may request access, correction, export, deletion, or a restriction of processing.', 'Use Support to make an account or privacy request. Do not include passwords, full API keys, payment-card details, or sensitive prompt content in a public support report. Identity verification may be needed before account information can be disclosed or changed.'] },
        { id: 'security', title: '7. Security and international processing', paragraphs: ['Access controls, credential protection, and encrypted connections help protect information. No system can guarantee absolute security. Keep credentials private and share only the information needed for your request.', 'Hosting and model providers may process data in different countries. Review the provider’s region and data practices, and choose appropriate routing restrictions for your requirements.'] },
        { id: 'updates', title: '8. Policy updates', paragraphs: ['The version date on this page identifies this policy. Changes to the service or its data practices may require updates. Contact Support with privacy questions or to request clarification about a specific feature.'] },
      ],
    },
    models: {
      title: 'Model Terms',
      intro: 'Using a model through WheelRouter is also subject to the terms and policies of the provider serving that request. The gateway does not replace or waive those requirements.',
      sections: [
        { id: 'applicability', title: '1. Applicable provider terms', paragraphs: ['Review the terms, acceptable-use policies, licensing conditions, and privacy practices of the provider before using a model. These may cover eligibility, geographic availability, permitted uses, input rights, and rights in generated output.', 'A model developer and an inference hosting provider can be different organizations. Open-weight licenses may impose additional requirements. An OpenAI-compatible API describes an interface and does not mean every model is operated by OpenAI.'] },
        { id: 'routing', title: '2. Routing and fallback', paragraphs: ['Your model selection, provider restrictions, and routing configuration determine which eligible endpoints may handle a request. If you permit fallback, more than one provider may receive an attempt. Each provider’s terms apply to the requests it handles.', 'Use provider allowlists and other supported controls when your application must stay within a specific provider or data policy. Do not use routing to evade a provider’s restrictions.'] },
        { id: 'data', title: '3. Content, logging, and training', paragraphs: ['Providers differ in their handling of inputs and outputs, including retention, safety review, logging, and training. Check the applicable policy and endpoint conditions; a catalog label alone is not a substitute for reviewing those terms.', 'Do not submit information that you lack permission to share with the selected provider. Gateway content-storage settings and upstream provider data handling are separate controls.'] },
        { id: 'byok', title: '4. Bring your own key', paragraphs: ['When you supply your own provider key, your direct agreement, quota, and billing arrangement with that provider continue to apply. You are responsible for keeping the key authorized and appropriately restricted.', 'Removing a key from the gateway does not cancel your provider account, erase provider-held records, or reverse charges already incurred.'] },
        { id: 'directory', title: '5. Provider policy directory', paragraphs: ['The links below use the gateway’s provider directory. Follow the provider’s current documentation for model-specific conditions. If a link is missing or out of date, check with the provider before using the affected model.'] },
      ],
    },
  },
  'zh-CN': {
    terms: {
      title: '服务条款',
      intro: '本条款适用于 WheelRouter 网站、模型网关、API 密钥、工作区和 Credits。创建账号或使用服务，即表示您同意本条款及适用的模型条款。隐私政策说明我们如何处理信息。',
      sections: [
        { id: 'service', title: '1. 服务内容', paragraphs: ['WheelRouter 为第三方服务商运营的模型提供统一接口。可用模型、路由、价格和功能可能变化。模型出现在公开目录中，并不保证每个账号或地区都能调用。'] },
        { id: 'accounts', title: '2. 账号与凭据', paragraphs: ['请提供准确的账号信息，仅使用您获准访问的账号和凭据。您应具备依法订立协议的能力；代表组织使用服务时，应取得该组织授权。', '请妥善保管密码、API 密钥和服务商凭据，检查工作区成员及密钥权限，并及时禁用泄露的密钥。账号访问可能需要邀请和邮箱验证。'] },
        { id: 'acceptable-use', title: '3. 合理使用', paragraphs: ['请遵守适用法律及服务商政策，不得侵犯知识产权和隐私、传播违法内容或恶意软件、尝试未授权访问或干扰服务。', '不得绕过服务商资格、地区限制、账号额度或安全控制。您应确保应用用户有权提交其内容。'] },
        { id: 'models-content', title: '4. 模型、输入与输出', paragraphs: ['您保留对输入内容原有的权利，并授权为完成请求所需的处理、传输及所用功能对应的存储。模型输出的许可与限制由相应服务商条款规定。', 'AI 输出可能不准确、不完整或不适合预期用途。请在使用或分享前核验结果并进行适当的人工审核。网关不保证模型准确性、不间断可用性或特定用途适用性。'] },
        { id: 'billing', title: '5. Credits 与计费', paragraphs: ['购买 Credits 或发起请求前，请查看当前价格及费用。用量按适用模型价格及账号账务信息计费。使用自带密钥时，还可能由服务商直接收费。', '请求进行中可能预留 Credits。取消或中断的流式请求仍可能产生上游费用，未确定金额可能保留为待对账状态。测试余额与付费余额分开，测试余额不代表现金。', '仅在您确实授权账单设置所说明的持续扣款时启用自动充值。对费用、未使用 Credits 或退款的疑问，请携带收据或请求编号通过支持入口提出。依法享有的退款和消费者权利不受影响。'] },
        { id: 'suspension', title: '6. 访问限制与关闭账号', paragraphs: ['为处理安全事件、滥用、未支付费用或服务商要求，账号访问可能受到限制。您可以停止使用服务并撤销密钥，关闭账号及余额问题请联系支持。', '关闭账号不会自动清除财务对账、安全、争议处理或法律义务所需的记录。保留和删除规则见隐私政策。'] },
        { id: 'changes', title: '7. 条款变更与您的权利', paragraphs: ['页面版本日期标识当前条款。继续使用受影响功能前，请查看重要变更。另行签订的书面协议明确修改本条款时，以该协议为准。', '本条款不排除适用法律规定不得排除的权利或责任。问题或争议可先通过支持入口提出，以便核对相关账号及请求记录。'] },
      ],
    },
    privacy: {
      title: '隐私政策',
      intro: '本政策说明使用 WheelRouter 时处理的信息。模型服务商有各自的数据规则，所选服务商可能在网关之外处理请求信息。',
      sections: [
        { id: 'collection', title: '1. 处理哪些信息', paragraphs: ['账号信息包括邮箱、您提供的姓名、验证状态、认证记录和工作区成员关系。密码以哈希形式保存。选择第三方登录时，会从相应服务商接收认证所需的账号信息。', '请求记录可能包含模型及服务商、Token 数量、费用、状态、耗时、请求编号、工作区、密钥标识和应用归因。账务记录包括钱包变动、收据及支付服务商引用。', '提示词、输出和对话历史用于完成推理和您使用的存储功能。聊天历史、保存的会话、响应缓存及配置的输入输出日志可能独立于用量元数据保留内容。'] },
        { id: 'purposes', title: '2. 信息的用途', paragraphs: ['信息用于身份验证、模型请求路由、权限控制、用量和费用计算、故障诊断、支持请求及服务安全。', '验证和密码恢复邮件发送到账号对应邮箱。公开应用目录和汇总用量展示可能包含您选择发布或归因到公开应用的信息。'] },
        { id: 'sharing', title: '3. 服务商与合作服务', paragraphs: ['输入及完成推理所需的上下文发送至选定模型服务商。自动路由或回退可能选择其他符合条件的服务商。发送敏感信息前，请阅读其条款并配置白名单等路由控制。', '托管、数据库、认证、邮件、可观测性及支付服务可能处理其功能所需的信息。例如，启用相关集成时，托管架构支持 Cloudflare、Neon、Resend 和 Stripe。配置的可观测性目标可能接收请求信息。', '工作区所有者及获授权成员可在权限范围内访问相关信息。依法需要、处理滥用或安全事件以及您授权的情况下，也可能披露信息。'] },
        { id: 'browser', title: '4. Cookie 与浏览器存储', paragraphs: ['会话 Cookie 用于登录和账号安全。浏览器存储可记住语言、偏好和聊天相关状态。清除这些存储可能使您退出登录或移除本地信息。', '账号可用选项请查看偏好和隐私设置。浏览器偏好不会改变模型服务商自身的保留政策。'] },
        { id: 'retention', title: '5. 存储与保留', paragraphs: ['账号及运营记录为提供服务、安全、支持和履行适用义务而保留。内容保留取决于功能、工作区设置及所选服务商，不存在适用于全部场景的零保留承诺。', '启用输入输出日志时，适用其保留及采样策略。保存的聊天历史和缓存具有独立生命周期。删除聊天或用量记录不会自动删除财务账本及服务商持有的副本。', '财务记录和未确定费用可能需要继续保留以进行对账、争议处理和履行法律义务。删除请求将结合这些要求评估，不会不加区分地删除账号及全部账务历史。'] },
        { id: 'choices', title: '6. 您的选择与请求', paragraphs: ['您可以查看账号信息、管理工作区访问、撤销密钥，并调整可用的隐私和日志设置。依据适用法律，您可能有权请求访问、更正、导出、删除或限制处理。', '账号或隐私请求请通过支持入口提出。不要在公开报告中提供密码、完整 API 密钥、银行卡信息或敏感提示词。披露或修改账号信息前可能需要核验身份。'] },
        { id: 'security', title: '7. 安全与跨境处理', paragraphs: ['访问控制、凭据保护及加密连接有助于保护信息，但任何系统都无法保证绝对安全。请保管好凭据，仅分享请求所必需的信息。', '托管及模型服务商可能在不同国家或地区处理数据。请查看其地区及数据规则，并按需要选择合适的路由限制。'] },
        { id: 'updates', title: '8. 政策更新', paragraphs: ['页面版本日期标识本政策版本。服务及数据规则变化时可能更新本政策。隐私问题或特定功能说明请联系支持。'] },
      ],
    },
    models: {
      title: '模型条款',
      intro: '通过 WheelRouter 使用模型时，还需遵守实际处理请求的服务商条款和政策。网关不会替代或豁免这些要求。',
      sections: [
        { id: 'applicability', title: '1. 适用的服务商条款', paragraphs: ['调用前，请查看服务商的条款、合理使用政策、许可及隐私规则。这些规则可能约束使用资格、地区、用途、输入权利和输出权利。', '模型开发者与推理托管服务商可能不是同一主体，开放权重模型也可能存在额外许可要求。兼容 OpenAI API 仅描述接口，不表示所有模型均由 OpenAI 运营。'] },
        { id: 'routing', title: '2. 路由与回退', paragraphs: ['模型选择、服务商限制及路由配置决定符合条件的请求端点。允许回退时，可能有多个服务商收到调用尝试，各自条款适用于其处理的请求。', '应用需要限定特定服务商或数据策略时，请使用白名单及其他已支持的控制。不得通过路由规避服务商限制。'] },
        { id: 'data', title: '3. 内容、日志与训练', paragraphs: ['不同服务商对输入输出的保留、安全审核、日志及训练规则不同。请查看适用政策与端点条件，不能仅依靠目录标签代替审核条款。', '不要提交无权与所选服务商分享的信息。网关内容存储设置与上游服务商的数据处理是不同的控制环节。'] },
        { id: 'byok', title: '4. 自带密钥', paragraphs: ['提供自己的服务商密钥时，您与该服务商的直接协议、额度和计费关系仍然适用。请确保密钥获得授权并设置适当限制。', '从网关删除密钥不会注销服务商账号、清除服务商记录或撤销已产生费用。'] },
        { id: 'directory', title: '5. 服务商政策目录', paragraphs: ['下方链接来自网关服务商目录。模型特定条件以服务商当前文档为准。如链接缺失或失效，请在使用相关模型前向服务商核实。'] },
      ],
    },
  },
}

export function getLegalDocument(id: LegalDocumentId, locale: string): LegalDocument {
  return documents[locale === 'zh-CN' ? 'zh-CN' : 'en'][id]
}
