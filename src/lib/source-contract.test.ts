import { describe, expect, it } from 'vitest'
import { containsSourceFragment } from '../../scripts/lib/source-contract'

describe('formatting-independent source contracts', () => {
  it('accepts equivalent quotes, formatting and trailing commas', () => {
    expect(containsSourceFragment('expect(value,\n).toEqual({\n nullable: true,\n});', 'expect(value).toEqual({ nullable: true })')).toBe(true)
    expect(containsSourceFragment('from "#/db/schema"', "from '#/db/schema'")).toBe(true)
  })
  it('does not normalize literal contents or change operators', () => {
    expect(containsSourceFragment('error: "private  value"', 'error: "private value"')).toBe(false)
    expect(containsSourceFragment("role !== 'admin'", "role === 'admin'")).toBe(false)
    expect(containsSourceFragment('canManageKeys: true', 'canManageKeys: false')).toBe(false)
  })
  it('does not treat a missing comment as an empty matching fragment', () => {
    expect(containsSourceFragment('const safe = true', '// required rationale')).toBe(false)
  })
  it('finds literals after interpolated SQL and preserves their contents', () => {
    const source = 'sql`select id where id=${id}`; if (role === "admin") permit()'
    expect(containsSourceFragment(source, "role === 'admin'")).toBe(true)
    expect(containsSourceFragment(source, "role === 'member'")).toBe(false)
  })
})
