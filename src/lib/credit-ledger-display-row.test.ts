import { expect, it } from 'vitest'
import { toCreditLedgerDisplayRow } from './credit-ledger-display-row'
it('maps the paged ledger wire fields without losing signed micro USD or timestamp', () => {
  expect(toCreditLedgerDisplayRow({ id:'ledger-1', type:'debit', description:null, amount_micro_usd:-1250000, created_at:'2026-09-13T10:00:00Z' })).toEqual({ id:'ledger-1', type:'debit', description:null, amountMicroUsd:-1250000, createdAt:'2026-09-13T10:00:00Z' })
})
