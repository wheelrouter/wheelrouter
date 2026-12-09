import { existsSync, readFileSync } from 'node:fs'

const failures: string[] = []

const route = read('src/routes/chat.tsx')
const control = read('src/components/chat/SessionZdrControl.tsx')
const hook = read('src/lib/chat/use-chat-completion.ts')
const i18n = read('src/lib/i18n.tsx')
const validation = read('src/lib/ai/chat-request-validation.ts')
const routing = read('src/lib/routing-policy/provider-routing.ts')

requireIncludes(route, [
  'const [sessionZdrEnabled, setSessionZdrEnabled] = useState(false)',
  'sessionZdrEnabled,',
  '<SessionZdrControl',
  'enabled={sessionZdrEnabled}',
  'onChange={setSessionZdrEnabled}',
  'chat.sessionZdrTitle',
  'chat.sessionZdrDescription',
  'chat.sessionZdrEnabled',
  'chat.sessionZdrDisabled',
])

requireIncludes(control, [
  'data-chat-session-zdr="control"',
  'role="switch"',
  'aria-checked={enabled}',
  'aria-describedby=',
  'aria-labelledby={titleId}',
  'onClick={() => onChange(!enabled)}',
])

requireIncludes(hook, [
  'sessionZdrEnabled?: boolean',
  'sessionZdrEnabled = false',
  'sessionZdrEnabledRef.current',
  "provider: { data_collection: 'deny', zdr: true }",
])

if (!/sessionZdrEnabledRef\.current\s*\?\s*\{\s*provider:\s*\{\s*data_collection:\s*['\"]deny['\"],\s*zdr:\s*true\s*\}\s*\}\s*:\s*\{\}/s.test(hook)) {
  failures.push(
    'Chat request must add provider.data_collection=deny and provider.zdr=true only when session ZDR is enabled',
  )
}

for (const key of [
  'chat.sessionZdrTitle',
  'chat.sessionZdrDescription',
  'chat.sessionZdrEnabled',
  'chat.sessionZdrDisabled',
]) {
  if (countOccurrences(i18n, `"${key}"`) < 2) {
    failures.push(`${key} must have both English and Simplified Chinese copy`)
  }
}

requireIncludes(i18n, ['Zero data retention', '零数据保留'])

requireIncludes(validation, [
  'const providerOptions = validateProviderOptions(body.provider)',
  "'data_collection'",
  "'zdr'",
  "validateOptionalBoolean(provider[key], `provider.${key}`)",
])

requireIncludes(routing, [
  'dataCollection: "allow" | "deny"',
  'zdr: boolean',
  'record.data_collection ?? record.dataCollection',
  'zdr: record.zdr === true',
  'if (options.dataCollection === "allow" && !options.zdr)',
  'return provider.features.zeroDataRetention',
])

if (failures.length > 0) {
  console.error('Chat session ZDR contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Chat session ZDR contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: string[]) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}

function countOccurrences(contents: string, needle: string) {
  return contents.split(needle).length - 1
}
