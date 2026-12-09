import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkPublicCi } from '../../scripts/ci/check-public-ci'
const ci=readFileSync('.github/workflows/ci.yml','utf8')
describe('public source CI safety gates',()=>{
 it('keeps all public source gates blocking and private operations disabled',()=>{expect(()=>checkPublicCi(ci)).not.toThrow()})
 it.each(['pnpm test','pnpm typecheck:all','pnpm build','pnpm cloudflare:dry-run','node --import tsx scripts/ci/check-source-contracts.ts'])('rejects removing %s',command=>{expect(()=>checkPublicCi(ci.replace(`run: ${command}\n`,'run: echo omitted\n'))).toThrow()})
 it('rejects exposing production secrets',()=>{expect(()=>checkPublicCi(ci+'\n# $'+'{{ secrets.OPENAI_API_KEY }}\n')).toThrow()})
 it('rejects making tests nonblocking',()=>{expect(()=>checkPublicCi(ci.replace('run: pnpm test','continue-on-error: true\n        run: pnpm test'))).toThrow()})
})
