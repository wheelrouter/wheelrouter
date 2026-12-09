import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectCloudflareWorkerSize, WORKER_GZIP_BUDGET_BYTES } from '../../scripts/check-cloudflare-worker-size'

const paths: string[] = []
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'worker-budget-'))
  paths.push(root)
  writeFileSync(join(root, 'index.js'), 'export default { fetch() { return new Response("ok") } }')
  return root
}
afterEach(() => {
  for (const path of paths.splice(0)) rmSync(path, { recursive: true, force: true })
})
describe('Worker packaging budget', () => {
  it('counts server modules, excluding maps and configuration', () => {
    const root = fixture()
    mkdirSync(join(root, 'assets'))
    writeFileSync(join(root, 'assets/module.js'), 'export const value = 1')
    writeFileSync(join(root, 'wrangler.json'), randomBytes(1000))
    writeFileSync(join(root, 'index.js.map'), randomBytes(1000))
    expect(inspectCloudflareWorkerSize(root)).toMatchObject({ ready: true, modules: 2 })
  })
  it('fails closed when incompressible code exceeds the budget', () => {
    const root = fixture()
    writeFileSync(join(root, 'large.js'), randomBytes(WORKER_GZIP_BUDGET_BYTES + 1024))
    expect(inspectCloudflareWorkerSize(root).ready).toBe(false)
  })
})
