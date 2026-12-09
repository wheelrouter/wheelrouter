type LocaleAlternateLink = {
  href: string
  hrefLang: string
  rel: 'alternate'
}

const localeAlternates = [
  { hrefLang: 'en', locale: 'en' },
  { hrefLang: 'zh-CN', locale: 'zh-CN' },
] as const

/**
 * Publish stable hreflang alternates for localized public pages.
 *
 * English remains the clean canonical path while Simplified Chinese uses the
 * existing `?locale=zh-CN` URL override, matching the client-side switcher and
 * avoiding a route explosion while the product is still early.
 */
export function createLocaleAlternateLinks(path: string): Array<LocaleAlternateLink> {
  return [
    ...localeAlternates.map(({ hrefLang, locale }) => ({
      href: locale === 'en' ? path : withLocaleSearch(path, locale),
      hrefLang,
      rel: 'alternate' as const,
    })),
    {
      href: path,
      hrefLang: 'x-default',
      rel: 'alternate' as const,
    },
  ]
}

function withLocaleSearch(path: string, locale: string) {
  const [pathname, query = ''] = path.split('?')
  const search = new URLSearchParams(query)
  search.set('locale', locale)

  return `${pathname}?${search.toString()}`
}
