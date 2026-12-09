// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

const styles = readFileSync('src/styles.css', 'utf8')
const menuRule = styles.match(/\.site-header-avatar-menu \{[^}]+\}/)?.[0]
const contextStyles = readFileSync('src/components/workspace-pages.css', 'utf8')

afterEach(() => { document.body.innerHTML = ''; document.head.innerHTML = '' })

function menuIn(context: boolean) {
  const style = document.createElement('style')
  style.textContent = `${menuRule}\n${contextStyles}`
  document.head.append(style)
  document.body.innerHTML = `<div class="dashboard-shell"><header class="site-header"><div class="${context ? 'site-workspace-context' : 'public-account-context'}"><div class="site-header-avatar-wrap"><div class="site-header-avatar-menu"></div></div></div></header></div>`
  return getComputedStyle(document.querySelector('.site-header-avatar-menu')!)
}

describe('account dropdown placement', () => {
  it('anchors the left-side workspace account menu to the trigger left edge', () => {
    const css = menuIn(true)
    expect(css.left).toBe('0px')
    expect(css.right).toBe('auto')
  })
  it('preserves right alignment for the public header account menu', () => {
    expect(menuIn(false).right).toBe('0px')
  })
})
