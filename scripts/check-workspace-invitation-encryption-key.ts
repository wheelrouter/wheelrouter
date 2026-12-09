const key = process.env.WORKSPACE_INVITATION_ENCRYPTION_KEY?.trim()
const production = process.env.NODE_ENV === 'production'

const result = {
  configured: Boolean(key),
  object: 'workspace_invitation_encryption_key_readiness',
  production,
  ready: !production || Boolean(key),
}

process.stdout.write(`${JSON.stringify(result)}\n`)
if (!result.ready) process.exitCode = 2
