// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const listWorkspaceDestinations = vi.fn()
const listWorkspaceDestinationDeliveries = vi.fn()
const listWorkspaceDestinationAuditEvents = vi.fn()
const saveWorkspaceDatadogHttp = vi.fn()
const saveWorkspaceGrafanaHttp = vi.fn()
const saveWorkspaceNewRelicHttp = vi.fn()
const saveWorkspaceOtlpHttp = vi.fn()
const saveWorkspacePostHogHttp = vi.fn()
const saveWorkspaceWebhook = vi.fn()
const setWorkspaceDestinationEnabled = vi.fn()
const deleteWorkspaceDestination = vi.fn()
const t = (key: string) => key

vi.mock('#/lib/workspace-observability', () => ({
  listWorkspaceDestinationDeliveries,
  listWorkspaceDestinationAuditEvents,
  listWorkspaceDestinations,
  saveWorkspaceDatadogHttp,
  saveWorkspaceGrafanaHttp,
  saveWorkspaceNewRelicHttp,
  saveWorkspaceOtlpHttp,
  saveWorkspacePostHogHttp,
  saveWorkspaceWebhook,
  setWorkspaceDestinationEnabled,
  deleteWorkspaceDestination,
}))
vi.mock('#/lib/i18n', () => ({
  useI18n: () => ({
    locale: 'en',
    t,
  }),
}))

const { WorkspaceDestinations } = await import('./workspace-destinations')

beforeEach(() => {
  HTMLDialogElement.prototype.showModal=vi.fn(function(this:HTMLDialogElement){this.setAttribute('open','')})
  HTMLDialogElement.prototype.close=vi.fn(function(this:HTMLDialogElement){this.removeAttribute('open')})
  saveWorkspaceWebhook.mockResolvedValue({saved:true})
  saveWorkspaceDatadogHttp.mockResolvedValue({saved:true})
  saveWorkspaceGrafanaHttp.mockResolvedValue({saved:true})
  saveWorkspaceNewRelicHttp.mockResolvedValue({saved:true})
  saveWorkspaceOtlpHttp.mockResolvedValue({saved:true})
  saveWorkspacePostHogHttp.mockResolvedValue({saved:true})
  setWorkspaceDestinationEnabled.mockResolvedValue({enabled:false,id:'pending',updated:true})
  deleteWorkspaceDestination.mockResolvedValue({deleted:true,id:'pending'})
  listWorkspaceDestinationDeliveries.mockResolvedValue({
    data: [],
    hasMore: false,
    limit: 10,
    offset: 0,
    totalCount: 0,
  })
  listWorkspaceDestinationAuditEvents.mockResolvedValue({data:[],hasMore:false,limit:25,offset:0,totalCount:0})
  listWorkspaceDestinations.mockResolvedValue({
    data: [
      {
        enabled: true,
        id: 'pending',
        lastDeliveryAt: null,
        lastDeliveryErrorCode: null,
        lastDeliveryStatus: null,
        name: 'Pending destination',
        type: 'webhook',
      },
      {
        enabled: true,
        id: 'healthy',
        lastDeliveryAt: '2026-09-24T09:01:00.000Z',
        lastDeliveryErrorCode: null,
        lastDeliveryStatus: 'delivered',
        name: 'Healthy destination',
        type: 'webhook',
      },
      {
        enabled: true,
        id: 'failed',
        lastDeliveryAt: '2026-09-24T09:02:00.000Z',
        lastDeliveryErrorCode: 'https://secret.example/header=token',
        lastDeliveryStatus: 'failed',
        name: 'Failed destination',
        type: 'webhook',
      },
    ],
  })
})

function openWebhookModal(){
  const webhookButton=screen.getByText('Webhook').closest('.or-obs-dest-row')?.querySelector('button')
  if(!webhookButton)throw new Error('Expected an enabled Webhook destination button.')
  fireEvent.click(webhookButton)
}

function openOtlpModal(){
  const otlpButton=screen.getByText('OpenTelemetry Collector').closest('.or-obs-dest-row')?.querySelector('button')
  if(!otlpButton)throw new Error('Expected an enabled OpenTelemetry Collector destination button.')
  fireEvent.click(otlpButton)
}

function openDatadogModal(){
  const datadogButton=screen.getByText('Datadog').closest('.or-obs-dest-row')?.querySelector('button')
  if(!datadogButton)throw new Error('Expected an enabled Datadog destination button.')
  fireEvent.click(datadogButton)
}

function openNewRelicModal(){
  const newRelicButton=screen.getByText('New Relic AI').closest('.or-obs-dest-row')?.querySelector('button')
  if(!newRelicButton)throw new Error('Expected an enabled New Relic AI destination button.')
  fireEvent.click(newRelicButton)
}

function openGrafanaModal(){
  const button=screen.getByText('Grafana Cloud').closest('.or-obs-dest-row')?.querySelector('button')
  if(!button)throw new Error('Expected an enabled Grafana Cloud destination button.')
  fireEvent.click(button)
}

function openPostHogModal(){
  const button=screen.getByText('PostHog').closest('.or-obs-dest-row')?.querySelector('button')
  if(!button)throw new Error('Expected an enabled PostHog destination button.')
  fireEvent.click(button)
}

it('enables only the six implemented observability destinations', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')

  const enabledButtons=screen.getAllByRole('button',{name:'section.obsAddDest'}).filter(button=>!button.hasAttribute('disabled'))
  expect(enabledButtons).toHaveLength(6)
  expect(screen.getByText('OpenTelemetry Collector').closest('.or-obs-dest-row')?.querySelector('button')?.disabled).toBe(false)
  expect(screen.getByText('Webhook').closest('.or-obs-dest-row')?.querySelector('button')?.disabled).toBe(false)
  expect(screen.getByText('Datadog').closest('.or-obs-dest-row')?.querySelector('button')?.disabled).toBe(false)
  expect(screen.getByText('Grafana Cloud').closest('.or-obs-dest-row')?.querySelector('button')?.disabled).toBe(false)
  expect(screen.getByText('New Relic AI').closest('.or-obs-dest-row')?.querySelector('button')?.disabled).toBe(false)
  expect(screen.getByText('PostHog').closest('.or-obs-dest-row')?.querySelector('button')?.disabled).toBe(false)
})

it('submits PostHog Cloud with a write-only project key and clears it after save', async () => {
  const projectKey='phc_0123456789abcdef01234567'
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openPostHogModal()

  const endpoint=screen.getByLabelText('workspaceUi.postHogEndpoint') as HTMLInputElement
  const key=screen.getByLabelText('workspaceUi.postHogProjectKey') as HTMLInputElement
  expect(screen.getByRole('dialog',{name:'workspaceUi.addPostHog'})).toBeTruthy()
  expect(endpoint.placeholder).toBe('https://us.i.posthog.com/batch/')
  expect(key.type).toBe('password')
  expect(key.autocomplete).toBe('new-password')
  expect(key.required).toBe(true)
  expect(key.minLength).toBe(20)
  expect(key.maxLength).toBe(256)
  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'PostHog production'}})
  fireEvent.change(endpoint,{target:{value:'https://us.i.posthog.com/batch/'}})
  fireEvent.change(key,{target:{value:projectKey}})
  fireEvent.submit(key.closest('form') as HTMLFormElement)

  await waitFor(()=>expect(saveWorkspacePostHogHttp).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',name:'PostHog production',endpoint:'https://us.i.posthog.com/batch/',projectKey}}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  openPostHogModal()
  expect((screen.getByLabelText('workspaceUi.postHogProjectKey') as HTMLInputElement).value).toBe('')
})

it('clears the PostHog project key on failure, cancel, and modal close', async () => {
  const projectKey='phc_0123456789abcdef01234567'
  saveWorkspacePostHogHttp.mockRejectedValueOnce(new Error(`rejected ${projectKey}`))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openPostHogModal()

  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'PostHog production'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.postHogEndpoint'),{target:{value:'https://eu.i.posthog.com/batch/'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.postHogProjectKey'),{target:{value:projectKey}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.postHogProjectKey').closest('form') as HTMLFormElement)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.saveError')
  expect((screen.getByLabelText('workspaceUi.postHogProjectKey') as HTMLInputElement).value).toBe('')
  expect(document.body.textContent).not.toContain(projectKey)
  expect(document.body.textContent).not.toContain('rejected')

  fireEvent.change(screen.getByLabelText('workspaceUi.postHogProjectKey'),{target:{value:projectKey}})
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))
  openPostHogModal()
  expect((screen.getByLabelText('workspaceUi.postHogProjectKey') as HTMLInputElement).value).toBe('')

  fireEvent.change(screen.getByLabelText('workspaceUi.postHogProjectKey'),{target:{value:projectKey}})
  fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}))
  openPostHogModal()
  expect((screen.getByLabelText('workspaceUi.postHogProjectKey') as HTMLInputElement).value).toBe('')
})

it('submits Grafana Cloud with a write-only Basic Authorization value', async () => {
  const authorization=`Basic ${'Y'.repeat(24)}`
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openGrafanaModal()

  const endpoint=screen.getByLabelText('workspaceUi.grafanaEndpoint') as HTMLInputElement
  const secret=screen.getByLabelText('workspaceUi.grafanaAuthorization') as HTMLInputElement
  expect(screen.getByRole('dialog',{name:'workspaceUi.addGrafana'})).toBeTruthy()
  expect(endpoint.placeholder).toBe('https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs')
  expect(secret.type).toBe('password')
  expect(secret.autocomplete).toBe('new-password')
  expect(secret.required).toBe(true)
  expect(secret.minLength).toBe(16)
  expect(secret.maxLength).toBe(2048)
  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Grafana production'}})
  fireEvent.change(endpoint,{target:{value:'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs'}})
  fireEvent.change(secret,{target:{value:authorization}})
  fireEvent.submit(secret.closest('form') as HTMLFormElement)

  await waitFor(()=>expect(saveWorkspaceGrafanaHttp).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',name:'Grafana production',endpoint:'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs',authorization}}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  openGrafanaModal()
  expect((screen.getByLabelText('workspaceUi.grafanaAuthorization') as HTMLInputElement).value).toBe('')
})

it('clears Grafana Authorization on cancel and modal close', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openGrafanaModal()
  fireEvent.change(screen.getByLabelText('workspaceUi.grafanaAuthorization'),{target:{value:`Basic ${'A'.repeat(24)}`}})
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))
  openGrafanaModal()
  expect((screen.getByLabelText('workspaceUi.grafanaAuthorization') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('workspaceUi.grafanaAuthorization'),{target:{value:`Basic ${'B'.repeat(24)}`}})
  fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}))
  openGrafanaModal()
  expect((screen.getByLabelText('workspaceUi.grafanaAuthorization') as HTMLInputElement).value).toBe('')
})

it('does not render Grafana Authorization or raw save failures', async () => {
  const authorization=`Basic ${'Z'.repeat(24)}`
  saveWorkspaceGrafanaHttp.mockRejectedValueOnce(new Error(`rejected ${authorization}`))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openGrafanaModal()
  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Grafana production'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.grafanaEndpoint'),{target:{value:'https://otlp-gateway-prod-us-central-0.grafana.net/otlp/v1/logs'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.grafanaAuthorization'),{target:{value:authorization}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.grafanaAuthorization').closest('form') as HTMLFormElement)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.saveError')
  expect(document.body.textContent).not.toContain(authorization)
  expect(document.body.textContent).not.toContain('rejected')
  expect(document.body.innerHTML).not.toContain(authorization)
})

it('submits New Relic through its dedicated runtime shape and clears the API key after save', async () => {
  const apiKey='NRAK-private-write-key'
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openNewRelicModal()

  const endpointInput=screen.getByLabelText('workspaceUi.newRelicEndpoint') as HTMLInputElement
  const apiKeyInput=screen.getByLabelText('workspaceUi.newRelicApiKey') as HTMLInputElement
  expect(screen.getByRole('dialog',{name:'workspaceUi.addNewRelic'})).toBeTruthy()
  expect(endpointInput.placeholder).toBe('https://log-api.newrelic.com/log/v1')
  expect(apiKeyInput.type).toBe('password')
  expect(apiKeyInput.autocomplete).toBe('new-password')
  expect(apiKeyInput.minLength).toBe(16)
  expect(apiKeyInput.maxLength).toBe(512)
  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'New Relic production'}})
  fireEvent.change(endpointInput,{target:{value:'https://log-api.newrelic.com/log/v1'}})
  fireEvent.change(apiKeyInput,{target:{value:apiKey}})
  fireEvent.submit(apiKeyInput.closest('form') as HTMLFormElement)

  await waitFor(()=>expect(saveWorkspaceNewRelicHttp).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',name:'New Relic production',endpoint:'https://log-api.newrelic.com/log/v1',apiKey}}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  openNewRelicModal()
  expect((screen.getByLabelText('workspaceUi.newRelicApiKey') as HTMLInputElement).value).toBe('')
})

it('clears the New Relic API key on cancel and modal close', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openNewRelicModal()
  fireEvent.change(screen.getByLabelText('workspaceUi.newRelicApiKey'),{target:{value:'NRAK-cancel-secret'}})
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))

  openNewRelicModal()
  expect((screen.getByLabelText('workspaceUi.newRelicApiKey') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('workspaceUi.newRelicApiKey'),{target:{value:'NRAK-close-secret'}})
  fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}))

  openNewRelicModal()
  expect((screen.getByLabelText('workspaceUi.newRelicApiKey') as HTMLInputElement).value).toBe('')
})

it('shows a fixed New Relic save error without exposing the API key or raw failure', async () => {
  const apiKey='NRAK-never-render-this-token'
  saveWorkspaceNewRelicHttp.mockRejectedValueOnce(new Error(`new relic rejected ${apiKey}`))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openNewRelicModal()

  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'New Relic production'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.newRelicEndpoint'),{target:{value:'https://log-api.newrelic.com/log/v1'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.newRelicApiKey'),{target:{value:apiKey}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.newRelicApiKey').closest('form') as HTMLFormElement)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.saveError')
  expect(document.body.textContent).not.toContain(apiKey)
  expect(document.body.textContent).not.toContain('new relic rejected')
  expect(document.body.innerHTML).not.toContain(apiKey)
})

it('submits Datadog through its dedicated runtime shape with a write-only API key', async () => {
  const authorization='0123456789abcdef0123456789abcdef'
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openDatadogModal()

  const authorizationInput=screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement
  expect(screen.getByRole('dialog',{name:'section.obsAddDest'})).toBeTruthy()
  expect(authorizationInput.type).toBe('password')
  expect(authorizationInput.autocomplete).toBe('new-password')
  expect(authorizationInput.value).toBe('')
  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Datadog production'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpEndpoint'),{target:{value:'https://http-intake.logs.datadoghq.com/api/v2/logs'}})
  fireEvent.change(authorizationInput,{target:{value:authorization}})
  fireEvent.submit(authorizationInput.closest('form') as HTMLFormElement)

  await waitFor(()=>expect(saveWorkspaceDatadogHttp).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',name:'Datadog production',endpoint:'https://http-intake.logs.datadoghq.com/api/v2/logs',apiKey:authorization}}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  openDatadogModal()
  expect((screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement).value).toBe('')
})

it('clears Datadog authorization on cancel and modal close', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openDatadogModal()
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpAuthorization'),{target:{value:'DD-API-KEY cancel-secret'}})
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))

  openDatadogModal()
  expect((screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpAuthorization'),{target:{value:'DD-API-KEY close-secret'}})
  fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}))

  openDatadogModal()
  expect((screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement).value).toBe('')
})

it('shows a fixed Datadog save error without exposing authorization content', async () => {
  const authorization='DD-API-KEY never-render-this-token'
  saveWorkspaceDatadogHttp.mockRejectedValueOnce(new Error(`datadog rejected ${authorization}`))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openDatadogModal()

  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Datadog production'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpEndpoint'),{target:{value:'https://http-intake.logs.datadoghq.com/api/v2/logs'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpAuthorization'),{target:{value:authorization}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.otlpAuthorization').closest('form') as HTMLFormElement)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.saveError')
  expect(document.body.textContent).not.toContain(authorization)
  expect(document.body.textContent).not.toContain('datadog rejected')
  expect(document.body.innerHTML).not.toContain(authorization)
})

it('submits an OTLP endpoint with an optional write-only Authorization value', async () => {
  const authorization='Bearer private-collector-token'
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openOtlpModal()

  const authorizationInput=screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement
  expect(screen.getByRole('dialog',{name:'workspaceUi.addOtlp'})).toBeTruthy()
  expect(authorizationInput.type).toBe('password')
  expect(authorizationInput.autocomplete).toBe('new-password')
  expect(authorizationInput.value).toBe('')
  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Primary collector'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpEndpoint'),{target:{value:'https://collector.example.com/v1/logs'}})
  fireEvent.change(authorizationInput,{target:{value:authorization}})
  fireEvent.submit(authorizationInput.closest('form') as HTMLFormElement)

  await waitFor(()=>expect(saveWorkspaceOtlpHttp).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',name:'Primary collector',endpoint:'https://collector.example.com/v1/logs',authorization}}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  openOtlpModal()
  expect((screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement).value).toBe('')
})

it('clears OTLP Authorization on cancel and modal close', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openOtlpModal()
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpAuthorization'),{target:{value:'Bearer cancel-secret'}})
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))

  openOtlpModal()
  expect((screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpAuthorization'),{target:{value:'Bearer close-secret'}})
  fireEvent(screen.getByRole('dialog'),new Event('cancel',{cancelable:true}))

  openOtlpModal()
  expect((screen.getByLabelText('workspaceUi.otlpAuthorization') as HTMLInputElement).value).toBe('')
})

it('shows a fixed OTLP save error without exposing Authorization content', async () => {
  const authorization='Bearer never-render-this-token'
  saveWorkspaceOtlpHttp.mockRejectedValueOnce(new Error(`collector rejected ${authorization}`))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openOtlpModal()

  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Primary collector'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpEndpoint'),{target:{value:'https://collector.example.com/v1/logs'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.otlpAuthorization'),{target:{value:authorization}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.otlpAuthorization').closest('form') as HTMLFormElement)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.saveError')
  expect(document.body.textContent).not.toContain(authorization)
  expect(document.body.textContent).not.toContain('collector rejected')
  expect(document.body.innerHTML).not.toContain(authorization)
})

it('uses an optional non-autofilled password field with the documented length bounds', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openWebhookModal()

  const input=screen.getByLabelText('workspaceUi.webhookSigningSecret') as HTMLInputElement
  expect(input.type).toBe('password')
  expect(input.autocomplete).toBe('new-password')
  expect(input.required).toBe(false)
  expect(input.minLength).toBe(32)
  expect(input.maxLength).toBe(512)
  expect(input.getAttribute('aria-describedby')).toBe('webhook-signing-secret-hint')
  expect(screen.getByText('workspaceUi.webhookSigningSecretHint')).toBeTruthy()
})

it('submits the current signing secret and clears it after a successful save', async () => {
  const signingSecret='s'.repeat(32)
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openWebhookModal()

  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Audit webhook'}})
  fireEvent.change(screen.getByLabelText('section.settingsWebhookUrl'),{target:{value:'https://example.com/webhook'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.webhookSigningSecret'),{target:{value:signingSecret}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.webhookSigningSecret').closest('form') as HTMLFormElement)

  await waitFor(()=>expect(saveWorkspaceWebhook).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',name:'Audit webhook',url:'https://example.com/webhook',signingSecret}}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  openWebhookModal()
  expect((screen.getByLabelText('workspaceUi.webhookSigningSecret') as HTMLInputElement).value).toBe('')
})

it('clears the signing secret on cancel and modal close', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openWebhookModal()
  fireEvent.change(screen.getByLabelText('workspaceUi.webhookSigningSecret'),{target:{value:'c'.repeat(32)}})
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))

  openWebhookModal()
  expect((screen.getByLabelText('workspaceUi.webhookSigningSecret') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('workspaceUi.webhookSigningSecret'),{target:{value:'d'.repeat(32)}})
  fireEvent(screen.getByLabelText('workspaceUi.webhookSigningSecret').closest('dialog') as HTMLDialogElement,new Event('cancel',{cancelable:true}))

  openWebhookModal()
  expect((screen.getByLabelText('workspaceUi.webhookSigningSecret') as HTMLInputElement).value).toBe('')
})

it('shows only a fixed save error and does not render rejected secret content', async () => {
  const signingSecret='x'.repeat(32)
  saveWorkspaceWebhook.mockRejectedValueOnce(new Error(`rejected ${signingSecret} endpoint credential`))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  openWebhookModal()

  fireEvent.change(screen.getByLabelText('section.settingsName'),{target:{value:'Audit webhook'}})
  fireEvent.change(screen.getByLabelText('section.settingsWebhookUrl'),{target:{value:'https://example.com/webhook'}})
  fireEvent.change(screen.getByLabelText('workspaceUi.webhookSigningSecret'),{target:{value:signingSecret}})
  fireEvent.submit(screen.getByLabelText('workspaceUi.webhookSigningSecret').closest('form') as HTMLFormElement)

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.saveError')
  expect(document.body.textContent).not.toContain(signingSecret)
  expect(document.body.textContent).not.toContain('endpoint credential')
  expect(document.body.innerHTML).not.toContain(signingSecret)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('renders pending, healthy, and failed delivery health as accessible statuses', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  expect(
    await screen.findByRole('status', {
      name: 'workspaceUi.deliveryPending',
    }),
  ).toBeTruthy()
  expect(
    screen.getByRole('status', {
      name: /workspaceUi\.deliveryHealthy\. workspaceUi\.deliveryAt:/,
    }),
  ).toBeTruthy()
  expect(
    screen.getByRole('status', {
      name: /workspaceUi\.deliveryFailed\. workspaceUi\.deliveryAt:.*workspaceUi\.deliveryError\.unknown/,
    }),
  ).toBeTruthy()
})

it('renders only an allowlisted error category and never raw destination details', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  await screen.findByText('Failed destination')
  expect(screen.getAllByText('workspaceUi.deliveryError.unknown')).toHaveLength(1)
  expect(screen.queryByText(/secret\.example/)).toBeNull()
  expect(document.body.textContent).not.toContain('header=token')
})

it('loads at most ten recent deliveries only after the history is expanded', async () => {
  let resolveHistory: ((value: unknown) => void) | undefined
  listWorkspaceDestinationDeliveries.mockImplementationOnce(() => new Promise(resolve => { resolveHistory=resolve }))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  const toggle=(await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[0]
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(listWorkspaceDestinationDeliveries).not.toHaveBeenCalled()

  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(toggle.getAttribute('aria-controls')).toBeTruthy()
  expect(screen.getByText('workspaceUi.deliveryHistoryLoading')).toBeTruthy()
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',destinationId:'pending',limit:10,offset:0}})

  resolveHistory?.({data:[],hasMore:false,limit:10,offset:0,totalCount:0})
  expect(await screen.findByText('workspaceUi.deliveryHistoryEmpty')).toBeTruthy()
})

it('renders safe delivery metadata and maps only allowlisted error categories', async () => {
  listWorkspaceDestinationDeliveries.mockResolvedValueOnce({
    data:[
      {status:'delivered',errorCode:null,attemptCount:1,occurredAt:'2026-09-24T09:04:00.000Z',payload:'do not render'},
      {status:'failed',errorCode:'timeout',attemptCount:3,occurredAt:'2026-09-24T09:03:00.000Z',rawError:'secret failure'},
      {status:'failed',errorCode:'not-allowlisted',attemptCount:2,occurredAt:'2026-09-24T09:02:00.000Z',url:'https://secret.example'},
    ],
    hasMore:false,
    limit:10,
    offset:0,
    totalCount:3,
  })
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  fireEvent.click((await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[1])
  expect(await screen.findByText('workspaceUi.deliveryHistoryDelivered')).toBeTruthy()
  expect(screen.getByText('workspaceUi.deliveryError.timeout')).toBeTruthy()
  expect(screen.getAllByText('workspaceUi.deliveryError.unknown').length).toBeGreaterThan(0)
  expect(screen.getByText('workspaceUi.deliveryAttempts: 3')).toBeTruthy()
  expect(document.body.textContent).not.toContain('do not render')
  expect(document.body.textContent).not.toContain('secret failure')
  expect(document.body.textContent).not.toContain('secret.example')
})

it('shows a fixed safe error without exposing the rejected server content', async () => {
  listWorkspaceDestinationDeliveries.mockRejectedValueOnce(new Error('raw database password and endpoint URL'))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  fireEvent.click((await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[2])
  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.deliveryHistoryError')
  expect(document.body.textContent).not.toContain('database password')
  expect(document.body.textContent).not.toContain('endpoint URL')
})

it('collapses with matching aria semantics and does not reload cached history', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  const toggle=(await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[0]

  fireEvent.click(toggle)
  expect(await screen.findByText('workspaceUi.deliveryHistoryEmpty')).toBeTruthy()
  const panelId=toggle.getAttribute('aria-controls')
  expect(document.getElementById(panelId ?? '')).toBeTruthy()

  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(document.getElementById(panelId ?? '')).toBeNull()
  fireEvent.click(toggle)
  expect(await screen.findByText('workspaceUi.deliveryHistoryEmpty')).toBeTruthy()
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(1)
})

it('appends bounded safe delivery pages, blocks duplicate requests, and keeps pages cached', async () => {
  const firstPage=Array.from({length:10},(_,index)=>({status:'delivered',errorCode:null,attemptCount:1,occurredAt:`2026-09-24T09:${String(index).padStart(2,'0')}:00.000Z`}))
  let resolveMore:((value:unknown)=>void)|undefined
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce({data:firstPage,hasMore:true,limit:10,offset:0,totalCount:20})
    .mockImplementationOnce(()=>new Promise(resolve=>{resolveMore=resolve}))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  const toggle=(await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[0]
  fireEvent.click(toggle)
  const loadMore=await screen.findByRole('button',{name:'workspaceUi.loadMore'})
  fireEvent.click(loadMore)
  fireEvent.click(loadMore)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(2)
  expect(listWorkspaceDestinationDeliveries).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',destinationId:'pending',limit:10,offset:10}})
  expect(loadMore.getAttribute('aria-busy')).toBe('true')
  expect(loadMore.hasAttribute('disabled')).toBe(true)

  resolveMore?.({
    data:[{status:'failed',errorCode:'network',attemptCount:2,occurredAt:'2026-09-24T10:00:00.000Z',payload:'hidden payload',url:'https://hidden.example',headers:{authorization:'secret'},model:'hidden-model',generation:'hidden-generation',rawError:'hidden error'}],
    hasMore:false,limit:10,offset:10,totalCount:11,
  })
  expect(await screen.findByText('workspaceUi.deliveryError.network')).toBeTruthy()
  expect(document.body.textContent).not.toContain('hidden payload')
  expect(document.body.textContent).not.toContain('hidden.example')
  expect(document.body.textContent).not.toContain('hidden-model')
  expect(document.body.textContent).not.toContain('hidden-generation')
  expect(document.body.textContent).not.toContain('hidden error')
  expect(screen.queryByRole('button',{name:'workspaceUi.loadMore'})).toBeNull()

  fireEvent.click(toggle)
  fireEvent.click(toggle)
  expect(await screen.findByText('workspaceUi.deliveryError.network')).toBeTruthy()
  expect(listWorkspaceDestinationDeliveries).toHaveBeenCalledTimes(2)
})

it('keeps existing deliveries and shows only a fixed error when loading more fails', async () => {
  listWorkspaceDestinationDeliveries
    .mockResolvedValueOnce({data:[{status:'delivered',errorCode:null,attemptCount:1,occurredAt:'2026-09-24T09:00:00.000Z'}],hasMore:true,limit:10,offset:0,totalCount:11})
    .mockRejectedValueOnce(new Error('payload URL secret model generation raw error'))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  fireEvent.click((await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[0])
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.loadMore'}))
  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.deliveryHistoryMoreError')
  expect(screen.getByText('workspaceUi.deliveryHistoryDelivered')).toBeTruthy()
  expect(document.body.textContent).not.toContain('payload URL secret')
})

it('disables and enables a destination, blocks actions while busy, and refreshes the list', async () => {
  let resolveToggle: ((value: unknown) => void) | undefined
  setWorkspaceDestinationEnabled.mockImplementationOnce(() => new Promise(resolve => { resolveToggle=resolve }))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  const disable=await screen.findByRole('button',{name:'workspaceUi.disableDestination: Pending destination'})
  fireEvent.click(disable)
  expect(setWorkspaceDestinationEnabled).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',destinationId:'pending',enabled:false}})
  expect(disable.hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('button',{name:'workspaceUi.deleteDestination: Pending destination'}).hasAttribute('disabled')).toBe(true)

  resolveToggle?.({enabled:false,id:'pending',updated:true})
  await waitFor(()=>expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2))

  listWorkspaceDestinations.mockResolvedValueOnce({data:[{enabled:false,id:'pending',lastDeliveryAt:null,lastDeliveryErrorCode:null,lastDeliveryStatus:null,name:'Pending destination',type:'webhook'}]})
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.disableDestination: Pending destination'}))
  await waitFor(()=>expect(listWorkspaceDestinations).toHaveBeenCalledTimes(3))
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.enableDestination: Pending destination'}))
  expect(setWorkspaceDestinationEnabled).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',destinationId:'pending',enabled:true}})
})

it('requires inline confirmation and supports cancelling deletion', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.deleteDestination: Pending destination'}))
  const confirmation=screen.getByRole('group',{name:'workspaceUi.deleteDestinationConfirmLabel: Pending destination'})
  expect(confirmation.textContent).toContain('workspaceUi.deleteDestinationConfirm')
  expect(deleteWorkspaceDestination).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.cancel'}))
  expect(screen.queryByRole('group',{name:'workspaceUi.deleteDestinationConfirmLabel: Pending destination'})).toBeNull()
  expect(deleteWorkspaceDestination).not.toHaveBeenCalled()
})

it('confirms deletion, blocks confirmation while busy, and refreshes the list', async () => {
  let resolveDelete: ((value: unknown) => void) | undefined
  deleteWorkspaceDestination.mockImplementationOnce(() => new Promise(resolve => { resolveDelete=resolve }))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.deleteDestination: Pending destination'}))
  const confirm=screen.getByRole('button',{name:'workspaceUi.confirmDeleteDestination'})
  fireEvent.click(confirm)
  expect(deleteWorkspaceDestination).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',destinationId:'pending'}})
  expect(confirm.hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('button',{name:'workspaceUi.cancel'}).hasAttribute('disabled')).toBe(true)

  resolveDelete?.({deleted:true,id:'pending'})
  await waitFor(()=>expect(listWorkspaceDestinations).toHaveBeenCalledTimes(2))
})

it('shows a fixed safe action error without exposing exception text and preserves history', async () => {
  setWorkspaceDestinationEnabled.mockRejectedValueOnce(new Error('secret endpoint and database password'))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)

  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.disableDestination: Pending destination'}))
  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.destinationActionError')
  expect(document.body.textContent).not.toContain('secret endpoint')
  expect(document.body.textContent).not.toContain('database password')

  fireEvent.click(screen.getAllByRole('button',{name:'workspaceUi.recentDeliveries'})[0])
  expect(await screen.findByText('workspaceUi.deliveryHistoryEmpty')).toBeTruthy()
})

it('loads destination changes only when expanded and reuses the cached result', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  await screen.findByText('Pending destination')
  const toggle=screen.getByRole('button',{name:'workspaceUi.destinationChanges'})

  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(listWorkspaceDestinationAuditEvents).not.toHaveBeenCalled()
  fireEvent.click(toggle)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledWith({data:{workspaceId:'workspace_123',limit:25,offset:0}})
  expect(await screen.findByText('workspaceUi.destinationChangesEmpty')).toBeTruthy()

  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(toggle)
  expect(await screen.findByText('workspaceUi.destinationChangesEmpty')).toBeTruthy()
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(1)
})

it('loads and caches bounded destination audit pages without rendering hostile extras', async () => {
  let resolveMore:((value:unknown)=>void)|undefined
  listWorkspaceDestinationAuditEvents
    .mockResolvedValueOnce({data:[{action:'created',actorUserId:'user_1',destinationId:'destination_1',occurredAt:'2026-09-24T10:00:00.000Z'}],hasMore:true,limit:25,offset:0,totalCount:26})
    .mockImplementationOnce(()=>new Promise(resolve=>{resolveMore=resolve}))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  const toggle=await screen.findByRole('button',{name:'workspaceUi.destinationChanges'})

  fireEvent.click(toggle)
  const loadMore=await screen.findByRole('button',{name:'workspaceUi.loadMore'})
  fireEvent.click(loadMore)
  fireEvent.click(loadMore)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(2)
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',limit:25,offset:25}})

  resolveMore?.({data:[{action:'disabled',actorUserId:'user_2',destinationId:'destination_2',occurredAt:'2026-09-24T10:01:00.000Z',payload:'hidden audit payload',secret:'hidden secret',model:'hidden model',generation:'hidden generation',rawError:'hidden raw error'}],hasMore:false,limit:25,offset:25,totalCount:2})
  expect(await screen.findByText('workspaceUi.destinationChange.disabled',{selector:'strong'})).toBeTruthy()
  expect(document.body.textContent).not.toContain('hidden audit payload')
  expect(document.body.textContent).not.toContain('hidden secret')
  expect(document.body.textContent).not.toContain('hidden model')
  expect(document.body.textContent).not.toContain('hidden generation')
  expect(document.body.textContent).not.toContain('hidden raw error')

  fireEvent.click(toggle)
  fireEvent.click(toggle)
  expect(await screen.findByText('workspaceUi.destinationChange.disabled',{selector:'strong'})).toBeTruthy()
  expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(2)
})

it('refetches destination changes with selected action and destination filters', async () => {
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.destinationChanges'}))
  await screen.findByText('workspaceUi.destinationChangesEmpty')

  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesActionFilter'),{target:{value:'disabled'}})
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',action:'disabled',limit:25,offset:0}}))
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesDestinationFilter'),{target:{value:'healthy'}})
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',action:'disabled',destinationId:'healthy',limit:25,offset:0}}))

  const destinationFilter=screen.getByLabelText('workspaceUi.destinationChangesDestinationFilter') as HTMLSelectElement
  expect([...destinationFilter.options].map(option=>[option.value,option.text])).toEqual([
    ['', 'workspaceUi.destinationChangesAllDestinations'],
    ['pending','Pending destination'],
    ['healthy','Healthy destination'],
    ['failed','Failed destination'],
  ])
})

it('retains destination audit filters while loading more results', async () => {
  listWorkspaceDestinationAuditEvents.mockResolvedValue({data:[],hasMore:true,limit:25,offset:0,totalCount:26})
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.destinationChanges'}))
  await screen.findByRole('button',{name:'workspaceUi.loadMore'})
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesActionFilter'),{target:{value:'created'}})
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',action:'created',limit:25,offset:0}}))
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesDestinationFilter'),{target:{value:'pending'}})
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',action:'created',destinationId:'pending',limit:25,offset:0}}))

  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.loadMore'}))
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_123',action:'created',destinationId:'pending',limit:25,offset:25}}))
})

it('ignores stale destination audit responses after filters change', async () => {
  let resolveInitial:((value:unknown)=>void)|undefined
  listWorkspaceDestinationAuditEvents.mockImplementationOnce(()=>new Promise(resolve=>{resolveInitial=resolve}))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.destinationChanges'}))
  fireEvent.change(screen.getByLabelText('workspaceUi.destinationChangesActionFilter'),{target:{value:'enabled'}})
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenCalledTimes(2))

  resolveInitial?.({data:[{action:'deleted',actorUserId:'stale_actor',destinationId:'stale_destination',occurredAt:'2026-09-24T10:00:00.000Z'}],hasMore:false,limit:25,offset:0,totalCount:1})
  await waitFor(()=>expect(screen.getByText('workspaceUi.destinationChangesEmpty')).toBeTruthy())
  expect(document.body.textContent).not.toContain('stale_actor')
  expect(document.body.textContent).not.toContain('stale_destination')
})

it('resets delivery and audit caches when the workspace changes', async () => {
  const {rerender}=render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  fireEvent.click((await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[0])
  expect(await screen.findByText('workspaceUi.deliveryHistoryEmpty')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.destinationChanges'}))
  expect(await screen.findByText('workspaceUi.destinationChangesEmpty')).toBeTruthy()

  rerender(<WorkspaceDestinations enabled workspaceId="workspace_456" />)
  await waitFor(()=>expect(listWorkspaceDestinations).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_456'}}))
  expect(screen.getByRole('button',{name:'workspaceUi.destinationChanges'}).getAttribute('aria-expanded')).toBe('false')
  fireEvent.click((await screen.findAllByRole('button',{name:'workspaceUi.recentDeliveries'}))[0])
  await waitFor(()=>expect(listWorkspaceDestinationDeliveries).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_456',destinationId:'pending',limit:10,offset:0}}))
  fireEvent.click(screen.getByRole('button',{name:'workspaceUi.destinationChanges'}))
  await waitFor(()=>expect(listWorkspaceDestinationAuditEvents).toHaveBeenLastCalledWith({data:{workspaceId:'workspace_456',limit:25,offset:0}}))
})

it('renders only the safe destination change projection and allowlisted action labels', async () => {
  listWorkspaceDestinationAuditEvents.mockResolvedValueOnce({
    data:[
      {action:'created',actorUserId:'user_123',destinationId:'destination_123',occurredAt:'2026-09-24T10:00:00.000Z',config:{secret:'do not render'},url:'https://secret.example'},
      {action:'unexpected-secret-action',actorUserId:'user_456',destinationId:'destination_456',occurredAt:'2026-09-24T10:01:00.000Z',rawError:'database password'},
    ],
    hasMore:false,limit:25,offset:0,totalCount:2,
  })
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.destinationChanges'}))

  expect(await screen.findByText('workspaceUi.destinationChange.created',{selector:'strong'})).toBeTruthy()
  expect(screen.getByText('workspaceUi.destinationChange.unknown')).toBeTruthy()
  expect(screen.getByText('workspaceUi.destinationChangesActor: user_123')).toBeTruthy()
  expect(screen.getByText('workspaceUi.destinationChangesDestination: destination_456')).toBeTruthy()
  expect(document.body.textContent).not.toContain('unexpected-secret-action')
  expect(document.body.textContent).not.toContain('do not render')
  expect(document.body.textContent).not.toContain('secret.example')
  expect(document.body.textContent).not.toContain('database password')
})

it('shows a fixed destination change error without leaking rejected content', async () => {
  listWorkspaceDestinationAuditEvents.mockRejectedValueOnce(new Error('secret header, payload, and raw database error'))
  render(<WorkspaceDestinations enabled workspaceId="workspace_123" />)
  fireEvent.click(await screen.findByRole('button',{name:'workspaceUi.destinationChanges'}))

  expect((await screen.findByRole('alert')).textContent).toBe('workspaceUi.destinationChangesError')
  expect(document.body.textContent).not.toContain('secret header')
  expect(document.body.textContent).not.toContain('raw database error')
})
