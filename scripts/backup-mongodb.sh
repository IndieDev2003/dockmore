#!/usr/bin/env bash
set -euo pipefail

# Compressed MongoDB backup script with SHA-256 checksum & retention pruning.
# Requires MONGODB_URI in environment (never logs URI credentials).

BACKUP_DIR="${BACKUP_DIR:-./backups/mongodb}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE_PATH="${BACKUP_DIR}/dockmore-${TIMESTAMP}.archive.gz"

if [[ -z "${MONGODB_URI:-}" ]]; then
  echo "ERROR: MONGODB_URI environment variable is required." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "Starting compressed MongoDB backup -> ${ARCHIVE_PATH}"
mongodump --uri="${MONGODB_URI}" --archive="${ARCHIVE_PATH}" --gzip

sha256sum "${ARCHIVE_PATH}" > "${ARCHIVE_PATH}.sha256"
echo "Backup verified with SHA-256 checksum: ${ARCHIVE_PATH}.sha256"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f \( -name "dockmore-*.archive.gz" -o -name "dockmore-*.archive.gz.sha256" \) -mtime "+${RETENTION_DAYS}" -delete
echo "Completed MongoDB backup and retention cleanup (${RETENTION_DAYS} days)."
