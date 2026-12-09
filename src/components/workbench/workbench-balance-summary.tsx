import { Link } from '@tanstack/react-router'
import { AlertTriangle, WalletCards } from 'lucide-react'

import { formatUsdFromMicro } from '#/lib/billing-format'
import { useI18n } from '#/lib/i18n'

export type WorkbenchWalletSummary = {
  purchasesEnabled?: boolean
  autoTopUpAmountMicroUsd: number
  autoTopUpEnabled: boolean
  autoTopUpRecoveryRequired: boolean
  balanceMicroUsd: number
  isLowBalance: boolean
  lowBalanceAlertMicroUsd: number
}

export function WorkbenchBalanceSummary({
  wallet,
}: {
  wallet: WorkbenchWalletSummary
}) {
  const { t } = useI18n()
  const purchasesEnabled = wallet.purchasesEnabled !== false
  const autoTopUpStatus = !purchasesEnabled || !wallet.autoTopUpEnabled
    ? t('workbench.balance.autoTopUpOff')
    : wallet.autoTopUpRecoveryRequired
      ? t('workbench.balance.autoTopUpNeedsAttention')
      : t('workbench.balance.autoTopUpReady')

  return (
    <section
      className={`consumer-workbench-balance${wallet.isLowBalance ? ' is-low' : ''}`}
      data-workbench-balance-summary="true"
      aria-labelledby="consumer-workbench-balance-title"
    >
      <div className="consumer-workbench-balance-heading">
        {wallet.isLowBalance ? (
          <AlertTriangle aria-hidden="true" size={22} />
        ) : (
          <WalletCards aria-hidden="true" size={22} />
        )}
        <div>
          <p className="consumer-workbench-balance-eyebrow">
            {t('workbench.balance.eyebrow')}
          </p>
          <h2 id="consumer-workbench-balance-title">
            {formatUsdFromMicro(wallet.balanceMicroUsd)}
          </h2>
        </div>
        <span className="consumer-workbench-balance-status" role="status">
          {wallet.isLowBalance
            ? t('workbench.balance.low')
            : t('workbench.balance.healthy')}
        </span>
      </div>

      <dl className="consumer-workbench-balance-details">
        <div>
          <dt>{t('workbench.balance.threshold')}</dt>
          <dd>{formatUsdFromMicro(wallet.lowBalanceAlertMicroUsd)}</dd>
        </div>
        <div>
          <dt>{t('workbench.balance.autoTopUp')}</dt>
          <dd>{autoTopUpStatus}</dd>
        </div>
        {purchasesEnabled && wallet.autoTopUpEnabled ? (
          <div>
            <dt>{t('workbench.balance.autoTopUpAmount')}</dt>
            <dd>{formatUsdFromMicro(wallet.autoTopUpAmountMicroUsd)}</dd>
          </div>
        ) : null}
      </dl>

      <div className="consumer-workbench-balance-actions">
        <p>
          {!purchasesEnabled ? t('billing.purchasesDisabledBody') : wallet.isLowBalance
            ? t('workbench.balance.lowBody')
            : wallet.autoTopUpRecoveryRequired
              ? t('workbench.balance.recoveryBody')
              : t('workbench.balance.healthyBody')}
        </p>
        <Link
          className="button-link secondary"
          hash={purchasesEnabled && wallet.isLowBalance ? 'top-up-credits' : 'budget-controls'}
          search={{
            credits: undefined,
            generation: undefined,
            payment_method: undefined,
          }}
          to="/billing"
        >
          {purchasesEnabled && wallet.isLowBalance
            ? t('workbench.balance.addCredits')
            : t('workbench.balance.manage')}
        </Link>
      </div>
    </section>
  )
}
