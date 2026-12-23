# DockMore Inner Workings & Runtime Internals

This guide explains **how DockMore actually operates at runtime**—from HTTP request handling and tenant bootstrapping to uploads, verified cross-provider transfers, billing reconciliation, BullMQ workers, and security defenses.

---

## 1. Request Lifecycle & Error Handling

### Client Side ([`lib/api/client.ts`](../lib/api/client.ts))

- All authenticated API calls go through `apiFetch<T>()`, which sends `credentials: "include"` so Better Auth session cookies accompany every request.
- JSON `Content-Type` is attached automatically unless the body is `FormData`.
- Responses are unwrapped strictly from `{ ok: true, data: T }` or thrown as a typed `ClientApiError` (`status`, `code`, `category`, `details`).

### Server Side ([`lib/api/handler.ts`](../lib/api/handler.ts))

Route handlers remain thin controllers delegating business logic to `modules/*`:

1. **Auth & Tenant Context:** `requireTenantContext(request)` resolves the verified Better Auth session, runs `ensureUserBootstrap()`, and verifies both account and workspace status are `"active"`.
2. **Rate Limiting:** `enforceApiRateLimit(request, scope, workspaceIdStr, config)` guards hot/mutating endpoints.
3. **Validation:** Request query/body inputs are parsed strictly with Zod schemas in [`lib/validation/schemas.ts`](../lib/validation/schemas.ts).
4. **Service Execution:** Calls domain logic in `modules/<domain>/<domain>.service.ts` scoped explicitly by `workspaceId`.
5. **Uniform Responses & Error Sanitization:**
   - `apiOk(data, status)` wraps success payloads.
   - `handleApiError(error)` rethrows Next.js internal control-flow errors (`NEXT_*`, `DYNAMIC_SERVER_USAGE`, `HANGING_PROMISE_REJECTION`), maps `ZodError` → `400`, maps typed `AppError` subclasses to appropriate HTTP statuses (exposing `details` in production only for validation, `PLAN_UPGRADE_REQUIRED`, `USAGE_LIMIT_REACHED`, and `RATE_LIMITED`), logs/forwards unhandled 500s via `captureException()`, and returns a sanitized `InternalError`.

---

## 2. Authentication, Tenant Isolation & Admin RBAC

### Automatic User Bootstrap ([`modules/workspaces/workspace.service.ts`](../modules/workspaces/workspace.service.ts))

Triggered on signup (via Better Auth `databaseHooks.user.create.after`) and idempotently on every authenticated request via `ensureUserBootstrap(user)`:

1. Creates or loads `UserProfileModel` (automatically promoting emails listed in `DOCKMORE_ADMIN_EMAILS` to `super_admin` if currently `user`).
2. Creates or loads the user's personal `WorkspaceModel` with a deterministic slug (`<sanitized-name>-<sha256-prefix>`).
3. Creates a Free `SubscriptionModel` record if none exists (no payment method required).
4. Emits a `welcome` notification (and welcome email if Resend is configured) when the personal workspace is first created.

### Tenant Isolation Invariant ([`lib/authorization/tenant.ts`](../lib/authorization/tenant.ts))

- Every customer-owned query includes `workspaceId` (and `ownerId`/`userId` where applicable). Client-provided ownership IDs are never trusted.
- `assertActiveAccountAndWorkspace()` blocks suspended/restricted accounts or workspaces before any operation executes.
- Background jobs carry `ownerId` and `workspaceId` in their payload and re-validate ownership/account status when the worker picks them up.

### Safe Account Deletion ([`lib/auth/auth.ts`](../lib/auth/auth.ts))

The `user.deleteUser.beforeDelete` hook removes records across **16 DockMore metadata collections** (`StorageConnection`, `FileCache`, `Favorite`, `RecentFile`, `TransferJob`, `UploadSession`, `SyncJob`, `ActivityLog`, `UserPreference`, `WebhookSubscription`, `Notification`, `UsageRecord`, `UsageAggregation`, `Subscription`, `Workspace`, `UserProfile`).

- **Never** deletes customer files inside external cloud storage providers.
- Retains `Payment` and `Invoice` records for accounting compliance.

### Admin RBAC Capability Matrix ([`lib/authorization/admin-rbac.ts`](../lib/authorization/admin-rbac.ts))

| Capability           | `super_admin` | `admin` | `content_admin` | `support_admin` | `billing_admin` |
| -------------------- | :-----------: | :-----: | :-------------: | :-------------: | :-------------: |
| `overview`           |      Yes      |   Yes   |       Yes       |       Yes       |       Yes       |
| `system_settings`    |      Yes      |   Yes   |        —        |        —        |        —        |
| `user_management`    |      Yes      |   Yes   |        —        |       Yes       |       Yes       |
| `blog_management`    |      Yes      |   Yes   |       Yes       |        —        |        —        |
| `ai_tools`           |      Yes      |   Yes   |       Yes       |        —        |        —        |
| `support_tickets`    |      Yes      |   Yes   |        —        |       Yes       |        —        |
| `billing_management` |      Yes      |   Yes   |        —        |        —        |       Yes       |
| `plan_management`    |      Yes      |   Yes   |        —        |        —        |       Yes       |
| `seo_management`     |      Yes      |   Yes   |       Yes       |        —        |        —        |
| `audit_logs`         |      Yes      |   Yes   |        —        |       Yes       |       Yes       |

---

## 3. Unified File Explorer & Metadata Indexing

DockMore is a **unified management interface**, not a merged physical filesystem. Every item is addressed by:

```text
workspaceId + connectionId + providerFileId
```

- **Per-connection view (`/explorer?connectionId=...`):** Calls `listConnectionFiles()` directly against the live provider adapter (source of truth).
- **All Files & Global Search (`/explorer`, `/search`):** Queries MongoDB `FileCacheModel` for fast cross-provider filtering, sorting, and pagination.
- **Metadata Synchronization:**
  - `POST /api/v1/sync` triggers manual sync; eligible plans support scheduled sync; Google Drive push webhooks (`POST /api/v1/webhooks/storage/google_drive`) trigger `mode: "event"` sync.
  - Native incremental change feeds are used where available (Google Drive Changes API, Dropbox `list_folder` cursor + `DeletedMetadata`, OneDrive Graph delta link, Box User Events `stream_type=changes`); S3 uses `ListObjectsV2` prefix re-indexing.
  - DockMore does **not** perform automatic two-way file-content sync or cross-account deletion propagation.

---

## 4. Upload Engine (3 Automatic Strategies)

All uploads begin with entitlement and usage checks (`checkEntitlement("upload")`, `checkUsageLimit("file_operations", 1)`) in [`modules/uploads/upload.service.ts`](../modules/uploads/upload.service.ts).

```mermaid
sequenceDiagram
  actor Browser
  participant API as Next.js API
  participant DB as MongoDB (UploadSession)
  participant Cloud as Storage Provider

  Browser->>API: POST /api/v1/uploads/init
  API->>DB: Create UploadSession (status: "initiated")
  alt S3 <= 50 MB (strategy: "presigned")
    API-->>Browser: 5-min presigned PutObject URL
    Browser->>Cloud: PUT file bytes directly (requires CORS)
    Browser->>API: POST /api/v1/uploads/complete
    API->>Cloud: Verify via getMetadata()
  else S3 > 50 MB (strategy: "multipart")
    API->>Cloud: CreateMultipartUpload (8 MB parts, 1h TTL)
    API-->>Browser: uploadSessionId + partSizeBytes + totalParts
    loop Each 8 MB part
      Browser->>API: POST /api/v1/uploads/[id]/part
      API-->>Browser: 5-min presigned UploadPart URL
      Browser->>Cloud: PUT chunk & read ETag header (ExposeHeaders: ETag)
    end
    Browser->>API: POST /api/v1/uploads/complete (parts + ETags)
    API->>Cloud: CompleteMultipartUpload
  else OAuth Drive (strategy: "server")
    API-->>Browser: strategy: "server"
    Browser->>API: POST /api/v1/files/upload (FormData, max 100 MB)
    API->>Cloud: Server-streamed upload (provider chunking)
  end
  API->>DB: Mark completed, upsert FileCache, record Recent + Usage
```

| Strategy    | Trigger                                                     | Max Size / Chunk                   | TTL                             | Key Notes                                                                                           |
| ----------- | ----------------------------------------------------------- | ---------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `presigned` | S3-compatible, `size <= 50 MB`                              | Single `PUT`                       | 5 minutes (`300s`)              | Direct browser → bucket; requires CORS allowing `PUT`.                                              |
| `multipart` | S3-compatible, `size > 50 MB` or `multipart: true`          | `8 MB` chunks                      | 1 hour session; 5-min part URLs | Requires `ExposeHeaders: ["ETag"]` in CORS. Supports `/abort`; stale sessions cleaned every 30 min. |
| `server`    | OAuth drives (`google_drive`, `dropbox`, `onedrive`, `box`) | `MAX_SERVER_UPLOAD_BYTES = 100 MB` | Request-scoped                  | Keeps OAuth tokens strictly on server. Reverse proxy must allow `>= 110 MB` body.                   |

---

## 5. Downloads & Inline Previews

- **S3-Compatible:** `/api/v1/files/[id]/download` and `/preview` verify workspace ownership, then call `getDownloadAccess(providerFileId, inline)` returning a **5-minute presigned `GetObject` URL** (`attachment` vs. `inline`). No permanently public object URLs are created.
- **OAuth Cloud Drives:** `getDownloadAccess()` always returns `{ mode: "stream" }`. Bytes stream through DockMore's authenticated API handler so OAuth access tokens are never exposed to the browser.

---

## 6. Cross-Provider Transfer Engine & Safe Move Guarantee

Implemented in [`modules/transfers/transfer.service.ts`](../modules/transfers/transfer.service.ts) and executed asynchronously by [`workers/transfer.worker.ts`](../workers/transfer.worker.ts) on queue `dockmore-transfers`.

- **Queueing & Deduplication:** `POST /api/v1/transfers` supports `idempotencyKey` (body or `idempotency-key` header) returning `200` if deduplicated or `202` when newly queued.
- **Priority & Concurrency:**
  - Priority plans (`priorityQueue: true`) enqueue at BullMQ priority `1`; others enqueue at `5`.
  - Worker concurrency defaults to `3` (`TRANSFER_WORKER_CONCURRENCY`, range `1–64`) with a BullMQ rate limiter of `10` jobs/second and `3` retry attempts (`3s` exponential backoff).
- **Transfer Execution (`executeTransferWithAdapters`):**
  1. `preparing`: Checks cancellation flag and fetches source metadata (folders are rejected; transfer individual files).
  2. **Resume Guard for Moves:** If `operation === "move"` and `existingDestinationFileId` was already verified on a previous attempt, skips re-copying and proceeds directly to verification/source deletion.
  3. **Fast Path vs. Cross-Provider Stream:**
     - If same connection AND `sourceAdapter.capabilities.supportsNativeCopy`, uses `nativeCopy()`.
     - Otherwise streams `sourceAdapter.downloadStream()` → `destinationAdapter.uploadStream()`, reporting progress in `>= 5%` increments (capped at `94%` until verification).
  4. **Verification (`verifying`):** Calls `destinationAdapter.getMetadata()` and runs `verifyTransferIntegrity(source, destination)`:
     - Fails if both sizes exist and do not match.
     - Fails if both checksums exist, are non-multipart (no `-`), have equal length, and do not match.
  5. **Safe Move Rule:** For `move`, `sourceAdapter.deleteItem()` executes **only after** destination verification succeeds.
     - If source deletion fails, the job sets `status: "failed"`, `verificationStatus: "verified"`, `partialCompletion: true`, `progress: 98`, and preserves the destination file without silent data loss.
  6. `completed`: Marks `verificationStatus: "verified"`, `progress: 100`.

---

## 7. Entitlements, Usage Metering & Billing

### Plans & Entitlements ([`config/plans.ts`](../config/plans.ts), [`modules/entitlements/entitlement.service.ts`](../modules/entitlements/entitlement.service.ts))

- Defaults define `free` (\$0/mo), `pro` (\$12/mo · \$115/yr), and `power` (\$29/mo · \$279/yr).
- `PlanDefinitionModel` documents in MongoDB override default pricing/limits/features dynamically via `/admin/plans`.
- **Metered `UsageMetric` keys:** `connections`, `transfer_jobs`, `transfer_bytes_processed`, `file_operations`, `sync_executions`, `indexing_operations`.
- **Effective Plan State Machine (`resolveEffectivePlanCode`):**
  - `active` / `trialing` → `subscription.planCode`
  - `past_due` → `subscription.planCode` with `inGracePeriod: true` while `now < gracePeriodEndsAt` (default `BILLING_GRACE_PERIOD_DAYS=5`), else downgrades to `free`
  - `cancelled` → `subscription.planCode` while `now < currentPeriodEnd`, else `free`
  - `suspended` / `expired` / missing → `free`

### Provider-Independent Billing ([`lib/billing/registry.ts`](../lib/billing/registry.ts), [`modules/billing/billing.service.ts`](../modules/billing/billing.service.ts))

- Active provider chosen via `BILLING_PROVIDER` (`stripe` or `payu`, auto-falling back to `payu` if Stripe is unconfigured and PayU is configured).
- **Stripe (`lib/billing/adapters/stripe.adapter.ts`):** REST API v1 + HMAC-SHA256 `stripe-signature` verification with a `300s` replay-tolerance window.
- **PayU (`lib/billing/adapters/payu.adapter.ts`):** SHA-512 forward payment hash, constant-time reverse hash verification on callbacks (`POST /api/v1/billing/payu/callback`) and webhooks (`POST /api/v1/webhooks/billing/payu`), and SHA-512 command hash for transaction verification.
- **Webhook Safety:** Only verified server-side events transition subscriptions. `BillingWebhookEventModel` records provider event IDs for idempotency. State transitions live in the pure `applyBillingEventTransition()` state machine (`subscription.activated`, `subscription.renewed`, `subscription.payment_failed`, `subscription.cancelled`, `subscription.expired`).
- **Cancellation/Expiration Guarantee:** Downgrading to `free` **never** deletes storage connections or external customer files.

---

## 8. Background Workers & BullMQ Queues

Bootstrapped by [`workers/index.ts`](../workers/index.ts) (`pnpm worker`). All queue names live in [`lib/queue/queues.ts`](../lib/queue/queues.ts) (default retry policy: `4` attempts, exponential backoff `2s`, retain `500` completed / `1000` failed).

### Active Workers (7)

| Queue Name                        | Worker File                                | Responsibility                                                                                   |
| --------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `dockmore-transfers`              | `workers/transfer.worker.ts`               | Cross-provider copy and safe-move execution.                                                     |
| `dockmore-indexing`               | `workers/indexing.worker.ts`               | Full/incremental file metadata indexing into `FileCache`.                                        |
| `dockmore-sync`                   | `workers/sync.worker.ts`                   | Cursor-based provider sync (`manual`, `scheduled`, `event`).                                     |
| `dockmore-cleanup`                | `workers/cleanup.worker.ts`                | Expires stale `UploadSession` rows and aborts abandoned S3 multipart uploads.                    |
| `dockmore-billing-reconciliation` | `workers/billing-reconciliation.worker.ts` | Reconciles grace periods, cancellations, and plan downgrades.                                    |
| `dockmore-notifications`          | `workers/notification.worker.ts`           | Async notification delivery outside request handlers.                                            |
| `dockmore-content`                | `workers/content.worker.ts`                | Publishes human-approved, scheduled blog posts (`status: "scheduled"` and `scheduledAt <= now`). |

_(Note: `QUEUE_NAMES.UPLOADS` and `QUEUE_NAMES.DOWNLOADS` are reserved constants in `queues.ts` without dedicated workers.)_

### Recurring Schedulers (3)

| Scheduler ID                          | Interval         | Purpose                                                                    |
| ------------------------------------- | ---------------- | -------------------------------------------------------------------------- |
| `expired-upload-cleanup`              | Every 30 minutes | Cleans up expired uploads and aborts stale multipart uploads.              |
| `billing-subscription-reconciliation` | Every 60 minutes | Checks grace periods and applies due subscription transitions.             |
| `publish-scheduled-blogs`             | Every 5 minutes  | Publishes human-scheduled blog posts (AI drafts are never auto-published). |

Graceful shutdown listens to `SIGINT` / `SIGTERM`, closes all active workers and queues, and forwards uncaught exceptions/rejections to `captureException()` (optional `ERROR_REPORTING_WEBHOOK_URL`).

---

## 9. Security Architecture & Hardening

### AES-256-GCM Envelope Encryption ([`lib/crypto/encryption.ts`](../lib/crypto/encryption.ts))

- Every stored credential JSON is encrypted with a fresh random **32-byte Data Encryption Key (DEK)** using `aes-256-gcm` and a `12-byte` random IV.
- The DEK itself is wrapped with the active **Key Encryption Key (KEK)** (`CREDENTIAL_KEY_VERSION`, default `"v1"`), bound with Additional Authenticated Data (`dockmore:dek:<version>:<aadContext>`).
- DEK buffers are zeroized in `finally` blocks (`dek.fill(0)`).
- In `NODE_ENV=production`, `CREDENTIAL_ENCRYPTION_KEY` **must** decode to exactly 32 bytes (32-byte base64 or 64-char hex); arbitrary passphrases are rejected.
- Zero-downtime rotation uses `CREDENTIAL_ENCRYPTION_KEYS` JSON map (`{"v1":"...","v2":"..."}`) and `rotateEncryptedCredentials()`.

### SSRF Protection ([`lib/security/ssrf.ts`](../lib/security/ssrf.ts))

Used when validating Custom S3 endpoints (`validateExternalS3Endpoint`):

- Blocks embedded URL credentials (`user:pass@host`).
- Enforces `https:` in `NODE_ENV=production`.
- Blocks `localhost`, `.localhost`, `.local`, `.internal`, `metadata.google.internal`, `metadata`, `instance-data`.
- Blocks private/reserved IPv4 CIDRs (`0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, multicast/reserved) and IPv6 (`::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`), plus IPv4-mapped IPv6 (`::ffff:*`).
- Resolves DNS via `dns.lookup(..., { all: true, verbatim: true })` and verifies **every** returned IP is public.
- Overridable only via `ALLOW_PRIVATE_S3_ENDPOINTS=true` (for trusted self-hosted MinIO/LAN instances).

### Rate Limiting ([`lib/security/rate-limit.ts`](../lib/security/rate-limit.ts))

- Redis-backed fixed-window counters (`dockmore:rl:<scope>:<identity>`) with automatic fallback to a bounded in-memory map (`MAX_MEMORY_ENTRIES = 10_000`) when Redis is unavailable.
- Throws typed `RateLimitError` (`429`) with `retryAfter`.

### Server-Only AI Studio ([`providers/ai/cloudflare-workers-ai.adapter.ts`](../providers/ai/cloudflare-workers-ai.adapter.ts))

- Uses Vercel AI SDK (`generateText`) + `@ai-sdk/openai-compatible` targeting Cloudflare Workers AI (either direct account endpoint or Cloudflare AI Gateway when `CLOUDFLARE_AI_GATEWAY_ID` is set, or explicit `CLOUDFLARE_AI_BASE_URL`).
- Credentials (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_AI_API_TOKEN`) stay strictly server-side.
- AI outputs are saved as drafts/revisions for **human review**; DockMore never auto-publishes AI-generated content.

### Transactional Email ([`lib/email/resend.ts`](../lib/email/resend.ts))

- Powered by Resend (`RESEND_API_KEY`, `EMAIL_FROM`, optional `EMAIL_REPLY_TO`).
- Gracefully skips sending with a structured log if `RESEND_API_KEY` is unset.
- Templates in `lib/email/templates.ts` cover email verification, password reset, and notifications.
- `EMAIL_VERIFICATION_REQUIRED=true` enforces verification before credential sign-in.
