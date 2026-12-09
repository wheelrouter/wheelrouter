import { useState, type ReactNode } from 'react'
import { marked } from 'marked'
import { Check, Copy } from 'lucide-react'
// Imports prismjs AND assigns globalThis.Prism before the grammar side-effect
// imports below run, so they don't throw "Prism is not defined" under SSR.
import Prism from './prism-setup'
// Side-effect imports register grammars onto Prism. Order matters: dependent
// grammars (typescript/jsx/tsx) must load after their base (javascript/markup).
import 'prismjs/components/prism-markup'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-clike'
import 'prismjs/components/prism-javascript'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-tsx'
import 'prismjs/components/prism-python'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-bash'
import 'prismjs/components/prism-sql'
import 'prismjs/components/prism-yaml'
import 'prismjs/components/prism-go'
import 'prismjs/components/prism-rust'
import 'prismjs/components/prism-java'

import { useI18n } from '#/lib/i18n'

// Map common fence aliases to the grammars we actually registered above.
const LANG_ALIAS: Record<string, string> = {
  golang: 'go',
  html: 'markup',
  js: 'javascript',
  jsonc: 'json',
  py: 'python',
  rs: 'rust',
  sh: 'bash',
  shell: 'bash',
  ts: 'typescript',
  xml: 'markup',
  yml: 'yaml',
  zsh: 'bash',
}

/**
 * Syntax-highlight `code` with Prism. Prism escapes the input before adding its
 * own `<span class="token …">` markup, so the returned HTML is safe to inject.
 * Returns null when we have no grammar for the language (caller renders plain).
 */
function highlight(code: string, lang?: string): { html: string; lang: string } | null {
  if (!lang) return null
  const key = lang.toLowerCase()
  const resolved = LANG_ALIAS[key] ?? key
  const grammar = Prism.languages[resolved]
  if (!grammar) return null
  return { html: Prism.highlight(code, grammar, resolved), lang: resolved }
}

/**
 * Lightweight, dependency-safe markdown renderer for chat messages.
 *
 * We parse with marked's lexer and render the token tree into React elements
 * ourselves rather than using `marked.parse()` + `dangerouslySetInnerHTML`.
 * That keeps assistant/user content XSS-safe by construction (no raw HTML is
 * ever injected) without pulling in a sanitizer dependency. Covers the markdown
 * AI chat actually emits: headings, bold/italic, inline code, fenced code
 * blocks, links, ordered/unordered lists, blockquotes and paragraphs.
 *
 * `marked` token shapes are loosely typed here — this is the documented adapter
 * boundary between the markdown lexer and our render tree.
 */
type Token = any // eslint-disable-line @typescript-eslint/no-explicit-any

function renderInline(tokens: Array<Token> | undefined, keyPrefix: string): ReactNode {
  if (!tokens) return null

  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`

    switch (token.type) {
      case 'strong':
        return <strong key={key}>{renderInline(token.tokens, key) ?? token.text}</strong>
      case 'em':
        return <em key={key}>{renderInline(token.tokens, key) ?? token.text}</em>
      case 'del':
        return <del key={key}>{renderInline(token.tokens, key) ?? token.text}</del>
      case 'codespan':
        return <code key={key} className="chat-md-inline-code">{token.text}</code>
      case 'br':
        return <br key={key} />
      case 'link':
        return (
          <a key={key} href={token.href} rel="noopener noreferrer" target="_blank">
            {renderInline(token.tokens, key) ?? token.text}
          </a>
        )
      case 'text':
        return token.tokens ? (
          <span key={key}>{renderInline(token.tokens, key)}</span>
        ) : (
          token.text
        )
      default:
        return token.text ?? null
    }
  })
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  function copy() {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const highlighted = highlight(code, lang)

  return (
    <div className="chat-md-codeblock" data-chat-md-codeblock="true">
      <div className="chat-md-codeblock-head">
        <span className="chat-md-codeblock-lang">{lang || 'text'}</span>
        <button
          aria-label={t('chat.copyCode')}
          className="chat-md-codeblock-copy"
          onClick={copy}
          type="button"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? t('chat.copied') : t('chat.copy')}</span>
        </button>
      </div>
      <pre>
        {highlighted ? (
          // Safe: Prism escapes `code` and only adds its own token spans.
          <code
            className={`language-${highlighted.lang}`}
            dangerouslySetInnerHTML={{ __html: highlighted.html }}
          />
        ) : (
          <code>{code}</code>
        )}
      </pre>
    </div>
  )
}

function renderBlocks(tokens: Array<Token>, keyPrefix: string): ReactNode {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`

    switch (token.type) {
      case 'heading': {
        const Tag = (`h${Math.min(token.depth + 1, 6)}` as 'h2')
        return <Tag key={key}>{renderInline(token.tokens, key)}</Tag>
      }
      case 'paragraph':
        return <p key={key}>{renderInline(token.tokens, key)}</p>
      case 'text':
        return token.tokens ? (
          <p key={key}>{renderInline(token.tokens, key)}</p>
        ) : (
          <p key={key}>{token.text}</p>
        )
      case 'code':
        return <CodeBlock code={token.text} key={key} lang={token.lang} />
      case 'blockquote':
        return <blockquote key={key}>{renderBlocks(token.tokens, key)}</blockquote>
      case 'list': {
        const items = token.items.map((item: Token, itemIndex: number) => (
          <li key={`${key}-li-${itemIndex}`}>{renderBlocks(item.tokens, `${key}-li-${itemIndex}`)}</li>
        ))
        return token.ordered ? (
          <ol key={key} start={token.start || 1}>{items}</ol>
        ) : (
          <ul key={key}>{items}</ul>
        )
      }
      case 'table':
        return (
          <div className="chat-md-table-wrap" key={key}>
            <table>
              <thead>
                <tr>
                  {token.header.map((cell: Token, cellIndex: number) => (
                    <th
                      key={`${key}-h-${cellIndex}`}
                      style={token.align[cellIndex] ? { textAlign: token.align[cellIndex] } : undefined}
                    >
                      {renderInline(cell.tokens, `${key}-h-${cellIndex}`) ?? cell.text}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {token.rows.map((row: Array<Token>, rowIndex: number) => (
                  <tr key={`${key}-r-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      <td
                        key={`${key}-r-${rowIndex}-${cellIndex}`}
                        style={token.align[cellIndex] ? { textAlign: token.align[cellIndex] } : undefined}
                      >
                        {renderInline(cell.tokens, `${key}-r-${rowIndex}-${cellIndex}`) ?? cell.text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      case 'hr':
        return <hr key={key} />
      case 'space':
        return null
      default:
        // Unknown/raw-html tokens render as escaped text, never as HTML.
        return token.text ? <p key={key}>{token.text}</p> : null
    }
  })
}

export function Markdown({ content }: { content: string }) {
  const tokens = marked.lexer(content)

  return <div className="chat-md">{renderBlocks(tokens as Array<Token>, 'md')}</div>
}
