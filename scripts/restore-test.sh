#!/usr/bin/env bash
set -euo pipefail

# Non-destructive MongoDB restore verification test.
# Restores a compressed archive into a temporary database, validates key collections, then drops it.

ARCHIVE_PATH="${1:-}"
if [[ -z "${ARCHIVE_PATH}" || ! -f "${ARCHIVE_PATH}" ]]; then
  echo "Usage: $0 <path-to-dockmore-backup.archive.gz>" >&2
  exit 1
fi

if [[ -z "${MONGODB_URI:-}" ]]; then
  echo "ERROR: MONGODB_URI environment variable is required." >&2
  exit 1
fi

if [[ -f "${ARCHIVE_PATH}.sha256" ]]; then
  sha256sum -c "${ARCHIVE_PATH}.sha256"
fi

VERIFY_DB="dockmore_restore_verify_$(date -u +%Y%m%d%H%M%S)"
echo "Restoring archive into verification database: ${VERIFY_DB}"

mongorestore --uri="${MONGODB_URI}" \
  --archive="${ARCHIVE_PATH}" \
  --gzip \
  --nsFrom="dockmore.*" \
  --nsTo="${VERIFY_DB}.*" \
  --drop

mongosh "${MONGODB_URI}" --quiet --eval "
  const dbRef = db.getSiblingDB('${VERIFY_DB}');
  const cols = dbRef.getCollectionNames();
  print('Verified collections count:', cols.length);
  if (cols.length === 0) { throw new Error('Restored database has 0 collections'); }
  dbRef.dropDatabase();
  print('Dropped temporary verification database: ${VERIFY_DB}');
"
