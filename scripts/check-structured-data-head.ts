import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const routeFiles = await listTsxFiles('src/routes')

const violations: string[] = []

for (const file of routeFiles) {
  const source = await readFile(join(process.cwd(), file), 'utf8')
  const matches = findMetaBlocks(source)

  for (const block of matches) {
    if (!block.text.includes('application/ld+json')) {
      continue
    }

    const line = source.slice(0, block.index).split('\n').length
    violations.push(`${file}:${line}`)
  }
}

if (violations.length > 0) {
  throw new Error(
    [
      'JSON-LD structured data must be declared in head.scripts, not head.meta.',
      ...violations.map((location) => `- ${location}`),
    ].join('\n'),
  )
}

console.log('Structured data head check passed: JSON-LD uses head.scripts.')

async function listTsxFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name)

      if (entry.isDirectory()) {
        return listTsxFiles(path)
      }

      return entry.isFile() && entry.name.endsWith('.tsx') ? [path] : []
    }),
  )

  return files.flat().sort()
}

function findMetaBlocks(source: string) {
  const blocks: Array<{ index: number; text: string }> = []
  const metaPattern = /meta:\s*\[/g
  let match: RegExpExecArray | null

  while ((match = metaPattern.exec(source)) !== null) {
    const start = match.index
    const arrayStart = source.indexOf('[', start)
    const arrayEnd = findMatchingBracket(source, arrayStart)

    if (arrayEnd === -1) {
      continue
    }

    blocks.push({
      index: start,
      text: source.slice(start, arrayEnd + 1),
    })
    metaPattern.lastIndex = arrayEnd + 1
  }

  return blocks
}

function findMatchingBracket(source: string, start: number) {
  let depth = 0
  let quote: '"' | "'" | '`' | null = null
  let escaped = false

  for (let index = start; index < source.length; index += 1) {
    const char = source[index]

    if (quote) {
      if (escaped) {
        escaped = false
        continue
      }

      if (char === '\\') {
        escaped = true
        continue
      }

      if (char === quote) {
        quote = null
      }

      continue
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char
      continue
    }

    if (char === '[') {
      depth += 1
    }

    if (char === ']') {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }

  return -1
}
