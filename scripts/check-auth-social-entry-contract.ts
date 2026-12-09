import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import ts from 'typescript'

export const AUTH_SOCIAL_ENTRY_ASSERTION_NAMES = [
  'sign_in_route_exposes_social_entries',
  'register_route_exposes_social_entries',
  'github_and_google_entries_are_always_rendered',
  'enabled_provider_entries_are_not_visibility_gated',
  'unconfigured_entries_are_disabled_and_accessibly_labeled',
  'configured_entries_use_better_auth_with_activity_callback',
  'frontend_provider_configuration_supports_github_and_google',
  'github_backend_registration_requires_both_credentials',
  'google_backend_registration_requires_both_credentials',
  'development_env_example_documents_social_configuration',
  'production_env_example_documents_social_configuration',
] as const

export const AUTH_SOCIAL_ENTRY_SOURCE_PATHS = {
  auth: 'src/lib/auth.ts',
  dialog: 'src/components/auth/auth-entry-dialog.tsx',
  envDevelopment: '.env.example',
  envProduction: '.env.production.example',
  githubAuth: 'src/lib/github-auth.server.ts',
  login: 'src/routes/login.tsx',
  register: 'src/routes/register.tsx',
  socialProviders: 'src/lib/social-providers.ts',
} as const

type SourceName = keyof typeof AUTH_SOCIAL_ENTRY_SOURCE_PATHS

export type AuthSocialEntryAssertion = Readonly<{
  failures: readonly string[]
  name: (typeof AUTH_SOCIAL_ENTRY_ASSERTION_NAMES)[number]
  passed: boolean
}>

export type AuthSocialEntryContractResult = Readonly<{
  assertions: readonly AuthSocialEntryAssertion[]
  checksFailed: number
  checksPassed: number
  checksTotal: number
  passed: boolean
}>

export type AuthSocialEntrySources = Readonly<Record<SourceName, string>>

export function loadAuthSocialEntrySources(
  root = process.cwd(),
): AuthSocialEntrySources {
  return Object.fromEntries(
    Object.entries(AUTH_SOCIAL_ENTRY_SOURCE_PATHS).map(([name, path]) => [
      name,
      readFileSync(resolve(root, path), 'utf8'),
    ]),
  ) as unknown as AuthSocialEntrySources
}

export function checkAuthSocialEntryContract(
  sources = loadAuthSocialEntrySources(),
): AuthSocialEntryContractResult {
  const files = {
    auth: sourceFile(AUTH_SOCIAL_ENTRY_SOURCE_PATHS.auth, sources.auth),
    dialog: sourceFile(AUTH_SOCIAL_ENTRY_SOURCE_PATHS.dialog, sources.dialog),
    githubAuth: sourceFile(
      AUTH_SOCIAL_ENTRY_SOURCE_PATHS.githubAuth,
      sources.githubAuth,
    ),
    login: sourceFile(AUTH_SOCIAL_ENTRY_SOURCE_PATHS.login, sources.login),
    register: sourceFile(
      AUTH_SOCIAL_ENTRY_SOURCE_PATHS.register,
      sources.register,
    ),
    socialProviders: sourceFile(
      AUTH_SOCIAL_ENTRY_SOURCE_PATHS.socialProviders,
      sources.socialProviders,
    ),
  }

  const socialMap = findProviderEntryMap(files.dialog)
  const socialMapText = socialMap?.getText(files.dialog) ?? ''
  const socialSignIn = findFunction(files.dialog, 'socialSignIn')
  const socialSignInText = socialSignIn?.getText(files.dialog) ?? ''
  const configuredProviders = findFunction(
    files.socialProviders,
    'getConfiguredSocialProviders',
  )
  const configuredProvidersText =
    configuredProviders?.getText(files.socialProviders) ?? ''
  const githubConfig = findFunction(files.githubAuth, 'getGitHubProviderConfig')
  const githubConfigText = githubConfig?.getText(files.githubAuth) ?? ''
  const providerEnv = findFunction(files.auth, 'hasProviderEnv')
  const providerEnvText = providerEnv?.getText(files.auth) ?? ''

  const assertions = [
    assertion(
      'sign_in_route_exposes_social_entries',
      requireRouteDialog(files.login, 'signIn'),
    ),
    assertion(
      'register_route_exposes_social_entries',
      requireRouteDialog(files.register, 'signUp'),
    ),
    assertion('github_and_google_entries_are_always_rendered', [
      ...requireValue(socialMap, 'shared auth UI must map a fixed provider list'),
      ...requireScopedText(
        socialMapText,
        ["['github', 'google']", '.map(provider', '<button'],
        'shared auth provider entry map',
      ),
      ...(socialMap && hasConditionalAncestorInsideFunction(socialMap)
        ? ['GitHub and Google entry map must not be conditional on the auth view']
        : []),
    ]),
    assertion('enabled_provider_entries_are_not_visibility_gated', [
      ...requireValue(socialMap, 'shared auth provider entry map is missing'),
      ...(socialMap ? requireUnconditionalProviderButtons(socialMap, files.dialog) : []),
    ]),
    assertion('unconfigured_entries_are_disabled_and_accessibly_labeled', [
      ...requireScopedText(
        socialMapText,
        [
          'configuredProviders.includes(provider)',
          'disabled={!enabled || pending}',
          'aria-label=',
          "t('authEntry.unavailable')",
        ],
        'GitHub and Google provider entry map',
      ),
      ...(hasJsxAttribute(socialMap, files.dialog, 'disabled')
        ? []
        : ['provider entries must expose a disabled attribute']),
      ...(hasJsxAttribute(socialMap, files.dialog, 'aria-label')
        ? []
        : ['provider entries must expose an aria-label']),
    ]),
    assertion('configured_entries_use_better_auth_with_activity_callback', [
      ...requireValue(socialSignIn, 'socialSignIn function is missing'),
      ...requireScopedText(
        socialSignInText,
        [
          'authClient.signIn.social',
          'provider',
          "callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href",
        ],
        'socialSignIn function',
      ),
      ...requireScopedText(
        socialMapText,
        ['onClick={() => void socialSignIn(provider)}'],
        'configured provider click handler',
      ),
    ]),
    assertion('frontend_provider_configuration_supports_github_and_google', [
      ...requireValue(
        configuredProviders,
        'getConfiguredSocialProviders function is missing',
      ),
      ...requireScopedText(
        sources.socialProviders,
        [
          "['google', 'github'",
          'import.meta.env.VITE_AUTH_SOCIAL_PROVIDERS',
        ],
        'frontend social provider configuration',
      ),
      ...requireScopedText(
        configuredProvidersText,
        ['.split(', '.trim()', '.toLowerCase()', 'supportedSocialProviders.includes'],
        'getConfiguredSocialProviders function',
      ),
    ]),
    assertion('github_backend_registration_requires_both_credentials', [
      ...requireValue(githubConfig, 'getGitHubProviderConfig function is missing'),
      ...requireScopedText(
        githubConfigText,
        [
          'process.env.GITHUB_CLIENT_ID',
          'process.env.GITHUB_CLIENT_SECRET',
          'clientId?.trim()',
          'clientSecret?.trim()',
          'if (!clientId || !clientSecret) return null',
        ],
        'GitHub provider configuration',
      ),
      ...requireScopedText(
        sources.auth,
        ['getGitHubProviderConfig()', '...(github ? { github } : {})'],
        'Better Auth GitHub registration',
      ),
    ]),
    assertion('google_backend_registration_requires_both_credentials', [
      ...requireValue(providerEnv, 'hasProviderEnv function is missing'),
      ...requireScopedText(
        providerEnvText,
        ['_CLIENT_ID', '_CLIENT_SECRET', '&&'],
        'provider credential guard',
      ),
      ...requireScopedText(
        sources.auth,
        [
          'hasProviderEnv("GOOGLE")',
          'google:',
          'process.env.GOOGLE_CLIENT_ID!',
          'process.env.GOOGLE_CLIENT_SECRET',
        ],
        'Better Auth Google registration',
      ),
    ]),
    assertion(
      'development_env_example_documents_social_configuration',
      requireEnvContract(sources.envDevelopment),
    ),
    assertion(
      'production_env_example_documents_social_configuration',
      requireEnvContract(sources.envProduction),
    ),
  ] satisfies AuthSocialEntryAssertion[]

  const checksFailed = assertions.filter((item) => !item.passed).length
  return Object.freeze({
    assertions: Object.freeze(assertions),
    checksFailed,
    checksPassed: assertions.length - checksFailed,
    checksTotal: assertions.length,
    passed: checksFailed === 0,
  })
}

export function serializeAuthSocialEntryContract(
  result: AuthSocialEntryContractResult,
) {
  return {
    assertions: result.assertions,
    checks_failed: result.checksFailed,
    checks_passed: result.checksPassed,
    checks_total: result.checksTotal,
    filesystem_mode: 'read_only',
    mode: 'offline',
    network_operations: 0,
    object: 'auth_social_entry_contract',
    passed: result.passed,
  }
}

function sourceFile(path: string, source: string) {
  return ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
}

function assertion(
  name: AuthSocialEntryAssertion['name'],
  failures: readonly string[],
): AuthSocialEntryAssertion {
  return Object.freeze({ failures: Object.freeze(failures), name, passed: failures.length === 0 })
}

function findFunction(file: ts.SourceFile, name: string) {
  return findNode(file, (node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && node.name?.text === name,
  )
}

function findProviderEntryMap(file: ts.SourceFile) {
  return findNode(file, (node): node is ts.CallExpression => {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) {
      return false
    }
    if (node.expression.name.text !== 'map') return false
    const receiver = unwrapExpression(node.expression.expression)
    return ts.isArrayLiteralExpression(receiver)
      && receiver.elements.map((element) => element.getText(file)).join(',') === "'github','google'"
  })
}

function unwrapExpression(expression: ts.Expression): ts.Expression {
  if (
    ts.isParenthesizedExpression(expression)
    || ts.isAsExpression(expression)
    || ts.isSatisfiesExpression(expression)
  ) {
    return unwrapExpression(expression.expression)
  }
  return expression
}

function findNode<T extends ts.Node>(
  root: ts.Node,
  predicate: (node: ts.Node) => node is T,
): T | undefined {
  let match: T | undefined
  visit(root)
  return match

  function visit(node: ts.Node) {
    if (match) return
    if (predicate(node)) {
      match = node
      return
    }
    ts.forEachChild(node, visit)
  }
}

function requireRouteDialog(file: ts.SourceFile, initialView: 'signIn' | 'signUp') {
  const dialog = findNode(file, (node): node is ts.JsxSelfClosingElement =>
    ts.isJsxSelfClosingElement(node)
    && node.tagName.getText(file) === 'AuthEntryDialog',
  )
  if (!dialog) return ['route must render AuthEntryDialog']
  const attribute = dialog.attributes.properties.find(
    (item): item is ts.JsxAttribute =>
      ts.isJsxAttribute(item) && item.name.getText(file) === 'initialView',
  )
  return attribute?.initializer && ts.isStringLiteral(attribute.initializer)
    && attribute.initializer.text === initialView
    ? []
    : [`AuthEntryDialog must use initialView=${JSON.stringify(initialView)}`]
}

function hasConditionalAncestorInsideFunction(node: ts.Node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return false
    if (
      ts.isConditionalExpression(current)
      || ts.isIfStatement(current)
      || (ts.isBinaryExpression(current) && isShortCircuitOperator(current.operatorToken.kind))
    ) return true
  }
  return false
}

function requireUnconditionalProviderButtons(
  socialMap: ts.CallExpression,
  file: ts.SourceFile,
) {
  const callback = socialMap.arguments[0]
  if (!callback || (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback))) {
    return ['provider entry map must use an inline callback']
  }

  const returns = findNodes(callback.body, (node): node is ts.ReturnStatement =>
    ts.isReturnStatement(node) && nearestFunction(node) === callback,
  )
  const buttonReturns = returns.filter((statement) => {
    const expression = statement.expression && unwrapExpression(statement.expression)
    return expression && isJsxElementNamed(expression, file, 'button')
  })

  const failures: string[] = []
  if (returns.length !== 1 || buttonReturns.length !== 1) {
    failures.push('provider entry callback must have one unconditional button return')
  }
  if (returns.some((statement) => hasConditionalAncestorBefore(statement, callback))) {
    failures.push('provider entry callback must not conditionally omit a provider button')
  }
  if (hasConditionalAncestorInsideFunction(socialMap)) {
    failures.push('provider entry map must not be hidden by a conditional expression')
  }
  return failures
}

function isJsxElementNamed(
  node: ts.Node,
  file: ts.SourceFile,
  name: string,
) {
  if (ts.isJsxSelfClosingElement(node)) {
    return node.tagName.getText(file) === name
  }
  return ts.isJsxElement(node) && node.openingElement.tagName.getText(file) === name
}

function findNodes<T extends ts.Node>(
  root: ts.Node,
  predicate: (node: ts.Node) => node is T,
) {
  const matches: T[] = []
  visit(root)
  return matches

  function visit(node: ts.Node) {
    if (predicate(node)) matches.push(node)
    ts.forEachChild(node, visit)
  }
}

function nearestFunction(node: ts.Node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return current
  }
  return undefined
}

function hasConditionalAncestorBefore(node: ts.Node, boundary: ts.Node) {
  for (let current = node.parent; current && current !== boundary; current = current.parent) {
    if (
      ts.isIfStatement(current)
      || ts.isConditionalExpression(current)
      || ts.isSwitchStatement(current)
      || (ts.isBinaryExpression(current) && isShortCircuitOperator(current.operatorToken.kind))
    ) return true
  }
  return false
}

function isShortCircuitOperator(kind: ts.SyntaxKind) {
  return kind === ts.SyntaxKind.AmpersandAmpersandToken
    || kind === ts.SyntaxKind.BarBarToken
    || kind === ts.SyntaxKind.QuestionQuestionToken
}

function hasJsxAttribute(
  root: ts.Node | undefined,
  file: ts.SourceFile,
  name: string,
) {
  return Boolean(root && findNode(root, (node): node is ts.JsxAttribute =>
    ts.isJsxAttribute(node) && node.name.getText(file) === name,
  ))
}

function requireValue<T>(value: T | undefined, message: string) {
  return value ? [] : [message]
}

function requireScopedText(
  source: string,
  expected: readonly string[],
  scope: string,
) {
  return expected
    .filter((value) => !source.includes(value))
    .map((value) => `${scope} is missing ${JSON.stringify(value)}`)
}

function requireEnvContract(source: string) {
  const assignments = new Map<string, string>()
  for (const line of source.split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim())
    if (match) assignments.set(match[1], match[2])
  }

  const failures = [
    'VITE_AUTH_SOCIAL_PROVIDERS',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
  ]
    .filter((key) => !assignments.has(key))
    .map((key) => `environment example is missing ${key}`)

  const documentedProviders = source.match(/VITE_AUTH_SOCIAL_PROVIDERS[^\n]*google,github/i)
  if (!documentedProviders) {
    failures.push('environment example must document google,github for VITE_AUTH_SOCIAL_PROVIDERS')
  }
  return failures
}

function main() {
  const result = checkAuthSocialEntryContract()
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(serializeAuthSocialEntryContract(result))}\n`)
  } else if (result.passed) {
    process.stdout.write(
      `Auth social entry contract passed (${result.checksPassed}/${result.checksTotal} assertions).\n`,
    )
  } else {
    process.stderr.write('Auth social entry contract failed:\n')
    for (const item of result.assertions.filter((assertion) => !assertion.passed)) {
      process.stderr.write(`- ${item.name}: ${item.failures.join('; ')}\n`)
    }
  }
  if (!result.passed) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
