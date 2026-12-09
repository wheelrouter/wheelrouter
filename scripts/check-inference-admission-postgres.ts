import assert from 'node:assert/strict'
import {randomUUID, createHash} from 'node:crypto'
import {Client} from 'pg'
const connection=process.env.TEST_DATABASE_URL
if(!connection) throw Error('TEST_DATABASE_URL required')
const target=new URL(connection)
if(!['postgres:','postgresql:'].includes(target.protocol)||!['localhost','127.0.0.1','[::1]'].includes(target.hostname)||!/^\/agw_[a-z0-9_]+_test$/.test(target.pathname)||target.search) throw Error('Dedicated loopback test DB required')
process.env.DATABASE_URL=connection
const client=new Client({connectionString:connection});await client.connect()
const {reserveApiKeyTokens,markApiKeyTokenReservationDispatched,finalizeApiKeyTokenReservation}=await import('../src/lib/api-key-token-limit.server')
const {logUsageEvent}=await import('../src/lib/usage.server')
const {ensureDefaultWorkspaceForUser}=await import('../src/lib/workspaces.server')
const {deleteFixtureUsers}=await import('./lib/delete-fixture-users')
const users:string[]=[]
async function fixture(){
 const user=randomUUID();users.push(user)
 await client.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$1,$2,true,now(),now())',[user,user+'@example.test'])
 const workspace=await ensureDefaultWorkspaceForUser(user)
 async function key(){const id=randomUUID();await client.query('INSERT INTO api_key(id,user_id,workspace_id,name,key_hash,key_prefix,key_last4,tokens_per_minute,requests_per_minute) VALUES($1,$2,$3,$1,$4,\'fixture\',\'test\',1000000,100)',[id,user,workspace.id,createHash('sha256').update(randomUUID()).digest('hex')]);return id}
 return {user,workspace:workspace.id,key}
}
function reserve(key:string,cost:number|null,extra:Partial<Parameters<typeof reserveApiKeyTokens>[0]>={}){
 const id=randomUUID();return reserveApiKeyTokens({apiKeyId:key,estimatedTokens:100,includeByokUsageInLimits:true,isByok:false,requestId:id,admissionId:id,generationId:randomUUID(),modelId:'openai/gpt-4.1-mini',estimatedCostMicroUsd:cost,...extra})
}
function cache(key:string) {
 return reserve(key,0,{cachedRequest:true,estimatedTokens:1})
}
async function oneWinner(promises:ReturnType<typeof reserve>[],code:string){
 const results=await Promise.allSettled(promises)
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const rejected=results.find((r):r is PromiseRejectedResult=>r.status==='rejected')!
 assert.equal(rejected.reason.code,code)
 return results.find((r):r is PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>>=>r.status==='fulfilled')!.value
}
try{
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET monthly_budget_micro_usd=1000000 WHERE id=$1',[key]);
 const winner=await oneWinner([reserve(key,700000),reserve(key,700000)],'key_monthly_budget_exceeded')
 await markApiKeyTokenReservationDispatched({apiKeyId:key,requestId:winner.requestId})
 await finalizeApiKeyTokenReservation({requestId:winner.requestId,outcome:{dispatched:true,kind:'succeeded',actualTokens:1}})
 await assert.rejects(()=>reserve(key,700000),{code:'key_monthly_budget_exceeded'})
 console.log('PASS Key concurrent money admission and settled-token/pre-usage hold')}
 {const f=await fixture(),a=await f.key(),b=await f.key();await client.query('UPDATE workspace SET monthly_budget_micro_usd=1000000 WHERE id=$1',[f.workspace]);
 await oneWinner([reserve(a,700000),reserve(b,700000)],'workspace_budget_exceeded');console.log('PASS Workspace budget across concurrent different keys')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET requests_per_minute=1 WHERE id=$1',[key]);
 const winner=await oneWinner([reserve(key,0),reserve(key,0)],'rate_limit_exceeded')
 const row=await client.query('SELECT admission_id FROM api_key_token_reservation WHERE id=$1',[winner.requestId]);await reserve(key,0,{admissionId:row.rows[0].admission_id});console.log('PASS atomic RPM admission and same-request fallback')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET monthly_budget_micro_usd=1000000 WHERE id=$1',[key]);
 const winner=await reserve(key,700000);await finalizeApiKeyTokenReservation({requestId:winner.requestId,outcome:{dispatched:false,kind:'failed'}});await reserve(key,700000);console.log('PASS undispatched failure releases money hold')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET monthly_budget_micro_usd=1000000 WHERE id=$1',[key]);
 await assert.rejects(()=>reserve(key,null,{isByok:true}),{code:'key_monthly_budget_exceeded'})
 await client.query('UPDATE api_key SET include_byok_usage_in_limits=false WHERE id=$1',[key]);await reserve(key,null,{isByok:true,includeByokUsageInLimits:false});console.log('PASS included unknown BYOK rejected; excluded BYOK allowed')}
 {const f=await fixture(),key=await f.key(),generationId=randomUUID();
 await client.query('UPDATE api_key SET monthly_budget_micro_usd=1000000,include_byok_usage_in_limits=true WHERE id=$1',[key]);
 const held=await reserve(key,700000,{isByok:true,generationId});
 await markApiKeyTokenReservationDispatched({apiKeyId:key,requestId:held.requestId});
 await finalizeApiKeyTokenReservation({requestId:held.requestId,outcome:{dispatched:true,kind:'succeeded',actualTokens:100}});
 await logUsageEvent({id:generationId,apiKeyId:key,userId:f.user,workspaceId:f.workspace,model:'openai/gpt-4.1-mini',provider:'openai',isByok:true,costMicroUsd:100000,promptTokens:50,completionTokens:50,totalTokens:100,latencyMs:1,statusCode:200,streamed:false});
 const next=await reserve(key,900000,{isByok:true});assert.equal(next.created,true);
 await assert.rejects(()=>reserve(key,1,{isByok:true}),{code:'key_monthly_budget_exceeded'});
 console.log('PASS settled BYOK usage replaces its estimate; actual cost plus new hold enforces budget')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET allowed_models=$2 WHERE id=$1',[key,'openai/gpt-4.1-mini']);await assert.rejects(()=>reserve(key,0,{modelId:'openai/gpt-4.1'}),{code:'model_not_allowed'});console.log('PASS final dispatch model policy recheck')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET requests_per_minute=1 WHERE id=$1',[key]);
 const winner=await oneWinner([cache(key),cache(key)],'rate_limit_exceeded');assert.equal(winner.state,'released');
 const row=await client.query('SELECT counts_toward_limit,actual_tokens,estimated_cost_micro_usd FROM api_key_token_reservation WHERE id=$1',[winner.requestId]);
 assert.equal(row.rows[0].counts_toward_limit,false);assert.equal(row.rows[0].actual_tokens,0);assert.equal(Number(row.rows[0].estimated_cost_micro_usd),0);
 const windows=await client.query('SELECT reserved_tokens,settled_tokens FROM api_key_token_window WHERE api_key_id=$1',[key]);assert.deepEqual(windows.rows,[{reserved_tokens:0,settled_tokens:0}]);
 console.log('PASS concurrent cached requests share atomic RPM without token or money holds')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET requests_per_minute=1 WHERE id=$1',[key]);
 await oneWinner([cache(key),reserve(key,0)],'rate_limit_exceeded');console.log('PASS cached and live requests share the same RPM budget')}
 {const f=await fixture(),key=await f.key();await client.query('UPDATE api_key SET monthly_budget_micro_usd=1 WHERE id=$1',[key]);
 await client.query('UPDATE workspace SET monthly_budget_micro_usd=1 WHERE id=$1',[f.workspace]);
 await logUsageEvent({id:randomUUID(),apiKeyId:key,userId:f.user,workspaceId:f.workspace,model:'openai/gpt-4.1-mini',provider:'openai',costMicroUsd:2,promptTokens:1,completionTokens:1,totalTokens:2,latencyMs:1,statusCode:200,streamed:false});
 await logUsageEvent({id:randomUUID(),apiKeyId:key,userId:f.user,workspaceId:f.workspace,model:'openai/gpt-4.1-mini',provider:'openai',apiType:'completions',costMicroUsd:null,errorMessage:'response_usage_unavailable',latencyMs:1,statusCode:200,streamed:false});
 await assert.rejects(()=>reserve(key,0),{code:'key_monthly_budget_exceeded'});
 assert.equal((await cache(key)).state,'released');
 await client.query('UPDATE api_key SET allowed_models=$2 WHERE id=$1',[key,'anthropic/claude-sonnet-4']);
 await assert.rejects(()=>cache(key),{code:'model_not_allowed'});
 console.log('PASS cache bypasses exhausted/unknown money but still enforces current model policy')}
} finally {await deleteFixtureUsers(users);await client.end()}
process.exit(0)
