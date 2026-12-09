export type AuthEntryErrorCode = 'invitation_required' | 'generic'

const INVITATION_REQUIRED_MESSAGE = 'an invitation is required to create an account'

function normalizeCallbackError(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .replace(/[.!]+$/g, '')
}

export function parseAuthEntryErrorFromUrl(
  input: string | URL,
): AuthEntryErrorCode | null {
  const url = input instanceof URL
    ? input
    : new URL(input, 'https://auth-entry.invalid')

  if (!url.searchParams.has('error')) return null

  return normalizeCallbackError(url.searchParams.get('error') ?? '')
    === INVITATION_REQUIRED_MESSAGE
    ? 'invitation_required'
    : 'generic'
}
