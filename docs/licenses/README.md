# Preserved third-party license evidence

The root MIT license applies only to WheelRouter-owned material. This directory
and the notices below preserve separate third-party evidence for a source-only
snapshot; private operational reports are intentionally not distributed.

- Better Auth UI: the adjacent `better-auth-ui/LICENSE` and `README.md` preserve
  the MIT grant and exact-commit provenance for core/react 1.6.27. The npm
  metadata omission is not treated as a missing grant once this evidence is retained.
- Bundled fonts: complete OFL 1.1 texts are retained in
  `../../public/fonts/Manrope-OFL.txt` and
  `../../public/fonts/plus-jakarta-sans-LICENSE.txt`. The Manrope TTF retains
  its internal Manrope name and original project copyright; a renamed file path
  alone is not evidence of a renamed font family. These files are not MIT assets.
- Sub2API: `../../integrations/sub2api/source.lock.json` identifies upstream
  version 0.2.18 and LGPL v3. The snapshot includes integration code and image
  references, not a vendored upstream checkout or container image. Fetching or
  redistributing upstream material is a separate operation under its license.
- See `../../THIRD_PARTY_NOTICES.md` for the source/binary distribution boundary.

This summary was extracted from the former deployment readiness report before
that private operational report was excluded. It does not reproduce account,
credential, infrastructure, or incident details and does not relicense external
material. No new permission is inferred for any source block with unknown origin.

## Specific unresolved external text block

`../../src/lib/openrouter-discovery-catalog.snapshot.ts:5` embeds the upstream
model catalog including 602 third-party model descriptions (125,304 description
characters). Its source metadata identifies provenance, but neither the snapshot
nor the retained notices provides an explicit redistribution grant for that prose.
This is a specific license-uncertain text block, not a claim that model IDs, prices,
or all catalog facts are copyrighted or that an infringement is proven. Before
including that prose in a public source release, establish its redistribution
permission or replace/omit the third-party descriptions in the candidate.
The review did not edit source code to resolve this out-of-scope issue.
