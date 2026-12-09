# DockMore Production Operations & Hardening Runbook

## 1. Deployment Architecture

DockMore runs as a modular monolith with an isolated background worker (`docker-compose.yml`):

- **caddy**: TLS reverse proxy with security headers, request body limit (110 MB), and compression.
- **web**: Next.js 16 production server (`pnpm start`) with `/api/v1/health` readiness probe.
- **worker**: BullMQ worker process (`pnpm worker`) executing cross-provider transfers, indexing, sync, scheduled blog publishing, cleanup, notifications, and billing reconciliation.
- **redis**: Authenticated Redis 8 instance on an internal-only Docker network (`dockmore_internal`) with `FLUSHALL`, `FLUSHDB`, and `CONFIG` disabled.

Deploy or upgrade with:

```bash
docker compose build --pull
docker compose up -d --remove-orphans
```

## 2. Secret Management & Key Rotation

- Never place secrets in `NEXT_PUBLIC_*` environment variables.
- Required secrets: `MONGODB_URI`, `BETTER_AUTH_SECRET` (>= 32 chars), `CREDENTIAL_ENCRYPTION_KEY`, `REDIS_PASSWORD`.
- Rotating credential encryption keys:
  1. Set `CREDENTIAL_ENCRYPTION_KEYS='{"v1":"<old-key>","v2":"<new-key>"}'`.
  2. Update `CREDENTIAL_KEY_VERSION=v2`.
  3. Restart `web` and `worker` cleanly (`stop_grace_period: 30s`). New/updated credentials encrypt with `v2` while `v1` records remain readable until re-encrypted.

## 3. Monitoring & Error Tracking

- Public health endpoint: `GET /api/v1/health` (returns HTTP 200 when MongoDB and Redis respond within timeout; HTTP 503 if any configured dependency fails).
- Admin observability endpoint: `GET /api/v1/admin/monitoring` (requires `overview` admin role capability) exposing BullMQ queue depths (`waiting`, `active`, `failed`, `delayed`), Redis latency, DB latency, and Node heap/uptime.
- Optional error forwarding: set `ERROR_REPORTING_WEBHOOK_URL` to receive redacted JSON exception payloads from API unhandled 500s and worker crashes.

## 4. Database Backups & Restore Testing

- Run `scripts/backup-mongodb.sh` (Linux/macOS) or `scripts/backup-mongodb.ps1` (Windows) via cron/Task Scheduler alongside MongoDB Atlas continuous backups.
- Periodically verify backups with `scripts/restore-test.sh <archive.gz>`, which validates the SHA-256 checksum, restores into an ephemeral verification DB, checks collections, and cleans up.

## 5. Payment Reconciliation

- Automated reconciliation runs hourly in BullMQ (`billing-reconciliation.worker.ts`) to transition expired past-due or cancelled subscriptions back to Free without deleting connections or external cloud files.
- Admins with `billing_management` permission can trigger an immediate audit via `/admin/subscriptions` or `POST /api/v1/admin/billing/reconcile` to inspect failed webhooks and paid-vs-free mismatches.

## 6. Deployment Rollback

1. Re-tag or check out the last known good release commit / container digest.
2. Run `docker compose up -d --build` (or pull the previous image tag).
3. Verify `GET /api/v1/health` returns `ok: true` and confirm worker logs show active BullMQ consumers.
