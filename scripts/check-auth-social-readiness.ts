import { evaluateSocialAuthReadiness } from '#/lib/social-auth-readiness'

const report = evaluateSocialAuthReadiness(process.env)
const output = {
  object: 'auth_social_readiness',
  status: report.ready ? 'ready' : 'blocked',
  summary: report.summary,
  providers: report.providers,
  external_requests_performed: false,
  account_creation_attempted: false,
}

process.stdout.write(`${JSON.stringify(output)}\n`)
if (!report.ready) process.exitCode = 1
