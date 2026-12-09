export function buildLocaleHref(location: { pathname: string; searchStr: string; hash: string }, locale: 'en' | 'zh-CN') {
  const search = new URLSearchParams(location.searchStr)
  search.set('locale', locale)
  const hash = location.hash.replace(/^#/, '')
  return `${location.pathname || '/'}?${search.toString()}${hash ? `#${hash}` : ''}`
}
