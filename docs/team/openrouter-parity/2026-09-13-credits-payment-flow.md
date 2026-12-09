# Credits payment flow reference

Reference captured before implementation: user screenshots and signed-in Chrome OpenRouter `/settings/credits`, 2026-09-13.

## Observed structure and state

- Account shell, Credits title, personal-account email, top-right refresh.
- Full-width TOTAL AVAILABLE balance with information hint and Pay-as-you-go subtitle.
- Two cards: Buy Credits (crypto switch, Add Credits, View Usage, Redeem Promo Code) and Auto Top-Up.
- No saved payment method: both Add Credits and Add a Payment Method lead to the Add a Payment Method overlay. The hosted Stripe form contains eligible payment options, Link verification, card details and billing country. Its footer offers one-time payment methods. No payment or OTP was submitted during inspection.
- Crypto switch independently expands amount (default 10), total due (reference 10.50), Purchase and pending-confirmation copy. We did not submit Purchase.
- Promo opens `/redeem`: code input, Personal recipient, Redeem code action.
- Recent Transactions has History and Contact sales links, empty table and total count.
- Modal is centered, scrollable, closeable; body is dimmed. Mobile needs constrained width and independently scrolling form.

## Target mapping

Use AI Gateway's own Stripe customer/session, ledger, pricing and payment environment. Card/Link/wallet fields must come from Stripe, not imitation inputs. Preserve webhook-only credit grants and test/live isolation. Match setup-before-auto-top-up and add-credits flow, with honest configuration errors and no fabricated payment success. Reference's 5% surcharge is not adopted as a new pricing rule without a target rule.

External acceptance uses the user's Stripe test merchant, now connected to the local preview. Organization transfer/2FA is a separate account capability, not a cosmetic link.

## Implemented locally

### Switch correction reference (2026-09-13)

User's close comparison and live Chrome Credits view show a pill track with an inset white thumb: off is gray/left, on is purple/right; toggling expands only the crypto purchase area. Target screenshot exposes a layout regression: dashboard overrides the track to 36×20 while retaining a 22px thumb at top 4px/left 26px. Correct the shared geometry, keep a 2px inset and 44×24 dashboard track, retain mouse/keyboard behavior and visible keyboard focus. This is a sizing correction, not a payment-flow change.

Fixed using shared CSS dimensions for the track, thumb and travel instead of unrelated constants. Browser verified the stable gray/left and purple/right states, Space-key collapse, focused outline and 390px mobile layout; the thumb stays inside the track in both positions. `git diff --check` passed. No payment or backend changes in this correction.

- Credits now shows the available balance and pay-as-you-go label, refresh action, purple Add Credits button, separate Buy Credits/Auto Top-Up cards, and History/Redeem links. Sidebar selection updates the Credits URL hash.
- Add Credits opens payment-method setup when no method is saved. One-time payment selection and crypto purchases validate a whole-dollar amount from $5 to $10,000. Auto top-up controls appear only after a saved method is reported by the server; saving includes the balance threshold.
- Checkout sessions use the authenticated user's Stripe customer and the installed 2026 SDK's embedded-page API. Stripe renders payment fields. Completion in the browser only requests refreshed server facts; it does not grant credits or mark a method configured. Setup must have a succeeded SetupIntent. Paid checkout events, including delayed async success, reuse the existing idempotent ledger settlement path.
- `/billing/history` loads the current user's actual ledger with type filtering, pagination, and CSV export. `/redeem` validates configured AI Gateway vouchers on the server and credits the authenticated wallet through the existing atomic ledger adjustment. OpenRouter codes are not accepted by this service.
- Added English/Chinese copy and responsive modal/card styles. No database migration, commit, push, or production deployment was performed.

## Configuration and remaining parity gaps

Follow-up screenshots show a further mismatch: the unconfigured target displays a retry-only placeholder instead of the reference's real hosted fields, and its one-time-method control is a native square checkbox. Before editing, confirmed all three Stripe key settings absent from `.env`, `.env.local` and ignored preview configuration (boolean-only inspection). Correct the missing-configuration state to explain that payment setup is required without a misleading retry action, remove its reserved empty form area, and use the same pill switch as Credits. Full provider fields remain dependent on the target merchant; asked the user whether a Stripe account or local configuration exists. Do not manufacture payment inputs or copy OpenRouter's merchant credentials.

On 2026-09-14, matching test `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `BILLING_ENVIRONMENT=test`, and `STRIPE_WEBHOOK_SECRET` were saved to ignored, mode-0600 preview configuration after the user logged in. The official Stripe CLI forwards checkout completion and async-payment-success events to the local webhook endpoint. No live configuration changed. Secret keys never enter browser application variables or source control.

Eligible card, Google Pay, Link, and crypto options depend on Stripe merchant configuration, jurisdiction, browser and wallet eligibility. The target HK test merchant exposes card/Link; Google Pay and crypto are unavailable. A real crypto Checkout request returned StripeInvalidRequestError for payment_method_types; this is now classified as crypto_not_available with an instruction to use card instead of an ineffective retry. Transient form failures retain retry.

The official embedded checkout UI is not a copy of OpenRouter's custom Payment Element/Link layout. Real test API setup and one-time payment sessions were created successfully; Chrome loaded the official TEST MODE form with card number, expiry, CVC, name, country and Link. Subsequent Chrome AX and screenshot access became unavailable while preparing a test-card save. Save was not clicked, and no payment-method save, paid Checkout, off-session charge or delayed settlement is verified. User has been asked to restore an unlocked visible Chrome window. Keep preview and webhook relay running for this acceptance step.

Stripe now uses its fetch HTTP client, compatible with the local proxy dispatcher and Workers. The ignored local proxy removes Stripe's supplied Content-Length and lets fetch recalculate it, resolving the observed invalid-content-length failure. No TLS or auth validation was weakened. During test-mode inspection, the wallet selected test balance but Recent Transactions still showed a historical live grant; environment filtering of the customer ledger view remains a follow-up, without removing cross-environment support evidence or changing financial records.

Voucher issuance is operator-configured, not a new admin UI: `CREDIT_PROMO_CODES_JSON` contains an array of `{sha256, amountMicroUsd, expiresAt, environment, email?}`. Generate a cryptographically random code with at least 128 bits of entropy, uppercase it, store only its SHA-256 digest in server configuration, and give the original code to its intended recipient through an authorized channel. Codes are single-use globally per billing environment, enforced by the ledger's unique external ID; invalid, expired, wrong-environment and wrong-recipient entries fail closed. No codes were issued here.

Organization credit transfers and two-step verification are not implemented in this slice. The reference's surcharge and merchant-specific payment options are not fabricated. These differences mean full Credits feature parity has not yet been achieved.

## Verification

- 2026-09-14 follow-up: five payment/billing test files, **26 tests passed**, application typecheck and `git diff --check` passed. Test Stripe API verified card/Link session creation and the unsupported-crypto error classification. Browser payment completion remains pending as described above.
- Seven focused Vitest files, **32 tests passed**: checkout amount/metadata/environment contract; promo validation and server ownership/conflict handling; UI setup gating, amount validation, auto top-up settings, failure handling, Stripe SDK mount/completion/cleanup; existing billing mutation/environment/webhook event tests.
- Application TypeScript check and `git diff --check` passed. Frozen dependency installation passed; unrelated direct dependency upgrades from package installation were restored.
- Authenticated disposable local preview checked in the browser: actual $10 ledger/balance, setup failure without merchant configuration, one-time switch, $25 preset, crypto expansion, real history row, and invalid voucher rejection. Desktop 1440px and mobile 390px modal layout checked; viewport override reset afterward.
- Tests use mocked Stripe/provider boundaries and do not substitute for merchant end-to-end acceptance. The existing preview process and database remain running.

## Payment method tabs follow-up (2026-09-14, implementation target)

Reference screenshots show a compact modal with provider-rendered payment tabs, card fields and a Save payment method button. The current full embedded Checkout adds a large Link header and accordion instead. Replace it with Stripe Checkout Sessions + Payment Element in tabs layout; keep authenticated customer ownership, metadata and webhook-only settlement. Use only provider-eligible methods. Google Pay was off in the HK test configuration; it is now enabled and Stripe reports available=true. Local HTTP cannot render Google Pay: provide an explicit Stripe-hosted HTTPS checkout option for wallet testing. Cash App Pay is US-merchant-only; HK crypto is private preview and remains unavailable. Do not simulate these payment methods.

Primary sources: https://docs.stripe.com/google-pay?platform=web ; https://docs.stripe.com/payments/accept-a-payment?payment-ui=elements&api-integration=checkout ; https://docs.stripe.com/payments/cash-app-pay ; https://docs.stripe.com/crypto/pay-with-crypto .

Implemented the follow-up with `ui_mode=elements`, Stripe Payment Element tabs, provider-confirm errors, test-mode labeling, and a separately requested `hosted_page` checkout URL for local HTTP wallet access. The application keeps existing Checkout metadata and webhook settlement unchanged. The hosted URL is restricted to Stripe's HTTPS checkout origin. Both modes created real TEST setup sessions successfully. Chrome AX confirmed live provider card/Link fields, Save payment method and secure-checkout entry. The browser was being switched concurrently and later ScreenCaptureKit failed, so final visual/hosted-wallet acceptance is incomplete. No test-card save or payment was submitted. HTTPS and an eligible device wallet remain prerequisites to seeing Google Pay; this change does not claim all four reference methods are available.

Follow-up verification: five focused files / 29 tests pass; application TypeScript check and diff whitespace check pass. Local /api/health remains HTTP 200. Provider UI completion/hosted-wallet eligibility remains unverified as noted above.

## Explicit payment selector correction (2026-09-14)

User highlights the still-missing top selector. Live OpenRouter AX confirms three visible tabs (Card, Google Pay, Cash App Pay), with a native Other payment methods dropdown that swaps Cash App Pay/Crypto into the third slot. The selected panel changes without navigation; saving is separate. Target will expose this same selector above the provider fields, preserving card input on local selection changes. Google Pay opens the actual HTTPS Stripe checkout after an explicit action. Cash App Pay shows a clearly unavailable state for this integration, never a fabricated QR or save action. Crypto routes to the existing one-time amount/checkout path, including the real merchant rejection. Default Card; dropdown replaces the third choice; pressed/focus/disabled states and small screens must remain usable. The selector is app-owned because Stripe suppresses ineligible methods; that is an intentional difference from the reference's provider-owned tabs.

Selector verification: live Chrome inspected both reference and target at the same desktop window size. Confirmed default Card/Google Pay/Cash App Pay row, Cash App unavailable panel, native dropdown with both options, Crypto replacing the third button, Google Pay panel, and switching back to the loaded official card fields. No payment submitted. Two focused files / 19 tests pass, including panel selection, hosted failure recovery and crypto continuation; TypeScript and diff checks pass. Narrow layout CSS and EN/ZH strings are included; a fresh mobile/Chinese browser pass was not performed in this slice.
