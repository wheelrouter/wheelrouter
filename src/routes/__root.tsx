import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from '@tanstack/react-router'
import { ThemeProvider } from 'next-themes'
import { SiteHeader } from '#/components/site-header'
import { SiteFooter } from '#/components/site-footer'
import { CommandPalette } from '#/components/command-palette'
import { I18nProvider, LanguageSwitcher } from '#/lib/i18n'
import appCss from '../styles.css?url'

// Pages that render their own top chrome and must NOT get the shared SiteHeader.
// Everything else (models, providers, rankings, apps, pricing, …) gets it
// so users always have navigation back home.
const HEADER_HIDDEN_PREFIXES = [
  '/dashboard',
  '/workbench',
  '/chat',
  '/login',
  '/register',
  '/onboarding',
  '/docs',
]

function shouldHideHeader(pathname: string): boolean {
  if (pathname === '/') {
    return true
  }

  return HEADER_HIDDEN_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: 'WheelRouter',
      },
      {
        name: 'application-name',
        content: 'WheelRouter',
      },
      {
        property: 'og:site_name',
        content: 'WheelRouter',
      },
    ],
    links: [
      {
        rel: 'icon',
        type: 'image/svg+xml',
        href: '/brand/wheelrouter-mark-orange.svg?v=velocity-1',
      },
      {
        rel: 'apple-touch-icon',
        href: '/logo192.png?v=velocity-1',
      },
      {
        rel: 'manifest',
        href: '/manifest.json',
      },
      {
        rel: 'stylesheet',
        href: appCss,
      },
    ],
  }),
  component: RootApp,
  shellComponent: RootDocument,
})

function RootApp() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const standaloneDocs = pathname === '/docs' || pathname.startsWith('/docs/') || pathname === '/sdk' || pathname === '/api-reference'
  const hideHeader = shouldHideHeader(pathname) || standaloneDocs
  const referenceShell = ['/apps', '/rankings', '/enterprise', '/pricing', '/providers', '/providers/compare', '/fusion', '/spawn', '/labs/simulate-price'].includes(pathname)

  return (
    <I18nProvider>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      {!standaloneDocs && <LanguageSwitcher />}
      {!standaloneDocs && <CommandPalette />}
      {hideHeader ? (
        <Outlet />
      ) : (
        <>
          <SiteHeader compactMobile />
          <div className={referenceShell ? 'site-shell public-reference-shell' : 'site-shell'}>
            <Outlet />
          </div>
          <SiteFooter />
        </>
      )}
    </ThemeProvider>
    </I18nProvider>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
