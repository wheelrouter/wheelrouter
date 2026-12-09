# Account navigation reference and local changes

## Reference captured before implementation

Reference: authenticated OpenRouter homepage, `/workspaces`, and user-supplied expanded Personal menu screenshots (2026-09-13). Live Chrome inspection confirmed the global header, account button, account sidebar and workspace table. Hover opening is explicitly requested by the user; the screenshots show its expanded result.

- Global header: brand/home link, search, product links, circular avatar + Personal + chevron. Login completes on the public homepage; Home returns to the public homepage; Workspaces opens account management.
- Account menu: anchored below the right-hand trigger, overlays content, Personal/profile row with settings icon, divider, Workspaces (once), Profile, Activity, Logs, Credits, Labs, Preferences, red Sign Out, divider, light/dark/system theme controls.
- Menu state: closed by default, opens on mouse hover or click/keyboard, remains open while pointer crosses to panel, closes on leaving the whole region, outside interaction, Escape or navigation. Touch uses click. Keyboard supports navigation and focus return.
- Workspaces: global header remains visible; independent ACCOUNT sidebar selects Workspaces. Main region contains title/subtitle, New Workspace and a table with Name, Description, Budget, Keys and row actions. No introductory checklist or migration announcement in this state.
- Responsive: menu stays within viewport and scrolls if height constrained; narrower account pages keep readable content/table scrolling. Chinese labels use the existing i18n layer.

## Target mapping

Keep AI Gateway branding, real catalog facts, existing account data and permission checks. Link menu destinations to existing routes/dashboard sections. Labs uses the existing `/labs` page. Management Keys and Privacy remain in the account sidebar; they need not also be in the compact Personal menu. Keep actual workspace budgets/key counts rather than copying reference example values. Existing onboarding remains available as a separate flow; routine successful login returns home.

Page review order requested: homepage/menu, Workspaces, Profile, Activity, Logs, Credits, Management Keys, Notifications, Privacy, Preferences. Verification and remaining differences will be recorded as each page is completed.


## Live page comparison and implementation

The signed-in OpenRouter account pages were opened in Chrome and inspected read-only, including their visible controls and empty/data states. The local preview was then checked with an authenticated disposable fixture account.

| Surface | Changes in AI Gateway |
| --- | --- |
| Homepage / Personal | Login returns to `/`; Home links also return there. Compact avatar menu opens on hover, supports click/touch and keyboard, contains Workspaces once, includes real destinations and light/dark/system controls. Two main homepage actions and a balanced two-line heading. |
| Workspaces | Compact Name / Description / Budget / Keys table and row actions replace the introductory panels. Counts are scoped to each workspace, including legacy default keys; zero budgets remain zero. |
| Profile | Real 7/30-day usage, metric tabs, top models and a real 30-day activity heatmap replace inert controls and decorative history. API-key rows identify their actual workspace. |
| Activity | Overview / Trends / Explore switch between existing real metrics, charts and breakdowns; period defaults to 30 days. Redundant headings removed. |
| Logs | Generations / Sessions work; session identifiers come from the authenticated server projection. Date, provider, generation, key, status, tokens, cost and latency remain visible. Unknown costs stay unknown. |
| Credits | Compact cards; actual wallet balance. Fixed snake_case-to-camelCase ledger mapping that caused NaN amounts and invalid dates after pagination. Existing payment operations preserved. |
| Management Keys | Compact table and actual Active / Disabled / Expired status. Existing creation and lifecycle actions preserved. |
| Notifications | Dedicated account navigation entry with the existing low-balance and chat notification preferences, separated from general preferences. |
| Privacy | Shared compact settings rows/cards and purple switches; actual account privacy controls preserved. |
| Preferences | Shared settings layout. Manage opens a real profile editor for the account name and read-only email. |

## Verification

- TypeScript application check passed.
- Workspaces home contract passed, updated for the compact table and public Home destination.
- Five focused test files / 16 tests passed: auth entry redirects, menu hydration/hover/click/Escape and unique Workspaces, workspace counts/empty state, actual session grouping with zero latency and unknown costs, signed ledger amount/date mapping.
- Authenticated browser: fixture sign-in returns to homepage; Personal menu and Workspaces navigation; workspace row Preferences reaches that workspace Settings; Profile period/metric controls; Activity tabs; Logs tabs; real fixture Credits amount and transaction date; Management Keys, Notifications, Privacy, Preferences profile modal.
- Desktop and 390px Chinese layouts inspected. Mobile navigation/table scroll independently; account menu remains within the viewport. Dark/system theme switching checked and restored to system; preview restored to English and normal viewport.

## Deliberate limits and remaining parity work

This is the account-navigation/page pass, not full OpenRouter product parity. AI Gateway keeps its branding, real catalog facts, existing account data and security boundaries.

- Profile history is the actual supported 30-day period, not a fabricated year. Sessions group only the current filtered request page and say so explicitly.
- OpenRouter-specific upstream/video/batch log views, model-deprecation notification rules, enterprise notification webhooks, cryptocurrency payment and promo redemption are not implemented in this pass. Unconfigured payment controls are disabled/labeled instead of implying successful support.
- Account Manage edits the profile name; it does not claim new account deletion or credential-management features.
- Workspace interior tools and public product pages still need their own detailed comparison pass. Existing dashboard section navigation remains state/hash based.
- No production change, commit, push, migration or deployment was performed. Local preview and its database remain running.
