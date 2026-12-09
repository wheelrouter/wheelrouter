import { createServerFn } from '@tanstack/react-start'

export const getPreferences = createServerFn({ method: 'GET' }).handler(async () => {
  const { getPreferencesForCurrentUser } = await import('#/lib/preferences.server')
  return getPreferencesForCurrentUser()
})

export const updatePreferences = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      analyticsCookies?: boolean
      lowBalanceAlerts?: boolean
      chatCompletionNotifications?: boolean
      dateFormat?: string
    }) => input,
  )
  .handler(async ({ data }) => {
    const { updatePreferencesForCurrentUser } = await import('#/lib/preferences.server')
    return updatePreferencesForCurrentUser(data)
  })
