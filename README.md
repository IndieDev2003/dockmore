# DockMore

**Bring your own storage. Pay for better management. Keep control of your files.**

DockMore is a multi-tenant **Bring Your Own Storage (BYOS)** cloud-storage management SaaS built with Next.js App Router, Better Auth, MongoDB Atlas + Mongoose, Redis + BullMQ, shadcn/ui, and Tailwind CSS. Connect object-storage buckets and cloud drives from multiple providers, browse and preview files in one interface, upload directly or via secure streams, search across metadata, and run verified cross-provider transfers.

> **Deploying or self-hosting DockMore?** See the complete [Deployment & Self-Hosting Guide (DEPLOYMENT.md)](./DEPLOYMENT.md) for Docker Compose + Caddy TLS, production secrets, key rotation, workers, webhooks, and backup/restore scripts.

### Full Documentation Suite

- **[Documentation Hub (`docs/README.md`)](./docs/README.md)** — Central index and role-based reading paths
- **[Architecture & App Structure (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)** — Topology, directory map, routes, full API catalog, and 35 Mongoose models
- **[Inner Workings (`docs/INNER_WORKINGS.md`)](./docs/INNER_WORKINGS.md)** — Request lifecycle, uploads/downloads, verified transfers, billing (Stripe & PayU), workers, and security internals
- **[OAuth Implementation & Setup (`docs/OAUTH.md`)](./docs/OAUTH.md)** — Social login, Better Auth storage OAuth, Cloudflare R2 control plane, legacy PKCE, and provider guides
- **[Storage Configuration (`docs/STORAGE_CONFIGURATION.md`)](./docs/STORAGE_CONFIGURATION.md)** — Adapter contract, capabilities matrix, S3 presets/CORS/IAM/SSRF, OAuth drives, and extension checklist
- **[Operations Runbook (`docs/OPERATIONS.md`)](./docs/OPERATIONS.md)** — Monitoring, secret rotation, backups, billing reconciliation, and rollbacks

---

## Table of Contents

1. [What DockMore Is (BYOS Responsibility Model)](#1-what-dockmore-is-byos-responsibility-model)
2. [How DockMore Works](#2-how-dockmore-works)
3. [Quick Start (Local Development)](#3-quick-start-local-development)
4. [How to Use DockMore](#4-how-to-use-dockmore)
5. [S3-Compatible Storage Setup (Access, Uploads, CORS & IAM)](#5-s3-compatible-storage-setup-access-uploads-cors--iam)
6. [OAuth 2.0 Cloud Drive Setup Guides](#6-oauth-20-cloud-drive-setup-guides)
7. [Better Auth Social Login OAuth Setup](#7-better-auth-social-login-oauth-setup)
8. [Subscription Plans & Usage Metering](#8-subscription-plans--usage-metering)
9. [Troubleshooting (File Access, Uploads, S3 & OAuth)](#9-troubleshooting-file-access-uploads-s3--oauth)

---

## 1. What DockMore Is (BYOS Responsibility Model)

DockMore provides the **software platform and orchestration infrastructure** for managing external storage accounts—not external disk space. Customers connect their own storage accounts and pay their storage providers directly for storage capacity and provider-side bandwidth/API usage.

| Resource / Responsibility                | Hosted / Provided By        | Customer Pays              |
| ---------------------------------------- | --------------------------- | -------------------------- |
| **Actual file bytes & capacity**         | Customer's storage provider | Storage provider           |
| **Provider egress & API requests**       | Customer's storage provider | Storage provider           |
| **Unified Explorer, search & UI**        | DockMore                    | DockMore plan              |
| **Cross-provider transfer streaming**    | DockMore background worker  | DockMore (metered by plan) |
| **Metadata indexing & incremental sync** | DockMore + MongoDB/Redis    | DockMore (metered by plan) |

**Supported Storage Integrations:**

- **S3-Compatible Object Storage (AWS SDK v3 + SSRF validation):** Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, and Custom S3-compatible (MinIO, Ceph, Storj, etc.).
- **OAuth 2.0 Cloud Drives (Better Auth Storage OAuth + server-streamed access):** Google Drive, Dropbox, Microsoft OneDrive, and Box.
- **Cloudflare R2 Control Plane (OAuth):** Account discovery, R2 bucket creation, and live bucket object/storage metrics alongside S3 data-plane access.

---

## 2. How DockMore Works

### Architecture Overview

DockMore runs as a modular Next.js monolith backed by MongoDB and a dedicated BullMQ worker process:

- **Next.js App (`web`):** Public marketing/SEO pages, Better Auth authentication (`/api/auth/*`), REST API (`/api/v1/*`), Customer Dashboard (`/dashboard`, `/explorer`, `/connections`, `/transfers`, `/search`, `/favorites`, `/recent`, `/usage`, `/billing`, `/support`, `/settings`), and Admin Console (`/admin`).
- **Background Worker (`worker` via `workers/index.ts`):** Separate Node process executing cross-provider transfers, metadata indexing/sync, upload cleanup, billing reconciliation, notifications, and scheduled blog publishing across 7 BullMQ queues.
- **Provider Adapters (`providers/*`):** Every storage provider implements a common `StorageProviderAdapter` contract, isolating provider API differences from UI and service layers.

### Multi-Tenant Workspace Isolation

Upon registration (via email/password or social OAuth), DockMore automatically creates a personal workspace for the user. Every storage connection, cached metadata record, transfer job, usage record, favorite, recent item, activity entry, and notification carries both `ownerId` and `workspaceId`, and all queries enforce strict workspace scoping on the server.

### Unified Explorer vs. Virtual Filesystem

DockMore is a **unified management interface**, not a merged physical filesystem. Every file is uniquely addressed by:

```text
workspaceId + connectionId + providerFileId
```

- Viewing an individual connection in `/explorer` lists live items directly from the provider adapter.
- Viewing **All Files** or running **Global Search** queries DockMore's MongoDB `FileMetadata` index for fast cross-provider filtering and sorting. Cached metadata is never treated as the source of truth over live provider state.

### Credential Security

- Storage API keys and OAuth refresh/access tokens are encrypted at rest using **AES-256-GCM envelope encryption** (`lib/crypto/encryption.ts`) with per-record DEKs wrapped under `CREDENTIAL_ENCRYPTION_KEY`.
- Browser clients never receive S3 secrets or OAuth access/refresh tokens.
- OAuth adapters serialize token refreshes with a single-flight lock and persist updated credentials via `onTokensRefreshed` (essential for providers with single-use rotating refresh tokens such as Box).

### How File Access, Previews, Downloads, Uploads & Transfers Work

#### Browsing & Metadata Synchronization

- **Manual & Scheduled Sync:** DockMore maintains incremental sync cursors per connection (`SyncState`) using native change feeds where available:
  - **Google Drive:** Changes API (`changes.list`)
  - **Dropbox:** `/2/files/list_folder/get_latest_cursor` + `continue` (including `DeletedMetadata` cleanup)
  - **Microsoft OneDrive:** Graph delta queries (`/me/drive/root/delta`)
  - **Box:** User Events stream (`stream_type=changes`)
  - **S3-Compatible:** Prefix object re-indexing (`ListObjectsV2`)
- DockMore does **not** perform automatic two-way file-content mirroring or cross-account deletion propagation.

#### File Previews & Downloads

- **S3-Compatible Storage:** After verifying workspace ownership and entitlements, `/api/v1/files/[id]/download` (or preview endpoints) issues a **short-lived 5-minute presigned `GetObject` URL** (`inline` disposition for previews, `attachment` for downloads). No permanently public object URLs are generated.
- **OAuth Cloud Drives (Google Drive, Dropbox, OneDrive, Box):** `getDownloadAccess()` returns `{ mode: "stream" }` and streams bytes through DockMore's authenticated server endpoints so provider OAuth tokens remain strictly server-side.

#### File Uploads (3 Automatic Strategies)

When you upload a file in `/explorer`, the browser calls `POST /api/v1/uploads/init`, and DockMore chooses the right upload strategy for the target connection:

1. **S3 Direct Presigned Upload (`strategy: "presigned"`, files `<= 50 MB`):**
   - Server returns a 5-minute presigned `PutObject` URL.
   - Browser `PUT`s the file directly to your S3/R2 bucket (requires bucket CORS!).
   - Browser calls `POST /api/v1/uploads/complete`, which verifies the object via provider metadata, updates `FileMetadata`, and records usage.

2. **S3 Direct Multipart Upload (`strategy: "multipart"`, files `> 50 MB`):**
   - Initiates an S3 multipart upload (`1-hour` session window) split into **8 MB chunks**.
   - Browser requests presigned `UploadPart` URLs (`POST /api/v1/uploads/[sessionId]/part`), uploads each part directly via `PUT`, reads the **`ETag`** response header from each part (requires `ExposeHeaders: ["ETag"]` in bucket CORS!), and calls `POST /api/v1/uploads/complete` to assemble the object on S3.
   - Supports mid-upload cancellation (`/abort`) and automatic cleanup of expired/abandoned multipart uploads every 30 minutes.

3. **OAuth Server-Streamed Upload (`strategy: "server"`, Google Drive / Dropbox / OneDrive / Box):**
   - Browser posts `FormData` to `POST /api/v1/files/upload` (capped at **100 MB** direct browser-to-server upload limit).
   - DockMore streams the file server-side using provider-appropriate chunking:
     - **Google Drive:** Resumable media upload via Google Drive API v3.
     - **Dropbox:** Single upload or `8 MB` upload session chunks.
     - **Microsoft OneDrive:** Simple PUT (`<= 4 MB`) or Graph resumable upload session in `5 MB` chunks (`16 * 320 KiB` aligned, `> 4 MB`).
     - **Box:** Simple upload (`<= 20 MB`) or SHA-1 verified chunked upload sessions (`> 20 MB`).

#### Cross-Provider Transfers (Copy & Safe Move)

- Transfers initiated from `/explorer` enqueue a BullMQ job on `dockmore-transfers`, processed asynchronously by `workers/transfer.worker.ts`.
- **Safe Move Guarantee:** A move **always** copies to the destination, verifies the destination object exists and matches metadata, and **only then** deletes the source file. If source deletion fails, DockMore reports a partial move so your source or destination data is never silently lost.

---

## 3. Quick Start (Local Development)

### Prerequisites

- **Node.js 22+** (Docker runs Node 24) and **pnpm** (`corepack enable`)
- **MongoDB** (local `mongodb://127.0.0.1:27017/dockmore` or MongoDB Atlas URI)
- **Redis** (`redis://127.0.0.1:6379`)

### Setup Steps

1. **Install dependencies:**

   ```bash
   pnpm install
   ```

2. **Create `.env.local`:**

   ```bash
   cp .env.example .env.local
   ```

3. **Generate required secrets and set core variables in `.env.local`:**

   ```dotenv
   NODE_ENV=development
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   BETTER_AUTH_URL=http://localhost:3000

   MONGODB_URI=mongodb://127.0.0.1:27017/dockmore
   REDIS_URL=redis://127.0.0.1:6379

   # Generate with: openssl rand -base64 32
   BETTER_AUTH_SECRET=<replace-with-32-byte-random-secret>
   CREDENTIAL_ENCRYPTION_KEY=<replace-with-32-byte-base64-or-64-char-hex-key>
   CREDENTIAL_KEY_VERSION=v1
   ```

4. **Start the Next.js server and background worker in two terminals:**

   ```bash
   # Terminal 1: Web application (http://localhost:3000)
   pnpm dev

   # Terminal 2: BullMQ background worker
   pnpm worker:dev
   ```

### Useful Development & Verification Commands

| Command              | Description                                                                   |
| -------------------- | ----------------------------------------------------------------------------- |
| `pnpm dev`           | Run Next.js dev server (`http://localhost:3000`)                              |
| `pnpm worker:dev`    | Run BullMQ worker with watch reload                                           |
| `pnpm worker`        | Run BullMQ worker once (`tsx workers/index.ts`)                               |
| `pnpm typecheck`     | Run TypeScript (`tsc --noEmit`)                                               |
| `pnpm lint`          | Run Biome checks (`biome check .`)                                            |
| `pnpm format`        | Auto-format with Biome                                                        |
| `pnpm test`          | Run Vitest unit & integration suite                                           |
| `pnpm test:security` | Run security hardening tests (`tests/security`)                               |
| `pnpm test:perf`     | Run performance tests (`tests/performance`)                                   |
| `pnpm test:e2e`      | Run Playwright end-to-end tests                                               |
| `pnpm build`         | Production build (run with `MONGODB_URI=""` if building without live DB seed) |

---

## 4. How to Use DockMore

1. **Register or Sign In (`/register`, `/login`):**
   Create a free account with email/password (no credit card required) or sign in with configured social providers (Google, GitHub, Microsoft, Cloudflare). A personal workspace is created automatically.
2. **Manage Account Security (`/settings`):**
   Link or unlink social login providers, set an account password if you originally signed up via OAuth, view/revoke active sessions, or delete your account.
3. **Connect Storage Accounts (`/connections`):**
   - **S3-Compatible:** Click **Connect S3 Storage**, select a preset (`Cloudflare R2`, `Amazon S3`, `Backblaze B2`, `Wasabi`, `DigitalOcean Spaces`, or `Custom S3`), enter bucket, region, endpoint, and API keys. Test the connection immediately.
   - **OAuth Cloud Drives:** Click **Connect** on Google Drive, Dropbox, Microsoft OneDrive, or Box to authorize via Better Auth Storage OAuth.
   - **Cloudflare R2 Control Plane:** Connect your Cloudflare account in the **Cloudflare R2 Control Plane** card to list your Cloudflare accounts, **create new R2 buckets** directly from DockMore (with region location hint and storage class), and inspect live bucket object counts and byte usage.
   - **Safe Disconnect:** Disconnecting removes encrypted credentials from DockMore (and attempts token revocation where the provider supports it). Your files remain untouched in your cloud provider.
4. **Browse, Preview, Upload & Organize (`/explorer`):**
   - Switch between **All Files** (indexed cross-provider view) and individual connected accounts (live folder traversal + breadcrumbs).
   - Switch between list and grid views, sort by name/modified date/size, create folders, upload files with progress & cancel controls, preview images/PDFs/audio/video/text inline, download, rename, delete, bulk delete, favorite, and inspect metadata in the details panel.
5. **Search & Quick Views (`/search`, `/favorites`, `/recent`):**
   - Filter across indexed metadata by search query, provider, file type, or sort order, or jump straight to starred and recently accessed items.
6. **Transfer Between Providers (`/transfers`):**
   - Select **Copy to…** or **Move to…** from any file menu in `/explorer`, choose a target connection and destination folder, and track queued/active/completed jobs, progress, retries, and cancellations in `/transfers`.
7. **Monitor Usage & Plans (`/usage`, `/billing`):**
   - Track DockMore transfer jobs, transfer bytes processed, file operations, and sync executions separately from external provider quota (for OAuth drives and Cloudflare R2 live buckets).
8. **Support & Admin Console (`/support`, `/admin`):**
   - Submit workspace support tickets at `/support`. Operators listed in `DOCKMORE_ADMIN_EMAILS` can manage plans, subscriptions, users, transfers, blog/AI drafts, SEO metadata, and audit logs at `/admin`.

---

## 5. S3-Compatible Storage Setup (Access, Uploads, CORS & IAM)

### 5.1 Required Bucket CORS Policy (Critical for Uploads & Previews)

Because DockMore performs **direct browser-to-bucket uploads** (`PUT` for `<= 50 MB` and multipart `UploadPart` for `> 50 MB`), **your bucket MUST have CORS configured**, and **`ETag` MUST be exposed** in `ExposeHeaders` or multipart uploads (`> 50 MB`) will fail to assemble.

#### Standard S3 CORS JSON (Amazon S3, Cloudflare R2, Wasabi, DigitalOcean Spaces, MinIO)

Replace `https://app.yourdomain.com` with your production origin (keep `http://localhost:3000` for local dev if needed):

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://app.yourdomain.com"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

> **Note for Cloudflare R2 Dashboard:** When pasting into R2 -> Bucket -> **Settings** -> **CORS Policy**, R2 expects the JSON array format above (`AllowedOrigins`, `AllowedMethods`, `AllowedHeaders`, `ExposeHeaders`, `MaxAgeSeconds`).

#### Backblaze B2 S3 CORS Rules

In Backblaze B2 (or `b2` CLI / Bucket CORS settings), use B2's S3-compatible operations and expose `ETag`:

```json
[
  {
    "corsRuleName": "dockmoreBrowserAccess",
    "allowedOrigins": ["http://localhost:3000", "https://app.yourdomain.com"],
    "allowedOperations": ["s3_get", "s3_put", "s3_head"],
    "allowedHeaders": ["*"],
    "exposeHeaders": ["ETag"],
    "maxAgeSeconds": 3600
  }
]
```

### 5.2 Least-Privilege IAM Policy (Recommended)

When creating Access Keys for Amazon S3, Wasabi, or compatible IAM systems, scope permissions to the target bucket only (replace `YOUR-BUCKET-NAME`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DockMoreBucketMetadata",
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetBucketLocation", "s3:ListBucketMultipartUploads"],
      "Resource": "arn:aws:s3:::YOUR-BUCKET-NAME"
    },
    {
      "Sid": "DockMoreObjectOperations",
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploadParts"
      ],
      "Resource": "arn:aws:s3:::YOUR-BUCKET-NAME/*"
    }
  ]
}
```

### 5.3 S3 Presets Reference

| Preset ID             | Provider                         | Endpoint Format                                 | Default Region       | Force Path Style | Quota API                                        |
| --------------------- | -------------------------------- | ----------------------------------------------- | -------------------- | ---------------- | ------------------------------------------------ |
| `cloudflare_r2`       | Cloudflare R2                    | `https://<account-id>.r2.cloudflarestorage.com` | `auto`               | `false`          | `false` (use Cloudflare OAuth for live R2 usage) |
| `aws_s3`              | Amazon S3                        | `https://s3.<region>.amazonaws.com`             | e.g. `us-east-1`     | `false`          | `false`                                          |
| `backblaze_b2`        | Backblaze B2                     | `https://s3.<region>.backblazeb2.com`           | e.g. `us-west-004`   | `false`          | `false`                                          |
| `wasabi`              | Wasabi                           | `https://s3.<region>.wasabisys.com`             | e.g. `us-east-1`     | `false`          | `false`                                          |
| `digitalocean_spaces` | DigitalOcean Spaces              | `https://<region>.digitaloceanspaces.com`       | e.g. `nyc3`          | `false`          | `false`                                          |
| `custom_s3`           | Custom S3 (MinIO / Ceph / Storj) | `https://s3.example.com`                        | `us-east-1` / custom | `true`           | `false`                                          |

### 5.4 Step-by-Step S3 Provider Setups

#### 1. Cloudflare R2 (Control-Plane OAuth + S3 Data Plane)

Cloudflare R2 integrates at **two complementary layers** in DockMore:

- **Layer A — Cloudflare R2 Control Plane (OAuth):** Lists your Cloudflare accounts, lets you **create new R2 buckets** directly inside DockMore (`/connections`), and fetches **live R2 bucket usage** (objects count + payload/metadata bytes) shown in `/connections` and `/usage`.
  1. Register a Cloudflare OAuth app with redirect URI `${BETTER_AUTH_URL}/api/auth/callback/storage_cloudflare_r2` (and optionally `${BETTER_AUTH_URL}/api/auth/callback/cloudflare` if also using Cloudflare for login).
  2. Configure `.env.local`:

     ```dotenv
     CLOUDFLARE_CLIENT_ID=<your-cloudflare-client-id>
     # Optional for public PKCE clients (omit secret or set method=none)
     CLOUDFLARE_CLIENT_SECRET=<your-cloudflare-client-secret>
     # Optional: client_secret_basic | client_secret_post | none
     CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD=
     CLOUDFLARE_OAUTH_SCOPES=user-details.read,account-settings.read,workers-r2.read,workers-r2.write,offline_access
     ```
  3. In DockMore `/connections`, click **Connect Cloudflare** in the Cloudflare R2 panel, authorize scopes, choose your Cloudflare account, and create buckets as needed.

- **Layer B — Cloudflare R2 Data Plane (S3 API Keys for File Browsing & Uploads):** Standard file operations (`list`, `upload`, `download`, `delete`, `copy`, `move`) use the S3-compatible R2 endpoint.
  1. In Cloudflare Dashboard -> **R2 Object Storage** -> **Manage R2 API Tokens**, click **Create API Token** with **Object Read & Write** permissions scoped to your bucket(s).
  2. Copy your **Account ID**, **Access Key ID**, and **Secret Access Key**.
  3. Open your R2 bucket -> **Settings** -> **CORS Policy** and apply the [Standard S3 CORS JSON](#standard-s3-cors-json-amazon-s3-cloudflare-r2-wasabi-digitalocean-spaces-minio).
  4. In DockMore `/connections`, click **Connect S3 Storage**, choose **Cloudflare R2**, enter:
     - **Bucket:** your R2 bucket name
     - **Region:** `auto`
     - **Endpoint:** `https://<YOUR_CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com`
     - **Access Key ID / Secret Access Key:** from step 2.

#### 2. Amazon S3

1. In AWS S3 Console, create or open your bucket and paste the [Standard S3 CORS JSON](#standard-s3-cors-json-amazon-s3-cloudflare-r2-wasabi-digitalocean-spaces-minio) under **Permissions -> Cross-origin resource sharing (CORS)**.
2. In AWS IAM Console, create an IAM user or role with the [Least-Privilege IAM Policy](#52-least-privilege-iam-policy-recommended) and generate an Access Key (`AccessKeyId` + `SecretAccessKey`).
3. In DockMore `/connections`, select **Amazon S3**:
   - **Region:** exact bucket region (e.g., `us-east-1`, `eu-west-1`, `ap-south-1`).
   - **Endpoint:** `https://s3.<region>.amazonaws.com`.

#### 3. Backblaze B2

1. In Backblaze B2 Console, create a private bucket and note its **Endpoint** (e.g., `s3.us-west-004.backblazeb2.com`).
2. Under **Bucket Settings -> CORS Rules** (or via Backblaze CLI), apply the [Backblaze B2 S3 CORS Rules](#backblaze-b2-s3-cors-rules) including `ExposeHeaders: ["ETag"]`.
3. Under **App Keys**, create an Application Key scoped to that bucket (`Read and Write` files).
4. In DockMore `/connections`, select **Backblaze B2**:
   - **Region:** extracted region (e.g., `us-west-004`).
   - **Endpoint:** `https://s3.<region>.backblazeb2.com`.
   - **Access Key ID:** B2 `keyID`.
   - **Secret Access Key:** B2 `applicationKey`.

#### 4. Wasabi

1. In Wasabi Console, create your bucket in a specific region (e.g., `us-east-1`, `eu-central-1`).
2. Configure bucket CORS rules using the [Standard S3 CORS JSON](#standard-s3-cors-json-amazon-s3-cloudflare-r2-wasabi-digitalocean-spaces-minio) (via AWS CLI `--endpoint-url https://s3.<region>.wasabisys.com s3api put-bucket-cors`).
3. Create a Wasabi Subuser / Access Key with bucket access policy and connect in DockMore using **Wasabi** and `https://s3.<region>.wasabisys.com`.

#### 5. DigitalOcean Spaces

1. Create a Space in DigitalOcean (e.g., region `nyc3`, `fra1`, `sgp1`).
2. In the Space's **Settings -> CORS Configurations**, add your DockMore origin (`http://localhost:3000` / `https://app.yourdomain.com`), methods `GET`, `PUT`, `HEAD`, header `*`, and verify `ETag` exposure for multipart uploads.
3. Under **API -> Spaces Keys**, generate a Spaces Access Key and Secret.
4. In DockMore `/connections`, select **DigitalOcean Spaces** with endpoint `https://<region>.digitaloceanspaces.com` (do **not** include the Space name in the endpoint URL—DockMore passes the bucket separately).

#### 6. Custom S3-Compatible (MinIO / Ceph RGW / Storj)

1. Ensure the S3 gateway serves valid **HTTPS** and configure bucket CORS to allow `GET`, `PUT`, `HEAD` and expose `ETag`.
2. In DockMore `/connections`, select **Custom S3-Compatible** and keep **Force Path Style** enabled (`true`).
3. **SSRF Protection Note:** By default, `lib/security/ssrf.ts` blocks `localhost`, `.local`, `.internal`, RFC1918 private IPs (`10.x`, `172.16-31.x`, `192.168.x`), and cloud metadata IPs (`169.254.169.254`).
   - For self-hosted single-tenant/internal MinIO instances on a private network, set `ALLOW_PRIVATE_S3_ENDPOINTS=true` in `.env.local`.
   - In `NODE_ENV=production`, `https://` is still required unless explicitly overridden in custom deployments.

---

## 6. OAuth 2.0 Cloud Drive Setup Guides

DockMore connects OAuth cloud drives primarily through **Better Auth Storage OAuth** (`linkSocial` using `genericOAuth` configs in `lib/auth/storage-oauth.ts`), bridged into `StorageConnectionModel` via `/api/v1/connections/oauth/better-auth/complete`, with legacy direct PKCE callback routes also supported.

**Recommendation:** Register **both** the Better Auth callback URL (primary) and the legacy callback URL in each provider's developer console.

### OAuth Provider Summary

| Provider          | Better Auth Callback URL (Primary)                           | Legacy Fallback Callback URL                                        | Scopes / Permissions                                                                      | Disconnect Revocation                                                          |
| ----------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Google Drive**  | `${BETTER_AUTH_URL}/api/auth/callback/storage_google_drive`  | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/google/callback`         | `drive`, `userinfo.email`                                                                 | Revokes refresh token via Google OAuth                                         |
| **Dropbox**       | `${BETTER_AUTH_URL}/api/auth/callback/storage_dropbox`       | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/dropbox/callback`  | `account_info.read`, `files.metadata.*`, `files.content.*`                                | Calls `/2/auth/token/revoke`                                                   |
| **OneDrive**      | `${BETTER_AUTH_URL}/api/auth/callback/storage_onedrive`      | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/onedrive/callback` | `Files.ReadWrite`, `offline_access`, `User.Read`                                          | Deletes DockMore credentials; Microsoft offers no single-token revoke endpoint |
| **Box**           | `${BETTER_AUTH_URL}/api/auth/callback/storage_box`           | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/box/callback`      | Read & write all files and folders                                                        | Calls `/oauth2/revoke`                                                         |
| **Cloudflare R2** | `${BETTER_AUTH_URL}/api/auth/callback/storage_cloudflare_r2` | —                                                                   | `user-details.read,account-settings.read,workers-r2.read,workers-r2.write,offline_access` | Deletes DockMore credentials / token record                                    |

---

### 6.1 Google Drive Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create/select a project.
2. Go to **APIs & Services -> Library**, search for **Google Drive API**, and click **Enable**.
3. Go to **Google Auth Platform / OAuth consent screen**:
   - Choose **External** (or Internal for Google Workspace-only use).
   - Add scopes:
     - `https://www.googleapis.com/auth/drive` _(required to browse, upload, rename, move, and transfer existing files—Google's `drive.file` scope only exposes files created by the app itself)_
     - `https://www.googleapis.com/auth/userinfo.email`
   - While in **Testing** status, add your Google account email(s) under **Test users** (or submit for Google app verification before public launch).
4. Go to **Clients -> Create Client -> Web application** and add **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/callback/storage_google_drive` _(replace origin in prod)_
   - `http://localhost:3000/api/v1/connections/google/callback`
   - _(Optional, if reusing the same Google client for Social Login)_ `http://localhost:3000/api/auth/callback/google`
5. Set in `.env.local`:

   ```dotenv
   GOOGLE_CLIENT_ID=<your-google-client-id>
   GOOGLE_CLIENT_SECRET=<your-google-client-secret>
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/v1/connections/google/callback
   ```

> **Note:** DockMore requests `access_type=offline` and `prompt=consent` so Google issues a refresh token. If you previously authorized the app without receiving a refresh token, revoke DockMore at [myaccount.google.com/permissions](https://myaccount.google.com/permissions) and reconnect.

---

### 6.2 Dropbox Setup

1. Open the [Dropbox App Console](https://www.dropbox.com/developers/apps) and click **Create app**.
2. Choose **Scoped access** -> **Full Dropbox** (or **App folder** if you want access restricted to `/Apps/<AppName>`).
3. Under the **Permissions** tab, enable all 5 required scopes and click **Submit**:
   - `account_info.read`
   - `files.metadata.read`
   - `files.metadata.write`
   - `files.content.read`
   - `files.content.write`
4. Under the **Settings** tab -> **OAuth 2 -> Redirect URIs**, add:
   - `http://localhost:3000/api/auth/callback/storage_dropbox` _(replace origin in prod)_
   - `http://localhost:3000/api/v1/connections/oauth/dropbox/callback`
5. Set in `.env.local`:

   ```dotenv
   DROPBOX_CLIENT_ID=<dropbox-app-key>
   DROPBOX_CLIENT_SECRET=<dropbox-app-secret>
   DROPBOX_REDIRECT_URI=http://localhost:3000/api/v1/connections/oauth/dropbox/callback
   ```

> **Note:** Dropbox uses `token_access_type=offline` for refresh tokens and normalizes item IDs via lowercase paths (`path_lower`). Disconnecting calls Dropbox's `/2/auth/token/revoke`.

---

### 6.3 Microsoft OneDrive Setup

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) -> **Identity -> Applications -> App registrations -> New registration**.
2. Under **Supported account types**, choose the option matching your `MICROSOFT_TENANT_ID`:
   - `common`: **Accounts in any organizational directory and personal Microsoft accounts** (recommended default)
   - `consumers`: Personal Microsoft accounts only
   - `<your-tenant-id>`: Single organization tenant
3. Under **Redirect URI**, select **Web** and add:
   - `http://localhost:3000/api/auth/callback/storage_onedrive` _(replace origin in prod)_
   - `http://localhost:3000/api/v1/connections/oauth/onedrive/callback`
   - _(Optional, if reusing for Social Login)_ `http://localhost:3000/api/auth/callback/microsoft`
4. Under **API permissions -> Add a permission -> Microsoft Graph -> Delegated permissions**, add:
   - `Files.ReadWrite`
   - `offline_access`
   - `User.Read`
5. Under **Certificates & secrets -> New client secret**, copy the secret **Value** (not Secret ID).
6. Set in `.env.local`:

   ```dotenv
   MICROSOFT_CLIENT_ID=<application-client-id>
   MICROSOFT_CLIENT_SECRET=<client-secret-value>
   MICROSOFT_TENANT_ID=common
   MICROSOFT_REDIRECT_URI=http://localhost:3000/api/v1/connections/oauth/onedrive/callback
   ```

> **Honest Disconnect Disclosure:** Microsoft's identity platform does not provide a single-token OAuth revocation endpoint. Disconnecting OneDrive in DockMore immediately deletes DockMore's encrypted tokens; to revoke app consent entirely, visit your Microsoft Account privacy/app permissions portal.

---

### 6.4 Box Setup

1. Open the [Box Developer Console](https://app.box.com/developers/console) and click **Create Platform App** -> **Custom App**.
2. Choose **User Authentication (OAuth 2.0)**.
3. Under **Configuration -> OAuth 2.0 Redirect URIs**, add:
   - `http://localhost:3000/api/auth/callback/storage_box` _(replace origin in prod)_
   - `http://localhost:3000/api/v1/connections/oauth/box/callback`
4. Under **Application Scopes**, enable **Read and write all files and folders stored in Box**, then **Save Changes**.
5. Set in `.env.local`:

   ```dotenv
   BOX_CLIENT_ID=<box-client-id>
   BOX_CLIENT_SECRET=<box-client-secret>
   BOX_REDIRECT_URI=http://localhost:3000/api/v1/connections/oauth/box/callback
   ```

> **Important Box Behavior:** Box issues **single-use rotating refresh tokens** (`refresh_token` changes on every refresh). DockMore serializes refreshes with a single-flight lock and persists rotated tokens back to MongoDB immediately. Disconnecting calls `https://api.box.com/oauth2/revoke`.

---

## 7. Better Auth Social Login OAuth Setup

User authentication OAuth (`/login`, `/register`, and `/settings` linked accounts) is independent of Storage Provider connections.

### Social Login Providers & Callbacks

| Provider       | Environment Variables                                                                                                                 | Fallback Variables                                                                          | Registered Callback URL                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Google**     | `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET`                                                                                  | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                  | `${BETTER_AUTH_URL}/api/auth/callback/google`     |
| **GitHub**     | `AUTH_GITHUB_CLIENT_ID`, `AUTH_GITHUB_CLIENT_SECRET`                                                                                  | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`                                                  | `${BETTER_AUTH_URL}/api/auth/callback/github`     |
| **Microsoft**  | `AUTH_MICROSOFT_CLIENT_ID`, `AUTH_MICROSOFT_CLIENT_SECRET`, `AUTH_MICROSOFT_TENANT_ID`                                                | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID`                     | `${BETTER_AUTH_URL}/api/auth/callback/microsoft`  |
| **Cloudflare** | `AUTH_CLOUDFLARE_CLIENT_ID`, `AUTH_CLOUDFLARE_CLIENT_SECRET` (optional for PKCE `none`), `AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD` | `CLOUDFLARE_CLIENT_ID`, `CLOUDFLARE_CLIENT_SECRET`, `CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD` | `${BETTER_AUTH_URL}/api/auth/callback/cloudflare` |

### Account Linking & Password Management

- DockMore exposes active social providers dynamically via `GET /api/v1/auth/providers`—only configured providers render buttons on `/login` and `/register`.
- Users who sign up with OAuth only can set a local password later in `/settings` (`POST /api/v1/account/set-password`), and users can link or unlink social accounts while ensuring at least one sign-in method remains active.

---

## 8. Subscription Plans & Usage Metering

Default configurable plans defined in [`config/plans.ts`](./config/plans.ts) (customizable from MongoDB / `/admin/plans`):

| Limit / Feature                 | Free (\$0/mo)    | Pro (\$12/mo · \$115/yr) | Power (\$29/mo · \$279/yr) |
| ------------------------------- | ---------------- | ------------------------ | -------------------------- |
| **Connected Storage Accounts**  | 2                | 10                       | 50                         |
| **Concurrent Active Transfers** | 1                | 5                        | 15                         |
| **Monthly Transfer Jobs**       | 20               | 500                      | 5,000                      |
| **Monthly Transfer Processing** | 5 GB / mo        | 100 GB / mo              | 1 TB / mo                  |
| **Monthly File Operations**     | 500              | 10,000                   | 100,000                    |
| **Monthly Sync Executions**     | 30               | 500                      | 3,000                      |
| **Monthly Indexing Operations** | 5,000            | 100,000                  | 1,000,000                  |
| **Activity History Retention**  | 14 days          | 90 days                  | 365 days                   |
| **Advanced Search & Filters**   | No               | Yes                      | Yes                        |
| **Priority Transfer Queue**     | No               | Yes                      | Yes                        |
| **Scheduled Sync & Automation** | No (Manual only) | Sync min 60m             | Yes (min 15m)              |

> **Disclosure:** All quotas above govern **DockMore platform processing and automation allowances**. DockMore plans never include external storage capacity; your external storage usage and provider bandwidth remain billed directly by your storage provider.

---

## 9. Troubleshooting (File Access, Uploads, S3 & OAuth)

| Issue / Message                                                | Cause                                                                                                  | Resolution                                                                                                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Direct cloud upload failed (check bucket CORS configuration)` | Browser `PUT` to S3/R2/B2/Wasabi/Spaces blocked by missing CORS headers.                               | Apply the [CORS JSON](#standard-s3-cors-json-amazon-s3-cloudflare-r2-wasabi-digitalocean-spaces-minio) with your exact origin (`http://localhost:3000` or `https://...`) and `PUT` allowed. |
| Files `> 50 MB` upload parts succeed, then fail on `complete`  | Bucket CORS does not expose the `ETag` response header to browser JS.                                  | Add `"ExposeHeaders": ["ETag"]` in your bucket CORS policy.                                                                                                                                 |
| OAuth drive upload fails for files `> 100 MB`                  | Direct browser-to-server OAuth uploads are capped at `100 MB` (`MAX_SERVER_UPLOAD_BYTES`).             | Upload larger files to an S3-compatible bucket (direct multipart up to GBs) or transfer via `/transfers` background worker.                                                                 |
| OAuth returns `redirect_uri_mismatch`                          | Provider callback URL does not match `BETTER_AUTH_URL` or browser origin (`localhost` vs `127.0.0.1`). | Always browse the exact host in `BETTER_AUTH_URL` and register `/api/auth/callback/storage_<provider>` + `/api/auth/callback/<provider>`.                                                   |
| `Google did not return a refresh token`                        | Google only sends a refresh token on initial consent unless revoked first.                             | Revoke the app in [Google Account Permissions](https://myaccount.google.com/permissions) and reconnect in `/connections`.                                                                   |
| S3 `AccessDenied` or `SignatureDoesNotMatch`                   | Wrong region, wrong `forcePathStyle`, missing bucket IAM action, or wrong Access Key.                  | Use `auto` region for Cloudflare R2, omit bucket name from DigitalOcean Spaces endpoint, enable `Force Path Style` for MinIO/Custom S3, and check IAM policy.                               |
| Custom S3 / MinIO rejected with private IP validation error    | SSRF protection (`lib/security/ssrf.ts`) blocks RFC1918/loopback targets by default.                   | For trusted internal MinIO setups, set `ALLOW_PRIVATE_S3_ENDPOINTS=true` in `.env.local` and use `https://` in production.                                                                  |
| Box refresh errors after concurrent requests                   | Stale single-use refresh token from another copy/environment sharing credentials.                      | Reconnect Box in `/connections`; avoid sharing the same active OAuth token set across two separate DockMore databases.                                                                      |
