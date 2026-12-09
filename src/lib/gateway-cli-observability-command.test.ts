import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-observability-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI Observability read commands', () => {
  it('lists safe destination state from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/observability/destinations?limit=50&offset=0')
      return Response.json({
        data: [{
          config: { endpoint: 'https://private.example', secret: 'private' },
          created_at: '2026-09-25T01:00:00.000Z',
          enabled: true,
          id: 'destination_1',
          last_delivery_at: '2026-09-25T01:01:00.000Z',
          last_delivery_error_code: null,
          last_delivery_status: 'delivered',
          name: 'Production OTLP',
          privacy_mode: true,
          sampling_rate: 0.25,
          type: 'otel-collector',
          updated_at: '2026-09-25T01:02:00.000Z',
        }],
        has_more: false,
        limit: 50,
        offset: 0,
        total_count: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['observability-destinations'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({ total_count: 1 }))
    expect(JSON.stringify(result)).not.toMatch(/private\.example|"secret":"private"|private-observability-cli-key/)
  })

  it('lists safe destination lifecycle audit events with Workspace scope', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/observability/destination-audit-events?workspace_id=workspace_1&limit=25&offset=0',
      )
      return Response.json({
        data: [{
          action: 'disabled',
          actor_user_id: 'user_1',
          config: { secret: 'private' },
          destination_id: 'destination_1',
          occurred_at: '2026-09-25T01:00:00.000Z',
        }],
        has_more: false,
        limit: 25,
        object: 'observability_destination_audit_events',
        offset: 0,
        total_count: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['observability-audit', '--workspace-id', 'workspace_1'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: [expect.objectContaining({ action: 'disabled', destination_id: 'destination_1' })],
    }))
    expect(JSON.stringify(result)).not.toContain('"secret":"private"')
  })

  it('lists safe delivery outcomes for one destination', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/observability/destinations/dest_1/deliveries?limit=2&offset=0',
      )
      return Response.json({
        data: [{
          attempt_count: 3,
          error_code: 'timeout',
          occurred_at: '2026-09-25T01:00:00.000Z',
          payload: 'private payload',
          raw_error: 'private failure',
          status: 'failed',
        }],
        has_more: false,
        limit: 2,
        object: 'observability_delivery_history',
        offset: 0,
        total_count: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['observability-deliveries', '--destination-id', 'dest_1', '--limit', '2'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: [{ attempt_count: 3, error_code: 'timeout', occurred_at: '2026-09-25T01:00:00.000Z', status: 'failed' }],
      destination_id: 'dest_1',
    }))
    expect(JSON.stringify(result)).not.toMatch(/private payload|private failure/)
  })

  it('enables a destination with a bounded PATCH and safe receipt', async () => {
    const id = '123e4567-e89b-12d3-a456-426614174000'
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/observability/destinations/${id}`)
      expect(init?.method).toBe('PATCH')
      expect(init?.body).toBe('{"enabled":true}')
      expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${apiKey}`)
      return Response.json({data:{id,enabled:true,config:{secret:'never-output'}}})
    }) as unknown as typeof fetch

    const result = await runGatewayCli({args:['observability-destination-toggle','--id',id,'--enabled','true'],environment,fetchImpl})
    expect(result).toEqual({exitCode:0,output:{enabled:true,id,object:'observability_destination_update'}})
    expect(JSON.stringify(result)).not.toContain('never-output')
  })

  it('soft-deletes only after exact identity confirmation', async () => {
    const id = '123e4567-e89b-12d3-a456-426614174000'
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/observability/destinations/${id}`)
      expect(init?.method).toBe('DELETE')
      return Response.json({deleted:true})
    }) as unknown as typeof fetch

    const result = await runGatewayCli({args:['observability-destination-delete','--id',id,'--confirm',id],environment,fetchImpl})
    expect(result).toEqual({exitCode:0,output:{deleted:true,id,object:'observability_destination_delete'}})
  })

  it('reads one destination without exposing its config', async () => {
    const id = '123e4567-e89b-12d3-a456-426614174000'
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/observability/destinations/${id}`)
      return Response.json({data:{created_at:'2026-09-25T01:00:00.000Z',enabled:true,id,last_delivery_at:null,last_delivery_error_code:null,last_delivery_status:null,name:'PostHog',privacy_mode:true,sampling_rate:1,type:'posthog',updated_at:'2026-09-25T01:00:00.000Z',config:{projectKey:'private'}}})
    }) as unknown as typeof fetch
    const result = await runGatewayCli({args:['observability-destination','--id',id],environment,fetchImpl})
    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toContain('projectKey')
  })

  it('forwards allowlisted audit filters only', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toContain('destination_id=destination_1')
      expect(String(url)).toContain('action=disabled')
      return Response.json({data:[],has_more:false,limit:25,object:'observability_destination_audit_events',offset:0,total_count:0})
    }) as unknown as typeof fetch
    const result = await runGatewayCli({args:['observability-audit','--workspace-id','workspace_1','--destination-id','destination_1','--action','disabled'],environment,fetchImpl})
    expect(result.exitCode).toBe(0)
  })

  it.each([
    ['observability-destinations', '--extra'],
    ['observability-audit', '--workspace-id', ''],
    ['observability-deliveries', '--destination-id', ' dest_1'],
  ])('rejects invalid arguments before I/O', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
