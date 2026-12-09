export type StripeAcceptanceCapability =
  | 'native-checkout'
  | 'saved-card-off-session'

const ACCEPTED_REFERENCE =
  /^stripe:acceptance:(test|live):(native-checkout|saved-card-off-session):v1:([a-z2-7]{26,52})$/

export function readCompletedStripeAcceptanceRef(
  value: string | undefined,
  name: string,
  expectedEnvironment: 'test' | 'live',
  expectedCapability: StripeAcceptanceCapability,
) {
  const normalized = value?.trim() ?? ''
  const match = ACCEPTED_REFERENCE.exec(normalized)
  if (
    !match ||
    match[1] !== expectedEnvironment ||
    match[2] !== expectedCapability
  ) {
    throw new Error(
      `${name} must identify completed acceptance evidence for ${expectedEnvironment} ${expectedCapability}`,
    )
  }
  return normalized
}
