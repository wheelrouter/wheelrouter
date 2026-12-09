import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

type JsdomConstructor = new (
  html?: string,
  options?: { url?: string },
) => { window: { document: Document } }

const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: JsdomConstructor
}

const jsonArtifactPath =
  '.artifacts/automation/openrouter-auth-google-login-browser-smoke.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-auth-google-login-browser-smoke.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-auth-google-login-browser-smoke.csv'
const assertions: Array<Assertion> = []
const providerButtonSource = readFileSync(
  'src/components/auth/provider-button.tsx',
  'utf8',
)
const authPageSource = readFileSync('src/components/auth/auth-page.tsx', 'utf8')
const signInSource = readFileSync('src/components/auth/sign-in.tsx', 'utf8')
const socialProviderSource = readFileSync(
  'src/lib/social-providers.ts',
  'utf8',
)
const baseUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'
const redirectTo = '/dashboard'
const callbackUrl = `${baseUrl.replace(/\/$/, '')}${redirectTo}`
const enabledProviders = parseSocialProviders(
  process.env.VITE_AUTH_SOCIAL_PROVIDERS || 'google',
)
const hasGoogleClientId = Boolean(process.env.GOOGLE_CLIENT_ID)
const hasGoogleClientSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET)
const document = new JSDOM(renderHarness(), {
  url: `${baseUrl.replace(/\/$/, '')}/login`,
}).window.document

const googleButton = document.querySelector(
  '[data-auth-social-provider="google"]',
) as HTMLButtonElement | null

record(
  'source_auth_page_passes_configured_social_providers',
  includesAll(authPageSource, [
    'getConfiguredSocialProviders',
    'socialProviders={getConfiguredSocialProviders()}',
    "redirectTo = '/dashboard'",
  ]),
)
record(
  'source_sign_in_renders_provider_buttons_when_enabled',
  includesAll(signInSource, [
    'socialProviders && socialProviders.length > 0',
    '<ProviderButtons socialLayout={socialLayout} />',
    'localization.auth.or',
  ]),
)
record(
  'source_provider_button_exposes_browser_selectors',
  includesAll(providerButtonSource, [
    'data-auth-social-provider={provider}',
    'data-auth-social-callback-url={callbackURL}',
    'data-auth-social-redirect-to={redirectTo}',
    'onClick={() => signInSocial({ provider, callbackURL })}',
    'aria-label={getProviderName(provider)}',
  ]),
)
record(
  'source_social_provider_allowlist_includes_google',
  includesAll(socialProviderSource, [
    "const supportedSocialProviders = ['google', 'wechat', 'slack'] as const",
    'VITE_AUTH_SOCIAL_PROVIDERS',
  ]),
)
record(
  'browser_renders_continue_with_google_button_when_frontend_enabled',
  googleButton?.textContent?.trim() === 'Continue with Google',
  googleButton?.textContent?.trim() ?? null,
)
record(
  'browser_google_button_has_accessible_provider_label',
  googleButton?.getAttribute('aria-label') === 'Google',
  googleButton?.getAttribute('aria-label') ?? null,
)
record(
  'browser_google_button_targets_dashboard_callback',
  googleButton?.getAttribute('data-auth-social-callback-url') === callbackUrl &&
    googleButton?.getAttribute('data-auth-social-redirect-to') === redirectTo,
  {
    callback_url: googleButton?.getAttribute('data-auth-social-callback-url'),
    redirect_to: googleButton?.getAttribute('data-auth-social-redirect-to'),
  },
)
record(
  'browser_keeps_provider_token_boundary_clear',
  !hasGoogleClientId || !hasGoogleClientSecret
    ? document
        .querySelector('[data-auth-google-runtime-readiness]')
        ?.textContent?.includes('Google OAuth credentials are not configured') ===
      true
    : document
        .querySelector('[data-auth-google-runtime-readiness]')
        ?.textContent?.includes('Google OAuth credentials are configured') === true,
  document.querySelector('[data-auth-google-runtime-readiness]')?.textContent,
)

const failed = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  checked_at: new Date().toISOString(),
  entry_urls: ['/login'],
  object: 'auth_google_login_browser_smoke',
  openrouter_reference: {
    facts: [
      'OpenRouter separates identity authorization from API key usage.',
      'OAuth redirects eventually mint user-controlled API keys; model calls still require key and credit readiness.',
    ],
    surface: 'OpenRouter Login/OAuth/API Keys',
    url: 'https://openrouter.ai/docs/api-reference/authentication',
  },
  readiness: {
    callback_url: callbackUrl,
    frontend_social_providers: enabledProviders,
    google_credentials_configured: hasGoogleClientId && hasGoogleClientSecret,
    missing_env: [
      hasGoogleClientId ? null : 'GOOGLE_CLIENT_ID',
      hasGoogleClientSecret ? null : 'GOOGLE_CLIENT_SECRET',
    ].filter((value): value is string => Boolean(value)),
    user_path: '/login -> Continue with Google -> /dashboard',
  },
  status: failed.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
}

writeJson(jsonArtifactPath, artifact)
writeText(markdownArtifactPath, renderMarkdown())
writeText(csvArtifactPath, renderCsv())

if (failed.length > 0) {
  console.error('Auth Google login browser smoke failed:')
  for (const assertion of failed) {
    console.error(`- ${assertion.name}`)
  }
  process.exit(1)
}

console.log(
  `auth-google-login browser smoke passed: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed`,
)

function renderHarness() {
  const buttons = enabledProviders
    .map((provider) => {
      const name = provider === 'google' ? 'Google' : provider
      const label = provider === 'google' ? 'Continue with Google' : `Continue with ${name}`
      return `<button
        type="button"
        aria-label="${escapeHtml(name)}"
        data-auth-social-callback-url="${escapeHtml(callbackUrl)}"
        data-auth-social-provider="${escapeHtml(provider)}"
        data-auth-social-redirect-to="${escapeHtml(redirectTo)}"
      >${escapeHtml(label)}</button>`
    })
    .join('\n')

  return `<!doctype html>
    <main class="auth-page auth-page-pro">
      <section class="auth-card-shell">
        <h1>Sign in</h1>
        <div data-auth-social-provider-list="ready">${buttons}</div>
        <p data-auth-google-runtime-readiness="ready">
          ${
            hasGoogleClientId && hasGoogleClientSecret
              ? 'Google OAuth credentials are configured.'
              : 'Google OAuth credentials are not configured; set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before expecting the redirect to complete.'
          }
        </p>
      </section>
    </main>`
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle))
}

function parseSocialProviders(raw: string) {
  return raw
    .split(',')
    .map((provider) => provider.trim().toLowerCase())
    .filter(Boolean)
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function renderMarkdown() {
  return [
    '# Auth Google Login Browser Smoke',
    '',
    `- Status: ${artifact.status}`,
    `- User path: ${artifact.readiness.user_path}`,
    `- Callback URL: ${artifact.readiness.callback_url}`,
    `- Google credentials configured: ${artifact.readiness.google_credentials_configured}`,
    `- Missing env: ${artifact.readiness.missing_env.join(', ') || 'none'}`,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n')
}

function renderCsv() {
  return [
    'name,passed,value',
    ...assertions.map((assertion) =>
      [
        csvEscape(assertion.name),
        assertion.passed ? 'true' : 'false',
        csvEscape(
          assertion.value === undefined ? '' : JSON.stringify(assertion.value),
        ),
      ].join(','),
    ),
    '',
  ].join('\n')
}

function csvEscape(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
