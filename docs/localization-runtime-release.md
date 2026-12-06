# Releasing and restoring the ProjectBaser localization artifacts

This runbook covers the legacy `projectbaser.com` standalone Focalboard service. The separate PipeLeadsSuite application has its own deployment. The change needs both the Go server, which supplies routes and system-template localization, and the matching webpack pack. The previous web-only builder removes its backup after activation and does not build this pair.

## Target and release gates

The December 6 inspection found `focalboard.service` on `invoicer` in `/var/www/html/projectbaser/focalboard`. Its executable was `bin/focalboard-server`, SHA-256 `f81cc37cb1406fe3987588587283e284ccdb2c22b8ac406d0dbc7ee882590b9c`. The Linux x86-64 process listened on port 8080 and used PostgreSQL, `./pack` and `./files`. Record the actual values again before release. Each release gets a unique ID and an operator with permissions for the runtime, artifacts and unit.

Proceed only for an authorized exact merged commit, after required checks pass and an approved operations window is available. The localization branch reproduced existing failures in full Jest, TypeScript and Go validation. If these still fail or CI cannot certify the selected revision, hold activation and resolve the required checks. Keep the current process and public site serving during preparation.

## Build the pair once

Use an isolated clean Linux amd64 checkout of the selected merged SHA, the repository Go toolchain and npm lockfile. Use native Linux build tools with CGO available. Production configuration and database credentials are unnecessary for the build. Set `ARTIFACT` to an empty output directory outside source. Run from the repository root.

```bash
set -eu
REV=$(git rev-parse HEAD)
test "$(uname -sm)" = 'Linux x86_64'
test -z "$(git status --porcelain --untracked-files=normal)"
test ! -e webapp/pack
npm --prefix webapp ci --legacy-peer-deps --include=dev
npm --prefix webapp run pack
CGO_ENABLED=1 make server-linux arch=amd64 BUILD_NUMBER="$REV"
mkdir "$ARTIFACT"
cp -p bin/linux/focalboard-server "$ARTIFACT/focalboard-server"
cp -a webapp/pack "$ARTIFACT/pack"
file "$ARTIFACT/focalboard-server"
go version -m "$ARTIFACT/focalboard-server"
python3 scripts/localization-artifacts.py digest --artifact "$ARTIFACT"
```

Record the commit, build tool versions, ELF x86-64 identification, dynamic library requirements and the two SHA-256 values in the release record. The pack fingerprint covers every relative filename and its bytes. Inspect `pack/index.html`, the hashed main file and active-language chunks, plus the English/French/Spanish/German/Italian landing assets, robots and sitemaps in `pack/static/landing`. Transfer the artifact and the helper from that exact commit to an operator-owned, nonpublic directory on the target. Compare the target's digests to the trusted build record. Do not transfer a checkout, config, uploads, SQLite fixture or database.

## Prepare with the service running

In the same shell on the verified target, set `R`, `REL`, `ARTIFACT`, `HELPER`, `BINARY_SHA` and `PACK_SHA` from the release record. Use Python 3.9+. Verify that systemd's current MainPID, its `/proc/<pid>/exe`, working directory, architecture, current hash and rollback target agree. Verify that Nginx and the existing process serve the current public hostname, the direct ping answers, and the established synthetic member session and private tenant checks work before the change. Keep the session available. Record the current session outcomes and response status without storing tokens. Check free disk for the candidate pair, retained previous pair and logs. The runtime, pack and binary directory must be on one local filesystem. The service account needs read/traverse access throughout the candidate pack and executable access to the binary.

```bash
R=/var/www/html/projectbaser/focalboard
test "$(systemctl show focalboard.service -p WorkingDirectory --value)" = "$R"
PID=$(systemctl show focalboard.service -p MainPID --value)
test "$(readlink "/proc/$PID/exe")" = "$R/bin/focalboard-server"
sha256sum "$R/bin/focalboard-server"
curl -fsS http://127.0.0.1:8080/api/v2/ping
python3 "$HELPER" prepare --runtime "$R" --release "$REL" --artifact "$ARTIFACT" \
    --expected-binary "$BINARY_SHA" --expected-pack "$PACK_SHA"
```

Preparation verifies the transferred bytes, creates `$R/.artifact-releases/$REL`, copies the original executable and its ownership/mode and records the complete live pack checksum. The runtime configuration, PostgreSQL data, files, systemd unit and Nginx configuration stay in place. If any check fails, keep the running service and inspect the failure.

## Switch during the authorized window

The service is temporarily unavailable between stop and successful health verification. Only this unit is stopped. Use `set -e` so that a failed command stops the sequence. Keep a second operator shell available for recovery.

```bash
set -e
systemctl stop focalboard.service
test "$(systemctl show focalboard.service -p MainPID --value)" = 0
python3 "$HELPER" activate --runtime "$R" --release "$REL"
systemctl start focalboard.service
systemctl is-active --quiet focalboard.service
PID=$(systemctl show focalboard.service -p MainPID --value)
test "$(readlink "/proc/$PID/exe")" = "$R/bin/focalboard-server"
test "$(sha256sum "/proc/$PID/exe" | cut -d' ' -f1)" = "$BINARY_SHA"
curl --retry 6 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:8080/api/v2/ping
```

The helper locks competing operations, detects an independently changed runtime and keeps the complete original pack. The two artifact names switch while the process is stopped. There is no claim of zero downtime. A failed activation, service start, timeout, missing asset, incorrect locale, failed member access or tenant-boundary regression triggers the restoration below.

## Verify the user path

1. Open the public English root, `/fr/`, `/es/`, `/de/` and `/it/` using the actual public host. Check the localized title, matching HTML language, self-canonical, alternate links, selector, one hashed JS asset and the images. Read `/robots.txt`, `/sitemap.xml` and each market sitemap.
2. With an existing synthetic Scale session select a language in the main dashboard, enter the legacy boards app, and verify the profile language API, visible board menus and fallback on an incognito visit. Check an owner and an entitled member using only the synthetic workspace.
3. Open an existing synthetic project and confirm its board name, fields and user-authored content are identical. Check access denial for an unrelated synthetic actor. Use a disposable private template clone only when a synthetic write is explicitly within scope. Keep actual customer boards untouched.
4. Record target, original and new digests, observed outage, process identity, health responses, representative browser results, application errors and the retained rollback location. Keep the old pair for the rollback window.

## Restore the exact previous pair

```bash
set -e
systemctl stop focalboard.service
test "$(systemctl show focalboard.service -p MainPID --value)" = 0
python3 "$HELPER" restore --runtime "$R" --release "$REL"
systemctl start focalboard.service
systemctl is-active --quiet focalboard.service
PID=$(systemctl show focalboard.service -p MainPID --value)
sha256sum "/proc/$PID/exe"
curl --retry 6 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:8080/api/v2/ping
```

Check the running hash against `old_server` in the slot's `pair.json`. Repeat the pre-release public and signed-in smoke tests and compare service health with the recorded baseline. Restore handles an interruption after the old pack moves aside and before the new binary is installed. It rejects independently modified files. If it refuses, keep the slot and both artifact trees intact, inspect the difference, and escalate the specific mismatch. A retry after a completed restoration verifies the originals. Retire a backup only under an explicit retention decision.
