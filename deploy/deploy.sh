#!/usr/bin/env bash
# Deploys one build on the server and rolls back if it does not come up healthy.
# Run by the self-hosted GitHub Actions runner, as its own unprivileged user.
#
# Usage: deploy.sh <commit-sha> <bundle-dir>
#   <bundle-dir> holds dist/ (the Angular build: browser/ and server/), db/migrations/ and deploy/.
#
# Layout on the server:
#   /srv/mhtorremolinos/app/releases/<UTC timestamp>-<sha7>/   one folder per deploy
#   /srv/mhtorremolinos/app/current -> releases/...             what systemd runs
#   /srv/mhtorremolinos/shared/{.env,uploads/}                  kept across releases (not touched here)
#   /srv/mhtorremolinos/backups/                                database dump taken before migrations
#
# Steps: copy the release, take a dump and apply pending migrations, switch the symlink,
# restart the service and check /api/health (it must report the new release) and the home page.
# If the check fails, the symlink goes back to the previous release and the service restarts.
# Migrations are not reverted: they must stay compatible with the previous release
# (add columns and tables first, remove them in a later deploy).
set -euo pipefail

SHA=${1:?commit sha}
BUNDLE=${2:?bundle dir}
[[ $SHA =~ ^[0-9a-f]{40}$ ]] || { echo "[deploy] invalid sha: $SHA" >&2; exit 1; }

APP=/srv/mhtorremolinos/app
RELEASES=$APP/releases
CURRENT=$APP/current
BACKUPS=/srv/mhtorremolinos/backups
SERVICE=mhtorremolinos.service
BASE_URL=http://127.0.0.1:${PORT:-4000}
KEEP_RELEASES=5
KEEP_BACKUPS=10

log() { echo "[deploy] $*"; }

ID="$(date -u +%Y%m%d%H%M%S)-${SHA:0:7}"
REL=$RELEASES/$ID
PREV=$(readlink -f "$CURRENT" 2>/dev/null || true)
[ -n "$PREV" ] && [ -d "$PREV" ] || PREV=""

switch_to() {
	ln -sfn "$1" "$APP/.current.tmp"
	mv -Tf "$APP/.current.tmp" "$CURRENT"
}

healthy() {
	local want=$1 body i code
	for i in $(seq 1 30); do
		sleep 2
		body=$(curl -fsS -m 5 "$BASE_URL/api/health" 2>/dev/null) || continue
		if [[ $body == *'"status":"ok"'* && $body == *"\"release\":\"$want\""* ]]; then
			log "health: $body"
			code=$(curl -s -o /dev/null -m 30 -w '%{http_code}' "$BASE_URL/") || code=000
			if [ "$code" = 200 ]; then
				log "home page: HTTP $code"
				return 0
			fi
			log "home page: HTTP $code"
			return 1
		fi
	done
	log "health: no healthy answer from $want after 60 s (last: ${body:-none})"
	log "service: $(systemctl is-active "$SERVICE" || true)"
	return 1
}

PREV_NAME=${PREV:+$(basename "$PREV")}
log "release $ID (previous: ${PREV_NAME:-none})"

# 1. Copy the release
mkdir -p "$RELEASES"
rm -rf "$REL.tmp"
mkdir "$REL.tmp"
cp -a "$BUNDLE/dist/." "$REL.tmp/"
mkdir -p "$REL.tmp/db"
cp -a "$BUNDLE/db/migrations" "$REL.tmp/db/"
cp -a "$BUNDLE/deploy" "$REL.tmp/"
[ -f "$REL.tmp/server/server.mjs" ] || { log "server/server.mjs missing in the bundle"; exit 1; }
mv "$REL.tmp" "$REL"

# 2. Database: dump, then pending migrations
MIGRATE="bash $REL/deploy/migrate.sh $REL/db/migrations"
pending=$($MIGRATE pending)
if [ "$pending" -gt 0 ]; then
	mkdir -p "$BACKUPS"
	chmod 700 "$BACKUPS"
	dump="$BACKUPS/pre-$ID.sql.gz"
	log "$pending pending migration(s): dumping the database to $dump"
	(umask 077; mariadb-dump --single-transaction --no-tablespaces --routines --events --triggers "${DB_NAME:-mhtorremolinos}" | gzip > "$dump")
	$MIGRATE apply
	ls -1t "$BACKUPS"/pre-*.sql.gz | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
else
	log "no pending migrations"
fi

# 3. Switch and restart
switch_to "$REL"
log "restarting $SERVICE"
systemctl restart "$SERVICE"

if healthy "$ID"; then
	# 4. Keep the newest releases, never the ones in use
	for old in $(ls -1d "$RELEASES"/*/ 2>/dev/null | sed 's#/$##' | sort -r | tail -n +$((KEEP_RELEASES + 1))); do
		[ "$old" = "$REL" ] || [ "$old" = "$PREV" ] || rm -rf "$old"
	done
	log "deployed $ID"
	exit 0
fi

# 5. Roll back
log "release $ID is not healthy"
if [ -n "$PREV" ]; then
	log "rolling back to $(basename "$PREV")"
	switch_to "$PREV"
	systemctl restart "$SERVICE"
	if healthy "$(basename "$PREV")"; then
		log "rolled back to $(basename "$PREV")"
	else
		log "ROLLBACK FAILED: the site may be down"
	fi
else
	log "no previous release to roll back to"
fi
exit 1
