import type { SocialProvider } from 'better-auth/social-providers'

const supportedSocialProviders = ['google', 'github', 'wechat', 'slack'] as const

export function getConfiguredSocialProviders(): SocialProvider[] {
  const raw = import.meta.env.VITE_AUTH_SOCIAL_PROVIDERS as string | undefined

  if (!raw) {
    return []
  }

  return raw
    .split(',')
    .map((provider: string) => provider.trim().toLowerCase())
    .filter((provider): provider is (typeof supportedSocialProviders)[number] =>
      supportedSocialProviders.includes(
        provider as (typeof supportedSocialProviders)[number],
      ),
    ) as SocialProvider[]
}
