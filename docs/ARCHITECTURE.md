# DockMore Architecture & App Structure

This document maps the high-level architecture, directory layout, Next.js App Router pages, REST API routes, Mongoose models, and test suites in DockMore.

---

## 1. System Topology

DockMore is structured as a **modular Next.js monolith** paired with a **separate BullMQ background worker process**. Both processes connect to the same MongoDB database and Redis instance.

```mermaid
flowchart TB
  Browser["Browser / Mobile Client (Expo)"]
  Proxy["Caddy 2 Reverse Proxy\n(TLS, 110 MB body limit, security headers)"]

  subgraph App["DockMore Application (same Docker image)"]
    Web["web: Next.js 16 App Router\n(SSR, Server Actions, /api/auth/*, /api/v1/*)"]
    Worker["worker: BullMQ Process\n(pnpm worker → workers/index.ts)"]
  end

  subgraph Data["State & Queue Infrastructure"]
    Mongo["MongoDB / MongoDB Atlas\n(35 Mongoose models + Better Auth collections)"]
    Redis["Redis 8 (internal network)\n(BullMQ queues, schedulers, rate limits)"]
  end

  subgraph External["External Services"]
    S3["S3-Compatible Storage\n(R2, AWS S3, B2, Wasabi, DO Spaces, Custom S3)"]
    OAuthDrives["OAuth Cloud Drives\n(Google Drive, Dropbox, OneDrive, Box)"]
    CFControl["Cloudflare R2 Control Plane\n(OAuth + REST v4)"]
    Billing["Billing Gateways\n(Stripe / PayU)"]
    Email["Resend Transactional Email"]
    AI["Cloudflare Workers AI\n(Admin Blog/Docs Studio)"]
  end

  Browser -->|HTTPS| Proxy --> Web
  Browser -.->|"Direct presigned PUT/GET & multipart (CORS + ETag)"| S3
  Web --> Mongo
  Web --> Redis
  Worker --> Mongo
  Worker --> Redis
  Web --> S3
  Web --> OAuthDrives
  Web --> CFControl
  Web --> Billing
  Web --> Email
  Web --> AI
  Worker --> S3
  Worker --> OAuthDrives
  Worker --> Billing
  Worker --> Email
```

**Docker network boundary (`docker-compose.yml`):**

- `dockmore_edge`: `caddy` ↔ `web` (ports `80`/`443` exposed only on `caddy`).
- `dockmore_internal` (`internal: true`): `web` ↔ `worker` ↔ `redis` (Redis port `6379` is never exposed externally).

---

## 2. Repository Directory Map

| Path          | Responsibility                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app/`        | Next.js App Router pages, route groups, layouts, SEO routes, and `/api/*` route handlers.                                                                                                                                                                                                                                                                                            |
| `components/` | Client and server UI components organized by domain (`admin`, `auth`, `billing`, `blog`, `connections`, `dashboard`, `explorer`, `favorites`, `forms`, `layout`, `marketing`, `providers`, `recent`, `search`, `seo`, `settings`, `support`, `transfers`, `ui`, `usage`).                                                                                                            |
| `config/`     | Centralized static/default configuration: [`config/plans.ts`](../config/plans.ts) (plans, limits, features) and [`config/site.ts`](../config/site.ts) (branding, verified facts, marketing/provider/comparison/FAQ/help specs).                                                                                                                                                      |
| `docker/`     | [`docker/Caddyfile`](../docker/Caddyfile) reverse proxy configuration.                                                                                                                                                                                                                                                                                                               |
| `docs/`       | Complete technical, architecture, OAuth, storage, and operations documentation.                                                                                                                                                                                                                                                                                                      |
| `hooks/`      | Reusable React client hooks.                                                                                                                                                                                                                                                                                                                                                         |
| `lib/`        | Shared infrastructure utilities: API client/handler, Better Auth & OAuth config, tenant/RBAC guards, billing adapters (`stripe`, `payu`), AES-256-GCM envelope encryption, MongoDB/Mongoose connections, Resend email, error classes, logger, error tracker, BullMQ queues/Redis/monitoring, rate limiting, HTML sanitization, SSRF guard, SEO helpers, formatting, and Zod schemas. |
| `models/`     | **35 Mongoose schemas** covering multi-tenant workspace state, storage metadata, transfers, billing, CMS/blog, AI generations, support, and SEO.                                                                                                                                                                                                                                     |
| `modules/`    | Application service layer (business logic kept out of route handlers): `activity`, `admin`, `ai`, `billing`, `blogs`, `cloudflare`, `connections`, `dashboard`, `entitlements`, `favorites`, `files`, `help`, `indexing`, `notifications`, `preferences`, `recent`, `search`, `seo`, `support`, `transfers`, `uploads`, `usage`, `workspaces`.                                       |
| `providers/`  | External adapter implementations behind contracts: `contracts/storage-provider.ts`, `registry.ts`, `s3/`, `google-drive/`, `dropbox/`, `onedrive/`, `box/`, and `ai/` (Cloudflare Workers AI).                                                                                                                                                                                       |
| `public/`     | Static icons (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `logo.svg`).                                                                                                                                                                                                                                                                                                   |
| `scripts/`    | Operational scripts: `backup-mongodb.sh`, `backup-mongodb.ps1`, `restore-test.sh`, `generate-icons.ts`.                                                                                                                                                                                                                                                                              |
| `tests/`      | Vitest (`unit/`, `security/`, `performance/`) and Playwright (`e2e/`) test suites.                                                                                                                                                                                                                                                                                                   |
| `workers/`    | Dedicated BullMQ worker process entrypoint (`workers/index.ts`) and 7 worker modules.                                                                                                                                                                                                                                                                                                |

---

## 3. Next.js App Router Structure & Config

### Runtime Configuration ([`next.config.ts`](../next.config.ts))

- `cacheComponents: true` — Next.js cache components enabled (note: public DB-backed pages like `/help` call `connection()` from `next/server` so static builds without `MONGODB_URI` succeed cleanly).
- `partialPrefetching: true` — Partial route prefetching enabled.
- `reactCompiler: true` — React Compiler enabled via `babel-plugin-react-compiler`.
- `turbopack.rules` — Tailwind CSS v4 loader (`@tailwindcss/turbopack`).
- **Global security headers** on `/(.*)`:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`

### Root Layout & Client Provider Tree

- [`app/layout.tsx`](../app/layout.tsx) loads Google Fonts (`Inter`, `IBM_Plex_Sans`, `Geist`, `Geist_Mono`), emits global `Organization` and `WebSite` JSON-LD, configures metadata/OpenGraph/Twitter/manifest/RSS/verification tokens, and wraps children in `AppProviders`.
- [`components/providers/app-providers.tsx`](../components/providers/app-providers.tsx) mounts:
  1. `ThemeProvider` (`next-themes`, class-based dark/light/system)
  2. `QueryClientProvider` (TanStack Query: `staleTime: 30_000`, `retry: 1`, `refetchOnWindowFocus: false`)
  3. `TooltipProvider`
  4. `Toaster` (Sonner, `richColors`, `visibleToasts={3}`, `closeButton`, `position="top-center"`)

### Route Groups & Pages

#### Public Marketing & SEO (`app/(marketing)/`)

Accessible without authentication, wrapped in [`app/(marketing)/layout.tsx`](../app/%28marketing%29/layout.tsx):

- Core: `/`, `/features`, `/features/[slug]`, `/integrations`, `/integrations/[provider]`, `/providers`, `/solutions`, `/pricing`, `/compare`, `/compare/[slug]`
- Knowledge & Trust: `/blogs`, `/blogs/[slug]`, `/blogs/category/[slug]`, `/blogs/tag/[slug]`, `/docs`, `/help`, `/help/articles`, `/help/articles/[slug]`, `/faq`, `/support`, `/contact`, `/about`, `/status`
- Legal & Policies: `/terms`, `/privacy`, `/refund-policy`, `/cancellation-policy`, `/shipping-delivery`, `/legal/privacy`, `/legal/terms`

#### Authentication (`app/(auth)/`)

- `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`

#### Authenticated Customer Dashboard (`app/(dashboard)/`)

Guarded by [`app/(dashboard)/layout.tsx`](../app/%28dashboard%29/layout.tsx), which marks `robots: { index: false, follow: false }`, runs `requirePageTenantContext()` inside a `<Suspense>` boundary, preloads entitlements/connections/notifications on the server, and renders `DashboardShell`:

- `/dashboard` (overview)
- `/explorer` (All Files & per-connection live browsing)
- `/connections` (S3 connections, OAuth cloud drives, Cloudflare R2 control plane)
- `/transfers` (cross-provider copy/move queue & monitoring)
- `/search` (indexed cross-provider search)
- `/favorites`, `/recent`
- `/billing`, `/usage`
- `/dashboard/support` (workspace support tickets)
- `/settings` (profile, linked social accounts, password, sessions, account deletion)

#### Admin Console (`app/admin/`)

Guarded by `requireAdminPageContext()` with capability checks mapped from [`lib/authorization/admin-rbac.ts`](../lib/authorization/admin-rbac.ts):

- `/admin` (overview & system monitoring)
- `/admin/users`, `/admin/workspaces`
- `/admin/plans`, `/admin/subscriptions`, `/admin/payments`
- `/admin/connections`, `/admin/transfers`
- `/admin/blogs`, `/admin/ai`, `/admin/seo`, `/admin/support`
- `/admin/settings`, `/admin/audit-logs`

#### Metadata & Feed Routes

- `app/sitemap.ts`, `app/robots.ts`, `app/manifest.ts`
- `app/opengraph-image.tsx`, `app/twitter-image.tsx`
- `app/blogs/rss.xml/route.ts`

---

## 4. Complete API Route Catalog

All custom API handlers live under `app/api/v1/` and return the standardized JSON envelope from [`lib/api/handler.ts`](../lib/api/handler.ts) (`{ ok: true, data }` or `{ ok: false, error: { code, message, category, details? } }`). Authentication endpoints are mounted at `/api/auth/[...all]`.

### Auth, Account & Workspaces

| Route                          | Purpose                                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `/api/auth/[...all]`           | Better Auth handler (email/password, social OAuth, `genericOAuth` storage OAuth, sessions, Expo plugin). |
| `/api/v1/auth/providers`       | Returns enabled social login OAuth providers based on server env.                                        |
| `/api/v1/account/set-password` | Allows OAuth-only users to set a local password.                                                         |
| `/api/v1/preferences`          | Get/update user UI & sync preferences.                                                                   |
| `/api/v1/onboarding/complete`  | Marks user onboarding complete.                                                                          |
| `/api/v1/workspaces`           | List/manage workspaces for the authenticated user.                                                       |
| `/api/v1/workspaces/[id]`      | Read/update a specific owned workspace.                                                                  |

### Storage Connections, OAuth & Cloudflare R2 Control Plane

| Route                                                         | Purpose                                                                                      |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/api/v1/connections`                                         | List connections / create S3-compatible connection.                                          |
| `/api/v1/connections/providers`                               | Returns provider catalog and configuration status (`getProviderCatalog()`).                  |
| `/api/v1/connections/[id]`                                    | Get, update, or disconnect a workspace connection.                                           |
| `/api/v1/connections/[id]/test`                               | Tests live connectivity and quota for a connection.                                          |
| `/api/v1/connections/[id]/validate`                           | Validates credentials/endpoint configuration.                                                |
| `/api/v1/connections/oauth/better-auth/complete`              | Bridges a completed Better Auth `genericOAuth` link into `StorageConnectionModel`.           |
| `/api/v1/connections/oauth/better-auth/sync`                  | Re-syncs/refreshes storage connection metadata from Better Auth account records.             |
| `/api/v1/connections/google/authorize` & `callback`           | Legacy direct PKCE Google Drive OAuth flow.                                                  |
| `/api/v1/connections/oauth/[provider]/authorize` & `callback` | Legacy direct PKCE OAuth flow for Dropbox, OneDrive, and Box.                                |
| `/api/v1/cloudflare/status`                                   | `GET` Cloudflare OAuth status & account list; `DELETE` revokes/disconnects Cloudflare OAuth. |
| `/api/v1/cloudflare/buckets`                                  | `GET` lists R2 buckets (optionally with usage); `POST` creates a new R2 bucket.              |
| `/api/v1/cloudflare/buckets/[bucket]/usage`                   | `GET` live R2 bucket object/byte usage metrics.                                              |

### Files, Folders, Uploads, Search & Quick Views

| Route                           | Purpose                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `/api/v1/files`                 | Lists live connection files (when `connectionId` is given) or indexed All Files.    |
| `/api/v1/files/[id]`            | `GET` metadata, `PATCH` rename, `DELETE` delete item.                               |
| `/api/v1/files/[id]/metadata`   | `GET` normalized provider metadata.                                                 |
| `/api/v1/files/[id]/download`   | Issues 5-min presigned `GetObject` URL (S3) or authenticated server stream (OAuth). |
| `/api/v1/files/[id]/preview`    | Same access model with inline disposition for safe browser previews.                |
| `/api/v1/files/[id]/copy`       | Initiates copy operation.                                                           |
| `/api/v1/files/[id]/move`       | Initiates verified move operation.                                                  |
| `/api/v1/files/upload`          | Server-streamed multipart upload endpoint for OAuth drives (`<= 100 MB`).           |
| `/api/v1/files/bulk-delete`     | Deletes multiple items within a connection.                                         |
| `/api/v1/folders`               | Creates a new folder.                                                               |
| `/api/v1/folders/[id]`          | Folder metadata/operations.                                                         |
| `/api/v1/folders/[id]/children` | Lists direct children of a folder.                                                  |
| `/api/v1/uploads/init`          | Initializes upload session (`presigned`, `multipart`, or `server` strategy).        |
| `/api/v1/uploads/[id]/part`     | Issues presigned `UploadPart` URL for an S3 multipart upload session.               |
| `/api/v1/uploads/complete`      | Completes/verifies upload, updates cache, records recent access & usage.            |
| `/api/v1/uploads/[id]/abort`    | Aborts an in-progress multipart upload session.                                     |
| `/api/v1/search`                | Searches indexed `FileCache` across connected providers.                            |
| `/api/v1/favorites`             | List/toggle workspace favorites.                                                    |
| `/api/v1/recent`                | List recently accessed files.                                                       |
| `/api/v1/dashboard`             | Aggregated dashboard summary stats.                                                 |

### Transfers & Metadata Sync

| Route                                | Purpose                                                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `/api/v1/transfers`                  | `GET` paginated transfer jobs; `POST` enqueues copy/move job in BullMQ (`202` or `200` if deduplicated). |
| `/api/v1/transfers/[id]`             | `GET` transfer details; `DELETE` removes job record.                                                     |
| `/api/v1/transfers/[id]/cancel`      | Marks job cancelled.                                                                                     |
| `/api/v1/transfers/[id]/retry`       | Retries failed/partial transfer job (`202`).                                                             |
| `/api/v1/sync`                       | `POST` runs/enqueues manual metadata sync (`forceFull` optional).                                        |
| `/api/v1/sync/status`                | Workspace sync overview.                                                                                 |
| `/api/v1/sync/[connectionId]`        | Connection sync state/history.                                                                           |
| `/api/v1/sync/[connectionId]/cancel` | Cancels an active sync job.                                                                              |

### Billing, Usage, Notifications, Support & Public Forms

| Route                                                 | Purpose                                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| `/api/v1/billing/plans`                               | Lists active configurable plans (defaults + DB overrides).                   |
| `/api/v1/billing/subscription`                        | Returns current workspace subscription & entitlements.                       |
| `/api/v1/billing/checkout`                            | Creates a Stripe or PayU checkout session.                                   |
| `/api/v1/billing/verify`                              | Verifies checkout completion server-side.                                    |
| `/api/v1/billing/portal`                              | Creates billing portal session (where supported).                            |
| `/api/v1/billing/cancel`                              | Requests subscription cancellation (preserves connections & external files). |
| `/api/v1/billing/payments` & `invoices`               | Payment and invoice history.                                                 |
| `/api/v1/billing/payu/callback`                       | PayU `surl`/`furl` browser callback handler (reverse SHA-512 verification).  |
| `/api/v1/usage` & `/api/v1/usage/history`             | Current period and historical usage aggregations.                            |
| `/api/v1/notifications`, `[id]/read`, `read-all`      | Workspace notification center APIs.                                          |
| `/api/v1/support/tickets`, `tickets/[id]`, `messages` | Customer support ticket CRUD and replies.                                    |
| `/api/v1/contact`                                     | Public contact form submission (with honeypot field).                        |
| `/api/v1/help/feedback`                               | Help article helpfulness feedback.                                           |

### Webhooks & Health

| Route                                 | Purpose                                                                                                    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `/api/v1/webhooks/billing/[provider]` | Verified webhook ingestion for `stripe` and `payu` (raw body + signature check + idempotency).             |
| `/api/v1/webhooks/storage/[provider]` | Inbound storage webhooks (`google_drive`, `s3`), optional `x-dockmore-webhook-secret` constant-time check. |
| `/api/v1/health`                      | Public readiness probe checking MongoDB and Redis connectivity (`200` healthy / `503` degraded).           |

### Admin Console APIs (`/api/v1/admin/*`)

Every handler enforces `requireAdminPermission(capability)`:

- Overview & Monitoring: `overview`, `monitoring` (BullMQ queue depths, DB/Redis latency, Node heap/uptime), `audit-logs`
- Tenants: `users`, `users/[userId]`, `workspaces`, `workspaces/[id]/status`
- Billing & Plans: `plans`, `plans/[code]`, `subscriptions`, `payments`, `billing/reconcile`
- Storage Ops: `connections`, `transfers`
- Support: `support`, `support/[id]`, `support/[id]/messages`
- CMS, AI & SEO: `blogs`, `blogs/[id]`, `blogs/[id]/publish`, `blogs/[id]/revisions`, `blogs/categories`, `blogs/tags`, `help-articles`, `help-articles/[id]`, `ai/generate`, `ai/history`, `ai/settings`, `ai/templates`, `seo`, `seo/faqs`

---

## 5. Database Models (35 Mongoose Schemas)

All models live in [`models/`](../models). Better Auth also manages its own authentication collections (`user`, `session`, `account`, `verification`) directly via `mongodbAdapter(db)`.

### Tenant & User Account (5)

| Model File                 | Purpose & Scope                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `user-profile.model.ts`    | Role (`user` or admin roles), `accountStatus`, `defaultWorkspaceId`, locale/timezone, onboarding flag. |
| `workspace.model.ts`       | Tenant boundary (`ownerId`, `type: "personal"`, `slug`, `status`).                                     |
| `user-preference.model.ts` | Explorer view (`grid`/`list`), theme, `itemsPerPage`, `autoSyncEnabled`.                               |
| `activity-log.model.ts`    | Workspace-scoped user/admin audit trail.                                                               |
| `notification.model.ts`    | Workspace-scoped alerts (welcome, security, transfer, bucket creation, billing).                       |

### Storage, Files, Transfers & Sync (9)

| Model File                      | Purpose & Scope                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `storage-connection.model.ts`   | Connection config, capabilities, status, sync metadata, and **AES-256-GCM envelope-encrypted credentials**.   |
| `file-cache.model.ts`           | Indexed file metadata (`workspaceId + connectionId + providerFileId`) powering All Files & Global Search.     |
| `upload-session.model.ts`       | Tracks `presigned`, `multipart`, and `server` upload sessions and expiration windows for cleanup.             |
| `transfer-job.model.ts`         | Cross-provider copy/move state machine, progress, `verificationStatus`, `partialCompletion`, idempotency key. |
| `sync-job.model.ts`             | Sync execution history, cursors, mode (`manual`/`scheduled`/`event`), errors.                                 |
| `favorite.model.ts`             | Starred files/folders (workspace-scoped).                                                                     |
| `recent-file.model.ts`          | Recently accessed items (workspace-scoped).                                                                   |
| `webhook-subscription.model.ts` | Active provider push notification channels (e.g., Google Drive `channelId`).                                  |
| `media-asset.model.ts`          | Uploaded CMS/editorial media asset metadata.                                                                  |

### Billing, Plans & Usage (7)

| Model File                       | Purpose & Scope                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `plan-definition.model.ts`       | DB overrides on top of `config/plans.ts` defaults (managed via `/admin/plans`).                        |
| `subscription.model.ts`          | Workspace plan state, provider IDs, interval, period bounds, `cancelAtPeriodEnd`, `gracePeriodEndsAt`. |
| `payment.model.ts`               | Recorded payment transactions (retained on user deletion for accounting).                              |
| `invoice.model.ts`               | Invoice records (retained on user deletion for accounting).                                            |
| `billing-webhook-event.model.ts` | Provider event IDs for strict webhook idempotency & reconciliation.                                    |
| `usage-record.model.ts`          | Granular metered usage events (workspace-scoped).                                                      |
| `usage-aggregation.model.ts`     | Rolled-up period totals used by quota checks and `/usage`.                                             |

### Support & Contact (3)

| Model File                    | Purpose & Scope                            |
| ----------------------------- | ------------------------------------------ |
| `support-ticket.model.ts`     | Workspace-scoped customer support tickets. |
| `support-message.model.ts`    | Ticket message thread entries.             |
| `contact-submission.model.ts` | Public `/contact` inquiries.               |

### Blog CMS, Help Center, SEO & AI Studio (11)

| Model File                       | Purpose & Scope                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `blog-post.model.ts`             | Blog articles (`draft`, `in_review`, `scheduled`, `published`, `archived`), sanitized HTML + Tiptap JSON, SEO fields, `aiAssisted`. |
| `blog-category.model.ts`         | Blog taxonomy categories.                                                                                                           |
| `blog-tag.model.ts`              | Blog tags.                                                                                                                          |
| `blog-revision.model.ts`         | Article revision history.                                                                                                           |
| `help-article.model.ts`          | Public `/help` knowledge base articles.                                                                                             |
| `faq-item.model.ts`              | Public FAQ entries.                                                                                                                 |
| `site-page.model.ts`             | Editable site/landing page records.                                                                                                 |
| `seo-settings.model.ts`          | Global SEO metadata settings.                                                                                                       |
| `ai-settings.model.ts`           | Admin AI Studio configuration.                                                                                                      |
| `ai-prompt-template.model.ts`    | Reusable editorial prompt templates.                                                                                                |
| `ai-content-generation.model.ts` | Audit history of AI-assisted draft generations (never auto-published).                                                              |

---

## 6. Testing & Quality Architecture

- **Unit, Integration & Contract Tests (`tests/unit/`):** 26 test files covering storage adapters (`s3`, `google-drive`, `dropbox`, `onedrive`, `box`), S3 presets, OAuth flows & state cookies, encryption, SSRF, sanitization, rate limiting, validation, entitlements, billing adapters, transfer engine, RBAC, tenant/support isolation, AI/blog, Resend email, SEO, and UI components.
- **Security Suite (`tests/security/security-hardening.test.ts`):** Run with `pnpm test:security`.
- **Performance Suite (`tests/performance/core-hotpaths.test.ts`):** Run with `pnpm test:perf`.
- **End-to-End Tests (`tests/e2e/public-and-security.spec.ts`):** Playwright suite (`pnpm test:e2e`).
- **Linting & Formatting ([`biome.json`](../biome.json)):** Biome `2.6` with Next.js & React recommended domains (`pnpm lint`, `pnpm format`).
- **Type Checking:** Strict TypeScript via `pnpm typecheck` (`tsc --noEmit`).
