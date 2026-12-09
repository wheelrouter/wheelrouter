import assert from 'node:assert/strict'

import {
  evaluateFusionPersistencePreflight,
  serializeFusionPersistencePreflight,
} from './fusion-persistence-postgres-preflight'

const missing = evaluateFusionPersistencePreflight({})
assert.deepEqual(missing, {
  app: 'loopback',
  blocker: { code: 'missing_explicit_database_url' },
  database: 'unconfigured',
  status: 'blocked',
})

const unsafeDatabase = evaluateFusionPersistencePreflight({
  FUSION_PERSISTENCE_DATABASE_URL: 'postgresql://user:secret@db.example.com/production',
})
assert.deepEqual(unsafeDatabase, {
  app: 'loopback',
  blocker: { code: 'unsafe_local_target', target: 'database' },
  database: 'unsafe',
  status: 'blocked',
})
assert.equal(JSON.stringify(serializeFusionPersistencePreflight(unsafeDatabase)).includes('secret'), false)

const unsafeApplication = evaluateFusionPersistencePreflight({
  DATABASE_URL: 'postgresql://postgres@localhost:55479/fusion_test',
  SMOKE_BASE_URL: 'https://gateway.example.com',
})
assert.deepEqual(unsafeApplication, {
  app: 'unsafe',
  blocker: { code: 'unsafe_local_target', target: 'application' },
  database: 'explicit_loopback_test_or_preview',
  status: 'blocked',
})

const ready = evaluateFusionPersistencePreflight({
  FUSION_PERSISTENCE_DATABASE_URL: 'postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview',
})
assert.equal(ready.status, 'ready_to_attempt_local_acceptance')
if (ready.status === 'ready_to_attempt_local_acceptance') {
  assert.equal(ready.source, 'FUSION_PERSISTENCE_DATABASE_URL')
}
assert.deepEqual(serializeFusionPersistencePreflight(ready), {
  database: 'explicit_loopback_test_or_preview',
  database_connections: 0,
  mode: 'preflight',
  object: 'fusion_persistence_postgres_smoke',
  provider_requests: 0,
  ready: true,
  status: 'ready_to_attempt_local_acceptance',
  target: {
    application: 'loopback',
    database_configuration_source: 'FUSION_PERSISTENCE_DATABASE_URL',
  },
})

process.stdout.write('fusion persistence postgres preflight self-test passed\n')
