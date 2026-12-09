import { readCanManageKeys } from './control-plane.ts'
import { assert, baseUrl, expectStatus } from './http.ts'

type SmokeByokCredential = {
  allowedModels: Array<string> | null
  disabled: boolean
  id: string
  label: string
  provider: string
}

export async function withSmokeByokCredential<T>(
  bearerToken: string,
  run: (credential: SmokeByokCredential) => Promise<T>,
) {
  const createResponse = await fetch(`${baseUrl}/byok`, {
    body: JSON.stringify({
      allowed_models: ['openai/gpt-4.1-mini'],
      key: `sk-smoke-provider-${Date.now()}`,
      name: 'Smoke OpenAI BYOK',
      provider: 'openai',
    }),
    headers: {
      authorization: `Bearer ${bearerToken}`,
      'content-type': 'application/json',
    },
    method: 'POST',
  })
  assert(
    createResponse.status === 201,
    `/byok POST returned ${createResponse.status}`,
  )
  const createBody = (await createResponse.json()) as {
    data?: {
      allowed_models?: Array<string> | null
      disabled?: boolean
      id?: string
      label?: string
      provider?: string
    }
  }
  const data = createBody.data
  assert(
    typeof data?.id === 'string',
    '/byok POST did not return credential id',
  )

  const credential: SmokeByokCredential = {
    allowedModels: data.allowed_models ?? null,
    disabled: data.disabled === true,
    id: data.id,
    label: data.label ?? '',
    provider: data.provider ?? '',
  }

  let runFailed = false
  try {
    return await run(credential)
  } catch (error) {
    runFailed = true
    throw error
  } finally {
    try {
      const deleteResponse = await fetch(`${baseUrl}/byok/${credential.id}`, {
        headers: { authorization: `Bearer ${bearerToken}` },
        method: 'DELETE',
      })
      assert(
        deleteResponse.status === 200,
        `/byok/{id} cleanup returned ${deleteResponse.status}`,
      )
      const deleteBody = (await deleteResponse.json()) as { deleted?: boolean }
      assert(
        deleteBody.deleted === true,
        '/byok/{id} cleanup did not confirm deletion',
      )
    } catch (cleanupError) {
      if (!runFailed) {
        throw cleanupError
      }
    }
  }
}

export async function smokeByokManagementApi(bearerToken: string) {
  const canManageKeys = await readCanManageKeys(bearerToken)

  if (!canManageKeys) {
    await expectStatus('/byok', 403, bearerToken)
    return
  }

  const credentialId = await withSmokeByokCredential(
    bearerToken,
    async (credential) => {
      assert(
        credential.provider === 'openai' &&
          credential.label.length > 0 &&
          credential.allowedModels?.includes('openai/gpt-4.1-mini'),
        '/byok POST did not return a masked OpenRouter-compatible credential',
      )

      const listResponse = await fetch(
        `${baseUrl}/byok?provider=openai&limit=1&offset=0`,
        { headers: { authorization: `Bearer ${bearerToken}` } },
      )
      assert(
        listResponse.ok,
        `/byok provider list returned ${listResponse.status}`,
      )
      const listBody = (await listResponse.json()) as {
        data?: Array<{ id?: string; provider?: string }>
        has_more?: boolean
        limit?: number
        offset?: number
        total_count?: number
      }
      assert(
        typeof listBody.total_count === 'number' &&
          typeof listBody.has_more === 'boolean' &&
          listBody.limit === 1 &&
          listBody.offset === 0 &&
          listBody.data?.some(
            (row) => row.id === credential.id && row.provider === 'openai',
          ),
        '/byok provider filter did not return the created credential',
      )

      const patchResponse = await fetch(`${baseUrl}/byok/${credential.id}`, {
        body: JSON.stringify({ disabled: true, is_fallback: true }),
        headers: {
          authorization: `Bearer ${bearerToken}`,
          'content-type': 'application/json',
        },
        method: 'PATCH',
      })
      assert(
        patchResponse.ok,
        `/byok/{id} PATCH returned ${patchResponse.status}`,
      )
      const patchBody = (await patchResponse.json()) as {
        data?: { disabled?: boolean; is_fallback?: boolean }
      }
      assert(
        patchBody.data?.disabled === true &&
          patchBody.data.is_fallback === true,
        '/byok/{id} PATCH did not update policy fields',
      )

      const getResponse = await fetch(`${baseUrl}/byok/${credential.id}`, {
        headers: { authorization: `Bearer ${bearerToken}` },
      })
      assert(getResponse.ok, `/byok/{id} GET returned ${getResponse.status}`)
      const getBody = (await getResponse.json()) as {
        data?: { id?: string; disabled?: boolean }
      }
      assert(
        getBody.data?.id === credential.id && getBody.data.disabled === true,
        '/byok/{id} GET did not return the patched credential',
      )

      return credential.id
    },
  )

  const missingDeleteResponse = await fetch(`${baseUrl}/byok/${credentialId}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
    method: 'DELETE',
  })
  assert(
    missingDeleteResponse.status === 404,
    `/byok/{id} DELETE missing returned ${missingDeleteResponse.status}`,
  )
}
