type Translate = (key: string) => string
type FormatMoney = (microUsd: number) => string

export function formatUsageCost(
  microUsd: number | null,
  formatMoney: FormatMoney,
  t: Translate,
): string {
  return microUsd === null ? t('activity.costUnknown') : formatMoney(microUsd)
}

export function formatKnownCostSubtotal(
  knownMicroUsd: number,
  unknownCostRequests: number,
  formatMoney: FormatMoney,
  t: Translate,
): string {
  const cost = formatMoney(knownMicroUsd)
  return unknownCostRequests > 0
    ? t('activity.knownCostSubtotal')
        .replace('{cost}', cost)
        .replace('{count}', unknownCostRequests.toLocaleString())
    : cost
}
