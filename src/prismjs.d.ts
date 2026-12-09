// prismjs ships no bundled types and we don't want an extra @types install.
// Minimal ambient surface for the bits we use (highlight + grammar registry),
// plus a wildcard for the side-effect language component modules.
declare module 'prismjs' {
  const Prism: {
    highlight(code: string, grammar: unknown, language: string): string
    languages: Record<string, unknown>
  }
  export default Prism
}

declare module 'prismjs/components/*'
