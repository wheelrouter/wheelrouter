import { describe, expect, it, vi } from 'vitest'

import { createAuthEmailDelivery } from './auth-email.server'

describe('account email delivery', () => {
  it.each([
    Response.json({ message: 'private provider detail' }, { status: 403 }),
    Response.json({}),
  ])(
    'does not claim delivery when the provider rejects or omits acceptance',
    async (response) => {
      const delivery = createAuthEmailDelivery({
        readConfig: () => ({
          provider: 'resend',
          from: 'auth@example.test',
          apiKey: 'test-only-key',
        }),
        fetchEmail: vi.fn<typeof fetch>().mockResolvedValue(response),
      })
      await expect(
        delivery.send({
          to: 'user@example.test',
          purpose: 'reset',
          url: 'https://gateway.example.test/reset',
        }),
      ).rejects.toMatchObject({
        body: {
          code: 'AUTH_EMAIL_UNAVAILABLE',
          message:
            'Account email delivery is unavailable. Please try again later.',
        },
      })
    },
  )

  it('submits a real provider email payload and requires acceptance before succeeding', async () => {
    const fetchEmail = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ id: 'mail-fixture' }))
    const delivery = createAuthEmailDelivery({
      readConfig: () => ({
        provider: 'resend',
        from: 'auth@example.test',
        apiKey: 'test-only-key',
      }),
      fetchEmail,
    })
    const url =
      'https://gateway.example.test/api/auth/verify-email?token=test-token'
    await delivery.send({ to: 'user@example.test', purpose: 'verify', url })
    expect(fetchEmail.mock.calls[0]?.[0]).toBe('https://api.resend.com/emails')
    const request = fetchEmail.mock.calls[0]?.[1]
    expect(request?.headers).toMatchObject({
      authorization: 'Bearer test-only-key',
    })
    expect(JSON.parse(String(request?.body))).toEqual({
      from: 'auth@example.test',
      to: ['user@example.test'],
      subject: 'Verify your WheelRouter email',
      text: `Verify your WheelRouter email using this link:\n\n${url}\n\nIf you did not request this, you can ignore this email.`,
    })
  })

  it('uses the shared Resend seam for workspace invitation links', async () => {
    const fetchEmail = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ id: 'invite-mail-fixture' }))
    const delivery = createAuthEmailDelivery({
      readConfig: () => ({
        provider: 'resend',
        from: 'auth@example.test',
        apiKey: 'test-only-key',
      }),
      fetchEmail,
    })
    const url = 'https://gateway.example.test/workspaces/invites/test-token'
    await delivery.send({
      to: 'invited@example.test',
      purpose: 'workspace_invite',
      url,
    })
    expect(JSON.parse(String(fetchEmail.mock.calls[0]?.[1]?.body))).toMatchObject({
      subject: 'Accept your WheelRouter workspace invitation',
      to: ['invited@example.test'],
      text: expect.stringContaining(url),
    })
  })

  it('fails closed without an explicit supported provider and sender', async () => {
    const fetchEmail = vi.fn<typeof fetch>()
    const delivery = createAuthEmailDelivery({
      readConfig: () => ({}),
      fetchEmail,
    })
    expect(() => delivery.assertConfigured()).toThrow(
      'Account email delivery is unavailable',
    )
    await expect(
      delivery.send({
        to: 'user@example.test',
        purpose: 'verify',
        url: 'https://gateway.example.test/verify',
      }),
    ).rejects.toThrow('Account email delivery is unavailable')
    expect(fetchEmail).not.toHaveBeenCalled()
  })
})
