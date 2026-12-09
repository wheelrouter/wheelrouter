export type DeveloperAppVisibility =
  | {
      isPublic: boolean
      provided: boolean
      valid: true
    }
  | {
      valid: false
    }

export function parseDeveloperAppVisibility(
  input: unknown,
): DeveloperAppVisibility {
  if (input === undefined) {
    return {
      isPublic: false,
      provided: false,
      valid: true,
    }
  }

  if (typeof input !== 'boolean') {
    return { valid: false }
  }

  return {
    isPublic: input,
    provided: true,
    valid: true,
  }
}

export function buildDeveloperAppVisibilityUpdate(
  visibility: Extract<DeveloperAppVisibility, { valid: true }>,
  optedInAt = new Date(),
) {
  return visibility.provided
    ? {
        isPublic: visibility.isPublic,
        publicOptInAt: visibility.isPublic ? optedInAt : null,
      }
    : {}
}
