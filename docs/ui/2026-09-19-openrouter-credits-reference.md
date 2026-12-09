# OpenRouter Credits reference model
Date: 2026-09-19

Evidence: the user's authenticated OpenRouter screenshots of
`/settings/credits`, plus a read-only visit to the live URL. The in-app browser
was signed out, but the live page confirmed the product-wide top chrome and the
redirect target. Authenticated content and payment-method states below come from
the supplied screenshots; hidden interactions are not claimed as inspected.

## Reference hierarchy

1. Product-wide top chrome: logo, search, public product navigation, account
   switcher. It stays visually compact and is not part of Credits content.
2. Account context navigation: a narrow left sidebar headed `ACCOUNT`, with
   Workspaces, Profile, Activity, Logs, Credits, Management Keys,
   Notifications, Privacy and Preferences. Credits is the selected item.
3. Page content: constrained readable column, page title `Credits`, account
   identity subtitle, then stacked bordered sections rather than a marketing
   hero.
4. Balance section: `TOTAL AVAILABLE`, large balance, `Pay-as-you-go balance`.
5. Buy Credits section: one prominent primary action. Payment-method setup and
   auto-top-up are adjacent account controls, not the page headline.
6. Recent Transactions: compact history rows and a History link. Receipts and
   reconciliation details belong inside each transaction/detail view.

## Independent states

```text
account_nav: visible | compact-mobile
active_account_item: credits
payment_method: missing | configured
checkout_notice: hidden | success | cancelled
auto_top_up: disabled | configured | blocked
transaction_history: populated | empty
advanced_operations: collapsed | expanded
```

## WheelRouter mapping and intentional deviations

- Keep WheelRouter's real balance, Stripe packs, threshold/auto-top-up controls,
  receipts, spend attribution and refund/dispute evidence.
- Replace the current hero and eleven equal-weight API buttons with the account
  shell and a quiet Credits heading. API/export/support links move into a
  collapsed `Developer and operations` disclosure.
- Present customer actions first: balance, buy credits, payment method,
  auto-top-up and recent transactions. Operational readiness and raw ledger
  evidence remain available but cannot dominate the default view.
- On narrow screens, account navigation becomes a horizontal/compact selector;
  customer actions stack to one column and no button grid should force zooming.
- The reference screenshots do not prove all hidden OpenRouter behavior. The
  target preserves WheelRouter functionality rather than inventing unsupported
  OpenRouter controls.
