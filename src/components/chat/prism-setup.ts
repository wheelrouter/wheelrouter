// prismjs's `prismjs/components/prism-*` grammar files are authored as browser
// scripts that reference a bare global `Prism`. Under the production ESM SSR
// bundle there is no global `Prism`, so importing those grammar files throws
// `ReferenceError: Prism is not defined` at module-load time — which crashes
// server rendering and returns 502 for every page.
//
// Assigning `globalThis.Prism` here — in a module that Markdown.tsx imports
// BEFORE the grammar side-effect imports — makes that bare reference resolve:
// properties of the global object are reachable as unqualified identifiers even
// in ESM strict mode. ESM evaluates imported modules in source order, so this
// runs before any `prismjs/components/prism-*` file executes.
import Prism from 'prismjs'

;(globalThis as unknown as { Prism?: typeof Prism }).Prism = Prism

export default Prism
