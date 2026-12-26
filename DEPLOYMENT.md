# DockMore Deployment & Self-Hosting Guide

This guide covers deploying, configuring, operating, backing up, and troubleshooting a self-hosted **DockMore** instance in production or staging.

> Looking for product walkthroughs, local development quick start, S3/CORS/IAM bucket policies, or step-by-step Google Drive / Dropbox / OneDrive / Box / Cloudflare R2 OAuth setup? See [README.md](./README.md).
>
> **Full documentation suite:** Start at [docs/README.md](./docs/README.md) for [Architecture](./docs/ARCHITECTURE.md), [Inner Workings](./docs/INNER_WORKINGS.md), [OAuth Implementation](./docs/OAUTH.md), [Storage Configuration](./docs/STORAGE_CONFIGURATION.md), and the [Production Operations Runbook](./docs/OPERATIONS.md).

---

## Table of Contents

1. [Architecture & BYOS Boundary](#1-architecture--byos-boundary)
2. [System Requirements](#2-system-requirements)
3. [Secret Generation & Key Rotation](#3-secret-generation--key-rotation)
4. [Complete Environment Variable Reference](#4-complete-environment-variable-reference)
5. [Option A: Docker Compose + Caddy (Recommended)](#5-option-a-docker-compose--caddy-recommended)
6. [Option B: Manual / Bare-Metal / VM Deployment](#6-option-b-manual--bare-metal--vm-deployment)
7. [MongoDB & Redis Setup](#7-mongodb--redis-setup)
8. [Background Workers & BullMQ Queues](#8-background-workers--bullmq-queues)
9. [Billing & Storage Webhooks](#9-billing--storage-webhooks)
10. [Admin Console Bootstrap](#10-admin-console-bootstrap)
11. [Backups, Restore Testing & Disaster Recovery](#11-backups-restore-testing--disaster-recovery)
12. [Security Hardening Checklist](#12-security-hardening-checklist)
13. [Troubleshooting](#13-troubleshooting)

---

## 1. Architecture & BYOS Boundary

DockMore runs as a **modular Next.js monolith** paired with a **dedicated background worker process**:

```text
Internet (HTTPS 80/443)
   │
   ▼
┌─────────────────────────┐      dockmore_edge network
│  Caddy (Reverse Proxy)  │──────────────────────────────────┐
└─────────────────────────┘                                  │
                                                             ▼
                                                  ┌─────────────────────┐
                                                  │  web (Next.js App)  │
                                                  │  Port 3000          │
                                                  └─────────────────────┘
                                                             │
     dockmore_internal network (internal: true)              │
     ┌─────────────────────────┬─────────────────────────────┘
     ▼                         ▼
┌─────────────────────┐   ┌─────────────────────┐
│  worker (BullMQ)    │◄─►│   Redis 8 (AOF)     │
│  pnpm worker        │   │   Port 6379         │
└─────────────────────┘   └─────────────────────┘
     │                         ▲
     └──────────┬──────────────┘
                ▼
     MongoDB / MongoDB Atlas
```

### What DockMore Stores vs. What Providers Store

- **Stored in your MongoDB database:** user auth accounts, personal workspaces, AES-256-GCM encrypted storage credentials, cached file metadata (not source of truth), transfer job state, sync cursors, usage metrics, subscriptions, billing webhook idempotency records, activity logs, support tickets, and CMS blog content.
- **Stored in Redis:** BullMQ queues, recurring job schedulers, rate-limiting counters, and distributed locks.
- **Stored in customer cloud storage providers:** all actual customer file contents. DockMore never persists customer file bytes in local disk storage or DockMore-managed object storage.

> **Important:** Both `web` and `worker` **must** run continuously in production. Cross-provider transfers, metadata indexing/sync, expired upload session cleanup, billing reconciliation, notifications, and scheduled blog publishing are executed by `worker`.

---

## 2. System Requirements

| Component                | Requirement                               | Notes                                                                                |
| ------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| **Runtime (Docker)**     | Docker Engine + Docker Compose v2         | [Dockerfile](./Dockerfile) uses `node:24-alpine` and `pnpm` via Corepack.            |
| **Runtime (Bare-Metal)** | Node.js 22+ (24 recommended), `pnpm` 12.x | Enable via `corepack enable`.                                                        |
| **Database**             | MongoDB 7+ or MongoDB Atlas               | TLS-enabled connection string (`MONGODB_URI`).                                       |
| **Cache / Queue**        | Redis 7+ (`redis:8-alpine` in Compose)    | Requires `appendonly yes` and `noeviction` memory policy for BullMQ.                 |
| **Domain & TLS**         | Public domain with DNS `A`/`AAAA` records | Required for OAuth callbacks, Let's Encrypt TLS, and production HTTPS checks.        |
| **Reverse Proxy Limit**  | >= 110 MB request body                    | Supports server-streamed OAuth uploads up to 100 MB plus multipart framing overhead. |

Minimum recommended sizing for small production teams: **2 vCPU / 2 GB RAM** (Compose defaults reserve 1.50 CPU + 1024M for `web`, 1.00 CPU + 1024M for `worker`, 0.50 CPU + 512M for `redis`, and 0.50 CPU + 256M for `caddy`).

---

## 3. Secret Generation & Key Rotation

### Generate Production Secrets

**Linux / macOS:**

```bash
# BETTER_AUTH_SECRET (min 32 random characters)
openssl rand -base64 32

# CREDENTIAL_ENCRYPTION_KEY (strictly 32-byte base64 or 64-char hex in production)
openssl rand -base64 32

# REDIS_PASSWORD
openssl rand -base64 24

# STORAGE_WEBHOOK_SECRET (optional)
openssl rand -hex 32
```

**Windows PowerShell:**

```powershell
# Run once per secret
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```

> **Production validation rule:** In `NODE_ENV=production`, `CREDENTIAL_ENCRYPTION_KEY` **must** decode to exactly 32 bytes (either a 32-byte base64 string or a 64-character hex string). Arbitrary passphrases are rejected in production by `lib/crypto/encryption.ts`.

### AES-256-GCM Envelope Encryption & Zero-Downtime Key Rotation

Every storage credential stored in `StorageConnectionModel` is encrypted with a random per-record Data Encryption Key (DEK), which is wrapped using the active Key Encryption Key (KEK) identified by `CREDENTIAL_KEY_VERSION` (default `"v1"`), bound with workspace/connection AAD context.

To rotate keys without invalidating existing connections:

1. Generate a new 32-byte base64 (or 64-char hex) key for `v2`.
2. Update your environment to supply both versions via `CREDENTIAL_ENCRYPTION_KEYS` and bump `CREDENTIAL_KEY_VERSION`:

   ```dotenv
   CREDENTIAL_KEY_VERSION=v2
   CREDENTIAL_ENCRYPTION_KEYS={"v1":"<previous-32-byte-key>","v2":"<new-32-byte-key>"}
   # Keep CREDENTIAL_ENCRYPTION_KEY set to the v2 key as well if tooling reads it
   CREDENTIAL_ENCRYPTION_KEY=<new-32-byte-key>
   ```

3. Restart `web` and `worker`. Existing `v1` records remain decryptable, while all newly created or refreshed credentials (including single-use rotating refresh tokens like Box) are wrapped under `v2`.

> **Critical backup rule:** Back up your `CREDENTIAL_ENCRYPTION_KEY` / `CREDENTIAL_ENCRYPTION_KEYS` in a secure secrets manager separately from MongoDB backups. Without the matching KEK, encrypted storage credentials in database backups cannot be decrypted.

---

## 4. Complete Environment Variable Reference

Start from [`.env.example`](./.env.example) (`cp .env.example .env.local`). Never commit `.env.local`.

### Core, Database & Queue

| Variable                      | Required | Default                 | Description                                                                                                                     |
| ----------------------------- | -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                    | Yes      | `development`           | Set to `production` in deployed environments.                                                                                   |
| `NEXT_PUBLIC_APP_URL`         | Yes      | `http://localhost:3000` | Public canonical origin (e.g. `https://app.yourdomain.com`), no trailing slash.                                                 |
| `MONGODB_URI`                 | Yes      | —                       | MongoDB / MongoDB Atlas URI.                                                                                                    |
| `REDIS_URL`                   | Yes      | —                       | Redis URI (e.g. `redis://:<password>@redis:6379`). Overridden automatically inside `docker-compose.yml` using `REDIS_PASSWORD`. |
| `REDIS_PASSWORD`              | Compose  | `dockmore-change-me`    | **Must be changed** in production; configures Redis `--requirepass` and `web`/`worker` `REDIS_URL` in Compose.                  |
| `TRANSFER_WORKER_CONCURRENCY` | No       | `3`                     | Concurrent BullMQ transfer jobs processed per worker process (`1–64`).                                                          |

### Authentication & Credential Encryption

| Variable                     | Required | Default                 | Description                                                                                                       |
| ---------------------------- | -------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`         | Yes      | —                       | Random secret (`>= 32` chars) used by Better Auth to sign cookies/tokens and encrypt Better Auth provider tokens. |
| `BETTER_AUTH_URL`            | Yes      | `http://localhost:3000` | Must match the external origin users visit (typically identical to `NEXT_PUBLIC_APP_URL`).                        |
| `CREDENTIAL_ENCRYPTION_KEY`  | Yes      | —                       | 32-byte base64 or 64-char hex master KEK for `StorageConnection` AES-256-GCM envelope encryption.                 |
| `CREDENTIAL_KEY_VERSION`     | No       | `v1`                    | Active key version identifier written to new envelopes.                                                           |
| `CREDENTIAL_ENCRYPTION_KEYS` | No       | —                       | Optional JSON map (`{"v1":"...","v2":"..."}`) for multi-version key rotation.                                     |

### Better Auth Social Login OAuth (User Sign-In & Settings Account Linking)

If `AUTH_*` variables are unset, `lib/auth/oauth-config.ts` falls back to `GOOGLE_CLIENT_ID`/`SECRET`, `GITHUB_CLIENT_ID`/`SECRET`, `MICROSOFT_CLIENT_ID`/`SECRET`/`TENANT_ID`, and `CLOUDFLARE_CLIENT_ID`/`SECRET`/`TOKEN_ENDPOINT_AUTH_METHOD`.

| Variable                                                      | Description                                                                                                         | Registered Callback URL                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `AUTH_GOOGLE_CLIENT_ID` / `AUTH_GOOGLE_CLIENT_SECRET`         | Google OAuth client for user sign-in                                                                                | `${BETTER_AUTH_URL}/api/auth/callback/google`     |
| `AUTH_GITHUB_CLIENT_ID` / `AUTH_GITHUB_CLIENT_SECRET`         | GitHub OAuth app for user sign-in                                                                                   | `${BETTER_AUTH_URL}/api/auth/callback/github`     |
| `AUTH_MICROSOFT_CLIENT_ID` / `AUTH_MICROSOFT_CLIENT_SECRET`   | Microsoft Entra ID app for user sign-in                                                                             | `${BETTER_AUTH_URL}/api/auth/callback/microsoft`  |
| `AUTH_MICROSOFT_TENANT_ID`                                    | Tenant (`common`, `consumers`, `organizations`, or Tenant ID)                                                       | `common` (default)                                |
| `AUTH_CLOUDFLARE_CLIENT_ID` / `AUTH_CLOUDFLARE_CLIENT_SECRET` | Cloudflare OAuth client for user sign-in (`client_secret` optional for public PKCE `none` clients)                  | `${BETTER_AUTH_URL}/api/auth/callback/cloudflare` |
| `AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD`                  | `client_secret_basic`, `client_secret_post`, or `none` (defaults to `client_secret_basic` with secret, else `none`) | —                                                 |

### Storage Provider OAuth & Cloudflare R2 Control Plane

| Variable                                            | Description                                                                                                         | Better Auth Callback (Primary) / Legacy Callback                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`         | Google Drive OAuth client                                                                                           | `${BETTER_AUTH_URL}/api/auth/callback/storage_google_drive` (Legacy: `${NEXT_PUBLIC_APP_URL}/api/v1/connections/google/callback`)     |
| `GOOGLE_REDIRECT_URI`                               | Legacy direct Google callback URI                                                                                   | `http://localhost:3000/api/v1/connections/google/callback`                                                                            |
| `DROPBOX_CLIENT_ID` / `DROPBOX_CLIENT_SECRET`       | Dropbox OAuth app credentials                                                                                       | `${BETTER_AUTH_URL}/api/auth/callback/storage_dropbox` (Legacy: `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/dropbox/callback`)   |
| `DROPBOX_REDIRECT_URI`                              | Legacy direct Dropbox callback URI                                                                                  | `http://localhost:3000/api/v1/connections/oauth/dropbox/callback`                                                                     |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET`   | OneDrive Microsoft Entra ID credentials                                                                             | `${BETTER_AUTH_URL}/api/auth/callback/storage_onedrive` (Legacy: `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/onedrive/callback`) |
| `MICROSOFT_TENANT_ID`                               | Tenant ID (`common` by default)                                                                                     | `common`                                                                                                                              |
| `MICROSOFT_REDIRECT_URI`                            | Legacy direct OneDrive callback URI                                                                                 | `http://localhost:3000/api/v1/connections/oauth/onedrive/callback`                                                                    |
| `BOX_CLIENT_ID` / `BOX_CLIENT_SECRET`               | Box OAuth 2.0 app credentials                                                                                       | `${BETTER_AUTH_URL}/api/auth/callback/storage_box` (Legacy: `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/box/callback`)           |
| `BOX_REDIRECT_URI`                                  | Legacy direct Box callback URI                                                                                      | `http://localhost:3000/api/v1/connections/oauth/box/callback`                                                                         |
| `CLOUDFLARE_CLIENT_ID` / `CLOUDFLARE_CLIENT_SECRET` | Cloudflare R2 Control-Plane OAuth app (`client_secret` optional for public PKCE `none` clients)                     | `${BETTER_AUTH_URL}/api/auth/callback/storage_cloudflare_r2`                                                                          |
| `CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD`             | `client_secret_basic`, `client_secret_post`, or `none` (defaults to `client_secret_basic` with secret, else `none`) | —                                                                                                                                     |
| `CLOUDFLARE_OAUTH_SCOPES`                           | Comma-separated Cloudflare scopes                                                                                   | `user-details.read,account-settings.read,workers-r2.read,workers-r2.write,offline_access`                                             |

### Self-Hosted S3 & Storage Webhooks

| Variable                     | Default | Description                                                                                                                                                                                                                      |
| ---------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ALLOW_PRIVATE_S3_ENDPOINTS` | `false` | Allows connecting Custom S3 endpoints on private RFC1918/loopback IPs (e.g., LAN MinIO). **Keep `false` on multi-tenant public deployments** to preserve SSRF protection. Note: `NODE_ENV=production` still requires `https://`. |
| `STORAGE_WEBHOOK_SECRET`     | —       | Shared secret expected in `x-dockmore-webhook-secret` header on `POST /api/v1/webhooks/storage/[provider]`.                                                                                                                      |

### Billing (Provider-Independent: Stripe or PayU)

| Variable                                                   | Default  | Description                                                                                                |
| ---------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `BILLING_PROVIDER`                                         | `stripe` | Active gateway (`stripe` or `payu`). Auto-selects `payu` if Stripe is unconfigured and PayU is configured. |
| `BILLING_GRACE_PERIOD_DAYS`                                | `5`      | Days before `past_due` subscriptions downgrade on reconciliation (`0–30`).                                 |
| `STRIPE_SECRET_KEY`                                        | —        | Stripe secret API key (`sk_live_...`).                                                                     |
| `STRIPE_WEBHOOK_SECRET`                                    | —        | Stripe signing secret (`whsec_...`).                                                                       |
| `STRIPE_PRICE_PRO_MONTHLY` / `STRIPE_PRICE_PRO_YEARLY`     | —        | Stripe Price IDs for Pro plan.                                                                             |
| `STRIPE_PRICE_POWER_MONTHLY` / `STRIPE_PRICE_POWER_YEARLY` | —        | Stripe Price IDs for Power plan.                                                                           |
| `PAYU_MERCHANT_KEY` / `PAYU_MERCHANT_SALT`                 | —        | PayU merchant credentials.                                                                                 |
| `PAYU_ENV`                                                 | `test`   | PayU environment (`test` or `live`).                                                                       |
| `PAYU_WEBHOOK_SECRET`                                      | —        | PayU webhook signing secret.                                                                               |
| `PAYU_CURRENCY`                                            | `INR`    | Currency passed to PayU checkout.                                                                          |
| `PAYU_PAYMENT_URL` / `PAYU_INFO_URL`                       | —        | Optional endpoint overrides (defaults to `test.payu.in` in test mode, `secure`/`info.payu.in` in live).    |
| `PAYU_AMOUNT_PRO_MONTHLY` / `PAYU_AMOUNT_PRO_YEARLY`       | —        | Optional Pro plan amount overrides in `PAYU_CURRENCY`.                                                     |
| `PAYU_AMOUNT_POWER_MONTHLY` / `PAYU_AMOUNT_POWER_YEARLY`   | —        | Optional Power plan amount overrides in `PAYU_CURRENCY`.                                                   |

### Transactional Email (Resend — Server-Only)

| Variable                      | Default                            | Description                                                                |
| ----------------------------- | ---------------------------------- | -------------------------------------------------------------------------- |
| `RESEND_API_KEY`              | —                                  | Resend API key. If unset, emails are skipped safely with a structured log. |
| `EMAIL_FROM`                  | `DockMore <onboarding@resend.dev>` | Verified sender address.                                                   |
| `EMAIL_REPLY_TO`              | —                                  | Optional reply-to address (falls back to non-`.example` support email).    |
| `EMAIL_VERIFICATION_REQUIRED` | `false`                            | When `true`, requires email verification before credential sign-in.        |

### Admin, Compliance, AI Studio & Monitoring

| Variable                                              | Default                                    | Description                                                                   |
| ----------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------- |
| `DOCKMORE_ADMIN_EMAILS`                               | —                                          | Comma-separated emails granted `/admin` console access.                       |
| `NEXT_PUBLIC_BUSINESS_LEGAL_NAME`                     | `DockMore`                                 | Displayed on public legal/trust pages.                                        |
| `NEXT_PUBLIC_SUPPORT_EMAIL`                           | `support@dockmore.example`                 | Displayed on Contact, Support, and Legal pages.                               |
| `NEXT_PUBLIC_BUSINESS_ADDRESS`                        | —                                          | Optional registered business address for legal disclosures.                   |
| `NEXT_PUBLIC_SUPPORT_HOURS`                           | `Monday to Friday, 09:00–18:00 UTC`        | Displayed support hours.                                                      |
| `AI_DEFAULT_PROVIDER`                                 | `cloudflare_workers_ai`                    | Admin AI Content Studio provider (`cloudflare_workers_ai` via Vercel AI SDK). |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN`      | —                                          | Cloudflare Workers AI credentials (server-only, Workers AI Read/Edit token).  |
| `CLOUDFLARE_AI_API_TOKEN`                             | —                                          | Optional dedicated token overriding `CLOUDFLARE_API_TOKEN` for Workers AI.    |
| `CLOUDFLARE_AI_DEFAULT_MODEL`                         | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Default Cloudflare Workers AI model ID.                                       |
| `CLOUDFLARE_AI_GATEWAY_ID` / `CLOUDFLARE_AI_BASE_URL` | —                                          | Optional Cloudflare AI Gateway ID or explicit OpenAI-compatible base URL.     |
| `ERROR_REPORTING_WEBHOOK_URL`                         | —                                          | Optional HTTP webhook URL for server/worker exception alerts.                 |
| `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION` | —                                          | Search console meta verification tokens.                                      |

---

## 5. Option A: Docker Compose + Caddy (Recommended)

[docker-compose.yml](./docker-compose.yml) builds one production Docker image from [Dockerfile](./Dockerfile) and runs four isolated services: `caddy`, `web`, `worker`, and `redis`.

### Step 1: Prepare `.env.local`

```bash
git clone <your-fork-or-repo-url> dockmore
cd dockmore
cp .env.example .env.local
```

Edit `.env.local` and set production values:

```dotenv
NODE_ENV=production
NEXT_PUBLIC_APP_URL=https://app.yourdomain.com
BETTER_AUTH_URL=https://app.yourdomain.com

MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/dockmore?retryWrites=true&w=majority
REDIS_PASSWORD=<strong-random-password>
REDIS_URL=redis://:<strong-random-password>@redis:6379

BETTER_AUTH_SECRET=<openssl-rand-base64-32>
CREDENTIAL_ENCRYPTION_KEY=<openssl-rand-base64-32>
CREDENTIAL_KEY_VERSION=v1

DOCKMORE_ADMIN_EMAILS=admin@yourdomain.com
```

> **Note:** In `docker-compose.yml`, both `web` and `worker` receive `REDIS_URL=redis://:${REDIS_PASSWORD:-dockmore-change-me}@redis:6379` automatically so they always authenticate against the `redis` container on the internal network (`dockmore_internal`).

### Step 2: Configure Domain & Automatic HTTPS in `docker/Caddyfile`

Open [`docker/Caddyfile`](./docker/Caddyfile) and replace `:80` with your real domain so Caddy provisions and renews Let's Encrypt TLS certificates automatically:

```caddyfile
app.yourdomain.com {
  encode zstd gzip

  request_body {
    max_size 110MB
  }

  header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
    X-Content-Type-Options "nosniff"
    X-Frame-Options "DENY"
    Referrer-Policy "strict-origin-when-cross-origin"
    Permissions-Policy "camera=(), microphone=(), geolocation=()"
    -Server
  }

  reverse_proxy web:3000 {
    health_uri /api/v1/health
    health_interval 30s
    health_timeout 5s
  }
}
```

Ensure ports `80/tcp` and `443/tcp` are open in your firewall and DNS points `app.yourdomain.com` to your server before starting Caddy.

### Step 3: Build & Start Services

```bash
docker compose up --build -d
```

### Step 4: Verify Health & Logs

Check running container states:

```bash
docker compose ps
```

Check the application health endpoint:

```bash
curl -fsS https://app.yourdomain.com/api/v1/health
```

Expected response (`200 OK` when MongoDB and Redis are healthy):

```json
{
  "ok": true,
  "service": "dockmore",
  "checks": {
    "database": "ok",
    "redis": "ok",
    "redisConfigured": true
  }
}
```

Tail logs for all services:

```bash
docker compose logs -f caddy web worker redis
```

### Upgrading & Maintenance Commands

```bash
# Pull updates and perform a zero-volume-loss rebuild
git pull
docker compose up --build -d

# Restart only worker after config changes
docker compose restart worker

# Stop stack (preserves redis_data, caddy_data, caddy_config volumes)
docker compose down
```

---

## 6. Option B: Manual / Bare-Metal / VM Deployment

If deploying on a Linux VM or PaaS without Docker Compose, you must run **two separate long-lived Node processes** (`web` and `worker`) sharing the same `.env.local`, MongoDB, and Redis instances.

### 1. Install Dependencies & Build

```bash
corepack enable
pnpm install --frozen-lockfile
```

Build the production Next.js application:

> **Important Build Note:** Next.js static prerendering with `cacheComponents: true` (for example `/help`) can fail if `MONGODB_URI` is exported at build time while pointing to an unreachable or unseeded database. Keep runtime secrets out of the build environment (matching [Dockerfile](./Dockerfile) and CI):

```bash
# Linux / macOS
MONGODB_URI="" pnpm build
```

```powershell
# Windows PowerShell
$env:MONGODB_URI=""
pnpm build
```

### 2. Example `systemd` Units

Create `/etc/systemd/system/dockmore-web.service`:

```ini
[Unit]
Description=DockMore Next.js Web Server
After=network.target redis.service

[Service]
Type=simple
User=dockmore
WorkingDirectory=/opt/dockmore
EnvironmentFile=/opt/dockmore/.env.local
Environment=NODE_ENV=production
ExecStart=/usr/bin/env pnpm start
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

Create `/etc/systemd/system/dockmore-worker.service`:

```ini
[Unit]
Description=DockMore BullMQ Background Worker
After=network.target redis.service

[Service]
Type=simple
User=dockmore
WorkingDirectory=/opt/dockmore
EnvironmentFile=/opt/dockmore/.env.local
Environment=NODE_ENV=production
ExecStart=/usr/bin/env pnpm worker
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

Enable and start both services:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now dockmore-web dockmore-worker
sudo systemctl status dockmore-web dockmore-worker
```

### 3. Reverse Proxy Requirements (Nginx / ALB / Cloudflare Tunnel)

If you use Nginx instead of Caddy:

- Forward requests to `http://127.0.0.1:3000`.
- Preserve `Host`, `X-Forwarded-Proto`, and `X-Forwarded-For` headers so Better Auth resolves the HTTPS origin correctly.
- Set `client_max_body_size 110M;` so server-streamed OAuth uploads (up to 100 MB) are not rejected with `413 Request Entity Too Large`.

---

## 7. MongoDB & Redis Setup

### MongoDB / MongoDB Atlas

- **Atlas Network Access:** Allowlist your server egress IPs (or configure VPC Peering / PrivateLink).
- **Database User:** Create a dedicated user with `readWrite` privileges limited to the `dockmore` database.
- **Indexes:** Mongoose models define tenant-scoped, slug, webhook idempotency, and search indexes automatically.
- **Connection URI example:**
  `mongodb+srv://dockmore_app:<password>@cluster0.xxxxx.mongodb.net/dockmore?retryWrites=true&w=majority`

### Redis

- **Persistence:** Enable AOF (`--appendonly yes`) so queued BullMQ jobs survive container restarts.
- **Eviction Policy:** Use `maxmemory-policy noeviction` on standalone Redis instances so BullMQ lock/job keys are never silently evicted.
- **Network Isolation:** Never expose port `6379` publicly. In Docker Compose, Redis binds only to `dockmore_internal` (`internal: true`) and disables `FLUSHALL`, `FLUSHDB`, and `CONFIG`.

---

## 8. Background Workers & BullMQ Queues

`workers/index.ts` boots seven BullMQ workers and registers three recurring schedulers on startup:

### Active Workers & Queues

| Queue Name                        | Worker File                                | Purpose                                                                                        |
| --------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `dockmore-transfers`              | `workers/transfer.worker.ts`               | Cross-provider copy and verified move streams (`copy -> verify destination -> delete source`). |
| `dockmore-indexing`               | `workers/indexing.worker.ts`               | Full and incremental file metadata indexing into `FileMetadata`.                               |
| `dockmore-sync`                   | `workers/sync.worker.ts`                   | Provider cursor sync (Google Drive Changes, Dropbox cursors, OneDrive delta, Box User Events). |
| `dockmore-cleanup`                | `workers/cleanup.worker.ts`                | Marks expired upload sessions (`UploadSession`) and aborts stale multipart uploads on S3.      |
| `dockmore-billing-reconciliation` | `workers/billing-reconciliation.worker.ts` | Handles grace-period expiration, pending downgrades, and subscription status reconciliation.   |
| `dockmore-notifications`          | `workers/notification.worker.ts`           | Delivers workspace notifications cleanly outside request handlers.                             |
| `dockmore-content`                | `workers/content.worker.ts`                | Publishes human-scheduled blog posts (`status: "scheduled"` when `scheduledAt <= now`).        |

### Automatic Recurring Schedulers

| Scheduler ID                          | Interval         | Action                                                                                   |
| ------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------- |
| `expired-upload-cleanup`              | Every 30 minutes | Cleans up expired `UploadSession` records and aborts abandoned multipart uploads.        |
| `billing-subscription-reconciliation` | Every 60 minutes | Checks billing grace periods and applies due subscription state transitions.             |
| `publish-scheduled-blogs`             | Every 5 minutes  | Publishes human-approved, scheduled blog articles. (AI drafts are never auto-published.) |

---

## 9. Billing & Storage Webhooks

### Billing Webhooks

DockMore uses a provider-independent billing service. Only verified server-side webhook events activate or modify subscriptions (`BillingWebhookEventModel` enforces idempotency).

| Provider   | Endpoint / Callback URL                                                                                                                                            | Signing Secret Variable                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| **Stripe** | Webhook: `POST https://app.yourdomain.com/api/v1/webhooks/billing/stripe`                                                                                          | `STRIPE_WEBHOOK_SECRET`                      |
| **PayU**   | Callback (`surl`/`furl`): `POST https://app.yourdomain.com/api/v1/billing/payu/callback` · Webhook: `POST https://app.yourdomain.com/api/v1/webhooks/billing/payu` | `PAYU_MERCHANT_SALT` / `PAYU_WEBHOOK_SECRET` |

Configure your gateway dashboard to send subscription checkout, renewal, payment failure, cancellation, and refund events to the endpoint matching `BILLING_PROVIDER`.

### Storage Webhooks (Optional)

- **Endpoint:** `POST https://app.yourdomain.com/api/v1/webhooks/storage/google_drive`
- **Verification Header:** If `STORAGE_WEBHOOK_SECRET` is configured, DockMore verifies `x-dockmore-webhook-secret` using constant-time comparison (`crypto.timingSafeEqual`).
- For Google Drive push notifications (`x-goog-channel-id`), matching events automatically enqueue an incremental `dockmore-sync` job (`mode: "event"`).

---

## 10. Admin Console Bootstrap

1. Add one or more operator email addresses (comma-separated) to `.env.local`:

   ```dotenv
   DOCKMORE_ADMIN_EMAILS=founder@yourdomain.com,ops@yourdomain.com
   ```

2. Restart the `web` service (`docker compose restart web` or `systemctl restart dockmore-web`).
3. Register or sign in with that email address at `/login` and navigate to `https://app.yourdomain.com/admin`.

Admin capabilities include user/workspace inspection, subscription & payment reconciliation, plan limit/pricing management, storage connection/transfer monitoring, support ticket triage, Tiptap blog CMS & human-reviewed AI content generation, SEO settings, and audit logs.

---

## 11. Backups, Restore Testing & Disaster Recovery

DockMore includes ready-to-use MongoDB backup and non-destructive restore verification scripts in `scripts/` (requires MongoDB Database Tools: `mongodump`, `mongorestore`, `mongosh`).

### Linux / macOS Backup

```bash
export MONGODB_URI="mongodb+srv://user:pass@cluster.mongodb.net/dockmore"
export BACKUP_DIR="./backups/mongodb"
export RETENTION_DAYS=14
./scripts/backup-mongodb.sh
```

What it does:

- Writes compressed archive `dockmore-<UTC_TIMESTAMP>.archive.gz`.
- Creates SHA-256 verification file `dockmore-<UTC_TIMESTAMP>.archive.gz.sha256`.
- Prunes archives older than `RETENTION_DAYS`.

### Windows PowerShell Backup

```powershell
$env:MONGODB_URI = "mongodb+srv://user:pass@cluster.mongodb.net/dockmore"
.\scripts\backup-mongodb.ps1 -BackupDir .\backups\mongodb -RetentionDays 14
```

### Non-Destructive Restore Verification

Run [`scripts/restore-test.sh`](./scripts/restore-test.sh) regularly (recommended via cron/CI):

```bash
export MONGODB_URI="mongodb+srv://user:pass@cluster.mongodb.net/dockmore"
./scripts/restore-test.sh ./backups/mongodb/dockmore-20261212T060000Z.archive.gz
```

This script verifies the `.sha256` checksum, restores `dockmore.*` into a temporary `dockmore_restore_verify_<timestamp>` database, checks that restored collections exist (`> 0`), and drops the temporary verification database cleanly.

### Redis & Caddy Persistence

- `redis_data`: persisted in Docker volume for AOF queue durability.
- `caddy_data` & `caddy_config`: persisted in Docker volumes so Let's Encrypt certificates survive restarts without hitting CA rate limits.

---

## 12. Security Hardening Checklist

- [ ] `NODE_ENV=production` is set on both `web` and `worker`.
- [ ] `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL` use `https://` and match exactly.
- [ ] `BETTER_AUTH_SECRET` and `CREDENTIAL_ENCRYPTION_KEY` were generated randomly (32-byte base64 or 64-char hex for the encryption key).
- [ ] `REDIS_PASSWORD` is changed from `dockmore-change-me`.
- [ ] Redis is unreachable from the public internet (`dockmore_internal` bridge is `internal: true`).
- [ ] `ALLOW_PRIVATE_S3_ENDPOINTS` remains `false` (unless you intentionally self-host private MinIO/Ceph on a trusted LAN).
- [ ] Bucket CORS `AllowedOrigins` lists only your exact DockMore origin (no `*` wildcard in production unless intentional).
- [ ] `docker/Caddyfile` uses your exact domain instead of `:80`.
- [ ] Backup archives + encryption keys are stored securely offline/in separate vaults, and `restore-test.sh` is tested regularly.

---

## 13. Troubleshooting

| Symptom / Error                                                                                      | Likely Cause                                                                         | Fix                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1/health` returns `503` with `database: "error"`                                              | Invalid `MONGODB_URI`, Atlas IP not allowlisted, or TLS blocked.                     | Verify `MONGODB_URI`, allowlist server egress IP in MongoDB Atlas, and check `docker compose logs web`.                                     |
| `/api/v1/health` returns `503` with `redis: "error"`                                                 | Wrong `REDIS_PASSWORD` or `REDIS_URL` mismatch.                                      | Ensure `REDIS_PASSWORD` in `.env.local` matches Redis `--requirepass`, then run `docker compose up -d`.                                     |
| Transfers stay queued / metadata sync never runs                                                     | `worker` container or `pnpm worker` process is not running.                          | Check `docker compose ps` and `docker compose logs -f worker`; verify `REDIS_URL` and `MONGODB_URI` reach the same DB/Redis as `web`.       |
| `CREDENTIAL_ENCRYPTION_KEY must be a 32-byte base64 string or 64-character hex string in production` | Plain passphrase used while `NODE_ENV=production`.                                   | Generate a true 32-byte key with `openssl rand -base64 32`.                                                                                 |
| OAuth login or storage connect fails with `redirect_uri_mismatch`                                    | `BETTER_AUTH_URL` doesn't match the browser origin or provider console callback URI. | Match `BETTER_AUTH_URL` exactly to the HTTPS domain and register `/api/auth/callback/<provider>` + `/api/auth/callback/storage_<provider>`. |
| OAuth upload fails around 10–100 MB with `413 Request Entity Too Large`                              | Reverse proxy body limit is lower than DockMore's 100 MB server upload limit.        | Ensure `request_body { max_size 110MB }` in Caddyfile or `client_max_body_size 110M;` in Nginx.                                             |
| Connecting private MinIO fails with `Private, loopback, and metadata hostnames are not permitted`    | SSRF protection blocks private IPs by default.                                       | Set `ALLOW_PRIVATE_S3_ENDPOINTS=true` in `.env.local` (trusted single-tenant/internal setups only) and use `https://`.                      |
| `pnpm build` fails locally while prerendering `/help`                                                | `.env.local` exports `MONGODB_URI` during build time under `cacheComponents: true`.  | Run `MONGODB_URI="" pnpm build` (PowerShell: `$env:MONGODB_URI=""; pnpm build`).                                                            |
