type RouteNext = () => Promise<Response> | Response

export function wantsOpenRouterJson(request: Request) {
  const url = new URL(request.url)
  const accept = request.headers.get('accept')?.toLowerCase() ?? ''
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? ''
  const authorization = request.headers.get('authorization')

  // OpenRouter exposes API endpoints at root paths that can overlap with
  // product pages in a combined app. Prefer the web page for normal browser
  // navigation, but honor explicit API signals from SDKs, curl, feed readers,
  // and clients.
  return (
    url.searchParams.get('format') === 'json' ||
    url.searchParams.get('use_rss') === 'true' ||
    url.searchParams.get('use_rss') === '1' ||
    accept.includes('application/json') ||
    accept.includes('application/rss+xml') ||
    contentType.includes('application/json') ||
    authorization?.toLowerCase().startsWith('bearer ') === true
  )
}

export function continueToWebPage(next: RouteNext) {
  return next()
}
