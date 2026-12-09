import { useState } from 'react'
import { saveWorkspaceBudget } from '#/lib/workspace-budgets'
import { useI18n } from '#/lib/i18n'

type BudgetWorkspace = { id: string; daily_budget_micro_usd: number | null; weekly_budget_micro_usd: number | null; monthly_budget_micro_usd: number | null; lifetime_budget_micro_usd: number | null }
const intervals = ['daily','weekly','monthly','lifetime'] as const
export function WorkspaceBudgetEditor({ workspace, onSaved }: { workspace: BudgetWorkspace; onSaved: () => void }) {
  const { t } = useI18n()
  const [editing,setEditing] = useState(false)
  const [interval,setInterval] = useState<typeof intervals[number]>('monthly')
  const [amount,setAmount] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const configured = intervals.filter((period)=>workspace[`${period}_budget_micro_usd`] !== null)
  async function save(period: typeof interval, limit: number | null) {
    setBusy(true);setError('')
    try { await saveWorkspaceBudget({data:{workspaceId:workspace.id,interval:period,limitUsd:limit}});setEditing(false);onSaved() }
    catch(e){setError(e instanceof Error?e.message:t('workspaceUi.saveError'))}
    finally{setBusy(false)}
  }
  return <div className="or-settings-block"><h3 className="or-subsection-title">{t('workspaceUi.budgetsData')}</h3><p className="or-field-hint">{t('workspaceUi.budgetsDesc')}</p><h4>{t('workspaceUi.budget')}</h4><p className="or-field-hint">{t('workspaceUi.budgetDesc')}</p>
    {configured.map((period)=><div className="or-settings-row" key={period}><span>{t(`workspaceUi.interval.${period}`)}</span><strong>${((workspace[`${period}_budget_micro_usd`]??0)/1_000_000).toFixed(2)}</strong><button className="or-configure-btn" type="button" disabled={busy} onClick={()=>{setInterval(period);setAmount(String((workspace[`${period}_budget_micro_usd`]??0)/1_000_000));setEditing(true)}}>{t('workspaceUi.edit')}</button><button className="or-configure-btn" type="button" disabled={busy} onClick={()=>void save(period,null)}>{t('workspaceUi.remove')}</button></div>)}
    <div className="or-settings-row"><span>{configured.length===0?t('workspaceUi.noBudget'):''}</span><button className="or-configure-btn" type="button" disabled={busy} onClick={()=>{setAmount('');setEditing(true)}}>{t('workspaceUi.addBudget')}</button></div>
    {editing && <form className="workspace-budget-form" onSubmit={(e)=>{e.preventDefault();void save(interval,Number(amount))}}><select aria-label={t('workspaceUi.period')} value={interval} onChange={(e)=>{const period=intervals.find(p=>p===e.target.value);if(period)setInterval(period)}}>{intervals.map(period=><option key={period} value={period}>{t(`workspaceUi.interval.${period}`)}</option>)}</select><input required type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} aria-label={t('workspaceUi.amount')} placeholder="USD"/><button className="dashboard-keys-new-btn" type="submit" disabled={busy}>{t('section.save')}</button><button className="or-configure-btn" type="button" onClick={()=>setEditing(false)}>{t('workspaceUi.cancel')}</button></form>}
    {error&&<p role="alert" className="workspace-form-error">{error}</p>}
  </div>
}
