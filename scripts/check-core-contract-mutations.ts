import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

// Inject source-only mutations into contract readers. Application files are
// never changed or executed, and mutation runs never overwrite release evidence.
const directory = mkdtempSync(join(tmpdir(), 'agw-core-contracts-'))
const preload = join(directory, 'mutate.mjs')
writeFileSync(preload, `
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const input=JSON.parse(process.env.CORE_CONTRACT_MUTATION);
const originalRead=fs.readFileSync;
const originalWrite=fs.writeFileSync;
fs.readFileSync=function(path,...args){
 const value=originalRead.call(this,path,...args);
 if(String(path).endsWith(input.path) && typeof value==='string'){
  if(!value.includes(input.from))throw Error('Mutation fixture no longer matches source');
  return value.replaceAll(input.from,input.to);
 }
 return value;
};
fs.writeFileSync=function(path,...args){
 if(String(path).includes('.artifacts/automation/'))return;
 return originalWrite.call(this,path,...args);
};
syncBuiltinESMExports();
`)
const cases = [
  { name: 'recovery accepts either import quote', script: 'first-call-recovery', path: 'src/routes/chat.tsx', from: 'from "#/lib/first-call-recovery"', to: "from '#/lib/first-call-recovery'", passed: true },
  { name: 'recovery rejects missing shared import', script: 'first-call-recovery', path: 'src/routes/chat.tsx', from: '#/lib/first-call-recovery', to: '#/lib/unshared-recovery', passed: false },
  { name: 'ledger accepts either translation quote', script: 'chat-usage-ledger-result', path: 'src/routes/chat.tsx', from: 't("chat.usageLedgerCopied")', to: "t('chat.usageLedgerCopied')", passed: true },
  { name: 'ledger rejects missing copy confirmation', script: 'chat-usage-ledger-result', path: 'src/routes/chat.tsx', from: 'chat.usageLedgerCopied', to: 'chat.incorrectCopyStatus', passed: false },
  { name: 'handoff accepts equivalent single quoted metadata', script: 'dashboard-api-key-chat-handoff', path: 'src/routes/chat.tsx', from: '"server_session"', to: "'server_session'", passed: true },
  { name: 'handoff rejects client-side secret storage', script: 'dashboard-api-key-chat-handoff', path: 'src/routes/chat.tsx', from: 'handoff_secret_storage?: "server_session"', to: 'handoff_secret_storage?: "client_storage"', passed: false },
  { name: 'budget rejects missing BYOK platform-reservation exclusion', script: 'workspace-budgets', path: 'src/lib/ai/responses-api.server.ts', from: 'if (!credential) {', to: 'if (credential) {', passed: false },
  { name: 'onboarding rejects incorrect email verification callback', script: 'onboarding-wizard', path: 'src/components/auth/auth-entry-dialog.tsx', from: "callbackURL: '/login?verified=1'", to: "callbackURL: '/unverified'", passed: false },
]
try {
  for (const fixture of cases) {
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--import', preload, `scripts/check-${fixture.script}-contract.ts`], {
      cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, CORE_CONTRACT_MUTATION: JSON.stringify(fixture) },
    })
    assert.equal(result.error, undefined, fixture.name)
    assert.doesNotMatch(result.stderr, /Mutation fixture no longer matches source|SyntaxError|ERR_MODULE_NOT_FOUND/, fixture.name)
    assert.equal(result.status, fixture.passed ? 0 : 1, `${fixture.name}\n${result.stdout}\n${result.stderr}`)
    console.log(`PASS ${fixture.name}`)
  }
  console.log(`Core contract mutations passed: ${cases.length}/${cases.length}`)
} finally {
  rmSync(directory, { recursive: true, force: true })
}
