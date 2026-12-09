export type ManagedNativeBindingConfig =
  | { enabled: false }
  | { enabled: true; secret: string }

const PLACEHOLDER_SECRET = /(replace-with|change-?me|placeholder|example)/i

/** Lost-header repair is a privileged, separately enabled operator action. */
export function readManagedNativeBindingConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ManagedNativeBindingConfig {
  const enabled = environment.MANAGED_NATIVE_BINDING_ENABLED?.trim().toLowerCase()
  if (enabled === undefined || enabled === '' || enabled === 'false') return { enabled: false }
  if (enabled !== 'true') throw new Error('MANAGED_NATIVE_BINDING_ENABLED must be true or false')
  if (environment.SUB2API_MANAGED_ENABLED?.trim().toLowerCase() !== 'true') {
    throw new Error('MANAGED_NATIVE_BINDING_ENABLED requires SUB2API_MANAGED_ENABLED=true')
  }
  const secret = environment.MANAGED_NATIVE_BINDING_SECRET?.trim() ?? ''
  if (secret.length < 32 || PLACEHOLDER_SECRET.test(secret)) {
    throw new Error('MANAGED_NATIVE_BINDING_SECRET must be a non-placeholder secret of at least 32 characters')
  }
  return { enabled: true, secret }
}
