import { describe, expect, it, vi } from 'vitest'
vi.mock('#/lib/usage.server', () => ({ getProviderOperationalSignals: async () => ({}) }))
import { resolveChatAutoRouter } from './auto-router-resolution.server'
describe('auto-routing before authorization', () => {
  it('rejects a plugin selecting outside the authenticated key allowlist', async () => {
    const result = await resolveChatAutoRouter({model:'openai/gpt-4.1-mini',plugins:[{id:'auto-router',allowedModels:['openai/gpt-4.1']}]},['openai/gpt-4.1-mini'])
    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(403)
  })
  it('resolves virtual models to a policy-allowed concrete model before pricing', async () => {
    const result=await resolveChatAutoRouter({model:'gateway/auto',models:['openai/gpt-4.1']},['openai/gpt-4.1-mini'])
    expect(result).toEqual({body:{model:'openai/gpt-4.1-mini'},selectedModel:'openai/gpt-4.1-mini'})
  })
  it('preserves direct requests without rerouting',async()=>{
    const body={model:'openai/gpt-4.1',messages:[]}
    expect(await resolveChatAutoRouter(body,[])).toEqual({body,selectedModel:null})
  })
})
