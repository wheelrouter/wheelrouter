import { createServerFn } from '@tanstack/react-start'

export type { PersonalOnboardingReadiness } from '#/lib/personal-onboarding-readiness.server'

export const getPersonalOnboardingReadiness = createServerFn({
  method: 'GET',
}).handler(async () => {
  const [{ getPersonalOnboardingReadinessForUser }, { readCurrentSession }] =
    await Promise.all([
      import('#/lib/personal-onboarding-readiness.server'),
      import('#/lib/session.server'),
    ])
  const session = await readCurrentSession()

  if (!session) {
    return null
  }

  return getPersonalOnboardingReadinessForUser(session.user)
})
