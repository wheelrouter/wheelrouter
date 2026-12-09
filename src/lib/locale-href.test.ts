import { expect, it } from 'vitest'
import { buildLocaleHref } from './locale-href'

it('preserves the workspace and page when switching language from router or browser hashes', () => {
  for (const hash of ['guardrails', '#guardrails']) {
    const url = new URL(buildLocaleHref({pathname:'/dashboard',searchStr:'?workspace_id=workspace-1&locale=en',hash}, 'zh-CN'), 'http://localhost')
    expect(url.searchParams.get('locale')).toBe('zh-CN')
    expect(url.searchParams.get('workspace_id')).toBe('workspace-1')
    expect(url.hash).toBe('#guardrails')
  }
  expect(buildLocaleHref({pathname:'/',searchStr:'',hash:''}, 'en')).toBe('/?locale=en')
})
