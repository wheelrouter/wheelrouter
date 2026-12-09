# Local Sub2API upgrade — 2026-10-25

The user authorized upgrading the existing local `127.0.0.1:8088` service
from 0.2.5 to 0.2.18. This is a local deployment, not a hosted release.

## Installed artifact

- Official upstream release: <https://github.com/Wei-Shaw/sub2api/releases/tag/v0.2.18>.
- Source commit: `ac1b8f1271be0d674fa6f074403c1410f30a3a81`.
- Image: `ghcr.io/wei-shaw/sub2api@sha256:468a0b0e541e4becc05f1cf57826159235ea27a49a09f3dc2da6a43fcc05a22d`.
- The ARM64 manifest and source file hashes are recorded in `source.lock.json`.
  The image's revision/version labels match the fetched release source.
- `compose.yaml` now runs the official image by digest. It no longer builds
  the service locally using the previous Go toolchain. PostgreSQL, Redis,
  loopback binding, credentials, volumes and upstream restrictions retain
  their existing configuration.

Start/recreate with `bash integrations/sub2api/stack.sh up -d` from the app
root. The helper verifies the locked source; Compose uses the pinned release
image. Avoid the UI's in-place binary updater: it does not update the Compose
image pin and its program replacement disappears when the container is recreated.

## Verification

An independent database and application-data copy ran under Compose project
`wr-sub2api-upgrade`. Its native service, database, cache and synthetic upstream
had only an internal Docker network. A fixed-target ingress exposed loopback
port 18088; it did not provide an outbound proxy. No real provider or payment
request was made by the smoke tests.

- Database restore succeeded. Migration records increased from 286 to 297;
  the latest is `246_enable_gemini_image_generation_groups.sql`.
- Both the copy and final 8088 service passed password login, user profile,
  Keys, usage, admin users/groups/accounts and authenticated version reads.
  Missing API authorization continued to return 401.
- Hashes of the selected identity, password, balance, Key, upstream credential,
  historical token/cost and payment fields matched before and after migration:
  2 users, 1 Key, 3 accounts, 18 usage rows, 0 payment orders. Login/audit
  timestamps and newly introduced columns were deliberately outside that check.
- On the isolated copy, a dedicated synthetic user/group/account/Key completed
  one ordinary and one streaming Chat Completions request. Both returned 200
  and the fixture response; streaming terminated with `[DONE]`. Two persisted
  usage rows totaled USD 0.0000111, exactly matching the change from fixture
  balance 1 to 0.9999889.
- Four existing WheelRouter test files passed 47/47: user authentication,
  connected chat, payment and managed usage recovery. These are offline
  regressions, separate from the running native API checks.
- Final native, PostgreSQL and Redis health checks pass; the browser login
  page renders after refresh. The version API reports `0.2.18`.

Private scripts/reports remain under ignored `.upgrade/`. Test containers and
their dedicated volumes were removed after verification; all fixture financial
records existed only in that deleted copy. The persistent legacy sandbox at
8091 remains pinned to its old image; its historical acceptance does **not**
certify 0.2.18. Full WheelRouter-to-real-provider acceptance remains issue #8.

## Backup and recovery

Private, git-ignored backups are in `.backups/2026-10-25-v0.2.5/`, with
owner-only access and a SHA-256 manifest. The initial database dump was
actually restored for the rehearsal. Immediately before replacement, the old
app was stopped and a final consistent dump/data archive was captured:

- `final-database.dump`: PostgreSQL custom-format dump after app shutdown.
- `final-app-data.tar.gz`: application data after app shutdown.
- `runtime.env`, `compose.yaml`, `source.lock.json`: original configuration.
- `database.dump`, `app-data.tar.gz`: earlier rehearsal snapshot.

The old image `ai-gateway/sub2api:881f3202694c6bc932446931a30c27d9675178b9`
is retained locally. Recovery must restore **both** old program and matching
database/application data; merely starting the old binary is not a database
rollback. Stop the upgraded app, preserve a new backup of any post-upgrade
activity, restore the final dump into a fresh database, restore the app-data
archive, then restore the old Compose/source lock and recreate the service
using its original project name and runtime environment. Recheck login,
balances, Keys and health before resuming use. Restoring this snapshot discards
later activity, so review that activity before performing recovery.

No git commit, push or hosted deployment was performed.
