# Homepage reference — 2026-09-15

## Reference model recorded before implementation

Applied ui-reference-fidelity. Live Safari inspection of https://openrouter.ai/ at 100% zoom confirmed the supplied screenshot: global header, centered two-line headline, short linked subtitle, two compact CTAs, four statistics, then four illustrated feature cards. Scrolling exposed model-icon grid, routing tree, overlapping performance charts, and a policy shield. Each complete card navigates; there is no card-local state. Featured Models, real Featured Agents and further content follow these cards. Hero and statistics scroll normally; global navigation belongs to the existing header. Reference screenshot: `/tmp/agw-homepage/reference-desktop.png` (whole-window 1132×768).

The primary CTA opens sign-in/API keys; secondary opens discovery. Local CTA keeps its existing authenticated dashboard/API-key and anonymous registration behavior. Locale is independent of authentication. Local narrow layout uses the existing compact mobile header, wrapping stats and cards without a horizontal page scroll. Focus remains standard link focus; decorative diagrams are aria-hidden and do not present live measurements.

Intentional differences: AI Gateway brand and actual capability descriptions remain. Do not reproduce OpenRouter's400T/10M traffic. Preserve root's `buildHomeStats`: OpenAI-compatible SDK, wired provider count, exact-ID union of public snapshot plus local registry (currently607), and BYOK. This is not a runtime callable-model guarantee. The existing four feature cards are rebuilt in place; placeholder agents are removed, and real nonempty rankings move below the cards. Existing trust, model and announcement sections remain. No global header, shared CSS, shared locale catalog, authentication or billing changes.

The earlier homepage pass stopped before code edits when the user prioritized functionality. This resumed pass starts from root's corrected model-count implementation. Root owns final desktop/390px EN/ZH browser validation.

## Implementation and verification

- Added `components/home/home-reference.css`, scoped to `.home-reference-page`, linked using the route head URL import. Existing shared header/CSS is unchanged; homepage opts into existing compactMobile behavior.
- Added bilingual homepage-only copy and `HomeFeatureArt` with observed public provider icons and decorative SVG/CSS diagrams. The diagrams expose no fabricated measured traffic, performance or savings.
- `index.tsx` keeps the route metadata/server rankings load, auth-ready API-key CTA, and root's `buildHomeStats` untouched. Four existing capability destinations remain models/docs/usage/BYOK. No fallback agents are generated; nonempty actual rankings render below the four cards. Trust/models/announcements/footer remain.
- `npx tsc --noEmit --pretty false`: passed. `npm test -- src/routes/-index.stats.test.ts`:1 file,2 tests passed. No broader tests were added for the reversible visual changes. Root performs final integrated browser verification and build.
- Initial CSS calibration:132px document hero padding,64px maximum two-line heading,44px CTA,80px gap before stats,88px gap before cards,1280px card max width with24px gaps. Mobile390px uses2×2 stats and one card per row. Final browser observations are recorded by root; implementation does not itself claim device acceptance.

## Root browser acceptance

Safari live official homepage and local homepage were compared at the same desktop window/site zoom (100%, established in the preceding page checks). The desktop hero, CTA row, metrics and four feature cards now follow the reference sequence and spacing. Local English and Chinese were inspected, retaining the AGW name, honest copy and 607 public-catalog / 10 wired-provider facts.

Native responsive mode explicitly showed 390×844. Both local languages were inspected; navigation open/Escape-close and language switching worked. The initial language icon was partially obscured by the equal-z-index header: the home-only stylesheet now raises the language control above it, and the full icon was visually rechecked. After comparing the official 390px layout, mobile hero padding was reduced, the title enlarged and CTA buttons stacked vertically. Two-column statistics remain intentional to fit the longer accurate AGW labels. Cards stack into one column; scrolling and descriptions remain readable without horizontal clipping. Chinese desktop was rechecked after exiting responsive mode.

The diagram is illustrative, not live usage/performance evidence. Official user/token volume is not copied. Desktop/mobile screenshot evidence is present in the task's browser tool results; the earlier official screenshot is `/tmp/agw-homepage/reference-desktop.png`. Node production build passed after final CSS changes; the implementation's app typecheck and two existing catalog-consistency tests passed. Safari's temporary developer setting was restored to its original disabled value, and responsive mode was exited. No deployment.
