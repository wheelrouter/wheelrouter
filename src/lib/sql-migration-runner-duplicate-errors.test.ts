import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

const rootDir = resolve(import.meta.dirname, '../..')
const tsxImport = fileURLToPath(import.meta.resolve('tsx'))
const migrationFile = '0000_mysterious_hairball.sql'
const migrationSql = 'create table duplicate_target (id text primary key);'
const temporaryDirectories: string[] = []

const runners = [
  {
    args: ['--import', tsxImport, resolve(rootDir, 'scripts/apply-sql-migrations.ts')],
    name: 'TypeScript runner',
  },
  {
    args: [resolve(rootDir, 'scripts/apply-sql-migrations.mjs')],
    name: 'production runner',
  },
] as const

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function runWithFakePostgres(
  runner: (typeof runners)[number],
  options: { appliedChecksum?: string; duplicateCode?: string },
) {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'migration-runner-duplicate-'))
  temporaryDirectories.push(fixtureRoot)
  mkdirSync(join(fixtureRoot, 'drizzle'))
  writeFileSync(join(fixtureRoot, 'drizzle', migrationFile), migrationSql)

  const queryLog = join(fixtureRoot, 'queries.jsonl')
  const fakePgModule = join(fixtureRoot, 'fake-pg.mjs')
  const hookModule = join(fixtureRoot, 'register-pg-hook.mjs')
  writeFileSync(
    fakePgModule,
    `import { appendFileSync } from 'node:fs'
export class Client {
  async connect() {}
  async end() {}
  async query(query, params) {
    const text = String(query).trim()
    appendFileSync(process.env.FAKE_PG_QUERY_LOG, JSON.stringify({ params, text }) + '\\n')
    if (text.startsWith('select "checksum"')) {
      const checksum = process.env.FAKE_APPLIED_CHECKSUM
      return checksum ? { rowCount: 1, rows: [{ checksum }] } : { rowCount: 0, rows: [] }
    }
    if (text === ${JSON.stringify(migrationSql)}) {
      const error = new Error('fixture duplicate object')
      error.code = process.env.FAKE_DUPLICATE_CODE
      throw error
    }
    return { rowCount: 1, rows: [] }
  }
}
`,
  )
  writeFileSync(
    hookModule,
    `import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'pg') {
      return { shortCircuit: true, url: pathToFileURL(process.env.FAKE_PG_MODULE).href }
    }
    return nextResolve(specifier, context)
  },
})
`,
  )

  const result = spawnSync(
    process.execPath,
    ['--import', hookModule, ...runner.args],
    {
      cwd: fixtureRoot,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: '',
        FAKE_APPLIED_CHECKSUM: options.appliedChecksum ?? '',
        FAKE_DUPLICATE_CODE: options.duplicateCode ?? '',
        FAKE_PG_MODULE: fakePgModule,
        FAKE_PG_QUERY_LOG: queryLog,
        MIGRATION_DATABASE_URL: 'postgresql://fixture@127.0.0.1:1/fixture',
        MIGRATION_FILES: migrationFile,
        NODE_ENV: 'test',
      },
    },
  )

  if (!existsSync(queryLog)) {
    throw new Error(
      `fake PostgreSQL module was not loaded: ${result.stdout}${result.stderr}`,
    )
  }

  const queries = readFileSync(queryLog, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { params?: unknown[]; text: string })

  return { queries, result }
}

describe('SQL migration runner duplicate-object handling', () => {
  for (const runner of runners) {
    it.each(['42P07', '42701', '42710'])(
      `${runner.name} fails closed on unrecorded PostgreSQL error %s`,
      (duplicateCode) => {
        const { queries, result } = runWithFakePostgres(runner, {
          duplicateCode,
        })
        const queryTexts = queries.map((query) => query.text)
        const output = result.stdout + result.stderr

        expect(result.status).not.toBe(0)
        expect(queryTexts).toContain(migrationSql)
        expect(queryTexts).toContain('rollback')
        expect(queryTexts).not.toContain('commit')
        expect(queryTexts.some((query) => query.startsWith('insert into "_ai_gateway_migrations"'))).toBe(false)
        expect(output).not.toContain('Skipped already-applied statement')
      },
    )

    it(`${runner.name} skips only a recorded migration with the exact checksum`, () => {
      const checksum = createHash('sha256').update(migrationSql).digest('hex')
      const { queries, result } = runWithFakePostgres(runner, {
        appliedChecksum: checksum,
      })
      const queryTexts = queries.map((query) => query.text)

      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain(`Skipped applied migration ${migrationFile}`)
      expect(queryTexts).not.toContain(migrationSql)
      expect(queryTexts.some((query) => query.startsWith('insert into "_ai_gateway_migrations"'))).toBe(false)
    })
  }
})
