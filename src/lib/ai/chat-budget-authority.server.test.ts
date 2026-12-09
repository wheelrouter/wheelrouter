import { expect, it, vi } from 'vitest'
const mocks=vi.hoisted(()=>({handleChat:vi.fn()}))
vi.mock('#/lib/openai-compatible',async original=>({...await original<typeof import('#/lib/openai-compatible')>(),authenticateInferenceApiRequest:async()=>({apiKeyId:'key',apiKeyHash:'hash',userId:'user',workspaceId:null,allowedModels:['openai/gpt-4.1-mini'],includeByokUsageInLimits:true})}))
vi.mock('#/lib/ai/runtime-model-catalog.server',async()=>{
 const {gatewayModels}=await import('#/lib/ai/models')
 return {listCallableGatewayModels:async()=>[{...gatewayModels[0],provider:'openrouter',billingMode:'external_byok'}]}
})
vi.mock('#/lib/usage.server',()=>({getApiKeyRateLimit:async()=>({allowed:true}),getUsageQuotaForUser:async()=>({allowed:true}),getApiKeySpendLimit:async()=>({allowed:false,budgetMicroUsd:1,remainingMicroUsd:0,unknownCostRequests:1}),getWorkspaceSpendLimit:async()=>({budgetMicroUsd:null}),applyLimitHeaders:()=>{}}))
vi.mock('#/lib/guardrails.server',()=>({countOpenRouterGuardrailFlagsForRequest:async()=>0,evaluateOpenRouterGuardrailsForRequest:async()=>null,evaluateOpenRouterGuardrailContentForRequest:async()=>null,redactOpenRouterGuardrailContentForRequest:async({inputTexts}:{inputTexts:ReadonlyArray<string>})=>({changed:false,redactionCount:0,texts:inputTexts})}))
vi.mock('#/lib/ai/chat-completions.server',()=>({handleChatCompletion:mocks.handleChat}))
import {handleChatCompletionsApiPost} from './chat-completions-api.server'
it.each(['openai/gpt-4.1-mini', '~openai/gpt-4.1-mini-latest'])('rejects allowed external BYOK model %s before dispatch when the included key budget is exhausted',async(model)=>{
 const response=await handleChatCompletionsApiPost(new Request('https://gateway.test/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:'hello'}]})}))
 expect(response.status).toBe(429)
 expect((await response.json()).error.code).toBe('key_monthly_budget_exceeded')
 expect(mocks.handleChat).not.toHaveBeenCalled()
})
