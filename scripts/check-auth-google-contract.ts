import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const failures: Array<string> = []
const jsonArtifactPath =
  '.artifacts/automation/openrouter-auth-google-readiness-contract.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-auth-google-readiness-contract.md'
type AuthGoogleReadinessArtifact = {
  readiness: ReturnType<typeof buildReadiness>
  status: 'failed' | 'passed'
}

const auth = read('src/lib/auth.ts')
const socialProviders = read('src/lib/social-providers.ts')
const authPage = read('src/components/auth/auth-page.tsx')
const providerButton = read('src/components/auth/provider-button.tsx')
const providerButtons = read('src/components/auth/provider-buttons.tsx')
const loginBrowserSmoke = read('scripts/smoke/auth-google-login-browser.ts')
const envExample = read('.env.example')
const envProductionExample = read('.env.production.example')
const deploymentChecklist = read('docs/deployment-checklist.md')
const railwayDeployment = read('docs/railway-deployment.md')
const i18n = read('src/lib/i18n.tsx')
const packageJson = read('package.json')
const checkContracts = read('scripts/check-contracts.ts')

requireIncludes('src/lib/auth.ts', auth, [
  "socialProviders: {",
  'hasProviderEnv(',
  '"GOOGLE"',
  "google: {",
  'process.env.GOOGLE_CLIENT_ID',
  'process.env.GOOGLE_CLIENT_SECRET',
])

requireIncludes('src/lib/social-providers.ts', socialProviders, [
  "'google'",
  'VITE_AUTH_SOCIAL_PROVIDERS',
  'getConfiguredSocialProviders',
])

requireIncludes('src/components/auth/auth-page.tsx', authPage, [
  'getConfiguredSocialProviders',
  'socialProviders={getConfiguredSocialProviders()}',
])

requireIncludes('src/components/auth/provider-buttons.tsx', providerButtons, [
  'socialProviders?.map((provider)',
  '<ProviderButton',
])

requireIncludes('src/components/auth/provider-button.tsx', providerButton, [
  'useSignInSocial(authClient)',
  'data-auth-social-provider={provider}',
  'data-auth-social-callback-url={callbackURL}',
  'data-auth-social-redirect-to={redirectTo}',
  'signInSocial({ provider, callbackURL })',
])

requireIncludes('scripts/smoke/auth-google-login-browser.ts', loginBrowserSmoke, [
  'auth_google_login_browser_smoke',
  'browser_renders_continue_with_google_button_when_frontend_enabled',
  'browser_google_button_targets_dashboard_callback',
  'browser_keeps_provider_token_boundary_clear',
  'OpenRouter Login/OAuth/API Keys',
  'OpenRouter separates identity authorization from API key usage.',
  '/login -> Continue with Google -> /dashboard',
])

requireIncludes('.env.example', envExample, [
  'VITE_AUTH_SOCIAL_PROVIDERS="google"',
  'GOOGLE_CLIENT_ID=""',
  'GOOGLE_CLIENT_SECRET=""',
])

requireIncludes('.env.production.example', envProductionExample, [
  'VITE_AUTH_SOCIAL_PROVIDERS="google"',
  'GOOGLE_CLIENT_ID=""',
  'GOOGLE_CLIENT_SECRET=""',
])

requireIncludes('docs/deployment-checklist.md', deploymentChecklist, [
  'Google OAuth',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  '<BETTER_AUTH_URL>/api/auth/callback/google',
])

requireIncludes('docs/railway-deployment.md', railwayDeployment, [
  'Google OAuth',
  'VITE_AUTH_SOCIAL_PROVIDERS="google"',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
])

requireIncludes('src/lib/i18n.tsx', i18n, [
  'Google OAuth are live when credentials are configured',
  '配置凭据后 Google OAuth 可用',
])

requireIncludes('package.json', packageJson, [
  '"auth-google:check": "tsx scripts/check-auth-google-contract.ts"',
  '"smoke:auth-google-login-browser": "tsx scripts/smoke/auth-google-login-browser.ts"',
])

requireIncludes('scripts/check-contracts.ts', checkContracts, [
  '"Auth Google OAuth contract"',
  '"scripts/check-auth-google-contract.ts"',
])

if (failures.length > 0) {
  writeArtifacts('failed')
  console.error('Auth Google OAuth contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

writeArtifacts('passed')
console.log('Auth Google OAuth contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(path: string, contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`${path} is missing ${JSON.stringify(needle)}`)
    }
  }
}

function writeArtifacts(status: 'failed' | 'passed') {
  const readiness = buildReadiness()
  const artifact = {
    artifact_paths: {
      json: jsonArtifactPath,
      markdown: markdownArtifactPath,
    },
    checked_at: new Date().toISOString(),
    failures,
    object: 'auth_google_oauth_readiness_contract',
    readiness,
    status,
    summary: {
      configured: readiness.configured,
      failure_count: failures.length,
      missing_env: readiness.missing_env,
    },
  }

  writeText(jsonArtifactPath, `${JSON.stringify(artifact, null, 2)}\n`)
  writeText(markdownArtifactPath, renderMarkdown(artifact))
}

function buildReadiness() {
  const socialProviders = parseSocialProviders(
    process.env.VITE_AUTH_SOCIAL_PROVIDERS,
  )
  const betterAuthUrl = process.env.BETTER_AUTH_URL || 'http://localhost:3000'
  const hasGoogleClientId = Boolean(process.env.GOOGLE_CLIENT_ID)
  const hasGoogleClientSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET)
  const frontendEnablesGoogle = socialProviders.includes('google')
  const configured =
    hasGoogleClientId && hasGoogleClientSecret && frontendEnablesGoogle
  const missingEnv = [
    hasGoogleClientId ? null : 'GOOGLE_CLIENT_ID',
    hasGoogleClientSecret ? null : 'GOOGLE_CLIENT_SECRET',
    frontendEnablesGoogle ? null : 'VITE_AUTH_SOCIAL_PROVIDERS=google',
  ].filter((value): value is string => Boolean(value))

  return {
    callback_url: `${betterAuthUrl.replace(/\/$/, '')}/api/auth/callback/google`,
    configured,
    frontend_social_providers: socialProviders,
    has_google_client_id: hasGoogleClientId,
    has_google_client_secret: hasGoogleClientSecret,
    missing_env: missingEnv,
    object: 'auth_google_oauth_readiness',
    token_boundary: {
      gateway_api_key_kind: 'ai_gateway_platform_key',
      gateway_api_key_prefix: 'sk-agw',
      google_oauth_credentials_are_api_keys: false,
      google_oauth_credentials_purpose: 'identity_login',
      raw_provider_tokens_accepted_on_login: false,
      raw_provider_tokens_destination: '/dashboard#byok or server runtime configuration',
      user_facing_copy:
        'Google OAuth signs the user in; model requests still use a WheelRouter sk-agw platform key, while raw provider tokens belong in BYOK or server runtime configuration.',
    },
    user_path: '/login -> Continue with Google -> /dashboard',
  }
}

function parseSocialProviders(raw: string | undefined) {
  return (raw ?? '')
    .split(',')
    .map((provider) => provider.trim().toLowerCase())
    .filter(Boolean)
}

function writeText(path: string, contents: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

function renderMarkdown(artifact: AuthGoogleReadinessArtifact) {
  return [
    '# Auth Google OAuth Readiness Contract',
    '',
    `- Status: ${artifact.status}`,
    `- Configured: ${artifact.readiness.configured}`,
    `- Callback URL: ${artifact.readiness.callback_url}`,
    `- Missing env: ${artifact.readiness.missing_env.join(', ') || 'none'}`,
    `- Token boundary: ${artifact.readiness.token_boundary.user_facing_copy}`,
    '',
  ].join('\n')
}
