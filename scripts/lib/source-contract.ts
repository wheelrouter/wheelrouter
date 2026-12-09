import ts from 'typescript'

const cache = new Map<string, string>()

function tokens(source: string): string {
  const cached = cache.get(source)
  if (cached !== undefined) return cached
  // Parsing is needed to recover literals after interpolated SQL templates;
  // a standalone scanner cannot resume TemplateTail context by itself.
  const file = ts.createSourceFile('contract.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const literals: Array<{ start: number; end: number; value: string }> = []
  function visit(node: ts.Node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      literals.push({
        start: node.getStart(file),
        end: node.end,
        value: `§${Buffer.from(node.text).toString('base64')}§`,
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  literals.sort((left, right) => left.start - right.start)
  let cursor = 0
  let protectedSource = ''
  for (const literal of literals) {
    protectedSource += source.slice(cursor, literal.start) + literal.value
    cursor = literal.end
  }
  protectedSource += source.slice(cursor)
  const normalized = protectedSource.replace(/,\s*([)\]}])/g, '$1').replace(/\s+/g, '')
  if (cache.size >= 32) cache.clear()
  cache.set(source, normalized)
  return normalized
}

/** Source-fragment check only, not proof of runtime behavior. Ignore formatter
 * trivia while retaining string values, identifiers and operators exactly. */
export function containsSourceFragment(source: string, fragment: string): boolean {
  if (source.includes(fragment)) return true
  const normalizedFragment = tokens(fragment)
  return normalizedFragment.length > 0 && tokens(source).includes(normalizedFragment)
}
