# DockMore — Master Agent Instructions

**File:** `AGENTS.md`  
**Project:** DockMore  
**Product:** Personal Unified Cloud Storage Manager  
**Architecture:** BYOS (Bring Your Own Storage)  
**Status:** Development specification  
**Primary objective:** Build a secure, extensible, production-oriented cloud storage management platform.

---

# 1. Instructions for AI Coding Agents

You are working on DockMore, a unified cloud storage management platform.

Your responsibility is to develop, maintain, test and improve DockMore according to the requirements in this document.

This document is the primary source of truth for product functionality, architecture, technical decisions and development standards.

## Mandatory rules

1. Read this document before implementing any feature.
2. Use the existing project architecture and conventions.
3. Do not replace existing technologies without explicit approval.
4. Do not introduce unnecessary dependencies.
5. Do not duplicate existing functionality.
6. Use TypeScript throughout the application.
7. Use shadcn/ui for UI components.
8. Use Better Auth for authentication.
9. Use Next.js for both frontend and backend.
10. Use MongoDB Atlas for application data.
11. Implement provider integrations through a common adapter architecture.
12. Never expose cloud provider credentials to the browser.
13. Enforce user ownership and authorization on every protected resource.
14. Validate API input using Zod.
15. Write reusable, modular and maintainable code.
16. Handle loading, empty, error and success states.
17. Implement proper error handling and logging.
18. Add tests for critical functionality.
19. Never use mock data as production data.
20. Never claim that an integration works without implementing and testing it.

### Development workflow

Before implementing a feature:

1. Inspect the existing codebase.
2. Identify relevant components, models, services and API routes.
3. Check whether similar functionality already exists.
4. Identify dependencies and affected modules.
5. Implement the feature using existing conventions.
6. Update types, validation and documentation.
7. Run relevant tests and type checking.
8. Report completed functionality and known limitations.

Do not unnecessarily rewrite working modules when implementing a new feature.

---

# 2. Product Overview

## 2.1 Product identity

**Product name:** DockMore

**Product category:** Unified Cloud Storage Manager

**Business model:** Bring Your Own Storage (BYOS)

**Target users:** Individual and personal users.

## 2.2 Product vision

DockMore allows users to connect multiple cloud storage providers and manage all their files through one centralized interface.

Users retain ownership and control of their storage accounts.

DockMore provides the management interface and application services without requiring users to migrate their files into DockMore-owned storage.

Supported use cases include:

- Connecting multiple cloud storage accounts.
- Browsing files across different providers.
- Managing files and folders.
- Uploading and downloading files.
- Searching across connected storage.
- Copying files between providers.
- Moving files between providers.
- Viewing file metadata.
- Previewing supported file types.
- Managing favorites and recent files.
- Monitoring storage connections.
- Optional metadata synchronization.

## 2.3 Core product principle

**DockMore manages storage; it does not own the user's storage.**

The actual files remain in their original cloud storage providers unless the user explicitly requests a transfer or deletion.

DockMore must never silently migrate, replicate, overwrite or delete user files.

## 2.4 Product objectives

The platform must:

1. Provide a centralized interface for cloud storage.
2. Support multiple independent storage connections.
3. Abstract provider-specific APIs behind common interfaces.
4. Offer consistent file-management operations.
5. Support cross-provider file transfers.
6. Maintain a searchable metadata index.
7. Protect provider credentials.
8. Support optional metadata synchronization.
9. Remain extensible for future providers.
10. Provide a responsive and accessible user experience.

---

# 3. Technology Stack

The following technologies are mandatory unless explicitly approved for replacement.

| Category | Technology |
|---|---|
| Frontend | Next.js App Router |
| Backend | Next.js Route Handlers |
| Language | TypeScript |
| UI components | shadcn/ui |
| Styling | Tailwind CSS |
| Authentication | Better Auth |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Validation | Zod |
| Client data fetching | TanStack Query |
| Forms | TanStack Form |
| Notifications | Sonner |
| Background jobs | BullMQ |
| Queue backend | Redis |
| S3 integration | AWS SDK v3 |
| Google integration | Google Drive API v3 |
| Dropbox integration | Dropbox API |
| Microsoft integration | Microsoft Graph |
| Testing | Vitest |
| E2E testing | Playwright |
| Deployment | Docker |
| Reverse proxy | Caddy or Nginx |

## 3.1 Frontend requirements

- Use Next.js App Router.
- Use React Server Components by default.
- Use Client Components only when interactivity requires them.
- Use TypeScript strict mode.
- Use shadcn/ui components.
- Use Tailwind CSS for styling.
- Use Lucide icons.
- Use TanStack Query for server-state management.
- Use TanStack Form for complex forms.
- Use Sonner for notifications.
- Use accessible semantic HTML.

## 3.2 UI restrictions

- Do not introduce another component library without approval.
- Do not use Bootstrap.
- Do not use Material UI.
- Do not introduce arbitrary CSS frameworks.
- Do not create duplicate components when an existing reusable component is available.
- Do not implement interactive controls without functional callbacks.
- Do not use browser alerts for normal application interactions.
- Use confirmation dialogs for destructive operations.
- Use skeletons or loading indicators for asynchronous operations.

Use shadcn/ui components where appropriate:

- Button
- Input
- Textarea
- Select
- Checkbox
- Radio Group
- Dialog
- Alert Dialog
- Dropdown Menu
- Context Menu
- Command
- Popover
- Tooltip
- Tabs
- Table
- Card
- Badge
- Progress
- Skeleton
- Sheet
- Sidebar
- Breadcrumb
- Pagination
- Scroll Area
- Resizable
- Form

---

# 4. Application Architecture

DockMore must use a modular monolith architecture.

Next.js handles frontend rendering and application APIs.

A separate Node.js worker process handles long-running operations.

## 4.1 Architecture responsibilities

### Next.js application

Responsible for:

- Frontend rendering.
- Authentication.
- Authorization.
- API endpoints.
- Connection management.
- File operations.
- Provider orchestration.
- Upload session creation.
- Transfer job creation.
- Metadata indexing requests.
- User preferences.
- Dashboard data.

### Background workers

Responsible for:

- Cross-provider transfers.
- Large file processing.
- Multipart uploads.
- Metadata indexing.
- Scheduled synchronization.
- Retry operations.
- Expired upload cleanup.
- Transfer recovery.

### MongoDB

Stores:

- User-related application data.
- Storage connection metadata.
- Encrypted provider credentials.
- Cached file metadata.
- Transfer job records.
- Synchronization cursors.
- Favorites.
- Recent files.
- Activity logs.

### Redis

Stores:

- BullMQ jobs.
- Queue state.
- Temporary distributed locks.
- Rate-limiting state where configured.

Redis must not be the only source of truth for transfer history or other durable application records.

---

# 5. Recommended Project Structure

Maintain a modular structure.

```text
dockmore/
│
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/
│   │   │   ├── register/
│   │   │   ├── forgot-password/
│   │   │   └── reset-password/
│   │   │
│   │   ├── (dashboard)/
│   │   │   ├── dashboard/
│   │   │   ├── explorer/
│   │   │   ├── connections/
│   │   │   ├── transfers/
│   │   │   ├── search/
│   │   │   ├── favorites/
│   │   │   ├── recent/
│   │   │   └── settings/
│   │   │
│   │   └── api/
│   │       └── v1/
│   │           ├── connections/
│   │           ├── files/
│   │           ├── folders/
│   │           ├── transfers/
│   │           ├── uploads/
│   │           ├── search/
│   │           ├── sync/
│   │           └── webhooks/
│   │
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── dashboard/
│   │   ├── explorer/
│   │   ├── files/
│   │   ├── folders/
│   │   ├── connections/
│   │   ├── transfers/
│   │   └── settings/
│   │
│   ├── modules/
│   │   ├── auth/
│   │   ├── connections/
│   │   ├── storage/
│   │   ├── files/
│   │   ├── folders/
│   │   ├── uploads/
│   │   ├── downloads/
│   │   ├── search/
│   │   ├── transfers/
│   │   ├── indexing/
│   │   ├── sync/
│   │   ├── favorites/
│   │   ├── activity/
│   │   └── analytics/
│   │
│   ├── providers/
│   │   ├── contracts/
│   │   ├── registry.ts
│   │   ├── s3/
│   │   ├── google-drive/
│   │   ├── dropbox/
│   │   └── onedrive/
│   │
│   ├── lib/
│   │   ├── auth/
│   │   ├── db/
│   │   ├── crypto/
│   │   ├── queue/
│   │   ├── validation/
│   │   ├── errors/
│   │   ├── logger/
│   │   └── utils/
│   │
│   └── models/
│
├── workers/
│   ├── index.ts
│   ├── transfer.worker.ts
│   ├── upload.worker.ts
│   ├── indexing.worker.ts
│   ├── sync.worker.ts
│   └── cleanup.worker.ts
│
├── packages/
│   └── shared/
│       ├── types/
│       ├── constants/
│       └── schemas/
│
├── scripts/
├── docker/
├── docker-compose.yml
├── Dockerfile
├── package.json
├── tsconfig.json
└── AGENTS.md
```

This is the target organization. Adapt to the existing repository rather than moving everything unnecessarily.

---

# 6. Authentication — Better Auth

Better Auth is the exclusive authentication solution.

Do not implement a separate custom authentication system.

## 6.1 Required functionality

- User registration.
- Email/password login.
- Logout.
- Email verification.
- Password reset.
- Session management.
- Secure cookies.
- Account management.
- Protected dashboard routes.
- User deletion.
- Optional OAuth login.

## 6.2 Authentication requirements

1. Validate every protected API request.
2. Resolve the authenticated user on the server.
3. Never trust client-supplied user IDs.
4. Protect dashboard routes.
5. Enforce session expiration.
6. Support session revocation.
7. Use secure cookies in production.
8. Use HTTPS in production.
9. Never store plaintext passwords.
10. Never expose authentication secrets.

## 6.3 Authorization

All storage resources belong to an authenticated user.

Every storage connection must have a `userId`.

Every file operation must resolve its connection and verify ownership.

The backend must never assume that a resource belongs to a user merely because the user supplied its ID.

---

# 7. Storage Provider Architecture

All storage providers must implement a common adapter architecture.

The frontend and application services must not directly use provider SDKs.

## 7.1 Supported provider types

```ts
export type ProviderType =
  | "s3"
  | "google_drive"
  | "dropbox"
  | "onedrive";
```

## 7.2 Initial providers

### Initial release

- Cloudflare R2.
- Amazon S3.
- Custom S3-compatible storage.
- Google Drive.

### Future releases

- Backblaze B2.
- Wasabi.
- DigitalOcean Spaces.
- Dropbox.
- OneDrive.
- Box.
- Other compatible services.

## 7.3 S3-compatible storage

Implement one reusable S3 adapter.

Provider-specific configuration must be supported.

Required configuration:

```ts
interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}
```

Required operations:

- Test connection.
- List objects.
- List folders.
- Get object metadata.
- Download objects.
- Upload objects.
- Create folders using appropriate object-prefix semantics.
- Delete objects.
- Rename objects using copy and delete.
- Copy objects.
- Move objects.
- Multipart uploads.
- Presigned upload URLs.
- Presigned download URLs.
- Abort incomplete multipart uploads.

Do not assume that every S3-compatible provider implements every optional AWS feature identically.

## 7.4 Google Drive

Use Google Drive API v3.

Required functionality:

- OAuth 2.0 authorization.
- Token refresh.
- File listing.
- Folder navigation.
- Folder creation.
- File upload.
- File download.
- File metadata.
- Rename.
- Delete.
- Search.
- Changes API integration.
- Resumable upload.
- Shared-drive support where authorized.

Use the least-privilege scopes that support the advertised functionality.

Do not assume `drive.file` grants unrestricted access to every existing file in a user's Drive.

## 7.5 Provider capability model

Every provider must declare supported operations.

Example:

```ts
interface ProviderCapabilities {
  supportsFolders: boolean;
  supportsMultipartUpload: boolean;
  supportsResumableUpload: boolean;
  supportsNativeCopy: boolean;
  supportsMove: boolean;
  supportsSearch: boolean;
  supportsWebhooks: boolean;
  supportsSharing: boolean;
}
```

The UI must hide, disable or explain unsupported actions.

Never silently pretend an unsupported operation succeeded.

---

# 8. Database Architecture

Use MongoDB Atlas with Mongoose.

## 8.1 Required collections

| Collection | Purpose |
|---|---|
| Better Auth collections | Authentication and sessions |
| storageConnections | Provider accounts |
| filesCache | Indexed file metadata |
| transferJobs | Transfer history and state |
| uploadSessions | Upload lifecycle |
| syncJobs | Synchronization state |
| favorites | Favorite resources |
| recentFiles | Recently accessed resources |
| activityLogs | Operation history |
| webhookSubscriptions | Webhook management |

## 8.2 Storage connections

Required fields:

```ts
{
  userId: ObjectId,
  provider: ProviderType,
  name: string,

  status:
    | "active"
    | "expired"
    | "error"
    | "disconnected",

  authType:
    | "credentials"
    | "oauth",

  credentialsEncrypted: string,

  providerConfig: object,
  capabilities: object,

  lastVerifiedAt?: Date,
  lastError?: string,

  createdAt: Date,
  updatedAt: Date
}
```

Credentials must be encrypted.

## 8.3 File metadata

Required fields:

```ts
{
  userId: ObjectId,
  connectionId: ObjectId,

  providerFileId: string,
  parentId?: string,

  name: string,
  mimeType?: string,
  size?: number,

  isFolder: boolean,

  createdAt?: Date,
  modifiedAt?: Date,

  webUrl?: string,
  thumbnailUrl?: string,

  etag?: string,
  checksum?: string,

  trashed: boolean,
  cachedAt: Date
}
```

Important rules:

- Provider file IDs are unique only within their provider context.
- Always use `connectionId` with `providerFileId`.
- Cached metadata is not the source of truth.
- Files may be deleted or modified outside DockMore.
- Refresh metadata when stale or when an operation requires current state.

## 8.4 Transfer jobs

Required fields:

```ts
{
  userId: ObjectId,

  sourceConnectionId: ObjectId,
  destinationConnectionId: ObjectId,

  sourceFileId: string,
  destinationParentId?: string,
  destinationFileId?: string,

  destinationName?: string,

  operation: "copy" | "move",

  status:
    | "queued"
    | "preparing"
    | "transferring"
    | "verifying"
    | "completed"
    | "failed"
    | "cancelled",

  totalBytes?: number,
  transferredBytes: number,
  progress: number,

  attempts: number,
  error?: string,

  idempotencyKey?: string,

  startedAt?: Date,
  completedAt?: Date
}
```

Persist transfer state in MongoDB.

## 8.5 Indexing requirements

Create indexes for:

- `userId`.
- `connectionId`.
- `providerFileId`.
- `parentId`.
- `status`.
- `modifiedAt`.
- `userId + connectionId + parentId`.
- `connectionId + providerFileId` with uniqueness.
- `userId + idempotencyKey` with uniqueness where applicable.

Use pagination.

Avoid unbounded queries.

---

# 9. Core Product Modules

## 9.1 Dashboard

The dashboard must display:

- Total connected accounts.
- Connected providers.
- Total indexed files.
- Storage usage where available.
- Storage breakdown by provider.
- Active transfers.
- Completed transfers.
- Failed transfers.
- Recent activity.
- Connection health.
- Last indexing/synchronization time.

Never invent storage usage or quota values.

If a provider does not expose a metric, display it as unavailable.

## 9.2 Connections

Users must be able to:

- Add storage.
- Select provider.
- Configure credentials.
- Connect using OAuth.
- Test connection.
- Rename connection.
- Update connection settings.
- View connection status.
- Reconnect expired connections.
- Disconnect accounts.
- Review permissions.

Disconnecting a connection must not delete files from the cloud provider.

## 9.3 Unified Explorer

The explorer must support:

- Browse individual providers.
- Unified All Files view.
- Folder navigation.
- Breadcrumb navigation.
- Grid view.
- List view.
- Sorting.
- Filtering.
- Pagination.
- Multi-selection.
- Context menus.
- File details.
- File preview.
- Provider identification.
- Favorites.
- Recent files.

All Files is a unified metadata listing, not a physical merged filesystem.

Never represent different providers' folder structures as one real shared hierarchy.

## 9.4 File management

Required operations:

- Upload.
- Download.
- Rename.
- Delete.
- Copy.
- Move.
- Preview.
- View metadata.
- Add/remove favorite.
- Copy supported share links.

Use confirmation dialogs for destructive operations.

Bulk operations must report individual success and failure results.

## 9.5 Folder management

Required operations:

- Create folder.
- Browse folder.
- Rename folder.
- Delete folder.
- Move supported folders.
- List children.
- Navigate to parent.

Respect provider-specific folder semantics.

## 9.6 Global search

Search should support:

- File name.
- File type.
- Provider.
- File size.
- Modified date.
- Folder.
- Connection.

Start with indexed metadata in MongoDB.

Use MongoDB Atlas Search when advanced search becomes necessary.

Clearly distinguish cached results from live provider results.

## 9.7 Favorites

Users can mark files and folders as favorites.

Favorites are application metadata and must not modify the actual provider file.

## 9.8 Recent files

Track recent file access.

Do not store unnecessary sensitive file contents or provider credentials in recent-file records.

## 9.9 File preview

Supported initial formats:

- Images.
- PDFs.
- Text files.
- Audio.
- Video.

Other formats can use provider-native previews or download functionality.

Never expose private files through permanent public URLs just to support preview functionality.

---

# 10. Upload and Download Architecture

## 10.1 Upload

For S3-compatible storage:

- Use direct browser-to-provider uploads.
- Generate short-lived presigned URLs.
- Support multipart uploads.
- Track upload sessions.
- Verify upload completion.
- Abort expired incomplete multipart uploads.

For Google Drive:

- Use resumable upload sessions where appropriate.
- Keep OAuth credentials on the backend.
- Do not expose refresh tokens.

## 10.2 Download

Use:

- Short-lived presigned URLs for compatible S3 downloads.
- Authorized streaming or short-lived download sessions for providers that require it.
- Provider-native download APIs where appropriate.

## 10.3 Upload restrictions

- Validate file sizes.
- Validate destination permissions.
- Validate file names.
- Handle duplicate names according to provider behavior.
- Support cancellation.
- Handle network interruptions.
- Clean up incomplete uploads.
- Never trust browser-reported upload completion without server-side verification.

---

# 11. Cross-Cloud Transfer Engine

Use Redis and BullMQ for background transfer processing.

## 11.1 Required queues

```text
dockmore-transfers
dockmore-uploads
dockmore-downloads
dockmore-indexing
dockmore-sync
dockmore-cleanup
```

## 11.2 Transfer strategies

1. Native provider copy when supported.
2. Server-side streaming between providers.
3. Multipart destination upload for large files.

Do not force every provider to use the same transfer method.

## 11.3 Transfer lifecycle

```text
QUEUED
  |
  v
PREPARING
  |
  v
TRANSFERRING
  |
  v
VERIFYING
  |
  v
COMPLETED
```

Failure states:

```text
FAILED
CANCELLED
```

## 11.4 Transfer requirements

- Background execution.
- Progress reporting.
- Configurable concurrency.
- Retry with exponential backoff and jitter.
- Cancellation.
- Idempotency.
- Multipart transfers.
- Resumable operations where supported.
- Destination verification.
- Checksum validation where available.
- Temporary upload cleanup.
- Failed transfer recovery.

## 11.5 Copy and move rules

Copy:

1. Read source metadata.
2. Create destination object.
3. Transfer data.
4. Verify destination.
5. Mark complete.

Move:

1. Copy source to destination.
2. Verify destination.
3. Delete source.
4. Mark complete.

Never delete the source before destination verification.

If source deletion fails after a successful copy, report a partially completed move.

Never automatically retry a destructive operation without checking persisted state.

## 11.6 Worker requirements

Workers must:

- Run independently of Next.js HTTP requests.
- Handle graceful shutdown.
- Recover from process restarts.
- Respect provider rate limits.
- Prevent duplicate job execution.
- Update persistent job status.
- Use bounded concurrency.
- Avoid loading entire large files into memory.

---

# 12. Optional Synchronization

Synchronization is optional.

DockMore must remain fully usable without background synchronization.

## 12.1 Supported modes

- Manual refresh.
- Scheduled metadata synchronization.
- Event-driven metadata synchronization where supported.

## 12.2 Provider synchronization

Google Drive:
- Changes API.
- Page tokens.

Dropbox:
- Cursor-based changes.
- Webhooks where appropriate.

OneDrive:
- Delta queries.
- Change notifications.

S3:
- Periodic reconciliation.
- Object event notifications where configured.
- Inventory where appropriate.

## 12.3 Synchronization limitations

The initial implementation synchronizes metadata only.

It does not automatically:

- Replicate all file contents.
- Maintain a two-way local filesystem.
- Resolve file-content conflicts.
- Propagate deletions between providers.
- Synchronize file versions across providers.

Two-way content synchronization is a future feature requiring explicit design and user consent.

---

# 13. API Architecture

Base path:

```text
/api/v1
```

## 13.1 Connections

```text
GET    /connections
POST   /connections
GET    /connections/:id
PATCH  /connections/:id
DELETE /connections/:id

POST   /connections/:id/test

GET    /connections/providers

GET    /connections/google/authorize
GET    /connections/google/callback
```

## 13.2 Files

```text
GET    /files
GET    /files/:id
POST   /files/upload
GET    /files/:id/download
GET    /files/:id/preview
GET    /files/:id/metadata
PATCH  /files/:id
DELETE /files/:id

POST   /files/:id/copy
POST   /files/:id/move
```

## 13.3 Folders

```text
POST   /folders
GET    /folders/:id/children
PATCH  /folders/:id
DELETE /folders/:id
```

## 13.4 Transfers

```text
POST   /transfers
GET    /transfers
GET    /transfers/:id

POST   /transfers/:id/cancel
POST   /transfers/:id/retry

DELETE /transfers/:id
```

## 13.5 Search

```text
GET /search
```

Supported parameters:

```text
q
connectionId
type
minSize
maxSize
modifiedAfter
modifiedBefore
page
pageSize
```

## 13.6 Synchronization

```text
POST /sync/:connectionId
GET  /sync/:connectionId
POST /sync/:connectionId/cancel
```

## 13.7 API standards

Every endpoint must:

1. Authenticate the user.
2. Validate request parameters.
3. Verify resource ownership.
4. Verify provider capabilities.
5. Execute an application service.
6. Return a normalized response.
7. Handle provider errors.
8. Log important operations.

Use consistent status codes.

Never expose stack traces, secrets or internal credentials in production API responses.

Use idempotency keys for operations that may be retried.

---

# 14. Security Requirements

Security is mandatory for every module.

## 14.1 Credential protection

Use envelope encryption for:

- S3 access keys.
- S3 secret keys.
- OAuth refresh tokens.
- Other provider secrets.

Preferred encryption:

- AES-256-GCM for authenticated data encryption.
- KMS or a protected key-management service for key encryption.
- Versioned encryption keys.
- Secure rotation procedures.

Store only encrypted credential payloads in MongoDB.

Never store provider credentials in:

- Local storage.
- Session storage.
- Browser cookies.
- Public environment variables.
- Client-side application state.
- Application logs.

## 14.2 Authorization

Every protected resource must be scoped to its owner.

Prevent:

- IDOR vulnerabilities.
- Cross-user connection access.
- Cross-user file access.
- Unauthorized transfer creation.
- Unauthorized provider operations.

## 14.3 OAuth security

- Validate state.
- Use PKCE where supported.
- Validate redirect URIs.
- Encrypt refresh tokens.
- Refresh access tokens securely.
- Revoke authorization where supported.
- Handle expired and revoked tokens.
- Never expose refresh tokens to the browser.

## 14.4 SSRF protection

Custom S3 endpoints are an important attack surface.

Implement:

- HTTPS enforcement in production.
- Endpoint validation.
- Private and loopback IP restrictions.
- Link-local and cloud metadata endpoint restrictions.
- DNS rebinding protections.
- Redirect restrictions.
- Outbound network controls.
- No arbitrary proxying to user-provided URLs.

Self-hosted installations may support private endpoints only through explicit administrator-controlled configuration.

## 14.5 Additional security

- HTTPS.
- Secure cookies.
- CSRF protections.
- Rate limiting.
- Input validation.
- File size restrictions.
- Safe file name handling.
- Webhook signature verification.
- Audit logs.
- Secret redaction.
- Dependency auditing.
- Database access restrictions.
- Redis network isolation.

---

# 15. Frontend Design Specification

DockMore must have a polished, modern and consistent SaaS interface.

## 15.1 Design principles

- Clean and minimal.
- Desktop-first, responsive on mobile.
- Consistent spacing.
- Clear typography.
- Accessible controls.
- Consistent iconography.
- Reusable components.
- Light and dark themes.
- No unnecessary visual clutter.

## 15.2 Main navigation

```text
DockMore

WORKSPACE
  Dashboard
  All Files
  Recent
  Favorites

STORAGE
  Connections
  Individual providers

OPERATIONS
  Transfers

SYSTEM
  Settings
  Account
  Security
```

## 15.3 Main pages

### Dashboard

Display:

- Storage connections.
- Storage usage.
- Recent files.
- Active transfers.
- Provider health.
- Recent activity.

### Explorer

Display:

- File browser.
- Search.
- Breadcrumbs.
- File toolbar.
- Grid/list switch.
- Provider filter.
- File selection.
- Context menus.

### Connections

Display:

- Available providers.
- Connected accounts.
- Provider configuration.
- Connection status.
- Permissions.
- Last verification.
- Disconnect controls.

### Transfers

Display:

- Queued jobs.
- Active jobs.
- Progress.
- Completed jobs.
- Failed jobs.
- Retry.
- Cancel.
- Error information.

### Settings

Include:

- Account profile.
- Security.
- Theme.
- Default explorer view.
- Preferences.
- Connected account management.
- Account deletion.

## 15.4 UI states

Every asynchronous page must support:

- Initial loading.
- Skeleton loading.
- Empty state.
- Error state.
- Partial success.
- Success feedback.
- Disabled state.
- Permission-denied state.

Never leave a page blank when a request fails.

---

# 16. Search and Metadata Indexing

MongoDB metadata is the foundation of unified browsing and search.

## 16.1 Initial indexing

When a storage connection is created:

1. Schedule an indexing job.
2. Fetch root folders.
3. Fetch accessible files.
4. Paginate through results.
5. Normalize provider metadata.
6. Upsert records into MongoDB.
7. Save continuation cursors.
8. Mark indexing status.
9. Report indexing errors.

## 16.2 Incremental indexing

Use provider change APIs when available.

Use reconciliation for providers without reliable change notifications.

## 16.3 Search limitations

- Search results may be stale.
- Metadata may not contain full-text file contents.
- Provider APIs may return different metadata fields.
- Search capabilities differ between providers.
- Global search must not imply that unindexed files do not exist.

Always communicate index freshness to users.

---

# 17. Deployment and Infrastructure

Use Docker for deployment.

## 17.1 Required services

```text
Reverse Proxy
Next.js Application
Background Worker
Redis
MongoDB Atlas or MongoDB deployment
```

## 17.2 Environment configuration

```env
NODE_ENV=production

NEXT_PUBLIC_APP_URL=

MONGODB_URI=

BETTER_AUTH_SECRET=
BETTER_AUTH_URL=

REDIS_URL=

CREDENTIAL_ENCRYPTION_KEY=
CREDENTIAL_KEY_VERSION=

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=

DROPBOX_CLIENT_ID=
DROPBOX_CLIENT_SECRET=

MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
```

These are configuration examples, not real credentials.

All secrets must be supplied through secure deployment configuration.

## 17.3 Operational requirements

- Health checks.
- Structured logging.
- Error monitoring.
- Database backups.
- Backup restoration testing.
- Redis persistence where required.
- Worker restart recovery.
- Graceful shutdown.
- Resource limits.
- TLS.
- Monitoring.
- Deployment rollback strategy.

Do not assume a development Docker Compose configuration is automatically production-secure.

---

# 18. Testing Requirements

Use Vitest and Playwright.

## 18.1 Unit tests

Test:

- Provider adapters.
- Credential encryption.
- Credential decryption.
- Input validation.
- Transfer calculations.
- File normalization.
- Authorization helpers.
- Error handling.

## 18.2 Integration tests

Test:

- MongoDB models.
- Redis queues.
- S3 operations.
- OAuth token handling.
- File cache updates.
- Transfer lifecycle.
- Metadata synchronization.

Use mock provider implementations where real credentials are unavailable.

## 18.3 E2E tests

Required workflows:

1. Register user.
2. Log in.
3. Connect S3 storage.
4. Connect Google Drive.
5. Browse files.
6. Upload files.
7. Download files.
8. Rename files.
9. Delete files.
10. Search files.
11. Transfer files.
12. Disconnect a provider.

## 18.4 Security tests

Test:

- Cross-user access.
- Invalid OAuth state.
- Credential exposure.
- Unauthorized API calls.
- SSRF attempts.
- Invalid provider endpoints.
- Rate limiting.
- Duplicate transfer requests.
- Malicious file names.
- Invalid webhooks.

---

# 19. Product Limitations and Non-Goals

These limitations must be respected when designing features and making product claims.

## 19.1 DockMore is not a storage provider

DockMore does not initially provide:

- Its own cloud storage capacity.
- User file hosting.
- Automatic storage expansion.
- Universal storage quota.
- Guaranteed storage availability.

Storage capacity, billing, retention and availability are controlled by each user's provider.

## 19.2 Provider API limitations

Different providers have different:

- API rate limits.
- Authentication scopes.
- File size limits.
- Upload constraints.
- Download behavior.
- Folder semantics.
- Sharing permissions.
- Search capabilities.
- Metadata availability.
- Versioning support.

DockMore must adapt to these differences.

Do not promise identical functionality across every provider.

## 19.3 No universal file identity

The same file can have different IDs, metadata and paths across providers.

DockMore must identify resources using their connection and provider-specific file ID.

## 19.4 No automatic two-way content synchronization in MVP

Optional synchronization initially means metadata synchronization.

Do not implement automatic two-way content replication unless explicitly approved.

## 19.5 No guaranteed server-side transfers

Not all providers support direct server-to-server copying.

Transfers may require DockMore background workers to stream data between providers.

## 19.6 No unrestricted file preview

Some formats require external applications or provider-native viewers.

DockMore must not promise preview support for every file format.

## 19.7 No permanent public sharing by default

Sharing functionality depends on provider permissions.

Never make private objects public automatically.

## 19.8 No automatic deletion on disconnect

Disconnecting a provider must never delete its original cloud files.

## 19.9 No assumptions about quotas

Some providers expose usage and quota information; others do not.

Display unavailable metrics honestly.

## 19.10 No guarantee of zero data loss

DockMore should implement robust verification and recovery, but it cannot guarantee provider availability or eliminate all risks of interrupted transfers, external deletion or provider-side failures.

---

# 20. Explicitly Out of Scope for Initial Releases

Do not implement these without explicit approval:

1. DockMore-owned cloud storage.
2. A desktop synchronization client.
3. A mobile application.
4. A virtual filesystem mounted as a local drive.
5. Automatic two-way content synchronization.
6. Distributed storage across multiple providers.
7. Automatic file replication.
8. Advanced file version management across providers.
9. AI-based file classification.
10. AI-based document summarization.
11. Enterprise organization management.
12. Team collaboration.
13. Public file hosting.
14. End-to-end encrypted cloud storage.
15. Universal provider-independent sharing.
16. Automatic deletion propagation.

These may become future product capabilities.

---

# 21. Implementation Roadmap

Follow this order unless the project owner explicitly changes priorities.

## Phase 1 — Foundation

- Initialize Next.js.
- Configure TypeScript.
- Configure Tailwind CSS.
- Configure shadcn/ui.
- Configure Better Auth.
- Connect MongoDB.
- Create database models.
- Implement dashboard layout.
- Implement authentication pages.
- Implement protected routes.

**Completion criteria:** Users can register, log in and access a protected DockMore dashboard.

## Phase 2 — Provider architecture

- Create provider contracts.
- Create provider registry.
- Implement connection service.
- Implement credential encryption.
- Implement S3 adapter.
- Implement provider capability checks.

**Completion criteria:** The application can create and validate S3 storage connections.

## Phase 3 — File manager

- File listing.
- Folder navigation.
- Folder creation.
- Rename.
- Delete.
- Upload.
- Download.
- File preview.
- Favorites.
- Recent files.

**Completion criteria:** Users can manage files in connected S3-compatible storage.

## Phase 4 — Google Drive

- OAuth authorization.
- Callback handling.
- Token encryption.
- Token refresh.
- Google Drive adapter.
- File listing.
- Upload/download.
- Folder operations.

**Completion criteria:** Google Drive works through the same application interfaces as S3.

## Phase 5 — Unified indexing and search

- Initial indexing.
- Incremental indexing.
- Metadata cache.
- Search.
- Provider filters.
- Cache freshness.
- Reconciliation.

**Completion criteria:** Users can search across indexed connected storage.

## Phase 6 — Transfer engine

- Redis configuration.
- BullMQ queues.
- Worker processes.
- Cross-provider streaming.
- Multipart transfers.
- Transfer progress.
- Retry.
- Cancellation.
- Verification.

**Completion criteria:** Users can reliably copy and move files between supported providers.

## Phase 7 — Additional providers

- Dropbox.
- OneDrive.
- Backblaze B2.
- Wasabi.
- DigitalOcean Spaces.

**Completion criteria:** New integrations reuse existing application abstractions.

## Phase 8 — Synchronization and hardening

- Scheduled metadata synchronization.
- Provider change feeds.
- Webhooks.
- Monitoring.
- Security testing.
- Performance testing.
- Backup and recovery.
- Production deployment.

**Completion criteria:** DockMore is ready for a controlled production release.

---

# 22. Code Quality Standards

All code must follow these rules.

## TypeScript

- Enable strict mode.
- Avoid `any`.
- Use explicit interfaces and types.
- Avoid unsafe type assertions.
- Validate external data at runtime.
- Use discriminated unions for provider-specific operations.

## Architecture

- Keep business logic out of React components.
- Keep provider SDK calls inside provider adapters.
- Keep API routes thin.
- Use services for application logic.
- Use repositories or model-access modules for database operations.
- Avoid circular dependencies.
- Keep modules independently testable.

## Naming

Use:

- `camelCase` for variables and functions.
- `PascalCase` for components, classes and types.
- `UPPER_SNAKE_CASE` for constants where appropriate.
- Descriptive file names.
- Consistent route naming.

## Error handling

Use typed application errors.

Distinguish:

- Authentication errors.
- Authorization errors.
- Validation errors.
- Provider errors.
- Rate-limit errors.
- Network errors.
- Transfer errors.
- Internal errors.

Never return raw provider credentials or sensitive provider responses.

## Performance

- Use pagination.
- Use streaming for large files.
- Avoid loading entire files into memory.
- Avoid unnecessary provider API requests.
- Cache metadata appropriately.
- Use bounded concurrency.
- Avoid N+1 database queries.
- Use proper MongoDB indexes.

---

# 23. Definition of Done

A feature is not complete merely because its interface has been created.

Every feature must satisfy the following:

- [ ] Functionality implemented.
- [ ] TypeScript types defined.
- [ ] Input validation implemented.
- [ ] Authorization implemented.
- [ ] Error handling implemented.
- [ ] Loading states implemented.
- [ ] Empty states implemented.
- [ ] Success and failure feedback implemented.
- [ ] Database indexes reviewed.
- [ ] Relevant tests written.
- [ ] No credentials exposed.
- [ ] No existing functionality broken.
- [ ] Documentation updated.
- [ ] Type checking passes.
- [ ] Relevant tests pass.

A provider integration is not complete until it has been tested against the actual provider or a documented compatible test environment.

A transfer feature is not complete until interruption, retry, verification and failure scenarios have been tested.

---

# 24. Instructions for Feature Development

When asked to implement a feature, follow this process.

### Step 1 — Understand

Identify:

- Requested functionality.
- Relevant modules.
- Existing implementations.
- Database changes.
- API changes.
- UI changes.
- Security implications.

### Step 2 — Plan

Create a short implementation plan.

Identify affected files and any dependencies.

### Step 3 — Implement

Write production-oriented code.

Do not use placeholder functionality unless explicitly requested.

### Step 4 — Validate

Run:

```bash
pnpm tsc --noEmit
```

Run relevant tests:

```bash
pnpm run test
```

Run linting if configured:

```bash
pnpm run lint
```

Run relevant E2E tests when applicable.

### Step 5 — Report

Explain:

- What was implemented.
- Which files were changed.
- Any database migrations or index changes.
- Required environment variables.
- Tests performed.
- Known limitations.
- Remaining tasks.

Do not claim tests passed unless they were actually executed.

---

# 25. Final Product Requirements

DockMore's first production release must deliver the following experience.

A user should be able to:

1. Create a DockMore account.
2. Sign in securely.
3. Connect Cloudflare R2.
4. Connect Amazon S3 or another compatible S3 service.
5. Connect Google Drive.
6. Browse each connection independently.
7. Browse indexed files through All Files.
8. Upload files.
9. Download files.
10. Create folders.
11. Rename files and folders.
12. Delete files and folders with confirmation.
13. Preview supported file types.
14. Search indexed metadata.
15. Mark files as favorites.
16. View recent files.
17. Copy files between connected storage accounts.
18. Move files between connected storage accounts.
19. Monitor transfers.
20. Retry failed transfers.
21. Disconnect accounts without deleting cloud files.
22. Manage account security and preferences.

All of these operations must respect the capabilities and permissions of the underlying provider.

---

# 26. Non-Negotiable Architectural Principles

1. **BYOS first:** Users own and pay for their storage.
2. **Provider abstraction:** No provider-specific logic in UI components.
3. **Security first:** Encrypt credentials and enforce ownership.
4. **Next.js full-stack:** Use Next.js for the frontend and application backend.
5. **Better Auth:** Use Better Auth exclusively for authentication.
6. **shadcn/ui:** Use shadcn/ui as the component foundation.
7. **MongoDB:** Store application data and metadata, not user file contents.
8. **Background processing:** Use independent workers for long-running jobs.
9. **Optional synchronization:** Never require synchronization for normal usage.
10. **Provider transparency:** Always identify where a file actually lives.
11. **No destructive surprises:** Never silently delete or overwrite user data.
12. **Extensibility:** New providers must fit the existing adapter architecture.
13. **Honest capabilities:** Never claim unsupported functionality.
14. **Production quality:** Security, recovery, testing and error handling are part of implementation, not future polish.

---

# Project Mission

DockMore exists to make managing multiple cloud storage accounts simple, consistent and secure.

The user should not need to open five different cloud storage applications to organize their files.

They should be able to connect their accounts once and manage their storage through DockMore.

**One platform. Multiple cloud providers. Complete control over your files.**

**End of AGENTS.md**

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
