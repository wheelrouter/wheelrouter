import { isCreditLedgerType } from '#/lib/credit-ledger'

type LedgerDisplayRow = {
  amountMicroUsd: number
  balanceAfterMicroUsd: number
  description: string | null
  externalId: string | null
  id: string
  type: string
}

export function formatUsdFromMicro(microUsd: number) {
  return `$${(microUsd / 1_000_000).toFixed(4)}`
}

export function formatSignedUsdFromMicro(microUsd: number) {
  if (microUsd < 0) {
    // Keep the sign outside the currency symbol. This reads better in ledger
    // rows and matches the way receipts normally show debits and refunds.
    return `-${formatUsdFromMicro(Math.abs(microUsd))}`
  }

  return formatUsdFromMicro(microUsd)
}

export function formatUsdInput(microUsd: number) {
  return (microUsd / 1_000_000).toString()
}

export function formatReceiptId(id: string) {
  return `rcpt_${id.replaceAll('-', '').slice(0, 12)}`
}

export function formatLedgerType(type: string, t: (key: string) => string) {
  // Ledger rows can be extended by migrations before the UI knows about them.
  // Unknown values intentionally render raw instead of failing the receipt list.
  if (!isCreditLedgerType(type)) {
    return type
  }

  const key = `billing.type${type.charAt(0).toUpperCase()}${type.slice(1)}`
  const label = t(key)

  return label === key ? type : label
}

export function formatLedgerDisplay(
  entry: LedgerDisplayRow,
  t: (key: string) => string,
) {
  const description = entry.description ?? t('billing.description')

  return {
    amount: formatSignedUsdFromMicro(entry.amountMicroUsd),
    balance: formatUsdFromMicro(entry.balanceAfterMicroUsd),
    // Keep receipt IDs derived from internal ledger ids. Stripe receipt and
    // invoice ids are separate provider references and may arrive later.
    receiptId: formatReceiptId(entry.id),
    title: formatLedgerType(entry.type, t),
    subtitle: entry.externalId ? `${description} · ${entry.externalId}` : description,
  }
}

export function formatAutoTopUpStatus(status: string, t: (key: string) => string) {
  const key = `billing.autoTopUpStatus.${status}`
  const label = t(key)

  return label === key ? status : label
}

export function formatAutoTopUpBlocker(
  reason: string | null,
  t: (key: string) => string,
) {
  const key = reason
    ? `billing.autoTopUpBlocker.${reason}`
    : 'billing.autoTopUpBlocker.none'
  const label = t(key)

  return label === key ? (reason ?? 'none') : label
}
