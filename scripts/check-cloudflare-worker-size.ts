import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export const WORKER_GZIP_BUDGET_BYTES = 3 * 1024 * 1024

/** Conservative sum of individually compressed server modules. Static client
 * assets and source maps are not part of this Worker code budget. */
export function inspectCloudflareWorkerSize(directory: string) {
  if (!statSync(join(directory, 'index.js')).isFile()) throw new Error('missing_worker_entry')
  let modules = 0
  let gzipBytes = 0
  function visit(path: string) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('unexpected_worker_symlink')
      const file = join(path, entry.name)
      if (entry.isDirectory()) visit(file)
      else if (entry.isFile() && entry.name !== 'wrangler.json' && !entry.name.endsWith('.map')) {
        modules++
        gzipBytes += gzipSync(readFileSync(file)).byteLength
      }
    }
  }
  visit(directory)
  return {
    object: 'cloudflare_worker_size_check',
    ready: modules > 0 && gzipBytes <= WORKER_GZIP_BUDGET_BYTES,
    modules,
    gzip_bytes: gzipBytes,
    gzip_budget_bytes: WORKER_GZIP_BUDGET_BYTES,
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = inspectCloudflareWorkerSize('dist/server')
    console.log(JSON.stringify(result))
    if (!result.ready) process.exitCode = 1
  } catch {
    console.error(JSON.stringify({ ready: false, issue: 'worker_size_inspection_failed' }))
    process.exitCode = 1
  }
}
