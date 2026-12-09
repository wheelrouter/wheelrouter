import { describe, expect, it } from 'vitest'

import {
  FIRST_PARTY_CHAT_KEY_NAME,
  RETIRED_CHAT_PLATFORM_KEY_NAME,
  deriveFirstPartyChatKey,
  deriveFirstPartyChatKeyHashForUser,
  isRetiredChatPlatformKeyName,
} from '#/lib/chat-key.server'

describe('chat platform key naming', () => {
  it('keeps the retired name identifiable for rejection and cleanup', () => {
    expect(RETIRED_CHAT_PLATFORM_KEY_NAME).toBe('__chat_platform__')
    expect(isRetiredChatPlatformKeyName('__chat_platform__')).toBe(true)
    expect(isRetiredChatPlatformKeyName('__first_party_chat__')).toBe(false)
  })

  it('uses a separate reserved name for server-session Chat', () => {
    expect(FIRST_PARTY_CHAT_KEY_NAME).toBe('__first_party_chat__')
  })

  it('derives separate internal keys for each user and workspace', () => {
    const secret = 'test-secret'
    const userAWorkspaceA = deriveFirstPartyChatKey('user-a', 'workspace-a', secret)
    expect(deriveFirstPartyChatKey('user-a', 'workspace-a', secret)).toBe(userAWorkspaceA)
    expect(deriveFirstPartyChatKey('user-a', 'workspace-b', secret)).not.toBe(userAWorkspaceA)
    expect(deriveFirstPartyChatKey('user-b', 'workspace-a', secret)).not.toBe(userAWorkspaceA)
  })

  it('exposes the exact hash used by first-party dispatch policy checks', () => {
    const previousSecret = process.env.BETTER_AUTH_SECRET
    process.env.BETTER_AUTH_SECRET = 'test-secret'
    try {
      expect(
        deriveFirstPartyChatKeyHashForUser('user-a', 'workspace-a'),
      ).toBe('580b8c0c061ea948451cb03ef9a2c9a6762993d89f918b2fc7c641ae361572a4')
    } finally {
      if (previousSecret === undefined) delete process.env.BETTER_AUTH_SECRET
      else process.env.BETTER_AUTH_SECRET = previousSecret
    }
  })
})
