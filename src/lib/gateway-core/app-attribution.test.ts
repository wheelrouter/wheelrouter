import { describe, expect, it } from 'vitest'

import { readAppAttributionFromRequest } from './app-attribution'

describe('readAppAttributionFromRequest', () => {
  it('reads OpenRouter attribution headers', () => {
    const request = new Request('http://localhost/v1/chat/completions', {
      headers: {
        'HTTP-Referer':
          'https://example.com/app?session=private#private-state',
        'X-OpenRouter-Categories': 'productivity, Coding, coding, research',
        'X-OpenRouter-Title': ' Example App ',
      },
    })

    expect(readAppAttributionFromRequest(request)).toEqual({
      appCategories: ['productivity', 'coding'],
      appTitle: 'Example App',
      appUrl: 'https://example.com/app',
    })
  })

  it('removes request-level query and fragment data from attribution URLs', () => {
    const request = new Request('http://localhost/v1/chat/completions', {
      headers: {
        Referer:
          'https://example.com/workspace?user=alice%40example.com&token=secret#thread',
      },
    })

    expect(readAppAttributionFromRequest(request).appUrl).toBe(
      'https://example.com/workspace',
    )
  })

  it('keeps backward compatibility with X-Title', () => {
    const request = new Request('http://localhost/v1/chat/completions', {
      headers: {
        'HTTP-Referer': 'https://legacy.example',
        'X-Title': 'Legacy App',
      },
    })

    expect(readAppAttributionFromRequest(request)).toEqual({
      appCategories: [],
      appTitle: 'Legacy App',
      appUrl: 'https://legacy.example/',
    })
  })

  it('drops invalid app urls', () => {
    const request = new Request('http://localhost/v1/chat/completions', {
      headers: {
        'HTTP-Referer': 'javascript:alert(1)',
        'X-OpenRouter-Title': 'Bad URL App',
      },
    })

    expect(readAppAttributionFromRequest(request)).toEqual({
      appCategories: [],
      appTitle: 'Bad URL App',
      appUrl: null,
    })
  })

  it('rejects attribution URLs containing credentials', () => {
    const request = new Request('http://localhost/v1/chat/completions', {
      headers: {
        'HTTP-Referer': 'https://alice:secret@example.com/app',
      },
    })

    expect(readAppAttributionFromRequest(request).appUrl).toBeNull()
  })

  it('limits app categories to the OpenRouter public-directory shape', () => {
    const request = new Request('http://localhost/v1/chat/completions', {
      headers: {
        'X-OpenRouter-Categories':
          'one,two,three,category-with-a-very-long-suffix,bad category',
      },
    })

    expect(readAppAttributionFromRequest(request).appCategories).toEqual([
      'one',
      'two',
    ])
  })
})
