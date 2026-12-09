import { createServerFn } from '@tanstack/react-start'

export const getDataPolicy = createServerFn({ method: 'GET' }).handler(async () => {
  const { getDataPolicyForCurrentUser } = await import('#/lib/data-policy.server')
  return getDataPolicyForCurrentUser()
})

export const updateDataPolicy = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      zdrNonFrontier?: boolean
      zdrAnthropic?: boolean
      zdrOpenAI?: boolean
      zdrGoogle?: boolean
      paidTrain?: boolean
      freeTrain?: boolean
      freePublish?: boolean
      discount?: boolean
      allowedProviders?: Array<string>
      ignoredProviders?: Array<string>
      promptInjectionAllowlist?: Array<string>
    }) => input,
  )
  .handler(async ({ data }) => {
    const { updateDataPolicyForCurrentUser } = await import(
      '#/lib/data-policy.server'
    )
    return updateDataPolicyForCurrentUser(data)
  })
