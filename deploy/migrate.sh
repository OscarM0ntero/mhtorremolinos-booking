#!/usr/bin/env bash
# Applies the pending SQL migrations of db/migrations in order and records each one in the
# schema_migrations table, so every file runs exactly once per database.
#
# Usage:
#   migrate.sh <migrations-dir> status            list every migration and whether it is applied
#   migrate.sh <migrations-dir> pending           print how many migrations are pending
#   migrate.sh <migrations-dir> apply             apply the pending ones, stopping at the first error
#   migrate.sh <migrations-dir> baseline <NNN>    record 001..NNN as applied without running them
#                                                 (for a database restored from a dump)
#
# The database is DB_NAME (default mhtorremolinos). On the server the deploy user connects
# through the MariaDB unix socket as itself, so no password is involved.
set -euo pipefail

DIR=${1:?migrations dir}
CMD=${2:?command}
DB=${DB_NAME:-mhtorremolinos}

sql() { mariadb --batch --skip-column-names "$DB" "$@"; }
die() { echo "[migrate] ERROR: $*" >&2; exit 1; }

migrations() {
	local f
	for f in "$DIR"/*.sql; do
		[ -e "$f" ] || continue
		f=$(basename "$f")
		[[ $f =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ ]] || die "unexpected file name: $f"
		echo "$f"
	done | LC_ALL=C sort
}

table_exists() {
	[ -n "$(sql -e "SHOW TABLES LIKE 'schema_migrations'")" ]
}

create_table() {
	sql -e "CREATE TABLE IF NOT EXISTS schema_migrations (
		version    VARCHAR(255) NOT NULL PRIMARY KEY COMMENT 'Migration file name',
		checksum   CHAR(64)     NOT NULL COMMENT 'SHA-256 of the file when it was applied',
		applied_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
}

applied_checksum() {
	sql -e "SELECT checksum FROM schema_migrations WHERE version = '$1'"
}

checksum() { sha256sum "$DIR/$1" | cut -d' ' -f1; }

require_table() {
	table_exists || die "schema_migrations does not exist. On a database restored from a dump, run 'baseline <NNN>' first."
}

pending_list() {
	local f
	for f in $(migrations); do
		[ -n "$(applied_checksum "$f")" ] || echo "$f"
	done
}

case "$CMD" in
	status)
		require_table
		for f in $(migrations); do
			sum=$(applied_checksum "$f")
			if [ -z "$sum" ]; then
				echo "pending   $f"
			elif [ "$sum" != "$(checksum "$f")" ]; then
				echo "CHANGED   $f (edited after it was applied)"
			else
				echo "applied   $f"
			fi
		done
		;;
	pending)
		require_table
		pending_list | grep -c . || true
		;;
	apply)
		require_table
		for f in $(migrations); do
			sum=$(applied_checksum "$f")
			if [ -n "$sum" ]; then
				[ "$sum" = "$(checksum "$f")" ] || echo "[migrate] WARNING: $f changed after it was applied; it is not run again" >&2
				continue
			fi
			echo "[migrate] applying $f"
			sql < "$DIR/$f" || die "$f failed; nothing after it was applied"
			sql -e "INSERT INTO schema_migrations (version, checksum) VALUES ('$f', '$(checksum "$f")')"
		done
		echo "[migrate] up to date"
		;;
	baseline)
		upto=${3:?baseline needs the last applied number, e.g. 013}
		[[ $upto =~ ^[0-9]{3}$ ]] || die "baseline number must have three digits"
		create_table
		for f in $(migrations); do
			[[ ${f:0:3} > $upto ]] && break
			sql -e "INSERT IGNORE INTO schema_migrations (version, checksum) VALUES ('$f', '$(checksum "$f")')"
			echo "[migrate] recorded $f as applied"
		done
		;;
	*)
		die "unknown command: $CMD"
		;;
esac
