# DockMore — Complete SaaS Product Specification and AGENTS.md

**Product:** DockMore  
**Product type:** Bring Your Own Storage (BYOS) SaaS  
**Architecture:** Multi-tenant SaaS  
**Frontend and backend:** Next.js App Router  
**Authentication:** Better Auth  
**UI:** shadcn/ui  
**Database:** MongoDB Atlas + Mongoose  
**Styling:** Tailwind CSS  
**Billing:** Stripe / PayU through a provider-independent billing architecture  
**Background processing:** BullMQ + Redis  
**Storage integrations:** AWS S3 SDK v3 (Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, DigitalOcean Spaces, Custom S3), Cloudflare R2 Control Plane (OAuth + REST v4), Google Drive API v3, Dropbox API v2, Microsoft Graph API v1.0 (OneDrive), Box Content API v2.0  
**AI Studio:** Cloudflare Workers AI via Vercel AI SDK (`ai` + `@ai-sdk/openai-compatible`)  
**Email:** Resend (`lib/email/resend.ts`)  
**Language:** TypeScript  
**Linting & Formatting:** Biome  
**Testing:** Vitest + Playwright  
**Deployment:** Docker Compose + Caddy 2  

**Product mission:** One platform to connect, manage, search, transfer, and organize files across multiple cloud-storage providers.

---

# 1. Instructions for AI Coding Agents

This document is the primary product and technical specification for DockMore.

All AI agents and developers working on this repository MUST follow it.

## Mandatory rules

1. Use Next.js App Router for frontend and backend.
2. Use TypeScript throughout.
3. Use shadcn/ui for all UI components.
4. Use Better Auth for authentication and sessions.
5. Use MongoDB Atlas with Mongoose.
6. Use Tailwind CSS.
7. Use Zod for validation.
8. Use TanStack Query for server state.
9. Use TanStack Form for complex forms.
10. Use Sonner for notifications.
11. Use BullMQ and Redis for background processing.
12. Use AWS SDK v3 for S3-compatible storage.
13. Use Google Drive API v3 for Google Drive integration.
14. Use a provider-independent billing architecture.
15. Keep provider-specific logic inside provider adapters.
16. Keep billing logic outside UI components.
17. Keep AI model integrations behind an AI provider abstraction.
18. Enforce strict tenant isolation.
19. Enforce subscription entitlements on the server.
20. Never expose storage credentials, payment secrets, or AI provider keys to the browser.
21. Never store customer files in DockMore-managed storage.
22. Never trust client-provided ownership IDs or subscription status.
23. Never automatically publish AI-generated blog content without an authorized human action.
24. Never make misleading SEO, security, storage, pricing, or payment claims.
25. Do not implement functionality that contradicts the limitations in this document.

Before implementing features, inspect the existing repository and preserve working code and established conventions.

## Repository documentation & verification commands

- Full docs suite: [`docs/README.md`](./docs/README.md) · [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) · [`docs/INNER_WORKINGS.md`](./docs/INNER_WORKINGS.md) · [`docs/OAUTH.md`](./docs/OAUTH.md) · [`docs/STORAGE_CONFIGURATION.md`](./docs/STORAGE_CONFIGURATION.md) · [`DEPLOYMENT.md`](./DEPLOYMENT.md) · [`docs/OPERATIONS.md`](./docs/OPERATIONS.md)
- Verification commands: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:security`, `pnpm test:perf`, `pnpm test:e2e`, and `MONGODB_URI="" pnpm build` (use empty `MONGODB_URI` when building without a live/seeded database under `cacheComponents: true`).
- Never read, commit, or expose `.env.local` or `.production` secrets; reference `.env.example` and `lib/env.ts`.

---

# 2. Product Overview

DockMore is a BYOS cloud-storage management SaaS.

Users connect their existing cloud-storage accounts and manage files through one centralized interface.

Supported providers:

### S3-compatible object storage (AWS SDK v3 + SSRF validation)

- Cloudflare R2 (`preset: "cloudflare_r2"`)
- Amazon S3 (`preset: "aws_s3"`)
- Backblaze B2 (`preset: "backblaze_b2"`)
- Wasabi (`preset: "wasabi"`)
- DigitalOcean Spaces (`preset: "digitalocean_spaces"`)
- Custom S3-compatible storage (`preset: "custom_s3"`)

### OAuth 2.0 cloud drives (Better Auth `genericOAuth` + PKCE + server-streamed transfers)

- Google Drive (`provider: "google_drive"`, Better Auth ID: `storage_google_drive`)
- Dropbox (`provider: "dropbox"`, Better Auth ID: `storage_dropbox`)
- Microsoft OneDrive (`provider: "onedrive"`, Better Auth ID: `storage_onedrive`)
- Box (`provider: "box"`, Better Auth ID: `storage_box`)

### Control-plane OAuth integration

- Cloudflare R2 Control Plane (`storage_cloudflare_r2` via `modules/cloudflare/cloudflare-r2.service.ts`): account discovery, R2 bucket creation, and live bucket object/byte usage metrics alongside S3 data-plane access.

Future next-wave providers (not yet implemented):

- Google Cloud Storage (native JSON API)
- Azure Blob Storage
- pCloud
- Nextcloud / WebDAV

DockMore does not provide customer file-storage capacity.

It provides the software platform for managing storage accounts, files, transfers, search, and automation.

## Product philosophy

**Bring your own storage. Pay for better management. Keep control of your files.**

## Core functionality

- Connect multiple storage accounts.
- Browse files from multiple providers.
- Upload and download files.
- Search across connected storage.
- Transfer files between providers.
- Manage folders and files centrally.
- Monitor transfers and activity.
- Synchronize metadata.
- Upgrade subscriptions for advanced capabilities.

---

# 3. SaaS Business Model

DockMore operates as a subscription-based SaaS.

Revenue comes from:

- Monthly subscriptions.
- Annual subscriptions.
- Paid feature tiers.
- Additional usage allowances where appropriate.
- Future team and organization subscriptions.

Customers pay their storage providers directly for storage and provider-side usage.

DockMore charges for the management platform and its infrastructure-intensive features.

| Resource | Provider | Customer pays |
|---|---|---|
| Actual file storage | Customer's provider | Storage provider |
| Provider bandwidth | Customer's provider | Storage provider |
| DockMore application | DockMore | DockMore |
| Transfer processing | DockMore infrastructure | DockMore, subject to plan |
| Metadata indexing | DockMore infrastructure | DockMore, subject to plan |
| Background automation | DockMore infrastructure | DockMore, subject to plan |

Clearly disclose possible third-party egress, API, and bandwidth charges.

Never advertise DockMore subscriptions as including external storage capacity.

---

# 4. Subscription Plans and Entitlements

Implement configurable plans.

Initial proposed tiers:

## Free

- Limited connected accounts.
- Basic file browsing.
- Basic upload and download.
- Basic file operations.
- Limited transfer allowance.
- Basic search.
- Manual metadata refresh.
- Basic activity history.

## Pro

- Higher connection allowance.
- Advanced search.
- Higher transfer allowance.
- Background metadata synchronization.
- Extended activity history.
- Advanced filters.
- Favorites and recent files.
- Priority support.

## Power

- Higher connection allowance.
- Higher transfer-processing allowance.
- Advanced indexing.
- Scheduled metadata synchronization.
- Advanced automation.
- Longer activity history.
- Priority support and processing subject to fair-use policies.

## Future Business

Keep architecture extensible for:

- Organization workspaces.
- Multiple users.
- Shared connections.
- Role-based permissions.
- Organization billing.
- Audit logs.

Do not implement full organization functionality in the initial release.

## Centralized plan configuration

Plan prices, quotas, feature access, and billing intervals must be configurable.

Never hardcode plan limits throughout UI components or service files.

Implement:

```ts
getUserEntitlements(userId, workspaceId)
checkEntitlement(userId, workspaceId, feature)
checkUsageLimit(userId, workspaceId, metric, amount)
recordUsage(userId, workspaceId, metric, amount)
getRemainingUsage(userId, workspaceId, metric)
```

The server is authoritative for subscription and usage enforcement.

## Usage tracking

Track:

- Connected accounts.
- Transfer jobs.
- Transfer bytes processed.
- File operations.
- Metadata synchronization.
- Indexing operations.
- Background-job usage.

Distinguish DockMore processing usage from customer storage usage.

Never report inaccurate provider storage quotas.

---

# 5. Authentication and Account Management

Use Better Auth.

Required:

- Registration.
- Email verification.
- Login and logout.
- Password reset.
- Session management.
- Profile settings.
- Optional social login.
- Account deletion.
- Security notifications.

A user must be able to register and use the free tier without a payment method.

Create a personal workspace after registration.

Authentication and subscription billing must remain independent.

Obtain the authenticated user from the verified server session. Never accept a browser-provided user ID as proof of identity.

### Current Better Auth implementation notes

- Social login providers (`lib/auth/oauth-config.ts`): `google`, `github`, `microsoft`, and `cloudflare` (`AUTH_*` vars fall back to provider vars, except setting `AUTH_CLOUDFLARE_CLIENT_ID` isolates social login from `CLOUDFLARE_*` R2 settings; supports `client_secret_basic`, `client_secret_post`, and public PKCE `none`).
- Plugins (`lib/auth/auth.ts`): `expo()` (`@better-auth/expo`), `genericOAuth()` for `storage_*` connections (`disableSignUp: true`), and `nextCookies()`.
- Account linking: `trustedProviders` includes social + `storage_*` providers; `before` hook blocks using `storage_*` for `/sign-in/social` (`STORAGE_PROVIDER_SIGNIN_NOT_ALLOWED`) and prevents unlinking the user's last sign-in method (`FAILED_TO_UNLINK_LAST_ACCOUNT`); OAuth-only users can set a password via `POST /api/v1/account/set-password`.
- Emails: verification and password-reset emails send via Resend (`lib/email/resend.ts`); `EMAIL_VERIFICATION_REQUIRED=true` enforces verification before credential sign-in.
- Admin bootstrap: emails listed in `DOCKMORE_ADMIN_EMAILS` are promoted to `super_admin` in `ensureUserBootstrap()` (`modules/workspaces/workspace.service.ts`).

---

# 6. Multi-Tenant Architecture

Initially, each registered user receives one personal workspace.

Every customer-owned resource must contain:

```ts
ownerId: ObjectId;
workspaceId: ObjectId;
```

This applies to:

- Storage connections.
- File metadata.
- Transfers.
- Usage records.
- Subscription records.
- Favorites.
- Recent files.
- Activity logs.
- Sync records.
- Notifications.

All database queries must be workspace-scoped.

Example:

```ts
const connection = await StorageConnection.findOne({
  _id: connectionId,
  workspaceId: activeWorkspaceId,
});
```

Never retrieve a record globally and depend on frontend filtering.

Background jobs must contain workspace and owner identifiers and revalidate authorization before executing.

Future workspace support may include teams and organizations, but it is not part of the MVP.

---

# 7. Mandatory Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 App Router (`cacheComponents`, `partialPrefetching`, `reactCompiler`) + React 19 |
| Backend | Next.js Route Handlers (`/api/auth/[...all]`, `/api/v1/*`) |
| Language | TypeScript 5 |
| UI | shadcn/ui (`@base-ui/react`) |
| Styling | Tailwind CSS 4 |
| Authentication | Better Auth (`better-auth`, `@better-auth/expo`, `genericOAuth`) |
| Database | MongoDB Atlas |
| ODM | Mongoose 9 |
| Validation | Zod 4 |
| Server state | TanStack Query 5 |
| Forms | TanStack Form 1 |
| Notifications | Sonner |
| Queues | BullMQ 6 |
| Queue storage | Redis 8 (`ioredis`) |
| S3 integration | AWS SDK v3 (S3, R2, Backblaze B2, Wasabi, DO Spaces, Custom S3) |
| Cloudflare R2 Control Plane | Better Auth OAuth + Cloudflare REST API v4 (`modules/cloudflare/`) |
| Google Drive | Google Drive API v3 (`@googleapis/drive`) |
| Dropbox | Dropbox API v2 (native `fetch` REST adapter) |
| Microsoft OneDrive | Microsoft Graph API v1.0 (native `fetch` REST adapter) |
| Box | Box Content API v2.0 (native `fetch` REST adapter) |
| Billing | Stripe / PayU adapters (`lib/billing/adapters/`) |
| Rich text editor | Tiptap 3 + `sanitize-html` |
| AI integration | Cloudflare Workers AI via Vercel AI SDK (`ai` + `@ai-sdk/openai-compatible`) behind `providers/ai/` |
| Transactional email | Resend (`lib/email/resend.ts`) |
| Linting / Formatting | Biome |
| Testing | Vitest + Playwright |
| Deployment | Docker Compose + Caddy 2 reverse proxy |

Use a separate worker process for long-running background jobs.

---

# 8. Application Architecture

Use a modular monolith with a separate background worker.

```text
DockMore
│
├── Next.js Application
│   ├── Marketing website
│   ├── SEO pages
│   ├── Authentication
│   ├── Customer dashboard
│   ├── Storage explorer
│   ├── Connections
│   ├── Transfers
│   ├── Search
│   ├── Billing
│   ├── Support
│   ├── Blog
│   ├── Admin dashboard
│   └── API
│
├── Application Services
│   ├── Authentication
│   ├── Workspaces
│   ├── Subscriptions
│   ├── Entitlements
│   ├── Usage
│   ├── Billing
│   ├── Storage
│   ├── Files
│   ├── Transfers
│   ├── Search
│   ├── Support
│   ├── Blog CMS
│   └── AI content assistance
│
├── Provider Adapters
│   ├── Storage: S3-compatible (R2, AWS S3, B2, Wasabi, DO Spaces, Custom S3), Google Drive, Dropbox, OneDrive, Box
│   ├── Control Plane: Cloudflare R2 OAuth REST v4
│   ├── Billing: Stripe, PayU
│   └── AI: Cloudflare Workers AI (Vercel AI SDK)
│
├── Background Worker (7 active BullMQ workers in workers/index.ts)
│   ├── Transfers (dockmore-transfers)
│   ├── Indexing (dockmore-indexing)
│   ├── Synchronization (dockmore-sync)
│   ├── Cleanup (dockmore-cleanup, scheduled every 30m)
│   ├── Billing reconciliation (dockmore-billing-reconciliation, scheduled every 60m)
│   ├── Notifications (dockmore-notifications)
│   └── Content publisher (dockmore-content, human-scheduled blogs every 5m)
│
├── MongoDB Atlas
├── Redis / BullMQ
└── External Services
    ├── Storage providers
    ├── Payment gateways
    ├── AI model providers
    ├── Email service
    └── Monitoring
```

Keep business logic outside route handlers.

Keep provider, billing, and AI integrations behind independent interfaces.

---

# 9. Project Structure

Adapt the existing repository rather than blindly recreating it.

```text
app/
├── (marketing)/              # Public SEO pages (/, features, integrations, providers, solutions, pricing, compare, blogs, docs, help, faq, support, contact, about, status, terms, privacy, refund-policy, cancellation-policy, shipping-delivery, legal)
├── (auth)/                   # login, register, forgot-password, reset-password, verify-email
├── (dashboard)/              # Authenticated workspace shell (dashboard, explorer, connections, transfers, search, favorites, recent, billing, usage, dashboard/support, settings)
├── admin/                    # RBAC admin console (overview, users, workspaces, plans, subscriptions, payments, connections, transfers, blogs, ai, seo, support, settings, audit-logs)
├── api/
│   ├── auth/[...all]/        # Better Auth handler
│   └── v1/                   # Versioned REST API
├── blogs/rss.xml/            # RSS feed
├── layout.tsx                # Root layout, fonts, JSON-LD, AppProviders
├── sitemap.ts / robots.ts / manifest.ts
└── opengraph-image.tsx / twitter-image.tsx

components/
├── ui/                       # shadcn/ui primitives (@base-ui/react)
├── admin/ auth/ billing/ blog/ connections/ dashboard/ explorer/ favorites/
├── forms/ layout/ marketing/ providers/ recent/ search/ seo/ settings/
└── support/ transfers/ usage/

modules/                      # Domain services (business logic outside route handlers)
├── activity/ admin/ ai/ billing/ blogs/ cloudflare/ connections/ dashboard/
├── entitlements/ favorites/ files/ help/ indexing/ notifications/ preferences/
└── recent/ search/ seo/ support/ transfers/ uploads/ usage/ workspaces/

providers/
├── contracts/storage-provider.ts
├── registry.ts
├── s3/s3.adapter.ts
├── google-drive/google-drive.adapter.ts
├── dropbox/dropbox.adapter.ts
├── onedrive/onedrive.adapter.ts
├── box/box.adapter.ts
└── ai/                       # contracts.ts, registry.ts, cloudflare-workers-ai.adapter.ts

models/                       # 35 Mongoose schemas
lib/
├── api/ auth/ authorization/ billing/ crypto/ db/ email/ errors/
├── logger/ monitoring/ queue/ security/ seo/ utils/ validation/
└── env.ts, serialization.ts, utils.ts

workers/                      # Dedicated BullMQ worker process (pnpm worker)
├── index.ts
├── transfer.worker.ts
├── indexing.worker.ts
├── sync.worker.ts
├── cleanup.worker.ts
├── billing-reconciliation.worker.ts
├── notification.worker.ts
└── content.worker.ts

config/                       # plans.ts, site.ts
hooks/                        # Reusable client hooks
docker/                       # Caddyfile
docs/                         # Full documentation suite
scripts/                      # MongoDB backup/restore-test & icon scripts
tests/                        # unit/, security/, performance/, e2e/
```

---

# 10. Database Models

Use MongoDB and Mongoose.

Implemented **35 Mongoose models** in `models/` (authentication collections `user`, `session`, `account`, and `verification` remain managed by Better Auth):

- **Account & Tenant (5):** `UserProfile`, `Workspace`, `UserPreference`, `ActivityLog`, `Notification`.
- **Storage, Files, Transfers & Sync (9):** `StorageConnection`, `FileCache`, `UploadSession`, `TransferJob`, `SyncJob`, `Favorite`, `RecentFile`, `WebhookSubscription`, `MediaAsset`.
- **Billing, Plans & Usage (7):** `PlanDefinition`, `Subscription`, `Payment`, `Invoice`, `BillingWebhookEvent`, `UsageRecord`, `UsageAggregation`.
- **Support & Contact (3):** `SupportTicket`, `SupportMessage`, `ContactSubmission`.
- **Blog CMS, Help, SEO & AI Studio (11):** `BlogPost`, `BlogCategory`, `BlogTag`, `BlogRevision`, `HelpArticle`, `FAQItem`, `SitePage`, `SEOSettings`, `AISettings`, `AIPromptTemplate`, `AIContentGeneration`.

All customer-owned records must be tenant-scoped.

Public website content must have an explicit publication status and access policy.

Create indexes for common queries, tenant isolation, slug uniqueness, webhook idempotency, and search.

## BlogPost model

```ts
{
  _id: ObjectId,

  title: string,
  slug: string,
  excerpt: string,

  contentJson: object,
  contentHtml: string,

  featuredImage: string | null,

  authorId: ObjectId,
  categoryIds: ObjectId[],
  tags: string[],

  status: "draft" | "in_review" | "scheduled" | "published" | "archived",

  seo: {
    title: string,
    description: string,
    canonicalUrl: string | null,
    focusKeyword: string | null,
    keywords: string[],
    ogTitle: string | null,
    ogDescription: string | null,
    ogImage: string | null,
    noIndex: boolean
  },

  aiAssisted: boolean,
  publishedAt: Date | null,
  scheduledAt: Date | null,

  createdAt: Date,
  updatedAt: Date
}
```

Never store executable scripts or unsanitized HTML as trusted blog content.

---

# 11. Storage Provider Architecture

All providers must implement a common adapter contract.

Support:

- Connection validation.
- File listing.
- File metadata.
- Folder creation.
- Upload.
- Download.
- Delete.
- Rename.
- Copy.
- Move.
- Provider capabilities.

Supported integrations:

1. **S3-compatible object storage** (`providers/s3/s3.adapter.ts`): Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, and Custom S3 endpoints. Uses AWS SDK v3, SSRF-checked HTTPS endpoints, presigned browser uploads/downloads, and ETag-verified multipart uploads (`supportsQuota: false`).
2. **Google Drive** (`providers/google-drive/google-drive.adapter.ts`): Google Drive API v3 with OAuth 2.0 + PKCE, incremental Changes API cursors, Workspace export handling, and live quota.
3. **Dropbox** (`providers/dropbox/dropbox.adapter.ts`): Dropbox API v2 native `fetch` adapter using normalized `path_lower` identifiers (matching `DeletedMetadata` entries during incremental cursor sync via `/2/files/list_folder/get_latest_cursor`), chunked upload sessions above 8 MB, live `/users/get_space_usage` quota, and `/2/auth/token/revoke`.
4. **Microsoft OneDrive** (`providers/onedrive/onedrive.adapter.ts`): Microsoft Graph API v1.0 native `fetch` adapter using `driveItem.id` (`"root"` for root), configurable `MICROSOFT_TENANT_ID` (default `"common"`), 320 KiB-aligned resumable upload sessions above 4 MB, bounded async monitor polling for `POST .../copy`, Graph delta link sync (`/me/drive/root/delta`), and live quota. Note: Microsoft identity platform does not provide a single-token revoke endpoint; disconnecting deletes DockMore's encrypted credentials immediately.
5. **Box** (`providers/box/box.adapter.ts`): Box Content API v2.0 native `fetch` adapter using typed `file:<id>` / `folder:<id>` identifiers (`folder:0` for root) to prevent file/folder ID collisions, SHA-1 verified chunked upload sessions above 20 MB, User Events incremental sync (`stream_type=changes`), `/oauth2/revoke`, and `space_amount <= 0` unlimited-plan quota handling.
6. **Cloudflare R2 Control Plane** (`modules/cloudflare/cloudflare-r2.service.ts`): Complementary OAuth + Cloudflare REST API v4 integration (`storage_cloudflare_r2`) for account discovery, R2 bucket creation, and live bucket object/byte usage metrics alongside S3 data-plane access.

Implementation invariants:

- Keep provider-specific calls inside adapters.
- Use least-privilege OAuth scopes per provider (for Google Drive, do not assume `drive.file` grants access to pre-existing user files).
- OAuth adapters MUST keep tokens strictly on the server: `initUpload()` returns `{ strategy: "server" }` and `getDownloadAccess()` returns `{ mode: "stream" }`.
- OAuth adapters MUST serialize token refreshes with a single-flight lock and persist updated credentials via `onTokensRefreshed` (critical for Box's single-use rotating refresh tokens).
- Never expose provider credentials to the browser.

## 11.1 Provider Extension Checklist (Future Reference)

When adding a new storage provider or S3 preset, update every layer below consistently:

1. **Schema & validation (`lib/validation/schemas.ts`)**: Add the provider slug to `PROVIDER_TYPES` (or preset to `S3_PRESETS`).
2. **Mongoose enums (`models/storage-connection.model.ts`, `models/webhook-subscription.model.ts`)**: Derived from `PROVIDER_TYPES`.
3. **Environment & labels (`lib/env.ts`, `.env.example`, `lib/utils/format.ts`)**: Add server-only OAuth credentials/redirect vars and display labels in `getProviderLabel()`.
4. **Adapter & registry (`providers/<name>/<name>.adapter.ts`, `providers/registry.ts`)**: Implement `StorageProviderAdapter` (plus OAuth helpers if OAuth), declare honest `ProviderCapabilities`, register in `getProviderCatalog()`, `getDefaultCapabilities()`, and `createProviderAdapter()`.
5. **OAuth flow & lifecycle (`lib/auth/storage-oauth-providers.ts`, `lib/auth/storage-oauth.ts`, `lib/auth/storage-oauth-sync.ts`, `lib/auth/oauth-state.ts`, `app/api/v1/connections/oauth/[provider]/`, `modules/connections/connection.service.ts`)**: Register the provider in Better Auth `genericOAuth` (primary) and dynamic legacy PKCE authorize/callback handlers, persist refreshed tokens, and perform best-effort token revocation on disconnect.
6. **Cache cleanup (`modules/files/file.service.ts`)**: Ensure folder deletion cleans up cached descendant rows correctly for both path-keyed and ID-keyed providers.
7. **Dashboard & SEO UI (`components/connections/connections-view.tsx`, `components/explorer/explorer-view.tsx`, `components/search/search-view.tsx`, `config/site.ts`, `app/(marketing)/providers/page.tsx`)**: Expose presets/OAuth cards, explorer/search filters, and accurate `/integrations/<slug>` documentation (auto-included in `app/sitemap.ts`).
8. **Automated tests (`tests/unit/`, `tests/security/security-hardening.test.ts`)**: Mock network APIs, verify single-flight token refresh, server-only OAuth streaming, and SSRF protections.

---

# 12. Unified File Manager

Implement:

- All Files.
- Provider-specific browsing.
- Folder navigation.
- Breadcrumbs.
- File previews.
- Upload and download.
- Rename and delete.
- Copy and move.
- Search.
- Favorites.
- Recent files.
- Sorting and filters.
- Pagination.
- File details.

A unified explorer is a unified management interface, not a merged physical filesystem.

Identify files by:

`workspaceId + connectionId + providerFileId`

Cached metadata is not the source of truth.

---

# 13. Upload, Download, and Transfers

## Upload

- Direct-to-provider upload where supported.
- Short-lived presigned URLs.
- Multipart uploads.
- Resumable uploads where supported.
- Progress tracking.
- Cancellation.
- Server-side verification.
- Cleanup of incomplete uploads.

## Download

- Secure authorization.
- Short-lived URLs where supported.
- Streaming where necessary.
- Browser previews for supported file types.
- No permanently public URLs for private files.

## Cross-provider transfers

Use BullMQ and a separate worker.

Implement:

- Transfer queue.
- Progress.
- Retry.
- Cancellation.
- Idempotency.
- Verification.
- Recovery.
- Concurrency limits.
- Usage metering.

A move must copy, verify the destination, and only then delete the source.

If source deletion fails, report a partial move.

Never delete the source before destination verification.

---

# 14. Optional Metadata Synchronization

The initial product supports metadata synchronization.

Implement:

- Manual refresh.
- Scheduled refresh for eligible plans.
- Provider change tracking where available.
- Metadata indexing.
- Cursor persistence.
- Recovery from failures.

Do not claim universal real-time synchronization.

Do not implement automatic two-way content synchronization or deletion propagation in the MVP.

---

# 15. Billing and Payment Gateway Architecture

Billing must be provider-independent.

Implemented adapters: **Stripe** (`lib/billing/adapters/stripe.adapter.ts`, HMAC-SHA256 webhook verification with 300s tolerance at `/api/v1/webhooks/billing/stripe`) and **PayU** (`lib/billing/adapters/payu.adapter.ts`, SHA-512 forward/reverse/command hash verification at `/api/v1/billing/payu/callback` and `/api/v1/webhooks/billing/payu`), selected via `BILLING_PROVIDER` in `lib/billing/registry.ts`.

```ts
interface BillingProvider {
  createCustomer(input: CreateCustomerInput): Promise<CustomerResult>;

  createCheckoutSession(
    input: CheckoutInput
  ): Promise<CheckoutResult>;

  createPortalSession(
    input: PortalInput
  ): Promise<PortalResult>;

  cancelSubscription(
    input: CancelSubscriptionInput
  ): Promise<void>;

  verifyWebhook(
    input: WebhookInput
  ): Promise<VerifiedWebhook>;
}
```

## Required billing functionality

- Plan selection.
- Monthly and annual billing.
- Checkout.
- Subscription activation.
- Renewal.
- Payment failure.
- Past-due handling.
- Cancellation.
- Expiration.
- Refund handling.
- Payment history.
- Invoice history.
- Billing portal.
- Webhook reconciliation.

Only verified server-side payment events can activate or modify a paid subscription.

Do not trust checkout redirect parameters or frontend payment status.

## Payment webhook security

- Verify signatures.
- Validate event type.
- Store provider event IDs.
- Process events idempotently.
- Reject duplicate events.
- Handle out-of-order events safely.
- Reconcile inconsistent state with the gateway.

## Subscription cancellation

- Preserve account data.
- Preserve external files.
- Apply downgrade restrictions at the appropriate time.
- Clearly explain the consequences.
- Never silently delete provider connections.

---

# 16. SEO-Friendly Public Marketing Website

DockMore must have a complete, search-engine-friendly public website.

SEO is a core product requirement, not an optional enhancement.

Use Next.js server rendering and static generation wherever appropriate.

Public marketing content must be accessible without authentication.

## 16.1 Required public pages

### Main pages

- `/` — Homepage.
- `/features` — Product features.
- `/pricing` — Plans and pricing.
- `/about` — Company and product information.
- `/contact` — Contact information.
- `/faq` — Frequently asked questions.
- `/help` — Help center.
- `/blogs` — Blog listing.
- `/integrations` — Integration overview.
- `/providers` — Supported storage providers.
- `/solutions` — Use cases and solutions.
- `/compare` — Product comparison pages.

### Feature landing pages

Create dedicated pages for:

- `/features/cloud-storage-manager`
- `/features/multi-cloud-management`
- `/features/cloud-file-transfer`
- `/features/unified-file-search`
- `/features/cloud-storage-explorer`
- `/features/storage-automation`

### Provider landing pages

Create pages for:

- `/integrations/cloudflare-r2`
- `/integrations/amazon-s3`
- `/integrations/backblaze-b2`
- `/integrations/wasabi`
- `/integrations/digitalocean-spaces`
- `/integrations/s3-compatible-storage`
- `/integrations/google-drive`
- `/integrations/dropbox`
- `/integrations/onedrive`
- `/integrations/box`

Each provider page must explain:

- What the integration supports.
- How users connect it.
- Available operations.
- Known limitations.
- Required permissions.
- Relevant pricing implications.

Do not claim support for unsupported operations.

### Comparison pages

Build carefully researched comparison pages, such as:

- DockMore vs traditional cloud-storage management.
- Cloudflare R2 vs Amazon S3 management workflows.
- Managing multiple cloud accounts.
- Cloud-to-cloud file transfer approaches.

Comparison pages must be accurate, useful, and transparent.

Do not publish fabricated benchmarks, competitor claims, or misleading comparisons.

## 16.2 SEO technical requirements

Implement:

- Dynamic page metadata.
- Unique titles and descriptions.
- Canonical URLs.
- Open Graph metadata.
- Social sharing metadata.
- XML sitemap.
- `robots.txt`.
- Correct index/noindex behavior.
- Structured data where appropriate.
- Breadcrumb navigation.
- Semantic HTML.
- Internal linking.
- Accessible headings.
- Image optimization.
- Descriptive image alt text.
- Fast page rendering.
- Mobile responsiveness.
- Correct redirects.
- Clean URL structures.
- Pagination handling.
- Duplicate-content prevention.

Use Next.js Metadata API.

Create reusable SEO utilities instead of repeating metadata configuration across pages.

## 16.3 Structured data

Use JSON-LD only where the content qualifies.

Potential types:

- Organization.
- WebSite.
- SoftwareApplication.
- Product, where appropriate.
- Article.
- BreadcrumbList.
- FAQPage only when eligible under applicable search-engine guidelines.

Do not add misleading ratings, reviews, prices, or unsupported structured data.

## 16.4 Sitemap

Generate a sitemap that includes:

- Published marketing pages.
- Published blog posts.
- Public integration pages.
- Public documentation pages.

Exclude:

- Admin pages.
- Customer dashboards.
- Authentication pages.
- Private support tickets.
- Draft blog posts.
- Private user content.
- Internal APIs.

Update sitemap entries when content is published, updated, or removed.

## 16.5 SEO administration

Provide admin controls for:

- Default site title.
- Default meta description.
- Site-wide social image.
- Default canonical URL settings.
- Search-engine indexing settings.
- Sitemap regeneration.
- Robots directives.
- Redirect management.
- Page-specific metadata.
- Blog metadata.

Prevent administrators from accidentally indexing private application routes.

## 16.6 SEO content quality

AI-generated content must not be published solely to target keywords.

Require:

- Original useful content.
- Accurate product information.
- Clear explanations.
- Appropriate internal links.
- Human review.
- Updated information.
- No keyword stuffing.
- No fabricated expertise or testimonials.

SEO performance must be measured through legitimate analytics and search-console integrations where configured.

---

# 17. Payment Gateway Approval and Trust Pages

Create a dedicated set of public pages to make DockMore's business model, services, pricing, and customer policies transparent.

These pages must be complete before submitting DockMore for payment gateway onboarding.

They must reflect actual business operations and must not contain placeholder or fabricated company information.

## 17.1 Required public pages

### `/contact`

Display:

- Actual business or legal entity name.
- Customer support email.
- Business contact details.
- Business address where required.
- Support availability.
- Contact form.

Use verified business details. Never invent registration numbers, addresses, or contact information.

### `/about`

Explain:

- What DockMore is.
- What the platform does.
- Who it serves.
- How the BYOS model works.
- What DockMore does and does not provide.

### `/pricing`

Display:

- Every active subscription plan.
- Actual prices.
- Currency.
- Monthly/yearly billing.
- Included functionality.
- Usage limits.
- Upgrade and cancellation details.
- Third-party storage costs disclaimer.

Pricing must match the billing provider's configured products and prices.

### `/terms`

Include legally reviewed terms covering:

- Service description.
- Account requirements.
- Acceptable use.
- Subscription terms.
- Billing and renewals.
- Cancellation.
- Refund rules.
- Suspension and termination.
- Customer responsibilities.
- Third-party integrations.
- Service availability.
- Limitation of liability.
- Intellectual property.
- Dispute handling.
- Contact information.

### `/privacy`

Explain:

- Information collected.
- Authentication data.
- Provider connection metadata.
- Encrypted credential handling.
- File metadata processing.
- Billing data.
- Cookies and analytics.
- Data retention.
- Data deletion.
- Third-party processors.
- User rights.
- Contact details.

Clearly explain that DockMore does not host the customer's actual cloud-storage files in DockMore-owned storage.

Do not imply that DockMore never processes file data: transfers and previews may require temporary processing or streaming.

### `/refund-policy`

Clearly explain:

- Refund eligibility.
- Subscription cancellation.
- Accidental payments.
- Duplicate payments.
- Failed transactions.
- Refund request process.
- Processing timelines.
- Applicable exceptions.

Refund terms must match actual business policy, payment gateway requirements, and applicable law.

### `/cancellation-policy`

Explain:

- How customers cancel subscriptions.
- Whether access continues until the billing period ends.
- What happens to paid features.
- What happens to account data.
- What happens to external storage connections.
- How customers can contact support.

### `/shipping-delivery`

DockMore is a digital SaaS product and does not ship physical goods.

Provide a clear digital-service delivery policy explaining:

- How access is provided after successful subscription activation.
- How users receive account access.
- What happens when activation is delayed.
- How to contact support.

Do not fabricate shipping or courier information.

### `/support`

Provide a clear customer support entry point.

### `/faq`

Answer common questions about:

- BYOS.
- Supported providers.
- Subscription pricing.
- External storage charges.
- File transfers.
- Security.
- Cancellation.
- Refunds.
- Account deletion.

## 17.2 Footer requirements

Every public marketing page must include links to:

- About.
- Contact.
- Pricing.
- Terms.
- Privacy.
- Refund policy.
- Cancellation policy.
- Shipping/delivery policy.
- Support.
- FAQ.

## 17.3 Payment gateway compliance

Before activating a gateway:

- Verify the legal business identity.
- Use accurate business details.
- Ensure public pricing matches actual checkout.
- Ensure terms and refund policies are consistent.
- Display real support contact information.
- Explain what the customer is purchasing.
- Do not use misleading claims.
- Ensure checkout uses the correct legal merchant identity.
- Verify required gateway-specific documents and disclosures.

Payment gateway approval is determined by the payment provider. Creating these pages does not guarantee approval.

Do not hardcode gateway approval status as successful.

Store gateway onboarding and activation status as operational configuration where relevant.

---

# 18. Customer Support System

Build a proper customer support system.

Support should be available from public pages and the authenticated dashboard.

## 18.1 Public support pages

- `/help` — Help center homepage.
- `/help/articles` — Knowledge base.
- `/help/articles/[slug]` — Individual article.
- `/contact` — Contact information and form.
- `/support` — Support entry point.
- `/status` — Service status page or status integration.

## 18.2 Customer dashboard support

Authenticated users must be able to:

- Create support tickets.
- Select a category.
- Set a subject.
- Describe the problem.
- Attach permitted files.
- View ticket status.
- Reply to support messages.
- View ticket history.
- Reopen eligible tickets.

Ticket categories:

- Account and login.
- Billing and payments.
- Storage connections.
- Upload and download.
- File transfers.
- Synchronization.
- Bug report.
- Feature request.
- Other.

Ticket statuses:

- Open.
- In progress.
- Waiting for customer.
- Waiting for support.
- Resolved.
- Closed.

## 18.3 Admin support management

Administrators and authorized support staff can:

- View support tickets.
- Filter by status and category.
- Assign tickets.
- Reply to customers.
- Add internal notes.
- Change status.
- Set priority.
- Review ticket history.
- Search tickets.
- View related subscription and connection metadata when authorized.

Support staff must not receive access to customer provider credentials or private files by default.

## 18.4 Knowledge base CMS

Admins can create and manage help articles.

Features:

- Rich text editor.
- Categories.
- Tags.
- Drafts.
- Published articles.
- SEO metadata.
- Article revisions.
- Related articles.
- Search.
- Feedback such as helpful/not helpful.

Knowledge base articles must be publicly accessible where intended.

Private support content must never be indexed by search engines.

---

# 19. Blog CMS and AI-Assisted Content Creation

DockMore must include a complete blog publishing system managed through the admin dashboard.

The blog is a public marketing and educational content channel.

Public blog routes:

- `/blogs`
- `/blogs/[slug]`
- `/blogs/category/[slug]`
- `/blogs/tag/[slug]`

Use Next.js server rendering or static generation where appropriate.

Only published blog posts may be publicly accessible and indexed.

## 19.1 Blog editor

Use Tiptap as the rich-text editor.

The experience should be suitable for professional technical and educational articles.

Support:

- Headings.
- Paragraphs.
- Bold and italic.
- Underline.
- Lists.
- Numbered lists.
- Blockquotes.
- Code blocks.
- Inline code.
- Tables.
- Images.
- Image captions.
- Links.
- Horizontal dividers.
- Embeds where safe.
- Callout blocks.
- Table of contents.
- Internal links.
- Draft saving.
- Preview.

Store structured editor JSON as the primary editable representation.

Generate sanitized HTML for public rendering.

Do not trust unsanitized HTML supplied by the browser or AI model.

## 19.2 Blog management

Admins can:

- Create posts.
- Edit posts.
- Save drafts.
- Preview posts.
- Schedule posts.
- Publish posts.
- Unpublish posts.
- Archive posts.
- Delete posts.
- Restore revisions.
- Manage categories.
- Manage tags.
- Upload featured images.
- Add authors.
- Manage SEO metadata.

Blog post statuses:

- Draft.
- In review.
- Scheduled.
- Published.
- Archived.

Published posts must have unique slugs.

## 19.3 AI-assisted blog writing

Integrate AI models to assist administrators with blog creation.

AI must be an assistant, not an autonomous publishing system.

Create an AI provider abstraction that supports multiple model providers.

Potential integrations include:

- OpenAI-compatible APIs.
- Anthropic.
- Google Gemini.
- Other compatible providers.

The system must not be locked to one AI provider.

Allow authorized administrators to configure model providers and default models.

**Current implementation note:** Admin AI Studio uses **Cloudflare Workers AI** via the Vercel AI SDK (`ai` + `@ai-sdk/openai-compatible`) in `providers/ai/cloudflare-workers-ai.adapter.ts`, supporting direct account endpoints, Cloudflare AI Gateway (`CLOUDFLARE_AI_GATEWAY_ID`), or explicit `CLOUDFLARE_AI_BASE_URL` overrides. `DEFAULT_WORKERS_AI_ALLOWED_MODELS` in `providers/ai/contracts.ts` includes `@cf/google/gemma-4-26b-a4b-it`; `normalizeAllowedModels()` in `modules/ai/ai.service.ts` guarantees the active `defaultModel` stays permitted whenever `allowedModels` is non-empty (leaving `[]` unrestricted); `extractCloudflareWorkersAIError()` surfaces sanitized upstream Cloudflare errors (with Bearer tokens redacted) and uses a 90s timeout.

## 19.4 AI blog tools

Provide the following AI-assisted actions:

### Research and outline

- Generate article outlines.
- Suggest headings.
- Suggest questions to answer.
- Suggest related topics.
- Suggest internal links.
- Identify missing sections.

### Writing assistance

- Generate an initial draft.
- Expand a selected section.
- Rewrite selected text.
- Improve clarity.
- Simplify technical explanations.
- Change tone.
- Fix grammar.
- Summarize content.
- Generate introductions and conclusions.

### SEO assistance

- Suggest SEO titles.
- Suggest meta descriptions.
- Suggest focus keywords.
- Suggest related keyword variations.
- Suggest URL slugs.
- Suggest internal links.
- Suggest image alt text.
- Suggest FAQ questions.
- Evaluate heading structure.

### Technical content assistance

- Explain storage concepts.
- Draft provider integration tutorials.
- Generate documentation drafts.
- Create troubleshooting guides.
- Convert technical notes into structured articles.

AI-generated technical claims must be verified before publication.

Do not let AI invent supported integrations, product functionality, prices, benchmarks, security certifications, customer testimonials, or legal claims.

## 19.5 AI generation workflow

1. Admin creates a blog draft.
2. Admin enters topic, audience, intent, and optional keywords.
3. AI generates an outline.
4. Admin reviews and edits the outline.
5. AI generates selected sections or a complete draft.
6. Admin edits content in Tiptap.
7. AI suggests SEO metadata.
8. Admin previews the final article.
9. Admin submits it for review or publishes it.
10. The system records who authorized publication.

AI must never publish content automatically by default.

Require explicit human publication approval.

## 19.6 AI content controls

Implement:

- Model selection.
- Provider selection.
- Configurable generation parameters.
- Maximum token/output limits.
- Generation history.
- Retry.
- Cancellation.
- Usage tracking.
- Error handling.
- Admin-only access.
- Rate limiting.

Store:

- AI provider.
- Model identifier.
- Prompt template version.
- Generation timestamp.
- Requesting administrator.
- Input topic and instructions.
- Generated output reference.
- Usage metadata where available.
- Associated blog post.
- Human review status.

Do not store provider API keys in browser storage.

Do not send customer storage credentials, private files, support tickets, or unnecessary personal information to AI providers.

Do not send full private user content to AI models unless a separately authorized feature explicitly requires it.

## 19.7 AI prompt management

Create reusable, versioned prompt templates for:

- Blog outlines.
- Article drafts.
- Section rewriting.
- SEO metadata.
- FAQ generation.
- Technical documentation.
- Help articles.

Prompts must include DockMore's verified product information and instruct models not to fabricate product capabilities.

Allow administrators to edit prompt templates with audit history.

## 19.8 AI usage and costs

Track AI usage by:

- Provider.
- Model.
- Administrator.
- Operation.
- Token usage where available.
- Estimated cost where reliable.

Do not expose provider API keys to administrators through ordinary API responses.

Create configurable model restrictions and usage budgets to prevent uncontrolled costs.

---

# 20. Admin Dashboard

Build a secure, separate administration dashboard.

Only authorized DockMore administrators can access it.

Use server-side authorization and role checks.

Never rely on hiding admin navigation links.

## 20.1 Admin overview

Display:

- Total registered users.
- Active users.
- New registrations.
- Active subscriptions.
- Free users.
- Paid users.
- Subscription changes.
- Payment totals.
- Failed payments.
- Refund totals.
- Usage statistics.
- Connected storage accounts.
- Transfer activity.
- Background-job health.
- Open support tickets.
- Published blog count.
- Blog performance metrics where analytics are configured.

Use accurate metrics with clearly defined time periods.

Do not fabricate revenue or conversion figures.

## 20.2 User management

Admins can:

- Search users.
- View account status.
- View workspace metadata.
- View subscription status.
- Suspend accounts.
- Restore accounts.
- Review account activity.
- Initiate documented account support workflows.

Sensitive actions must require appropriate permission and create audit records.

Do not expose provider secrets.

## 20.3 Plan management

Admins can:

- Create plans.
- Edit plans.
- Activate/deactivate plans.
- Configure prices.
- Configure monthly/yearly billing.
- Configure limits.
- Configure features.
- Configure plan visibility.

Do not silently change an existing customer's historical subscription terms.

Use plan versions or explicit migration policies.

## 20.4 Subscription and payment management

Admins can:

- View subscriptions.
- View payment history.
- View gateway event history.
- Review failed payments.
- View refunds.
- Reconcile subscription status.
- Review invoice metadata.

Refund actions must use authorized billing-provider operations and be audited.

Never manually mark a payment as successful without verified evidence.

## 20.5 Storage and transfer administration

Admins can review:

- Connection counts.
- Provider distribution.
- Connection errors.
- Transfer queue health.
- Failed transfer jobs.
- Processing usage.
- System resource usage.

Do not provide unrestricted access to customer file contents.

## 20.6 Blog administration

Provide:

- Blog list.
- Create and edit.
- Rich text editor.
- AI writing assistant.
- SEO editor.
- Categories.
- Tags.
- Featured images.
- Preview.
- Scheduling.
- Publishing workflow.
- Revision history.
- Author management.
- Content status filters.

## 20.7 Support administration

Provide:

- Ticket queue.
- Assignment.
- Replies.
- Internal notes.
- Priority.
- Status.
- Customer history.
- Knowledge base management.

## 20.8 Website and SEO administration

Provide:

- Public page metadata.
- Homepage content configuration where appropriate.
- SEO defaults.
- Social sharing defaults.
- Redirect management.
- Sitemap status.
- Robots configuration.
- Blog SEO overview.
- Public FAQ management.
- Help-center article management.

Do not allow admin changes to disable security protections or expose private routes to search engines.

## 20.9 Admin roles

Support role-based access.

Initial roles:

- `super_admin`
- `admin`
- `content_admin`
- `support_admin`
- `billing_admin`

Implemented capability matrix (`lib/authorization/admin-rbac.ts`):

| Capability | `super_admin` | `admin` | `content_admin` | `support_admin` | `billing_admin` |
|---|---|---|---|---|---|
| `overview` | Yes | Yes | Yes | Yes | Yes |
| `system_settings` | Yes | Yes | No | No | No |
| `user_management` | Yes | Yes | No | Yes | Yes |
| `blog_management` | Yes | Yes | Yes | No | No |
| `ai_tools` | Yes | Yes | Yes | No | No |
| `support_tickets` | Yes | Yes | No | Yes | No |
| `billing_management` | Yes | Yes | No | No | Yes |
| `plan_management` | Yes | Yes | No | No | Yes |
| `seo_management` | Yes | Yes | Yes | No | No |
| `audit_logs` | Yes | Yes | No | Yes | Yes |

All sensitive admin actions must be logged.

---

# 21. SEO and Blog Analytics

Where analytics integrations are configured, provide reporting for:

- Published posts.
- Blog page views.
- Popular articles.
- Search traffic.
- Referral traffic.
- Conversion events.
- Signup attribution.

Support integration with analytics and search-console services through secure server-side configuration where possible.

Do not scrape restricted services or fabricate analytics.

Use privacy-respecting analytics practices and disclose tracking appropriately.

Never expose analytics credentials to the browser.

---

# 22. Customer Notifications

Support:

- Welcome email.
- Email verification.
- Password reset.
- Connection success.
- Connection failure.
- Reauthorization required.
- Transfer completion.
- Transfer failure.
- Usage limit reached.
- Subscription activation.
- Payment failure.
- Renewal.
- Cancellation.
- Support ticket updates.
- Security notifications.

Support in-app and email notifications (transactional emails implemented via **Resend** in `lib/email/resend.ts` and `lib/email/templates.ts`; skips gracefully with structured logging when `RESEND_API_KEY` is unset).

Respect applicable consent and unsubscribe requirements for marketing messages.

---

# 23. Security and Privacy

## Provider credentials

- AES-256-GCM or equivalent authenticated encryption.
- Envelope encryption.
- Secure key management.
- Key rotation.
- Owner and connection-bound authenticated data.
- No credentials in logs.
- No credentials in browser responses.

## SaaS isolation

- Workspace-scoped database queries.
- Server-side authorization.
- Background-job ownership checks.
- Tenant-specific billing access.
- Tenant-specific usage access.
- Rate limiting.

## OAuth

- **Social Login (Better Auth):** `google`, `github`, `microsoft`, and `cloudflare` (`lib/auth/oauth-config.ts`); `AUTH_CLOUDFLARE_CLIENT_ID` isolates login from `CLOUDFLARE_*` R2 settings; supports `client_secret_basic`, `client_secret_post`, and public PKCE `none`.
- **Storage OAuth (Better Auth `genericOAuth` primary):** `storage_google_drive`, `storage_dropbox`, `storage_onedrive`, `storage_box`, and `storage_cloudflare_r2` (`lib/auth/storage-oauth.ts`), with `pkce: true`, `disableSignUp: true`, and a `before` hook blocking `/sign-in/social` for `storage_*`.
- **Token Bridging & Orphan Cleanup:** `/api/v1/connections/oauth/better-auth/complete` bridges linked accounts into `StorageConnectionModel` (AES-256-GCM envelope-encrypted) via `lib/auth/storage-oauth-sync.ts`, cleaning up orphaned Better Auth accounts if creation fails (e.g., plan limit).
- **Legacy Direct PKCE Flow:** Validate state using AES-256-GCM encrypted `httpOnly` state cookies bound with user/provider AAD (`lib/auth/oauth-state.ts`) and constant-time comparison (`crypto.timingSafeEqual`) via `/api/v1/connections/oauth/[provider]/{authorize,callback}` and `/api/v1/connections/google/{authorize,callback}`.
- Store server-only OAuth credentials via `AUTH_*`, `GOOGLE_*`, `DROPBOX_*`, `MICROSOFT_*`, `BOX_*`, and `CLOUDFLARE_*` environment variables (never exposed to browser code).
- Validate redirect URIs, serialize token refreshes with a single-flight lock, persist rotated refresh tokens via `onTokensRefreshed` (and sync back via `updateBetterAuthStorageTokens`), and perform best-effort revocation on disconnect (noting Microsoft identity platform has no single-token revoke endpoint).

## Custom S3 endpoint security

- Implemented in `lib/security/ssrf.ts` (`validateExternalS3Endpoint`).
- HTTPS enforced in production (`NODE_ENV=production`).
- DNS validation (`dns.lookup(..., { all: true, verbatim: true })`), blocking loopback, RFC1918 private, link-local, metadata (`169.254.169.254`), `.local`/`.internal`, and embedded URL credentials.
- Explicit opt-in `ALLOW_PRIVATE_S3_ENDPOINTS=true` only for trusted self-hosted/internal MinIO or LAN setups (keep `false` on public multi-tenant deployments).

## AI security

- Store AI keys server-side.
- Restrict access to AI settings.
- Apply usage budgets.
- Avoid sending secrets to models.
- Treat model output as untrusted.
- Sanitize generated HTML.
- Validate generated links and embeds.
- Require human publication approval.

## Admin security

- Server-side role enforcement.
- Audit logs.
- Strong session protection.
- Rate limits.
- Sensitive-action confirmation.
- Least-privilege permissions.

---

# 24. Data Ownership and Retention

Customers own their external files and storage accounts.

DockMore manages:

- Account metadata.
- Workspace data.
- Encrypted provider credentials.
- Cached file metadata.
- Transfer records.
- Usage records.
- Billing metadata.
- Support records.
- Public content.

Disconnecting a provider must not delete external files.

Account deletion must:

- Stop new operations.
- Handle active jobs safely.
- Remove credentials securely.
- Apply documented data-retention rules.
- Remove or anonymize application data as legally required.
- Preserve external files.

Define separate retention policies for billing, security, support, analytics, and operational records.

---

# 25. API Architecture

Use `/api/v1`.

Core routes:

```text
/api/auth/[...all]
/api/v1/auth/providers
/api/v1/account/set-password
/api/v1/preferences
/api/v1/onboarding/complete
/api/v1/workspaces
/api/v1/connections
/api/v1/connections/oauth/better-auth/{complete,sync}
/api/v1/connections/oauth/:provider/{authorize,callback}
/api/v1/cloudflare/{status,buckets}
/api/v1/files
/api/v1/folders
/api/v1/uploads/{init,complete}
/api/v1/uploads/:id/{part,abort}
/api/v1/transfers
/api/v1/search
/api/v1/favorites
/api/v1/recent
/api/v1/dashboard
/api/v1/sync
/api/v1/billing/{plans,subscription,checkout,verify,portal,cancel,payments,invoices,payu/callback}
/api/v1/usage
/api/v1/notifications
/api/v1/support/{tickets,messages}
/api/v1/contact
/api/v1/help/feedback
/api/v1/health
/api/v1/admin/{overview,monitoring,users,workspaces,plans,subscriptions,payments,billing,connections,transfers,blogs,ai,help-articles,support,seo,audit-logs}
/api/v1/webhooks/billing/:provider
/api/v1/webhooks/storage/:provider
```

Public blog pages should preferably use server-side data access rather than unnecessarily exposing administrative APIs.

Every API endpoint must:

1. Authenticate where required.
2. Resolve workspace ownership where required.
3. Authorize the operation.
4. Validate inputs with Zod.
5. Check subscription entitlements where applicable.
6. Apply rate limits.
7. Use idempotency for retried actions.
8. Return normalized responses.
9. Avoid exposing secrets or internal errors.

Public endpoints must have appropriate abuse protection.

---

# 26. Deployment and Infrastructure

Use Docker Compose (`docker-compose.yml`) with `caddy` (`docker/Caddyfile`, 110 MB body limit, auto TLS), `web` (Next.js server), `worker` (`pnpm worker`), and `redis` (Redis 8 with AOF + `--requirepass` on `dockmore_internal`, `internal: true`). Build without live runtime DB secrets using `MONGODB_URI="" pnpm build`. Use `scripts/backup-mongodb.{sh,ps1}` and `scripts/restore-test.sh` for backups and non-destructive restore checks. Full details: [`DEPLOYMENT.md`](./DEPLOYMENT.md) and [`docs/OPERATIONS.md`](./docs/OPERATIONS.md).

Services:

- Next.js application (`web`).
- Background worker (`worker`).
- Redis (`redis`).
- Reverse proxy (`caddy`).

External services:

- MongoDB Atlas.
- Payment gateways.
- Email service.
- AI model providers.
- Key management.
- Monitoring.

Production requirements:

- HTTPS.
- Secret management.
- Health checks.
- Graceful shutdown.
- Database backups.
- Restore testing.
- Redis authentication and isolation.
- Queue monitoring.
- Resource limits.
- Structured logging.
- Error monitoring.
- Deployment rollback.

Never place secret variables in `NEXT_PUBLIC_*`.

---

# 27. Testing Requirements

Use Vitest and Playwright.

## Unit tests

Test:

- Authentication.
- Authorization.
- Workspace isolation.
- Encryption.
- Provider adapters.
- Entitlement checks.
- Usage metering.
- Billing transitions.
- AI provider adapters.
- Blog publishing.
- SEO metadata generation.
- Content sanitization.

## Integration tests

Test:

- MongoDB.
- Redis.
- Storage providers.
- Payment webhooks.
- Subscription changes.
- Usage recording.
- AI generation.
- Blog revisions.
- Support tickets.
- Email notifications.

## End-to-end tests

Test:

1. Registration.
2. Email verification.
3. Workspace creation.
4. Free plan assignment.
5. Provider connection.
6. File browsing.
7. Upload and download.
8. Cross-provider transfer.
9. Subscription checkout.
10. Payment webhook verification.
11. Paid feature access.
12. Cancellation.
13. Support ticket creation.
14. Admin support response.
15. Blog creation.
16. AI-assisted blog generation.
17. Blog preview.
18. Blog publication.
19. SEO metadata.
20. Public marketing pages.
21. Account deletion.

## Security tests

Test:

- Cross-tenant access.
- Unauthorized admin access.
- Subscription spoofing.
- Credential leakage.
- OAuth state validation.
- SSRF protection.
- Webhook replay.
- Duplicate jobs.
- Usage-limit bypass.
- AI prompt abuse.
- Unsanitized HTML.
- Private-page indexing.

---

# 28. Explicit Product Limitations and Non-Goals

## Storage limitations

- DockMore does not provide storage capacity.
- External provider charges remain the customer's responsibility.
- Provider API limits apply.
- Some provider operations are unsupported.
- Cached metadata may become stale.

## Synchronization limitations

- Initial synchronization is metadata-focused.
- Real-time synchronization is not universal.
- Automatic two-way content sync is out of scope.
- Automatic deletion propagation is unsupported initially.

## Transfer limitations

- Speed depends on provider APIs and network performance.
- Some transfers pass through DockMore infrastructure.
- Large transfers may take considerable time.
- Provider egress charges may apply.
- Verification capabilities differ.

## SaaS limitations

- Paid features depend on entitlements.
- Shared infrastructure is subject to fair-use policies.
- Downgrades may restrict functionality.
- Payment gateway availability depends on supported regions.
- Gateway approval is not guaranteed by the existence of compliance pages.

## AI limitations

- AI content may contain incorrect claims.
- AI-generated content requires human review.
- Model availability depends on configured providers.
- AI usage may incur additional costs.
- AI output must not be treated as legal or compliance approval.
- AI must not automatically publish content by default.

## Explicitly out of scope for initial release

- DockMore-owned storage.
- Unlimited storage promises.
- Desktop sync client.
- Virtual filesystem.
- Automatic two-way content synchronization.
- Automatic deletion propagation.
- Distributed storage.
- Peer-to-peer storage.
- Full team collaboration.
- Enterprise SSO.
- White-label SaaS.
- Reseller platform.
- AI analysis of customer files.
- Automatic public blog publishing.

---

# 29. Implementation Roadmap

## Phase 1 — Foundation *(Implemented)*

- Next.js setup.
- Better Auth.
- MongoDB.
- Personal workspaces.
- Tenant isolation.
- shadcn/ui design system.
- Public website foundation.

## Phase 2 — SaaS subscriptions *(Implemented)*

- Plans.
- Subscription models.
- Entitlements.
- Usage metering.
- Free tier.
- Pricing page.
- Billing adapters.
- Payment webhooks.

## Phase 3 — Compliance and public trust *(Implemented)*

- About page.
- Contact page.
- Pricing details.
- Terms.
- Privacy.
- Refund policy.
- Cancellation policy.
- Digital delivery policy.
- FAQ.
- Support entry point.

## Phase 4 — Storage providers *(Implemented)*

- Provider contract.
- S3 adapter.
- Cloudflare R2.
- Custom S3.
- Google Drive.
- Secure credentials.

## Phase 5 — File management *(Implemented)*

- Unified explorer.
- Upload.
- Download.
- File operations.
- Search.
- Favorites.
- Recent files.

## Phase 6 — Transfer engine *(Implemented)*

- Redis.
- BullMQ.
- Worker.
- Cross-provider transfers.
- Progress.
- Retry.
- Cancellation.
- Verification.

## Phase 7 — SEO marketing website *(Implemented)*

- Feature pages.
- Provider pages.
- Integration pages.
- Comparison pages.
- SEO metadata.
- Sitemap.
- Robots.
- Structured data.
- Internal linking.

## Phase 8 — Blog and AI CMS *(Implemented)*

- Tiptap editor.
- Blog management.
- Revisions.
- Scheduling.
- SEO controls.
- AI provider abstraction.
- AI outline generation.
- AI writing assistance.
- AI SEO assistance.
- Human approval workflow.

## Phase 9 — Customer support *(Implemented)*

- Help center.
- Knowledge base.
- Support tickets.
- Admin ticket management.
- Email notifications.

## Phase 10 — Admin dashboard *(Implemented)*

- User management.
- Billing management.
- Plan management.
- Usage analytics.
- Storage monitoring.
- Blog management.
- AI controls.
- Support management.
- SEO settings.
- Audit logs.

## Phase 11 — Production hardening *(Implemented)*

- Security testing.
- Performance testing.
- Monitoring.
- Backups.
- Recovery.
- Payment reconciliation.
- Deployment automation.

## Phase 12 — Future expansion

- Additional storage providers wave 1 completed (Backblaze B2, Wasabi, DigitalOcean Spaces, Dropbox, Microsoft OneDrive, Box); next-wave providers (Google Cloud Storage native API, Azure Blob Storage, pCloud, Nextcloud / WebDAV) remain future expansion.
- Team workspaces.
- Organization subscriptions.
- Shared connections.
- Advanced automation.

---

# 30. Development Standards

Every implementation must:

- Use TypeScript.
- Follow established repository patterns.
- Validate inputs with Zod.
- Keep business logic in services.
- Use centralized authorization.
- Use centralized entitlements.
- Use structured logging.
- Avoid duplicate logic.
- Include appropriate tests.
- Support loading, empty, success, and error states.
- Use shadcn/ui.
- Follow accessible design practices.
- Provide responsive layouts.
- Include SEO metadata on public pages.
- Use human approval for public content publication.

Never:

- Trust frontend subscription status.
- Trust client-provided ownership IDs.
- Expose credentials.
- Bypass entitlement checks.
- Allow cross-tenant access.
- Run long transfers inside HTTP requests.
- Publish unreviewed AI content automatically.
- Fabricate company information.
- Fabricate customer testimonials.
- Fabricate payment or security certifications.
- Index private pages.
- Claim unsupported integrations or capabilities.

---

# 31. Definition of Done

A feature is complete only when:

1. It meets its product requirements.
2. It follows the architecture.
3. It enforces tenant isolation.
4. It validates input.
5. It checks entitlements where applicable.
6. It handles provider and service errors.
7. It includes appropriate UI states.
8. It does not leak credentials.
9. It has appropriate tests.
10. It is documented.
11. It respects product limitations.
12. Public pages include appropriate SEO configuration.
13. Administrative actions are permission-checked and audited.
14. Public content is reviewed before publication.

A working UI alone does not mean a feature is production-ready.

---

# 32. Non-Negotiable Product Principles

1. Customers own their external storage accounts and files.
2. DockMore provides management software, not storage capacity.
3. Every customer-owned resource is tenant-scoped.
4. Every paid capability is enforced server-side.
5. Billing events must be verified.
6. Provider credentials remain encrypted and server-side.
7. Provider operations use adapters.
8. Transfers must be recoverable and safe.
9. Metadata caches are not the source of truth.
10. Subscription downgrades must not cause silent data loss.
11. Disconnecting a provider never automatically deletes external files.
12. Pricing and quotas are configurable.
13. AI content requires human review before publication.
14. SEO pages must provide real value.
15. Payment compliance pages must reflect actual business policies.
16. Admin access must be permission-controlled and audited.
17. Public content must never expose private customer data.
18. The initial SaaS is optimized for individual users, with future organization support.

---

# 33. Final Product Vision

DockMore is a subscription-based BYOS cloud-storage management SaaS.

It provides a centralized experience for managing files across existing cloud-storage providers without requiring users to migrate their files into DockMore-owned storage.

The commercial platform includes:

- Subscription-based access.
- Multi-tenant architecture.
- Secure provider integrations.
- Unified file management.
- Cross-cloud transfers.
- Search and metadata synchronization.
- SEO-focused marketing website.
- Public pricing and trust pages.
- Payment gateway onboarding and compliance information.
- Customer support and knowledge base.
- Admin dashboard.
- AI-assisted blog and content management.
- Usage analytics and billing administration.

Users bring their own storage.

DockMore provides the tools, management, search, transfers, automation, support, and unified experience.

**One platform. Multiple cloud providers. Your storage. Your control.**

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
