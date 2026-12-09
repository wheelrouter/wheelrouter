import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const read = (path: string) => readFileSync(join(root, path), 'utf8')

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

describe('WheelRouter public brand', () => {
  it('names the installable app and page metadata consistently', () => {
    expect(JSON.parse(read('public/manifest.json'))).toMatchObject({
      name: 'WheelRouter',
      short_name: 'WheelRouter',
    })
    expect(read('src/routes/__root.tsx')).toContain("title: 'WheelRouter'")
    expect(read('src/routes/__root.tsx')).toContain("name: 'application-name'")
    expect(read('src/routes/__root.tsx')).toContain("href: '/manifest.json'")
    expect(read('src/routes/index.tsx')).toContain("title: 'WheelRouter'")
  })

  it('does not leave the retired brand in application-owned source copy', () => {
    // External catalog snapshots keep their original third-party names.
    const remaining = sourceFiles(join(root, 'src'))
      .filter((path) => readFileSync(path, 'utf8').includes('AI Gateway'))
      .map((path) => relative(root, path))
    expect(remaining).toEqual([])
  })

  it('uses the canonical package and Worker names while preserving legacy client identifiers', () => {
    expect(JSON.parse(read('package.json')).name).toBe('wheelrouter')
    expect(JSON.parse(read('wrangler.jsonc')).name).toBe('wheelrouter')
    expect(read('src/components/models/ModelAliasDetail.tsx')).toContain('AI_GATEWAY_API_KEY')
    expect(read('src/components/docs/CookbookDocument.tsx')).toContain('AI_GATEWAY_BASE_URL')
    expect(read('src/components/apps/openrouter-apps.snapshot.json')).toContain('Eastman AI Gateway')
  })
})
