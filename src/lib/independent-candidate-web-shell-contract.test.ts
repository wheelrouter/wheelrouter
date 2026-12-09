import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const webRoot = join(process.cwd(), 'services/independent-candidate/web')

function sourceFiles(path: string): string[] {
  return readdirSync(path).flatMap((name) => {
    const child = join(path, name)
    return statSync(child).isDirectory() ? sourceFiles(child) : [child]
  })
}

describe('independent candidate React shell boundary', () => {
  it('has a standalone build root and never imports the existing application', () => {
    const viteConfig = readFileSync(join(webRoot, 'vite.config.ts'), 'utf8')
    const packageJson = JSON.parse(readFileSync(join(webRoot, 'package.json'), 'utf8')) as {
      private?: boolean
      name?: string
    }
    const source = sourceFiles(join(webRoot, 'src'))
      .filter((path) => !path.endsWith('.test.ts'))
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n')

    expect(packageJson).toMatchObject({
      name: '@wheelrouter/independent-candidate-web',
      private: true,
    })
    expect(viteConfig).toContain('root: candidateWebRoot')
    expect(viteConfig).not.toContain('../../../vite.config')
    expect(source).not.toMatch(/from ['"][#@]\//)
    expect(source).not.toContain('localStorage')
    expect(source).not.toContain('sessionStorage')
    expect(source).not.toContain('document.cookie')
  })

  it('keeps the shell read-only and visibly fail-closed', () => {
    const app = readFileSync(join(webRoot, 'src/App.tsx'), 'utf8')
    const runtime = readFileSync(join(webRoot, 'src/runtime-status.ts'), 'utf8')
    const combined = `${app}\n${runtime}`

    expect(app).toContain('Not ready')
    expect(app).toContain('No account, session, ledger, storage, payment, or provider capability is connected.')
    expect(runtime).toContain("const endpointPaths = ['/healthz', '/readyz', '/version'] as const")
    expect(runtime).toContain("method: 'GET'")
    expect(runtime).toContain("credentials: 'omit'")
    expect(runtime).toContain('RUNTIME_OBSERVATION_TIMEOUT_MS = 2_500')
    expect(runtime).toContain('signal: controller.signal')
    expect(runtime).toContain("path === '/readyz' && response.status === 503")
    expect(app).toContain('activeRequest.current?.abort()')
    expect(app).toContain('disabled={isRefreshing}')
    expect(app).toContain('aria-busy={isRefreshing}')
    expect(combined).not.toMatch(/\b(POST|PUT|PATCH|DELETE)\b/)
    expect(combined).not.toMatch(/stripe|provider-adapters|usage\.server|db\/schema/i)
  })
})
