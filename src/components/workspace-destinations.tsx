import { WorkspaceModal } from '#/components/workspace-modal'
import {useEffect,useId,useRef,useState} from 'react'
import {useI18n} from '#/lib/i18n'
import {deleteWorkspaceDestination,listWorkspaceDestinationAuditEvents,listWorkspaceDestinationDeliveries,listWorkspaceDestinations,saveWorkspaceDatadogHttp,saveWorkspaceGrafanaHttp,saveWorkspaceNewRelicHttp,saveWorkspaceOtlpHttp,saveWorkspacePostHogHttp,saveWorkspaceWebhook,setWorkspaceDestinationEnabled} from '#/lib/workspace-observability'

const destinations=['Arize AX','Braintrust','ClickHouse','Comet Opik','Datadog','Google BigQuery','Grafana Cloud','Langfuse','LangSmith','New Relic AI','OpenTelemetry Collector','PostHog','Raindrop','Ramp','S3 / S3-Compatible','Sentry','Snowflake','W&B Weave','Webhook']
const DELIVERY_PAGE_SIZE=10
const DELIVERY_HISTORY_LIMIT=100
const AUDIT_PAGE_SIZE=25
const AUDIT_HISTORY_LIMIT=100
type ConfigurableDestination='datadog'|'grafana'|'newrelic'|'otlp'|'posthog'|'webhook'
type AuditActionFilter=''|'created'|'deleted'|'disabled'|'enabled'
type AuditFilters={action:AuditActionFilter;destinationId:string}
export function WorkspaceDestinations({workspaceId,enabled}:{workspaceId:string;enabled:boolean}){
  const {locale,t}=useI18n()
  const [rows,setRows]=useState<Awaited<ReturnType<typeof listWorkspaceDestinations>>['data']>([])
  const [open,setOpen]=useState<ConfigurableDestination|null>(null)
  const [name,setName]=useState('')
  const [url,setUrl]=useState('')
  const signingSecretRef=useRef<HTMLInputElement>(null)
  const authorizationRef=useRef<HTMLInputElement>(null)
  const newRelicApiKeyRef=useRef<HTMLInputElement>(null)
  const grafanaAuthorizationRef=useRef<HTMLInputElement>(null)
  const postHogProjectKeyRef=useRef<HTMLInputElement>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [version,setVersion]=useState(0)
  const [listVersion,setListVersion]=useState(0)
  const [listState,setListState]=useState<'loading'|'success'|'error'>('loading')
  const listRequestPending=useRef(true)
  const auditPanelId=`workspace-destination-audit-${useId().replace(/:/g,'')}`
  const [auditExpanded,setAuditExpanded]=useState(false)
  const [auditEvents,setAuditEvents]=useState<WorkspaceDestinationAuditEvent[]>([])
  const [auditState,setAuditState]=useState<'idle'|'loading'|'success'|'error'>('idle')
  const [auditHasMore,setAuditHasMore]=useState(false)
  const [auditNextOffset,setAuditNextOffset]=useState(0)
  const [auditMoreError,setAuditMoreError]=useState(false)
  const [auditLoadingMore,setAuditLoadingMore]=useState(false)
  const [auditActionFilter,setAuditActionFilter]=useState<AuditActionFilter>('')
  const [auditDestinationFilter,setAuditDestinationFilter]=useState('')
  const auditFiltersRef=useRef<AuditFilters>({action:'',destinationId:''})
  const auditRequestPending=useRef(false)
  const auditRequestVersion=useRef(0)
  const auditWorkspaceIdRef=useRef(workspaceId)
  auditWorkspaceIdRef.current=workspaceId
  useEffect(()=>{
    let cancelled=false
    listRequestPending.current=true
    setRows([])
    setListState('loading')
    void listWorkspaceDestinations({data:{workspaceId}}).then(result=>{
      if(!cancelled){setRows(result.data);setListState('success')}
    }).catch(()=>{
      if(!cancelled)setListState('error')
    }).finally(()=>{
      if(!cancelled)listRequestPending.current=false
    })
    return()=>{cancelled=true}
  },[workspaceId,version,listVersion])
  useEffect(()=>{auditRequestVersion.current+=1;auditRequestPending.current=false;auditFiltersRef.current={action:'',destinationId:''};setAuditExpanded(false);setAuditEvents([]);setAuditState('idle');setAuditHasMore(false);setAuditNextOffset(0);setAuditMoreError(false);setAuditLoadingMore(false);setAuditActionFilter('');setAuditDestinationFilter('')},[workspaceId,version])
  function close(){if(signingSecretRef.current)signingSecretRef.current.value='';if(authorizationRef.current)authorizationRef.current.value='';if(newRelicApiKeyRef.current)newRelicApiKeyRef.current.value='';if(grafanaAuthorizationRef.current)grafanaAuthorizationRef.current.value='';if(postHogProjectKeyRef.current)postHogProjectKeyRef.current.value='';setOpen(null)}
  function refreshDestinationList(){
    if(listRequestPending.current)return
    listRequestPending.current=true
    setListState('loading')
    setListVersion(value=>value+1)
  }
  function openDestination(type:ConfigurableDestination){setName('');setUrl('');setError('');setOpen(type)}
  async function save(){
    setBusy(true);setError('')
    try{
      if(open==='webhook'){
        const signingSecret=signingSecretRef.current?.value||undefined
        await saveWorkspaceWebhook({data:{workspaceId,name,url,signingSecret}})
      }else if(open==='datadog'){
        const apiKey=authorizationRef.current?.value||''
        await saveWorkspaceDatadogHttp({data:{workspaceId,name,endpoint:url,apiKey}})
      }else if(open==='newrelic'){
        const apiKey=newRelicApiKeyRef.current?.value||''
        await saveWorkspaceNewRelicHttp({data:{workspaceId,name,endpoint:url,apiKey}})
      }else if(open==='grafana'){
        const authorization=grafanaAuthorizationRef.current?.value||''
        await saveWorkspaceGrafanaHttp({data:{workspaceId,name,endpoint:url,authorization}})
      }else if(open==='posthog'){
        const projectKey=postHogProjectKeyRef.current?.value||''
        await saveWorkspacePostHogHttp({data:{workspaceId,name,endpoint:url,projectKey}})
      }else if(open==='otlp'){
        const authorization=authorizationRef.current?.value||undefined
        await saveWorkspaceOtlpHttp({data:{workspaceId,name,endpoint:url,authorization}})
      }
      close();setUrl('');setVersion(v=>v+1)
    }catch{if(open==='posthog'&&postHogProjectKeyRef.current)postHogProjectKeyRef.current.value='';setError(t('workspaceUi.saveError'))}finally{setBusy(false)}
  }
  async function loadAuditHistory(offset:number,filters:AuditFilters=auditFiltersRef.current){
    if(auditRequestPending.current)return
    auditRequestPending.current=true
    const requestVersion=auditRequestVersion.current
    const requestWorkspaceId=workspaceId
    const initial=offset===0
    if(initial)setAuditState('loading')
    else setAuditLoadingMore(true)
    setAuditMoreError(false)
    try{
      const result=await listWorkspaceDestinationAuditEvents({data:{workspaceId,limit:AUDIT_PAGE_SIZE,offset,...(filters.action?{action:filters.action}:{}),...(filters.destinationId?{destinationId:filters.destinationId}:{})}})
      if(requestVersion!==auditRequestVersion.current||requestWorkspaceId!==auditWorkspaceIdRef.current)return
      const page=result.data.slice(0,safePageLimit(result.limit,AUDIT_PAGE_SIZE)).map(projectAuditEvent).filter((event):event is WorkspaceDestinationAuditEvent=>event!==null)
      setAuditEvents(current=>(initial?page:[...current,...page]).slice(0,AUDIT_HISTORY_LIMIT))
      const next=safeNextOffset(result.offset,result.limit,offset,AUDIT_PAGE_SIZE)
      setAuditNextOffset(next)
      setAuditHasMore(Boolean(result.hasMore)&&next<AUDIT_HISTORY_LIMIT)
      setAuditState('success')
    }catch{
      if(requestVersion!==auditRequestVersion.current||requestWorkspaceId!==auditWorkspaceIdRef.current)return
      if(initial){setAuditEvents([]);setAuditState('error')}else setAuditMoreError(true)
    }finally{
      if(requestVersion===auditRequestVersion.current&&requestWorkspaceId===auditWorkspaceIdRef.current){auditRequestPending.current=false;setAuditLoadingMore(false)}
    }
  }
  function resetAuditHistoryAndLoad(filters:AuditFilters){
    auditRequestVersion.current+=1
    auditRequestPending.current=false
    setAuditEvents([])
    setAuditState('loading')
    setAuditHasMore(false)
    setAuditNextOffset(0)
    setAuditMoreError(false)
    setAuditLoadingMore(false)
    void loadAuditHistory(0,filters)
  }
  function changeAuditActionFilter(value:string){
    const action:AuditActionFilter=value==='created'||value==='enabled'||value==='disabled'||value==='deleted'?value:''
    const filters={action,destinationId:auditFiltersRef.current.destinationId}
    auditFiltersRef.current=filters
    setAuditActionFilter(action)
    resetAuditHistoryAndLoad(filters)
  }
  function changeAuditDestinationFilter(destinationId:string){
    const filters={action:auditFiltersRef.current.action,destinationId}
    auditFiltersRef.current=filters
    setAuditDestinationFilter(destinationId)
    resetAuditHistoryAndLoad(filters)
  }
  async function toggleAuditHistory(){
    if(auditExpanded){setAuditExpanded(false);return}
    setAuditExpanded(true)
    if(auditState!=='idle')return
    await loadAuditHistory(0)
  }
  return <>
    <button type="button" className="workspace-delivery-toggle" aria-busy={listState==='loading'} disabled={listState==='loading'} onClick={refreshDestinationList}>{t(listState==='error'?'workspaceUi.retryDestinations':'workspaceUi.refreshDestinations')}</button>
    {listState==='loading'&&<p role="status">{t('workspaceUi.destinationsLoading')}</p>}
    {listState==='error'&&<p className="workspace-form-error" role="alert">{t('workspaceUi.destinationsLoadError')}</p>}
    {listState==='success'&&rows.length===0&&<p>{t('workspaceUi.destinationsEmpty')}</p>}
    {rows.length>0&&<div className="workspace-provider-list">{rows.map(row=><DestinationRow key={`${workspaceId}:${version}:${row.id}`} locale={locale} onChanged={()=>setVersion(v=>v+1)} row={row} t={t} workspaceId={workspaceId}/>)}</div>}
    <section className="workspace-audit-history">
      <button type="button" className="workspace-delivery-toggle workspace-audit-toggle" aria-expanded={auditExpanded} aria-controls={auditPanelId} onClick={()=>{void toggleAuditHistory()}}>{t('workspaceUi.destinationChanges')}</button>
      {auditExpanded&&<div id={auditPanelId} className="workspace-audit-panel">
        <button type="button" className="workspace-history-more" aria-busy={auditState==='loading'||auditLoadingMore} disabled={auditState==='loading'||auditLoadingMore} onClick={()=>{void loadAuditHistory(0)}}>{t(auditState==='error'?'workspaceUi.retryHistory':'workspaceUi.refreshDestinationChanges')}</button>
        <div className="workspace-audit-filters">
          <label>{t('workspaceUi.destinationChangesActionFilter')}<select value={auditActionFilter} onChange={event=>changeAuditActionFilter(event.target.value)}><option value="">{t('workspaceUi.destinationChangesAllActions')}</option><option value="created">{t('workspaceUi.destinationChange.created')}</option><option value="enabled">{t('workspaceUi.destinationChange.enabled')}</option><option value="disabled">{t('workspaceUi.destinationChange.disabled')}</option><option value="deleted">{t('workspaceUi.destinationChange.deleted')}</option></select></label>
          <label>{t('workspaceUi.destinationChangesDestinationFilter')}<select value={auditDestinationFilter} onChange={event=>changeAuditDestinationFilter(event.target.value)}><option value="">{t('workspaceUi.destinationChangesAllDestinations')}</option>{auditDestinationFilter&&!rows.some(row=>row.id===auditDestinationFilter)&&<option value={auditDestinationFilter}>{t('workspaceUi.destinationChangesDestination')}: {auditDestinationFilter}</option>}{rows.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        </div>
        {auditState==='loading'&&<p role="status">{t('workspaceUi.destinationChangesLoading')}</p>}
        {auditState==='error'&&<p role="alert">{t('workspaceUi.destinationChangesError')}</p>}
        {auditState==='success'&&auditEvents.length===0&&<p>{t('workspaceUi.destinationChangesEmpty')}</p>}
        {auditState==='success'&&auditEvents.length>0&&<ol>{auditEvents.map((event,index)=>{
          const occurredAt=formatDeliveryTime(event.occurredAt,locale)
          return <li key={`${event.occurredAt??'unknown'}-${event.destinationId}-${index}`}><strong>{auditActionLabel(event.action,t)}</strong><span>{t('workspaceUi.destinationChangesActor')}: {event.actorUserId??t('workspaceUi.destinationChangesActorUnknown')}</span><span>{t('workspaceUi.destinationChangesDestination')}: {event.destinationId}</span>{occurredAt?<time dateTime={event.occurredAt??undefined}>{occurredAt}</time>:<span>{t('workspaceUi.deliveryTimeUnknown')}</span>}</li>
        })}</ol>}
        {auditState==='success'&&auditMoreError&&<p role="alert">{t('workspaceUi.destinationChangesMoreError')}</p>}
        {auditState==='success'&&auditHasMore&&<button type="button" className="workspace-history-more" aria-busy={auditLoadingMore} disabled={auditLoadingMore} onClick={()=>{void loadAuditHistory(auditNextOffset)}}>{t('workspaceUi.loadMore')}</button>}
      </div>}
    </section>
    <p className="or-field-hint">{t('workspaceUi.webhookOnly')}</p>
    <div className="or-obs-destinations">{destinations.map(destinationName=>{const type=destinationName==='Webhook'?'webhook':destinationName==='OpenTelemetry Collector'?'otlp':destinationName==='Datadog'?'datadog':destinationName==='Grafana Cloud'?'grafana':destinationName==='New Relic AI'?'newrelic':destinationName==='PostHog'?'posthog':null;return <div className="or-obs-dest-row" key={destinationName}><span className="or-provider-logo">{destinationName[0]}</span><span className="or-provider-name">{destinationName}{['Google BigQuery','Raindrop'].includes(destinationName)&&<> <span className="nav-beta-tag">Beta</span></>}</span><button type="button" className="or-add-dest-btn" disabled={!enabled||type===null} onClick={()=>{if(type)openDestination(type)}}>{t('section.obsAddDest')}</button></div>})}</div>
    {error&&!open&&<p className="workspace-form-error" role="alert">{error}</p>}
    {open&&<WorkspaceModal labelledBy={`${open}-title`} onClose={() => { if (!busy) close() }}><form className="workspace-dialog" onSubmit={e=>{e.preventDefault();void save()}}><h2 id={`${open}-title`}>{open==='posthog'?t('workspaceUi.addPostHog'):open==='grafana'?t('workspaceUi.addGrafana'):open==='newrelic'?t('workspaceUi.addNewRelic'):open==='datadog'?t('section.obsAddDest'):t(open==='webhook'?'workspaceUi.addWebhook':'workspaceUi.addOtlp')}</h2><label className="or-field-label" htmlFor={`${open}-name`}>{t('section.settingsName')}</label><input id={`${open}-name`} className="or-input" autoFocus required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>{open==='webhook'?<><label className="or-field-label" htmlFor="webhook-url">{t('section.settingsWebhookUrl')}</label><input id="webhook-url" className="or-input" type="url" required placeholder="https://example.com/webhook" value={url} onChange={e=>setUrl(e.target.value)}/><label className="or-field-label" htmlFor="webhook-signing-secret">{t('workspaceUi.webhookSigningSecret')}</label><input ref={signingSecretRef} id="webhook-signing-secret" className="or-input" type="password" autoComplete="new-password" minLength={32} maxLength={512} aria-describedby="webhook-signing-secret-hint"/><p className="or-field-hint" id="webhook-signing-secret-hint">{t('workspaceUi.webhookSigningSecretHint')}</p></>:open==='posthog'?<><label className="or-field-label" htmlFor="posthog-endpoint">{t('workspaceUi.postHogEndpoint')}</label><input id="posthog-endpoint" className="or-input" type="url" required placeholder="https://us.i.posthog.com/batch/" value={url} onChange={e=>setUrl(e.target.value)} aria-describedby="posthog-endpoint-hint"/><p className="or-field-hint" id="posthog-endpoint-hint">{t('workspaceUi.postHogEndpointHint')}</p><label className="or-field-label" htmlFor="posthog-project-key">{t('workspaceUi.postHogProjectKey')}</label><input ref={postHogProjectKeyRef} id="posthog-project-key" className="or-input" type="password" autoComplete="new-password" required minLength={20} maxLength={256} aria-describedby="posthog-project-key-hint"/><p className="or-field-hint" id="posthog-project-key-hint">{t('workspaceUi.postHogProjectKeyHint')}</p></>:open==='grafana'?<><label className="or-field-label" htmlFor="grafana-endpoint">{t('workspaceUi.grafanaEndpoint')}</label><input id="grafana-endpoint" className="or-input" type="url" required placeholder="https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs" value={url} onChange={e=>setUrl(e.target.value)} aria-describedby="grafana-endpoint-hint"/><p className="or-field-hint" id="grafana-endpoint-hint">{t('workspaceUi.grafanaEndpointHint')}</p><label className="or-field-label" htmlFor="grafana-authorization">{t('workspaceUi.grafanaAuthorization')}</label><input ref={grafanaAuthorizationRef} id="grafana-authorization" className="or-input" type="password" autoComplete="new-password" required minLength={16} maxLength={2048} aria-describedby="grafana-authorization-hint"/><p className="or-field-hint" id="grafana-authorization-hint">{t('workspaceUi.grafanaAuthorizationHint')}</p></>:open==='newrelic'?<><label className="or-field-label" htmlFor="newrelic-endpoint">{t('workspaceUi.newRelicEndpoint')}</label><input id="newrelic-endpoint" className="or-input" type="url" required placeholder="https://log-api.newrelic.com/log/v1" value={url} onChange={e=>setUrl(e.target.value)} aria-describedby="newrelic-endpoint-hint"/><p className="or-field-hint" id="newrelic-endpoint-hint">{t('workspaceUi.newRelicEndpointHint')}</p><label className="or-field-label" htmlFor="newrelic-api-key">{t('workspaceUi.newRelicApiKey')}</label><input ref={newRelicApiKeyRef} id="newrelic-api-key" className="or-input" type="password" autoComplete="new-password" required minLength={16} maxLength={512} aria-describedby="newrelic-api-key-hint"/><p className="or-field-hint" id="newrelic-api-key-hint">{t('workspaceUi.newRelicApiKeyHint')}</p></>:<><label className="or-field-label" htmlFor={`${open}-endpoint`}>{t('workspaceUi.otlpEndpoint')}</label><input id={`${open}-endpoint`} className="or-input" type="url" required placeholder={open==='datadog'?'https://http-intake.logs.datadoghq.com/api/v2/logs':'https://collector.example.com/v1/logs'} value={url} onChange={e=>setUrl(e.target.value)} aria-describedby={`${open}-endpoint-hint`}/><p className="or-field-hint" id={`${open}-endpoint-hint`}>{t('workspaceUi.otlpEndpointHint')}</p><label className="or-field-label" htmlFor={`${open}-authorization`}>{t('workspaceUi.otlpAuthorization')}</label><input ref={authorizationRef} id={`${open}-authorization`} className="or-input" type="password" autoComplete="new-password" maxLength={2048} aria-describedby={`${open}-authorization-hint`}/><p className="or-field-hint" id={`${open}-authorization-hint`}>{t('workspaceUi.otlpAuthorizationHint')}</p></>}<p>{t('workspaceUi.webhookPrivacy')}</p>{error&&<p className="workspace-form-error" role="alert">{error}</p>}<div className="workspace-inline-actions"><button className="or-configure-btn" type="button" disabled={busy} onClick={close}>{t('workspaceUi.cancel')}</button><button className="dashboard-keys-new-btn" type="submit" disabled={busy}>{t('section.save')}</button></div></form></WorkspaceModal>}
  </>
}

type DestinationRowData=Awaited<ReturnType<typeof listWorkspaceDestinations>>['data'][number]
type DeliveryHistoryItem={attemptCount:number;errorCode:'network'|'rejected'|'timeout'|'unknown';occurredAt:string|null;status:'delivered'|'failed'}
type WorkspaceDestinationAuditEvent={action:'created'|'deleted'|'disabled'|'enabled'|'unknown';actorUserId:string|null;destinationId:string;occurredAt:string|null}

function DestinationRow({locale,onChanged,row,t,workspaceId}:{locale:string;onChanged:()=>void;row:DestinationRowData;t:ReturnType<typeof useI18n>['t'];workspaceId:string}){
  const panelId=`workspace-deliveries-${useId().replace(/:/g,'')}`
  const [expanded,setExpanded]=useState(false)
  const [history,setHistory]=useState<DeliveryHistoryItem[]>([])
  const [historyState,setHistoryState]=useState<'idle'|'loading'|'success'|'error'>('idle')
  const [historyHasMore,setHistoryHasMore]=useState(false)
  const [historyNextOffset,setHistoryNextOffset]=useState(0)
  const [historyMoreError,setHistoryMoreError]=useState(false)
  const [historyLoadingMore,setHistoryLoadingMore]=useState(false)
  const historyRequestPending=useRef(false)
  const [action,setAction]=useState<'toggle'|'delete'|null>(null)
  const [confirmDelete,setConfirmDelete]=useState(false)
  const [actionError,setActionError]=useState(false)
  const deliveryStatus=row.lastDeliveryStatus==='delivered'?t('workspaceUi.deliveryHealthy'):row.lastDeliveryStatus==='failed'?t('workspaceUi.deliveryFailed'):t('workspaceUi.deliveryPending')
  const deliveryAt=formatDeliveryTime(row.lastDeliveryAt,locale)
  const deliveryError=row.lastDeliveryStatus==='failed'?deliveryErrorLabel(row.lastDeliveryErrorCode,t):null
  const accessibleStatus=[deliveryStatus,deliveryAt?`${t('workspaceUi.deliveryAt')}: ${deliveryAt}`:null,deliveryError].filter(Boolean).join('. ')

  async function loadHistory(offset:number){
    if(historyRequestPending.current)return
    historyRequestPending.current=true
    const initial=offset===0
    if(initial)setHistoryState('loading')
    else setHistoryLoadingMore(true)
    setHistoryMoreError(false)
    try{
      const result=await listWorkspaceDestinationDeliveries({data:{workspaceId,destinationId:row.id,limit:DELIVERY_PAGE_SIZE,offset}})
      const page=result.data.slice(0,safePageLimit(result.limit,DELIVERY_PAGE_SIZE)).map(projectDelivery).filter((delivery):delivery is DeliveryHistoryItem=>delivery!==null)
      setHistory(current=>(initial?page:[...current,...page]).slice(0,DELIVERY_HISTORY_LIMIT))
      const next=safeNextOffset(result.offset,result.limit,offset,DELIVERY_PAGE_SIZE)
      setHistoryNextOffset(next)
      setHistoryHasMore(Boolean(result.hasMore)&&next<DELIVERY_HISTORY_LIMIT)
      setHistoryState('success')
    }catch{
      if(initial){setHistory([]);setHistoryState('error')}else setHistoryMoreError(true)
    }finally{
      historyRequestPending.current=false
      setHistoryLoadingMore(false)
    }
  }

  async function toggleHistory(){
    if(expanded){setExpanded(false);return}
    setExpanded(true)
    if(historyState!=='idle')return
    await loadHistory(0)
  }

  async function toggleEnabled(){
    setAction('toggle')
    setActionError(false)
    try{
      await setWorkspaceDestinationEnabled({data:{workspaceId,destinationId:row.id,enabled:!row.enabled}})
      onChanged()
    }catch{
      setActionError(true)
    }finally{
      setAction(null)
    }
  }

  async function remove(){
    setAction('delete')
    setActionError(false)
    try{
      await deleteWorkspaceDestination({data:{workspaceId,destinationId:row.id}})
      onChanged()
    }catch{
      setActionError(true)
    }finally{
      setAction(null)
    }
  }

  return <div className="workspace-provider-item">
    <div className="workspace-provider-row"><div className="workspace-provider-identity"><strong>{row.name}</strong><span>{row.type}</span></div><span className="workspace-provider-status">{row.enabled?t('workspaceUi.configured'):t('requestLog.disabled')}<span role="status" aria-label={accessibleStatus}>{deliveryStatus}</span>{deliveryAt&&<time dateTime={row.lastDeliveryAt??undefined}>{t('workspaceUi.deliveryAt')}: {deliveryAt}</time>}{deliveryError&&<span>{deliveryError}</span>}</span><div className="workspace-destination-actions"><button type="button" className="workspace-delivery-toggle" aria-expanded={expanded} aria-controls={panelId} disabled={action!==null} onClick={()=>{void toggleHistory()}}>{t('workspaceUi.recentDeliveries')}</button><button type="button" className="workspace-delivery-toggle" aria-label={`${row.enabled?t('workspaceUi.disableDestination'):t('workspaceUi.enableDestination')}: ${row.name}`} disabled={action!==null} onClick={()=>{void toggleEnabled()}}>{row.enabled?t('workspaceUi.disableDestination'):t('workspaceUi.enableDestination')}</button><button type="button" className="workspace-destination-delete" aria-label={`${t('workspaceUi.deleteDestination')}: ${row.name}`} disabled={action!==null} onClick={()=>{setActionError(false);setConfirmDelete(true)}}>{t('workspaceUi.deleteDestination')}</button></div></div>
    {confirmDelete&&<div className="workspace-destination-confirm" role="group" aria-label={`${t('workspaceUi.deleteDestinationConfirmLabel')}: ${row.name}`}><p>{t('workspaceUi.deleteDestinationConfirm')}</p><div className="workspace-inline-actions"><button type="button" className="or-configure-btn" disabled={action!==null} onClick={()=>setConfirmDelete(false)}>{t('workspaceUi.cancel')}</button><button type="button" className="workspace-destination-delete" disabled={action!==null} onClick={()=>{void remove()}}>{t('workspaceUi.confirmDeleteDestination')}</button></div></div>}
    {actionError&&<p className="workspace-form-error workspace-destination-action-error" role="alert">{t('workspaceUi.destinationActionError')}</p>}
    {expanded&&<div className="workspace-delivery-history" id={panelId}>
      <button type="button" className="workspace-history-more" aria-busy={historyState==='loading'||historyLoadingMore} disabled={historyState==='loading'||historyLoadingMore||action!==null} onClick={()=>{void loadHistory(0)}}>{t(historyState==='error'?'workspaceUi.retryHistory':'workspaceUi.refreshDeliveryHistory')}</button>
      {historyState==='loading'&&<p role="status">{t('workspaceUi.deliveryHistoryLoading')}</p>}
      {historyState==='error'&&<p role="alert">{t('workspaceUi.deliveryHistoryError')}</p>}
      {historyState==='success'&&history.length===0&&<p>{t('workspaceUi.deliveryHistoryEmpty')}</p>}
      {historyState==='success'&&history.length>0&&<ol>{history.map((delivery,index)=>{
        const occurredAt=formatDeliveryTime(delivery.occurredAt,locale)
        const statusLabel=delivery.status==='delivered'?t('workspaceUi.deliveryHistoryDelivered'):t('workspaceUi.deliveryHistoryFailed')
        const errorLabel=delivery.status==='failed'?deliveryErrorLabel(delivery.errorCode,t):null
        return <li key={`${delivery.occurredAt??'unknown'}-${index}`}><span className={`workspace-delivery-result is-${delivery.status}`}>{statusLabel}</span>{errorLabel&&<span>{errorLabel}</span>}<span>{t('workspaceUi.deliveryAttempts')}: {delivery.attemptCount}</span>{occurredAt?<time dateTime={delivery.occurredAt??undefined}>{occurredAt}</time>:<span>{t('workspaceUi.deliveryTimeUnknown')}</span>}</li>
      })}</ol>}
      {historyState==='success'&&historyMoreError&&<p role="alert">{t('workspaceUi.deliveryHistoryMoreError')}</p>}
      {historyState==='success'&&historyHasMore&&<button type="button" className="workspace-history-more" aria-busy={historyLoadingMore} disabled={historyLoadingMore} onClick={()=>{void loadHistory(historyNextOffset)}}>{t('workspaceUi.loadMore')}</button>}
    </div>}
  </div>
}

function formatDeliveryTime(value:string|null,locale:string){
  if(!value)return null
  const date=new Date(value)
  return Number.isNaN(date.getTime())?null:date.toLocaleString(locale)
}

function deliveryErrorLabel(code:string|null,t:ReturnType<typeof useI18n>['t']){
  switch(code){
    case 'timeout':return t('workspaceUi.deliveryError.timeout')
    case 'rejected':return t('workspaceUi.deliveryError.rejected')
    case 'network':return t('workspaceUi.deliveryError.network')
    default:return t('workspaceUi.deliveryError.unknown')
  }
}

function auditActionLabel(action:string,t:ReturnType<typeof useI18n>['t']){
  switch(action){
    case 'created':return t('workspaceUi.destinationChange.created')
    case 'enabled':return t('workspaceUi.destinationChange.enabled')
    case 'disabled':return t('workspaceUi.destinationChange.disabled')
    case 'deleted':return t('workspaceUi.destinationChange.deleted')
    default:return t('workspaceUi.destinationChange.unknown')
  }
}

function safePageLimit(value:unknown,fallback:number){
  return Number.isSafeInteger(value)&&Number(value)>0?Math.min(Number(value),fallback):fallback
}

function safeNextOffset(offset:unknown,limit:unknown,fallbackOffset:number,fallbackLimit:number){
  const safeOffset=Number.isSafeInteger(offset)&&Number(offset)>=0?Number(offset):fallbackOffset
  const pageLimit=safePageLimit(limit,fallbackLimit)
  return Math.max(safeOffset+pageLimit,fallbackOffset+pageLimit)
}

function safeIdentifier(value:unknown){
  return typeof value==='string'&&value.length>0&&value.length<=160?value:null
}

function safeOccurredAt(value:unknown){
  if(typeof value!=='string'||value.length>64)return null
  const date=new Date(value)
  return Number.isNaN(date.getTime())?null:value
}

function projectDelivery(value:unknown):DeliveryHistoryItem|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null
  const item=value as Record<string,unknown>
  if(item.status!=='delivered'&&item.status!=='failed')return null
  const errorCode=item.errorCode==='timeout'||item.errorCode==='rejected'||item.errorCode==='network'?item.errorCode:'unknown'
  return {attemptCount:Number.isSafeInteger(item.attemptCount)&&Number(item.attemptCount)>=0&&Number(item.attemptCount)<=100?Number(item.attemptCount):0,errorCode,occurredAt:safeOccurredAt(item.occurredAt),status:item.status}
}

function projectAuditEvent(value:unknown):WorkspaceDestinationAuditEvent|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null
  const item=value as Record<string,unknown>
  const destinationId=safeIdentifier(item.destinationId)
  if(!destinationId)return null
  const action=item.action==='created'||item.action==='enabled'||item.action==='disabled'||item.action==='deleted'?item.action:'unknown'
  return {action,actorUserId:safeIdentifier(item.actorUserId),destinationId,occurredAt:safeOccurredAt(item.occurredAt)}
}
