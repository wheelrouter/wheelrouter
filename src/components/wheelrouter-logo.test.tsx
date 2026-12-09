import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WheelRouterMark } from './wheelrouter-logo'

describe('approved Velocity brand', () => {
  it('renders the orange tyre with three speed cuts', () => {
    const markup = renderToStaticMarkup(<WheelRouterMark size={32} />)
    expect(markup).toContain('fill="#f06424"')
    expect(markup).toContain('M0 44H46M0 64H37M0 84H41')
    expect(markup).toContain('width="32"')
    expect(markup).toContain('aria-hidden="true"')
  })

  it('gives header and footer independent masks', () => {
    const markup = renderToStaticMarkup(<><WheelRouterMark /><WheelRouterMark /></>)
    const ids = [...markup.matchAll(/<mask id="([^"]+)"/g)].map(match => match[1])
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    for (const id of ids) expect(markup).toContain(`mask="url(#${id})"`)
  })
})
