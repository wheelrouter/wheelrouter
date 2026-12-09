const MAX_APP_URL_LENGTH = 500
const MAX_APP_TITLE_LENGTH = 120
const MAX_APP_CATEGORIES = 2
const MAX_APP_CATEGORY_LENGTH = 32
const APP_CATEGORY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const APP_CATEGORY_GROUPS = {
  coding: [
    'cli-agent',
    'ide-extension',
    'cloud-agent',
    'programming-app',
    'native-app-builder',
  ],
  creative: ['creative-writing', 'video-gen', 'image-gen'],
  productivity: ['writing-assistant', 'general-chat', 'personal-agent'],
  entertainment: ['roleplay', 'game'],
} as const

export type AppCategoryGroup = keyof typeof APP_CATEGORY_GROUPS

export type AppAttribution = {
  appCategories: Array<string>
  appTitle: string | null
  appUrl: string | null
}

export function readAppAttributionFromRequest(request: Request): AppAttribution {
  return {
    appCategories: normalizeAppCategories(
      request.headers.get('X-OpenRouter-Categories'),
    ),
    appUrl: normalizeAppUrl(
      request.headers.get('HTTP-Referer') ??
        request.headers.get('Referer') ??
        request.headers.get('X-OpenRouter-Referer'),
    ),
    appTitle: normalizeHeaderText(
      request.headers.get('X-OpenRouter-Title') ?? request.headers.get('X-Title'),
      MAX_APP_TITLE_LENGTH,
    ),
  }
}

export function normalizeAppCategories(input: unknown) {
  const raw =
    typeof input === 'string'
      ? input.split(',')
      : Array.isArray(input)
        ? input
        : []

  return Array.from(
    new Set(
      raw
        .map((item) =>
          normalizeHeaderText(
            typeof item === 'string' ? item.toLowerCase() : null,
            MAX_APP_CATEGORY_LENGTH,
          ),
        )
        .filter((item): item is string => Boolean(item)),
    ),
  )
    .filter((item) => APP_CATEGORY_PATTERN.test(item))
    .slice(0, MAX_APP_CATEGORIES)
}

export function readAppCategoryGroup(input: string | null) {
  return input && Object.hasOwn(APP_CATEGORY_GROUPS, input)
    ? (input as AppCategoryGroup)
    : null
}

export function appSubcategoryBelongsToGroup(
  subcategory: string,
  category: AppCategoryGroup,
) {
  return (APP_CATEGORY_GROUPS[category] as readonly string[]).includes(
    subcategory,
  )
}

export function normalizeAppUrl(input: string | null) {
  const value = normalizeHeaderText(input, MAX_APP_URL_LENGTH)

  if (!value) {
    return null
  }

  try {
    const url = new URL(value)

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null
    }

    if (url.username || url.password) {
      return null
    }

    // Query strings and hashes often contain user, session, or campaign state.
    // App attribution is an origin/path identity, not a request-level URL log.
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return null
  }
}

function normalizeHeaderText(input: string | null, maxLength: number) {
  const value = input?.replace(/\s+/g, ' ').trim()

  if (!value) {
    return null
  }

  return value.slice(0, maxLength)
}
