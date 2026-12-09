import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it, vi } from 'vitest'

import {
  getLifecycleScriptNames,
  parseRunnerArgs,
  runPackageScript,
} from '../../scripts/run-package-script.mjs'

const rootDir = fileURLToPath(new URL('../..', import.meta.url))
const runnerPath = fileURLToPath(
  new URL('../../scripts/run-package-script.mjs', import.meta.url),
)

describe('package script lifecycle runner', () => {
  it('keeps --list as a script argument after the separator', () => {
    expect(parseRunnerArgs(['runtime-smokes:check', '--', '--list'])).toEqual({
      extraArgs: ['--list'],
      mode: 'run',
      scriptName: 'runtime-smokes:check',
    })
    expect(parseRunnerArgs(['--list'])).toEqual({
      extraArgs: [],
      mode: 'list',
      scriptName: null,
    })
  })

  it('rejects ambiguous positional arguments before the separator', () => {
    expect(() => parseRunnerArgs(['test', '--watch'])).toThrow(
      'Extra script arguments must follow --.',
    )
  })

  it('keeps the real start migration ahead of the server process', () => {
    const packageJson = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { scripts: Record<string, string> }

    expect(getLifecycleScriptNames('start', packageJson.scripts)).toEqual([
      'prestart',
      'start',
    ])
    expect(packageJson.scripts.prestart).toBe(
      'node scripts/apply-sql-migrations.mjs',
    )
  })

  it('runs pre, main, and post scripts in lifecycle order', () => {
    const calls: Array<{
      args: Array<string>
      event?: string
      script?: string
    }> = []
    const spawn = vi.fn((command, args, options) => {
      calls.push({
        args: [command, ...args],
        event: options.env.npm_lifecycle_event,
        script: options.env.npm_lifecycle_script,
      })
      return { status: 0 }
    })
    const scriptMap = {
      prestart: 'node migrate.mjs',
      start: 'node server.mjs',
      poststart: 'node verify.mjs',
    }

    expect(getLifecycleScriptNames('start', scriptMap)).toEqual([
      'prestart',
      'start',
      'poststart',
    ])
    expect(
      runPackageScript('start', ['--port', '4000'], { scriptMap, spawn }),
    ).toEqual({ status: 0 })
    expect(calls.map((call) => call.event)).toEqual([
      'prestart',
      'start',
      'poststart',
    ])
    expect(calls.map((call) => call.script)).toEqual([
      scriptMap.prestart,
      scriptMap.start,
      scriptMap.poststart,
    ])
    expect(calls[0]?.args.slice(-1)).toEqual(['migrate.mjs'])
    expect(calls[1]?.args.slice(-3)).toEqual(['server.mjs', '--port', '4000'])
    expect(calls[2]?.args.slice(-1)).toEqual(['verify.mjs'])
  })

  it('stops before the main script when prestart fails', () => {
    const spawn = vi.fn(() => ({ status: 7 }))

    expect(
      runPackageScript('start', [], {
        scriptMap: {
          prestart: 'node migrate.mjs',
          start: 'node server.mjs',
          poststart: 'node verify.mjs',
        },
        spawn,
      }),
    ).toEqual({ status: 7 })
    expect(spawn).toHaveBeenCalledTimes(1)
  })

  it('stops before poststart when the main script fails', () => {
    const spawn = vi
      .fn()
      .mockReturnValueOnce({ status: 0 })
      .mockReturnValueOnce({ status: 9 })

    expect(
      runPackageScript('start', [], {
        scriptMap: {
          prestart: 'node migrate.mjs',
          start: 'node server.mjs',
          poststart: 'node verify.mjs',
        },
        spawn,
      }),
    ).toEqual({ status: 9 })
    expect(spawn).toHaveBeenCalledTimes(2)
  })

  it('rejects a recursive package script chain before spawning', () => {
    const spawn = vi.fn(() => ({ status: 0 }))

    expect(() =>
      runPackageScript('test', [], {
        env: {
          AI_GATEWAY_PACKAGE_SCRIPT_STACK: JSON.stringify(['release:check', 'test']),
        },
        scriptMap: { test: 'node test.mjs' },
        spawn,
      }),
    ).toThrow('Recursive package script chain: release:check -> test -> test')
    expect(spawn).not.toHaveBeenCalled()
  })

  it('keeps injected PATH entries unique', () => {
    const calls: Array<NodeJS.ProcessEnv> = []
    const spawn = vi.fn((_command, _args, options) => {
      calls.push(options.env)
      return { status: 0 }
    })

    expect(
      runPackageScript('test', [], {
        env: { PATH: ['/usr/bin', '/usr/bin'].join(delimiter) },
        scriptMap: { test: 'node test.mjs' },
        spawn,
      }),
    ).toEqual({ status: 0 })

    const pathEntries = calls[0]?.PATH?.split(delimiter) ?? []
    expect(pathEntries).toEqual([...new Set(pathEntries)])
  })

  it('runs a pinned dependency with an empty system PATH', () => {
    const result = runRunner(
      ['package-script-runner:probe', '--', 'echo', 'empty-path'],
      { PATH: '' },
    )

    expect(result.status, subprocessFailure(result)).toBe(0)
    expect(result.stdout).toContain(
      'PACKAGE_SCRIPT_RUNNER_PROBE ["empty-path"]',
    )
  }, 20_000)

  it('forwards --list to the target script in a real subprocess', () => {
    const result = runRunner([
      'package-script-runner:probe',
      '--',
      'echo',
      '--list',
    ])

    expect(result.status, subprocessFailure(result)).toBe(0)
    expect(result.stdout).toContain('PACKAGE_SCRIPT_RUNNER_PROBE ["--list"]')
  }, 20_000)

  it('reports a recursive chain in a real subprocess', () => {
    const result = runRunner([
      'package-script-runner:probe',
      '--',
      'recurse',
    ])

    expect(result.status, subprocessFailure(result)).toBe(1)
    expect(result.stderr).toContain(
      'Recursive package script chain: package-script-runner:probe -> package-script-runner:probe',
    )
    expect(result.stderr).not.toContain('exceeded its depth limit')
  }, 20_000)
})

function runRunner(args: Array<string>, env: NodeJS.ProcessEnv = {}) {
  const inheritedEnv = { ...process.env }
  delete inheritedEnv.AI_GATEWAY_PACKAGE_SCRIPT_STACK

  return spawnSync(process.execPath, [runnerPath, ...args], {
    cwd: rootDir,
    encoding: 'utf8',
    env: { ...inheritedEnv, ...env },
    timeout: 20_000,
  })
}

function subprocessFailure(result: ReturnType<typeof runRunner>) {
  return [result.error?.message, result.stderr].filter(Boolean).join('\n')
}
