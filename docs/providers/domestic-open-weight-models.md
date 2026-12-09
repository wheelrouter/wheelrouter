# Domestic open-weight model routing

Updated: 2026-10-31.

## What is connected

The static gateway catalog includes these official hosted API routes for
open-weight model families:

| Gateway ID | Upstream ID | Provider credential | Published USD estimate per 1M tokens (input / output) |
| --- | --- | --- | ---: |
| `deepseek/deepseek-v4.1-flash-1017` | `deepseek-flash` | DeepSeek | `$0.30 / $1.20` |
| `moonshotai/kimi-k3` | `kimi-k3` | Moonshot | `$3 / $15` |
| `tencent/hy3` | `hy3` | Tencent TokenHub | `$0.132 / $0.528` |
| `qwen/qwen3.8-2.4t-a95b` | `qwen3.8-2.4t-a95b` | Alibaba Model Studio | `$2.50 / $7.50` |
| `z-ai/glm-5.3-flash` | `glm-5.3-flash` | Z.AI | `$0.15 / $0.50` |

The existing `moonshotai/kimi-k2.6` and `moonshotai/kimi-k2.7-code` IDs are
retained for compatibility and are also BYOK-only. `moonshotai/latest` now
selects Kimi K3. The retired DeepSeek V4 Flash/Pro gateway IDs resolve to the
single current `deepseek-flash` route rather than pretending to be two distinct
upstreams.

Price sources:

- DeepSeek publishes time-dependent peak/off-peak rates. The catalog uses the
  higher peak, cache-miss input and output rates; cache discounts are not
  assumed.
- Kimi K3, Tencent Hy3, and GLM-5.3-Flash use the vendors' published USD rates.
- Alibaba publishes this model's international tariff in CNY. The USD
  estimate converts the published ¥14.988/¥44.965 rates using the 2026-10-30
  CFETS USD/CNY central parity rate of ¥6.7138 per dollar, adds a 10% FX
  buffer, then rounds up to `$2.50 / $7.50`.

These are catalog estimates, not promises of a user's account-specific
promotion or final invoice. These models use `billingMode: external_byok`:
requests require the caller's own provider credential and cannot fall back to
a gateway-funded provider credential. The estimates are vendor-side metadata;
financial treatment remains subject to the gateway's BYOK and managed-core
billing policy and has not been live-certified.

## Provider setup

Users add their own API key in the existing provider/BYOK settings. Official
default endpoints are:

- DeepSeek: `https://api.deepseek.com`
- Moonshot: `https://api.moonshot.ai/v1`
- Tencent TokenHub: `https://tokenhub-intl.tencentmaas.com/v1`
- Alibaba Model Studio: `https://dashscope.aliyuncs.com/compatible-mode/v1`
  (the Qwen model may require a region/workspace-specific base URL; configure
  `DASHSCOPE_BASE_URL` for the gateway preflight/runtime when appropriate)
- Z.AI: `https://api.z.ai/api/paas/v4`

The generic OpenAI-compatible adapter and provider runtime preflight are
implemented. Preflight proves only that a credential/model-list endpoint is
reachable; it does not prove entitlement to each exact model ID or successful
inference. No real provider key or live model request was used to certify this
catalog.

## Deliberately not advertised as callable

ByteDance Seed-OSS and Baidu ERNIE 4.5 have public weight releases, but the
official provider APIs found for Ark and Qianfan do not establish that the
hosted API serves those exact released weights. They are not added as callable
gateway models on that assumption. They need an operator-provisioned
OpenAI-compatible self-hosted endpoint, an exact model ID, a cost/accounting
policy, and live acceptance before promotion.

The same distinction applies to Tencent and GLM: a hosted API model ID does
not by itself guarantee identical weights, license terms, or serving behavior
to the downloadable checkpoint. Kimi K3 has its own Kimi K3 License; review
that license before redistribution or commercial self-hosting.

## Official references

- [DeepSeek V4.1 Flash announcement and API docs](https://api-docs.deepseek.com/)
- [Kimi K3 published weights and license](https://github.com/MoonshotAI/Kimi-K3)
- [Kimi K3 model and API documentation](https://platform.kimi.ai/docs/guide/kimi-k3-quickstart)
- [Tencent Hy3 published weights](https://github.com/Tencent-Hunyuan/Hy3)
- [Tencent TokenHub Hy3 API and pricing](https://cloud.tencent.com/document/product/1823/130078)
- [Alibaba Qwen3.8 Model Studio API and pricing](https://help.aliyun.com/en/model-studio/qwen3-8-2-4t-a95b)
- [Z.AI GLM-5.3-Flash API and pricing](https://docs.z.ai/guides/vlm/glm-5.3-flash)
- [ByteDance Seed-OSS published weights](https://github.com/ByteDance-Seed/seed-oss)
- [Baidu ERNIE model releases](https://github.com/PaddlePaddle/ERNIE/tree/release/v1.5)
- [CFETS USD/CNY central parity rate archive](https://www.chinamoney.com.cn/english/bmkcpr/)
