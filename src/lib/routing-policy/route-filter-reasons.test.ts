import { describe, expect, it } from 'vitest'

import {
  getRouteFilterActions,
  getRouteFilterReasonAction,
  localizeRouteFilterReasonCatalog,
  routeFilterReasonCatalog,
  routeFilterReasonLabels,
} from './route-filter-reasons'

describe('route filter support actions', () => {
  it('maps policy conflicts to concrete, deduplicated recovery actions', () => {
    expect(
      getRouteFilterActions([
        'provider_not_in_only',
        'max_price_exceeded',
        'provider_not_in_only',
      ]),
    ).toEqual([
      'Add the provider to only or clear the provider-only constraint.',
      'Raise max_price or choose a cheaper model/provider before retrying the request.',
    ])
  })

  it('keeps unknown reason codes visible without inventing a policy fix', () => {
    expect(getRouteFilterReasonAction('future_policy_reason')).toBe(
      'Review the raw routing reason future_policy_reason before changing provider policy.',
    )
  })

  it('publishes one safe troubleshooting example for every reason code', () => {
    expect(routeFilterReasonCatalog).toHaveLength(
      Object.keys(routeFilterReasonLabels).length,
    )
    expect(
      routeFilterReasonCatalog.every(
        (reason) => reason.example.length > 20 && !reason.example.includes('sk-'),
      ),
    ).toBe(true)
    expect(
      routeFilterReasonCatalog.find(
        (reason) => reason.code === 'max_price_exceeded',
      )?.example,
    ).toContain('provider.max_price.completion')
  })

  it('derives localized copy from stable reason codes without changing the API catalog', () => {
    const localized = localizeRouteFilterReasonCatalog((key) => `translated:${key}`)

    expect(localized[0]).toMatchObject({
      action: 'translated:routing.filterReason.data_policy_mismatch.action',
      code: 'data_policy_mismatch',
      example: 'translated:routing.filterReason.data_policy_mismatch.example',
      label: 'translated:routing.filterReason.data_policy_mismatch.label',
    })
    expect(routeFilterReasonCatalog[0]?.label).toBe(
      'Data policy requires a stricter provider',
    )
  })
})
