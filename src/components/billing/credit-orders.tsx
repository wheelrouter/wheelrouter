import { useEffect, useState } from 'react'
import { listCreditOrders } from '#/lib/payment-orders'
import type { PublicCreditOrder } from '#/lib/payment-order.server'
import { useI18n } from '#/lib/i18n'

export function CreditOrders() {
  const { locale } = useI18n()
  const zh = locale.startsWith('zh')
  const [orders, setOrders] = useState<PublicCreditOrder[]>([])
  const [refresh, setRefresh] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let current = true
    setState('loading')
    void listCreditOrders().then(value => {
      if (current) { setOrders(value); setState('ready') }
    }).catch(() => { if (current) setState('error') })
    return () => { current = false }
  }, [refresh])
  return <section className="credits-buy-card" aria-label={zh ? '充值订单' : 'Credit orders'}>
    <header>
      <h2>{zh ? '充值订单' : 'Credit orders'}</h2>
      <button type="button" className="credits-link" disabled={state === 'loading'} onClick={() => setRefresh(value => value + 1)}>
        {zh ? '刷新订单状态' : 'Refresh order status'}
      </button>
    </header>
    <div className="credits-action-content" aria-live="polite">
      {state === 'loading' && <p>{zh ? '正在查询…' : 'Loading…'}</p>}
      {state === 'error' && <p role="alert">{zh ? '暂时无法查询订单，请刷新重试。不要重复付款。' : 'Orders are temporarily unavailable. Refresh to check; do not pay again.'}</p>}
      {state === 'ready' && orders.length === 0 && <p>{zh ? '暂无新充值订单。历史入账请查看下方交易记录。' : 'No new credit orders. Previous credits remain in transaction history below.'}</p>}
      {state !== 'loading' && orders.map(order => <div key={order.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
        <strong>{new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(order.amountMicroUsd / 1_000_000)}</strong>
        {' · '}{order.environment === 'test' ? (zh ? '测试订单（非真实资金）' : 'Test order (not real funds)') : (zh ? '正式订单' : 'Live order')}
        <p>{order.status === 'credited' ? (zh ? '已入账' : 'Credits delivered')
          : order.status === 'pending_credit' ? (zh ? '已付款，额度入账处理中。无需再次付款。' : 'Payment received. Credit delivery pending; do not pay again.')
            : (zh ? '尚未确认付款（可能未完成或已取消）' : 'Payment not confirmed (may be incomplete or cancelled)')}</p>
        <small>{zh ? '订单号' : 'Order'}: {order.id} · {new Date(order.createdAt).toLocaleString(locale)}</small>
      </div>)}
    </div>
  </section>
}
