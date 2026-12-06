# DockMore — SaaS Product Specification and AGENTS.md

**Product:** DockMore  
**Product Type:** Bring Your Own Storage (BYOS) SaaS  
**Architecture:** Multi-tenant SaaS  
**Primary Users:** Individuals and personal cloud-storage users  
**Frontend and Backend:** Next.js  
**Authentication:** Better Auth  
**UI:** shadcn/ui  
**Database:** MongoDB Atlas  
**Storage Model:** Customer-owned external cloud storage  
**Billing:** Subscription-based  
**Primary Goal:** One platform to connect, manage, search, transfer, and organize files across multiple cloud-storage providers.

---

# 1. Instructions for AI Coding Agents

This document defines the product requirements, technical architecture, functionality, limitations, and implementation rules for DockMore.

All AI agents and developers working on this repository MUST follow this specification.

## Mandatory rules

1. Use Next.js App Router for the frontend and backend.
2. Use TypeScript throughout the application.
3. Use shadcn/ui for all interface components.
4. Use Better Auth for authentication and session management.
5. Use MongoDB Atlas with Mongoose for application data.
6. Use Tailwind CSS for styling.
7. Use Zod for validation.
8. Use TanStack Query for server-state management.
9. Use TanStack Form for complex forms.
10. Use Sonner for notifications.
11. Use BullMQ and Redis for background processing.
12. Use AWS SDK v3 for S3-compatible storage.
13. Use Google Drive API v3 for Google Drive integration.
14. Keep provider-specific logic inside provider adapters.
15. Never expose provider credentials to the browser.
16. Never store customer files in DockMore-managed storage.
17. Enforce strict tenant isolation on every customer-owned resource.
18. Enforce subscription entitlements on paid functionality.
19. Never trust client-provided user IDs, subscription status, plan IDs, or ownership information.
20. Do not implement a feature that contradicts the limitations in this document.

Before implementing a feature, inspect the existing project structure and reuse established patterns. Do not replace working architecture without a clear technical reason.

---

# 2. Product Overview

DockMore is a SaaS-based unified cloud-storage management platform.

Users connect their existing storage providers and manage them through one interface.

Supported storage providers initially include:

- Cloudflare R2
- Amazon S3
- Custom S3-compatible storage
- Google Drive

Future providers may include:

- Backblaze B2
- Wasabi
- DigitalOcean Spaces
- Dropbox
- Microsoft OneDrive
- Box

DockMore does not sell cloud-storage capacity and does not own the user's stored files.

Instead, DockMore charges for the management platform, advanced functionality, automation, and service capabilities.

## Product philosophy

**Bring your own storage. Pay for better management. Keep control of your files.**

## Core value proposition

- Connect multiple cloud-storage accounts.
- Browse multiple providers from one dashboard.
- Upload and download files.
- Search across connected storage.
- Transfer files between providers.
- Manage folders and files centrally.
- Monitor transfers and activity.
- Use optional metadata synchronization.
- Upgrade subscriptions for advanced management features.

---

# 3. SaaS Business Model

DockMore operates as a subscription-based software-as-a-service platform.

## 3.1 Revenue model

DockMore earns revenue through:

1. Monthly subscriptions.
2. Annual subscriptions.
3. Paid feature tiers.
4. Additional usage allowances where appropriate.
5. Future business and organization subscriptions.

DockMore does not charge users for storage capacity provided by their own cloud accounts.

Any third-party provider charges are paid directly by the customer to that provider.

## 3.2 Important billing principle

Do not confuse the following:

| Resource | Who provides it? | Who charges for it? |
|---|---|---|
| Actual file storage | Customer's provider | Storage provider |
| Storage bandwidth | Customer's provider | Storage provider |
| DockMore application | DockMore | DockMore |
| Cross-cloud transfer processing | DockMore infrastructure | DockMore, subject to plan limits |
| Metadata indexing | DockMore infrastructure | DockMore, subject to plan limits |
| Background automation | DockMore infrastructure | DockMore, subject to plan limits |

The user must clearly understand that DockMore subscription fees do not include external cloud-storage capacity.

---

# 4. SaaS Subscription Plans

Implement a configurable subscription and entitlement system.

Do not hardcode subscription limits inside UI components or provider adapters.

All limits must be defined in centralized plan configuration and persisted through versioned subscription records.

## 4.1 Initial plan structure

The following is a proposed initial plan structure. Pricing and quotas must remain configurable and should not be treated as final commercial commitments.

### Free

For users who want to manage a small number of storage accounts.

- Limited connected storage accounts.
- Basic file browsing.
- Basic uploads and downloads.
- Basic file operations.
- Limited cross-provider transfers.
- Basic search.
- Manual metadata refresh.
- Basic activity history.
- Community or standard support.

### Pro

For individuals who actively manage multiple cloud-storage accounts.

- Higher connected-account allowance.
- Advanced unified search.
- Higher transfer allowance.
- Advanced transfer management.
- Background metadata synchronization.
- Extended activity history.
- Advanced file filters.
- Favorites and recent files.
- Priority processing where capacity permits.
- Standard support.

### Power

For heavy personal usage.

- Higher provider connection allowance.
- Higher transfer-processing allowance.
- Advanced indexing.
- Scheduled metadata synchronization.
- Advanced automation.
- Longer activity history.
- Advanced file management.
- Higher background-job priority subject to fair-use controls.
- Priority support.

### Future Business

Do not implement full organization functionality in the initial release.

Keep the architecture extensible for:

- Multiple organization members.
- Shared provider connections.
- Role-based permissions.
- Organization billing.
- Centralized administration.
- Audit logs.
- Organization-level usage policies.

## 4.2 Plan configuration

Create a centralized plan configuration system.

Example:

```ts
export type PlanCode = "free" | "pro" | "power";

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  active: boolean;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;

  limits: {
    maxConnections: number;
    maxActiveTransfers: number;
    monthlyTransferJobs: number;
    maxFileOperations: number;
    searchEnabled: boolean;
    advancedSearchEnabled: boolean;
    scheduledSyncEnabled: boolean;
    metadataSyncEnabled: boolean;
    maxSyncFrequencyMinutes: number;
    activityRetentionDays: number;
  };

  features: {
    unifiedExplorer: boolean;
    upload: boolean;
    download: boolean;
    crossProviderTransfer: boolean;
    advancedFilters: boolean;
    favorites: boolean;
    recentFiles: boolean;
    automation: boolean;
    priorityQueue: boolean;
  };
}
```

This is an illustrative schema. Actual limits should be configurable.

Do not use this interface as a substitute for server-side entitlement validation.

## 4.3 Entitlement service

Create a centralized service:

```ts
getUserEntitlements(userId)
checkEntitlement(userId, feature)
checkUsageLimit(userId, metric, requestedAmount)
recordUsage(userId, metric, amount)
getRemainingUsage(userId, metric)
```

Every paid feature must be checked on the server.

The frontend may display locked features, but hiding a button is not security enforcement.

## 4.4 Usage limits

Implement usage tracking for:

- Active storage connections.
- Transfer jobs.
- Transfer processing.
- File operations.
- Metadata synchronization.
- Background jobs.
- Search/indexing operations.
- Automation executions.

Distinguish between:

- Customer storage consumption.
- DockMore processing consumption.
- Subscription entitlements.
- External provider API quotas.

Never report customer storage consumption as DockMore storage consumption.

Do not invent storage quotas for providers that do not expose reliable usage metrics.

## 4.5 Usage enforcement

When a user reaches a limit:

1. Reject the operation safely.
2. Explain which allowance has been reached.
3. Show current usage and applicable limit.
4. Explain when the allowance resets, if applicable.
5. Offer an upgrade where relevant.
6. Never silently delete files or connections.
7. Never interrupt an already-running transfer without a defined and communicated policy.

Define grace behavior for in-progress operations.

---

# 5. Authentication and Account Management

Use Better Auth.

Authentication must be independent of subscription billing.

A user must be able to register, authenticate, manage their account, and use the free tier without a payment method.

## Required functionality

- Email and password registration.
- Email verification.
- Login and logout.
- Password reset.
- Session management.
- Account settings.
- Profile management.
- Secure session expiration.
- Optional social login.
- Account deletion.
- Security notifications.

## Authentication rules

- Never implement custom password storage.
- Never trust user IDs supplied by the browser.
- Obtain the authenticated user from the verified server session.
- Enforce ownership on every customer resource.
- Never allow a user to access another user's connections, files, transfers, billing records, or activity logs.

## Account lifecycle

Support:

- Active accounts.
- Temporarily suspended accounts.
- Deletion-requested accounts.
- Deleted accounts.

Suspended users must not be able to initiate restricted operations.

Account deletion must not delete files from external storage providers.

---

# 6. Multi-Tenant Architecture

DockMore must be designed as a multi-tenant SaaS from the beginning.

## 6.1 Initial tenant model

The initial product uses one personal workspace per registered user.

Each user receives a default workspace.

The workspace provides a future migration path toward organizations and team accounts.

A user may have multiple workspaces in a future version, but this is not required for the MVP.

## 6.2 Tenant ownership

Every customer-owned record must include:

```ts
ownerId: ObjectId;
workspaceId: ObjectId;
```

Examples:

- Storage connections.
- File metadata.
- Transfer jobs.
- Sync records.
- Usage records.
- Favorites.
- Recent files.
- Activity logs.
- Webhook subscriptions.

Use the authenticated session to derive ownership.

Never accept an arbitrary `ownerId` from the frontend as proof of authorization.

## 6.3 Tenant isolation

Every database query must be scoped to the authenticated user's workspace.

Example:

```ts
const connection = await StorageConnection.findOne({
  _id: connectionId,
  workspaceId: activeWorkspaceId,
});
```

Do not retrieve a record globally and rely only on frontend filtering.

Apply the same ownership rules to background jobs.

A job must contain its workspace and owner identifiers, and workers must revalidate ownership and resource status before executing it.

## 6.4 Future organization support

Design workspace relationships so they can later support:

- Personal workspaces.
- Team workspaces.
- Organization workspaces.
- Workspace roles.
- Invitations.
- Shared connections.
- Organization subscriptions.

Do not implement these features unless specifically approved.

---

# 7. Mandatory Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router |
| Backend | Next.js Route Handlers and server services |
| Language | TypeScript |
| UI components | shadcn/ui |
| Styling | Tailwind CSS |
| Authentication | Better Auth |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Validation | Zod |
| Server state | TanStack Query |
| Forms | TanStack Form |
| Notifications | Sonner |
| Background jobs | BullMQ |
| Queue storage | Redis |
| S3 integration | AWS SDK v3 |
| Google Drive | Google Drive API v3 |
| Billing | Provider-independent billing adapter |
| Testing | Vitest and Playwright |
| Deployment | Docker |

Use an independent worker process for background jobs.

Do not run long-running transfers inside normal Next.js HTTP requests.

---

# 8. Application Architecture

Use a modular monolith for the application and a separate background worker.

```text
DockMore
│
├── Next.js Application
│   ├── Marketing website
│   ├── Authentication
│   ├── User dashboard
│   ├── Storage explorer
│   ├── Connections
│   ├── Transfers
│   ├── Search
│   ├── Billing
│   ├── Account settings
│   └── Admin dashboard
│
├── Application Services
│   ├── Authentication
│   ├── Workspace management
│   ├── Subscription management
│   ├── Entitlements
│   ├── Usage metering
│   ├── Storage connections
│   ├── File management
│   ├── Search
│   ├── Transfers
│   └── Synchronization
│
├── Provider Adapters
│   ├── S3
│   ├── Cloudflare R2
│   └── Google Drive
│
├── Background Worker
│   ├── Transfer jobs
│   ├── Metadata synchronization
│   ├── Indexing
│   ├── Cleanup
│   └── Billing reconciliation
│
├── MongoDB Atlas
│
├── Redis / BullMQ
│
└── External Services
    ├── Cloud storage providers
    ├── Payment gateway
    ├── Email service
    └── Monitoring
```

## Architecture rules

- Keep business logic outside route handlers.
- Keep provider logic outside business services.
- Keep billing logic outside UI components.
- Use centralized entitlement checks.
- Use a shared authorization layer.
- Use typed service contracts.
- Use structured logs.
- Use idempotency for retried operations.

---

# 9. Suggested Project Structure

```text
src/
├── app/
│   ├── (marketing)/
│   │   ├── page.tsx
│   │   ├── pricing/
│   │   ├── features/
│   │   └── legal/
│   │
│   ├── (auth)/
│   │   ├── login/
│   │   ├── register/
│   │   ├── forgot-password/
│   │   └── verify-email/
│   │
│   ├── dashboard/
│   │   ├── page.tsx
│   │   ├── explorer/
│   │   ├── connections/
│   │   ├── transfers/
│   │   ├── search/
│   │   ├── favorites/
│   │   ├── recent/
│   │   ├── billing/
│   │   ├── usage/
│   │   └── settings/
│   │
│   ├── admin/
│   │
│   └── api/
│       └── v1/
│
├── components/
│   ├── ui/
│   ├── layout/
│   ├── dashboard/
│   ├── explorer/
│   ├── connections/
│   ├── transfers/
│   ├── billing/
│   └── usage/
│
├── modules/
│   ├── auth/
│   ├── users/
│   ├── workspaces/
│   ├── subscriptions/
│   ├── billing/
│   ├── entitlements/
│   ├── usage/
│   ├── storage/
│   ├── files/
│   ├── transfers/
│   ├── search/
│   └── sync/
│
├── lib/
│   ├── auth/
│   ├── database/
│   ├── encryption/
│   ├── redis/
│   ├── queue/
│   ├── billing/
│   ├── authorization/
│   └── validation/
│
├── models/
│
├── providers/
│   ├── contracts/
│   ├── registry.ts
│   ├── s3/
│   ├── cloudflare-r2/
│   └── google-drive/
│
├── services/
│
├── hooks/
│
├── types/
│
└── config/
    ├── plans.ts
    ├── features.ts
    └── limits.ts

worker/
├── index.ts
├── processors/
├── queues/
└── services/
```

Adapt the structure to the existing repository rather than blindly recreating it.

---

# 10. SaaS Database Models

Use MongoDB and Mongoose.

All customer-owned records must have appropriate ownership fields and indexes.

## 10.1 User

Better Auth owns authentication-related records.

Additional user profile data may include:

- Display name.
- Avatar.
- Preferences.
- Locale.
- Time zone.
- Account status.
- Onboarding completion.

Do not duplicate Better Auth's authentication data unnecessarily.

## 10.2 Workspace

```ts
{
  _id: ObjectId,
  name: string,
  slug: string,
  type: "personal" | "team" | "organization",
  ownerId: ObjectId,
  status: "active" | "suspended" | "deleted",
  createdAt: Date,
  updatedAt: Date
}
```

Initially create one personal workspace for each user.

## 10.3 Subscription

```ts
{
  _id: ObjectId,
  ownerId: ObjectId,
  workspaceId: ObjectId,

  planCode: "free" | "pro" | "power",

  status:
    | "trialing"
    | "active"
    | "past_due"
    | "cancelled"
    | "expired"
    | "suspended",

  billingProvider: string | null,
  providerCustomerId: string | null,
  providerSubscriptionId: string | null,

  billingInterval: "monthly" | "yearly" | null,
  currency: string,

  currentPeriodStart: Date | null,
  currentPeriodEnd: Date | null,

  cancelAtPeriodEnd: boolean,

  planVersion: number,

  createdAt: Date,
  updatedAt: Date
}
```

Subscription state must be reconciled with verified payment-provider events.

## 10.4 Payment

```ts
{
  _id: ObjectId,
  ownerId: ObjectId,
  workspaceId: ObjectId,

  provider: string,
  providerPaymentId: string,
  providerOrderId: string | null,

  amount: number,
  currency: string,

  status:
    | "pending"
    | "paid"
    | "failed"
    | "refunded"
    | "partially_refunded",

  description: string,
  paidAt: Date | null,

  createdAt: Date,
  updatedAt: Date
}
```

## 10.5 Invoice

Store invoice metadata and references to generated invoices.

Never fabricate payment receipts or tax invoices.

Use the billing provider or a properly configured invoicing service for legally required documents.

## 10.6 UsageRecord

```ts
{
  _id: ObjectId,
  ownerId: ObjectId,
  workspaceId: ObjectId,

  metric:
    | "connections"
    | "transfer_jobs"
    | "transfer_bytes_processed"
    | "file_operations"
    | "sync_executions"
    | "indexing_operations",

  quantity: number,

  periodStart: Date,
  periodEnd: Date,

  source: string,
  referenceId: string | null,

  createdAt: Date
}
```

Usage events must be idempotent.

Do not count the same retried job multiple times.

## 10.7 StorageConnection

```ts
{
  _id: ObjectId,
  ownerId: ObjectId,
  workspaceId: ObjectId,

  provider:
    | "s3"
    | "cloudflare-r2"
    | "google-drive",

  name: string,

  encryptedCredentials: string,
  credentialKeyVersion: number,

  configuration: object,

  status:
    | "active"
    | "disconnected"
    | "error"
    | "reauthorization_required",

  lastValidatedAt: Date | null,

  createdAt: Date,
  updatedAt: Date
}
```

Do not return encrypted credentials through ordinary API responses.

## 10.8 FileMetadata

```ts
{
  _id: ObjectId,
  ownerId: ObjectId,
  workspaceId: ObjectId,

  connectionId: ObjectId,
  providerFileId: string,

  name: string,
  mimeType: string | null,
  size: number | null,

  parentId: string | null,
  path: string | null,

  checksum: string | null,
  modifiedAt: Date | null,

  indexedAt: Date | null,

  createdAt: Date,
  updatedAt: Date
}
```

Use a unique index on:

```text
workspaceId + connectionId + providerFileId
```

Cached metadata is not the source of truth for external files.

## 10.9 TransferJob

Include:

- Owner and workspace IDs.
- Source connection and file.
- Destination connection.
- Destination folder.
- Transfer type.
- Status.
- Progress.
- Bytes transferred.
- Retry count.
- Idempotency key.
- Verification status.
- Error details.
- Start and completion timestamps.

## 10.10 Additional collections

Create:

- `ActivityLog`
- `Favorite`
- `RecentFile`
- `SyncState`
- `UploadSession`
- `WebhookSubscription`
- `BillingWebhookEvent`
- `UsageAggregation`
- `PlanDefinition`
- `WorkspaceMember` (future)
- `Invitation` (future)

Create indexes for common tenant-scoped queries.

---

# 11. Billing Architecture

Billing must be provider-independent.

Do not couple subscription business logic directly to a specific payment gateway.

Create a billing adapter contract.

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

Implement the billing provider through a registry.

## Initial payment gateway

Choose a gateway based on the initial customer market.

- Razorpay may be used for India-focused subscriptions.
- Stripe may be used where supported for international subscriptions.
- The system should permit additional providers later.

Do not activate a subscription merely because the frontend redirects to a success page.

Only verified server-side payment confirmation or webhook processing can change subscription status.

## Billing lifecycle

Implement:

1. Plan selection.
2. Checkout creation.
3. Payment processing.
4. Webhook verification.
5. Subscription activation.
6. Subscription renewal.
7. Payment failure.
8. Past-due handling.
9. Cancellation.
10. Expiration.
11. Refund processing.
12. Invoice history.
13. Billing portal access.

## Webhook security

- Verify signatures.
- Validate event types.
- Persist event IDs.
- Reject duplicate events.
- Process events idempotently.
- Do not trust client-supplied payment status.
- Reconcile inconsistent subscription state with the billing provider.

## Cancellation behavior

When a subscription is cancelled:

- Preserve account data.
- Preserve connected storage metadata.
- Do not delete customer files.
- Respect the paid-through period where applicable.
- Apply the free-tier restrictions at the appropriate time.
- Explain what features will become unavailable.
- Never silently delete storage connections because of a downgrade.

## Failed payment behavior

Define a configurable grace period.

During a grace period:

- Keep account data intact.
- Notify the user.
- Restrict new paid operations according to policy.
- Preserve already-running operations according to documented rules.

---

# 12. Provider Adapter Architecture

All providers must implement a common contract.

```ts
interface StorageProvider {
  connect(): Promise<void>;

  validateConnection(): Promise<boolean>;

  listFiles(input: ListFilesInput): Promise<ProviderFile[]>;

  getFile(input: GetFileInput): Promise<ProviderFile>;

  createFolder(input: CreateFolderInput): Promise<ProviderFolder>;

  uploadFile(input: UploadFileInput): Promise<UploadResult>;

  downloadFile(input: DownloadFileInput): Promise<DownloadResult>;

  deleteFile(input: DeleteFileInput): Promise<void>;

  renameFile(input: RenameFileInput): Promise<void>;

  moveFile(input: MoveFileInput): Promise<void>;

  getCapabilities(): ProviderCapabilities;
}
```

Use a provider registry.

Never place provider-specific API calls directly in React components or generic application services.

## S3-compatible provider

Support:

- Custom endpoint.
- Region.
- Bucket.
- Access key.
- Secret key.
- Path-style access.
- List objects.
- Upload.
- Download.
- Delete.
- Copy.
- Rename.
- Multipart upload.
- Presigned URLs.

## Cloudflare R2

Use the S3-compatible adapter where supported.

Keep provider-specific configuration separate.

## Google Drive

Use:

- Google OAuth 2.0.
- Google Drive API v3.
- Secure refresh-token storage.
- File listing.
- Folder management.
- Upload.
- Download.
- Rename.
- Delete.
- Search.
- Changes API.

Use least-privilege OAuth scopes.

Do not assume `drive.file` provides unrestricted access to every existing Drive file.

---

# 13. Unified File Manager

Implement a centralized explorer.

Features:

- All Files.
- Provider-specific browsing.
- Folder navigation.
- File previews.
- Upload.
- Download.
- Rename.
- Delete.
- Move.
- Copy.
- Search.
- Favorites.
- Recent files.
- File details.
- Breadcrumb navigation.
- File-type filters.
- Sorting.
- Pagination.

A unified explorer is a unified management interface, not a physical merged filesystem.

Always preserve the original provider folder hierarchy.

Identify files using:

```text
workspaceId + connectionId + providerFileId
```

Never identify a file using its filename alone.

---

# 14. Upload and Download

## Upload

- Direct-to-provider uploads where supported.
- Short-lived presigned upload URLs.
- Server-side validation.
- Multipart uploads for large files.
- Resumable uploads where supported.
- Upload cancellation.
- Progress tracking.
- Upload verification.
- Cleanup of incomplete multipart sessions.

For Google Drive, use its resumable upload mechanism where appropriate.

Never expose long-lived provider credentials.

## Download

- Secure server-side authorization.
- Short-lived download URLs where supported.
- Streaming for providers that require it.
- Support file previews for common formats.
- Do not generate permanently public URLs for private files.

---

# 15. Cross-Provider Transfers

Create a background transfer engine.

Supported operations:

- S3 to S3.
- S3 to R2.
- R2 to S3.
- Google Drive to S3.
- S3 to Google Drive.
- Google Drive to Google Drive where permitted.

Use provider-native copy when possible.

Otherwise, stream data through the transfer worker.

Implement:

- Transfer queue.
- Progress tracking.
- Retry handling.
- Cancellation.
- Idempotency.
- Verification.
- Error recovery.
- Concurrency limits.
- Usage metering.

A move operation must:

1. Copy the source.
2. Verify the destination.
3. Delete the source only after successful verification.

If source deletion fails, report a partial move.

Never delete the source before destination verification.

Apply subscription limits to new transfer jobs and processing usage.

---

# 16. Optional Metadata Synchronization

Synchronization is optional.

The initial version should synchronize metadata, not perform automatic two-way content synchronization.

Implement:

- Manual refresh.
- Scheduled refresh for eligible plans.
- Provider change tracking where supported.
- Metadata indexing.
- Cursor persistence.
- Error recovery.

Do not automatically propagate deletions across providers.

Do not claim that all providers support real-time synchronization.

Provider-specific sync capabilities must be declared explicitly.

---

# 17. SaaS User Interface

Use shadcn/ui for all components.

The design should be modern, clean, responsive, accessible, and suitable for a commercial SaaS product.

## Public marketing pages

- Homepage.
- Features.
- Supported providers.
- Pricing.
- FAQ.
- Documentation.
- Privacy policy.
- Terms of service.
- Contact.

## Authentication pages

- Register.
- Login.
- Email verification.
- Password recovery.

## Onboarding

After registration:

1. Create a personal workspace.
2. Assign the free subscription.
3. Explain the BYOS model.
4. Offer the first storage connection.
5. Guide the user through provider authorization.
6. Show the dashboard.

Users must not be forced to add payment details during free-tier registration.

## Customer dashboard

Include:

- Connected storage accounts.
- Recent files.
- Recent transfers.
- Storage-provider status.
- Usage summary.
- Subscription summary.
- Quick actions.
- Recent activity.

## Storage explorer

- Provider selector.
- File table/grid.
- Breadcrumbs.
- Search.
- Filters.
- Upload controls.
- File actions.

## Connections

- Connected providers.
- Connection status.
- Add connection.
- Validate connection.
- Reauthorize.
- Disconnect.
- Provider capabilities.

## Transfers

- Active transfers.
- Completed transfers.
- Failed transfers.
- Transfer details.
- Retry.
- Cancel.
- Progress.

## Billing

- Current plan.
- Upgrade.
- Downgrade.
- Monthly/yearly selection.
- Payment history.
- Invoice history.
- Cancellation.
- Billing portal.

## Usage

Display:

- Connected accounts.
- Transfer usage.
- File-operation usage.
- Sync usage.
- Search/indexing allowances.
- Current plan limits.
- Reset dates where applicable.

Clearly distinguish DockMore processing usage from external storage-provider usage.

## Settings

- Profile.
- Security.
- Sessions.
- Preferences.
- Connected accounts.
- Notifications.
- Account deletion.

---

# 18. SaaS Administration Dashboard

Build a separate, role-protected administration interface.

Only authorized DockMore administrators can access it.

Features:

- User management.
- Workspace management.
- Subscription overview.
- Plan management.
- Payment overview.
- Failed-payment monitoring.
- Usage analytics.
- Provider connection statistics.
- Background-job monitoring.
- System health.
- Audit logs.
- Abuse monitoring.
- Account suspension.

Administrators must not be able to casually browse private customer files or retrieve provider credentials.

Use narrowly scoped operational access and log privileged actions.

Never rely on a frontend-only admin check.

---

# 19. API Architecture

Use `/api/v1`.

## Authentication

Better Auth handles authentication endpoints.

## Workspaces

```text
GET    /api/v1/workspaces
GET    /api/v1/workspaces/:id
PATCH  /api/v1/workspaces/:id
```

## Storage connections

```text
GET    /api/v1/connections
POST   /api/v1/connections
GET    /api/v1/connections/:id
POST   /api/v1/connections/:id/validate
DELETE /api/v1/connections/:id
```

## Files

```text
GET    /api/v1/files
GET    /api/v1/files/:id
POST   /api/v1/files/upload
GET    /api/v1/files/:id/download
PATCH  /api/v1/files/:id
DELETE /api/v1/files/:id
```

## Transfers

```text
GET    /api/v1/transfers
POST   /api/v1/transfers
GET    /api/v1/transfers/:id
POST   /api/v1/transfers/:id/cancel
POST   /api/v1/transfers/:id/retry
```

## Billing

```text
GET    /api/v1/billing/subscription
GET    /api/v1/billing/plans
POST   /api/v1/billing/checkout
POST   /api/v1/billing/portal
POST   /api/v1/billing/cancel
GET    /api/v1/billing/payments
GET    /api/v1/billing/invoices
```

## Usage

```text
GET    /api/v1/usage
GET    /api/v1/usage/history
```

## Search

```text
GET    /api/v1/search
```

## Synchronization

```text
POST   /api/v1/sync
GET    /api/v1/sync/status
```

## Webhooks

```text
POST   /api/v1/webhooks/billing/:provider
POST   /api/v1/webhooks/storage/:provider
```

Every endpoint must:

1. Authenticate the request.
2. Resolve the active workspace.
3. Verify ownership.
4. Validate request data.
5. Check permissions.
6. Check applicable subscription entitlements.
7. Apply rate limits.
8. Execute business logic.
9. Return normalized responses.
10. Avoid exposing internal secrets or sensitive errors.

---

# 20. Security Requirements

Security is a critical product requirement.

## Provider credentials

- Encrypt credentials using AES-256-GCM or an equivalent authenticated encryption mechanism.
- Use envelope encryption.
- Support key rotation.
- Use KMS or a secure key-management service in production.
- Associate encrypted credentials with their owner and connection.
- Never expose credentials in API responses.
- Never log credentials.
- Never place credentials in browser storage.

## OAuth

- Validate OAuth state.
- Use PKCE where supported.
- Validate redirect URIs.
- Securely persist refresh tokens.
- Handle token expiration.
- Revoke tokens when appropriate.

## S3 endpoint protection

Custom S3 endpoints introduce SSRF risks.

Implement:

- HTTPS requirements by default.
- DNS validation.
- Blocking of loopback addresses.
- Blocking of private and link-local addresses.
- Blocking of cloud metadata endpoints.
- DNS rebinding protections.
- Redirect restrictions.
- Outbound network controls.

Private endpoints should only be permitted through explicitly configured, controlled self-hosted environments.

## SaaS isolation

- Tenant-scoped database queries.
- Strict authorization.
- Secure background-job ownership.
- No cross-tenant file access.
- No cross-tenant billing access.
- No cross-tenant usage access.
- Rate limiting.
- Audit logging.

## Additional requirements

- HTTPS.
- Secure cookies.
- CSRF protections where applicable.
- XSS prevention.
- Content-type validation.
- File-size limits.
- Malware-scanning integration where commercially appropriate.
- Secret redaction.
- Dependency auditing.
- Security headers.
- Backup and recovery procedures.

---

# 21. Privacy and Data Ownership

DockMore must be transparent about data ownership.

## Customer owns

- Actual files.
- External storage accounts.
- External provider billing.
- Provider access policies.

## DockMore manages

- User accounts.
- Workspace metadata.
- Storage connection metadata.
- Encrypted credentials.
- Cached file metadata.
- Transfer records.
- Usage records.
- Subscription and payment metadata.
- Activity history.

## Data deletion

When a user disconnects a storage provider:

- Stop new operations.
- Handle or cancel active jobs safely.
- Revoke OAuth authorization where appropriate.
- Remove encrypted credentials.
- Invalidate cached metadata as required.
- Preserve appropriate audit records.

Never delete files from the external provider merely because the user disconnects.

When a DockMore account is deleted:

- Stop active operations.
- Apply the documented retention policy.
- Remove credentials securely.
- Delete or anonymize application data according to policy and legal requirements.
- Do not delete external customer files.

---

# 22. Background Processing

Use BullMQ and Redis.

Required queues:

- Transfer queue.
- Upload queue.
- Download queue.
- Metadata synchronization queue.
- Indexing queue.
- Cleanup queue.
- Billing reconciliation queue.
- Notification queue.

Every job must include:

- Job ID.
- Workspace ID.
- Owner ID.
- Resource IDs.
- Idempotency key.
- Creation timestamp.

Implement:

- Bounded concurrency.
- Retry policies.
- Exponential backoff.
- Job timeouts.
- Cancellation.
- Dead-letter handling.
- Graceful shutdown.
- Recovery after worker restarts.

Apply subscription and fair-use policies without allowing a user to monopolize shared infrastructure.

---

# 23. Search and Indexing

Implement metadata indexing across connected providers.

Features:

- Search by filename.
- Search by file type.
- Search by provider.
- Search by modified date.
- Search by size.
- Search by folder.
- Advanced filters for eligible plans.

Do not index customer file contents by default.

Content-based indexing requires explicit product approval, privacy analysis, and an appropriate security design.

---

# 24. Notifications

Implement notifications for:

- Welcome and onboarding.
- Successful connection.
- Failed connection.
- Reauthorization required.
- Transfer completion.
- Transfer failure.
- Usage limit reached.
- Subscription activation.
- Payment failure.
- Subscription renewal.
- Cancellation confirmation.
- Security-related events.

Support in-app and email notifications.

Avoid sending unnecessary marketing email without appropriate consent.

---

# 25. Marketing and Conversion

DockMore is a commercial SaaS product.

The public website should clearly explain:

- What DockMore does.
- Why BYOS is useful.
- Supported storage providers.
- What DockMore stores.
- What DockMore does not store.
- Subscription benefits.
- Pricing.
- Security and privacy.
- How to get started.

Include:

- Clear calls to action.
- Free-tier registration.
- Pricing comparison.
- Provider compatibility information.
- Documentation.
- FAQ.
- Legal pages.

Never make misleading claims about unlimited storage, unlimited bandwidth, or universal provider compatibility.

---

# 26. Deployment and Infrastructure

Use Docker Compose for initial deployment.

Services:

```text
docker-compose
│
├── Next.js application
├── Background worker
├── Redis
└── Reverse proxy
```

External managed services:

- MongoDB Atlas.
- Payment gateway.
- Email provider.
- KMS/key-management service.
- Monitoring and error tracking.

Production requirements:

- TLS.
- Environment-specific configuration.
- Secret management.
- Health checks.
- Graceful shutdown.
- Database backups.
- Restore testing.
- Redis authentication and isolation.
- Resource limits.
- Queue monitoring.
- Structured logging.
- Error monitoring.
- Rate limiting.
- Deployment rollback procedure.

Do not put secret environment variables in `NEXT_PUBLIC_*`.

---

# 27. Testing Requirements

Use Vitest and Playwright.

## Unit tests

Test:

- Authentication helpers.
- Workspace authorization.
- Encryption and decryption.
- Provider adapters.
- Entitlement checks.
- Usage metering.
- Billing state transitions.
- Transfer calculations.
- File normalization.

## Integration tests

Test:

- MongoDB operations.
- Redis queues.
- Billing webhook verification.
- Provider connections.
- Uploads.
- Downloads.
- Transfers.
- Subscription changes.
- Usage recording.

## End-to-end tests

Test:

1. Registration.
2. Email verification.
3. Login.
4. Personal workspace creation.
5. Free subscription creation.
6. Provider connection.
7. File browsing.
8. Upload.
9. Download.
10. Cross-provider transfer.
11. Upgrade.
12. Payment verification.
13. Paid feature access.
14. Downgrade.
15. Cancellation.
16. Account deletion.

## Security tests

Test:

- Cross-tenant access attempts.
- Unauthorized billing access.
- Credential leakage.
- OAuth state validation.
- SSRF protection.
- Webhook replay.
- Duplicate job execution.
- Usage-limit bypass.
- Subscription spoofing.
- Background-job authorization.

---

# 28. Explicit Product Limitations

The following limitations must be communicated accurately.

## Storage limitations

- DockMore does not provide its own file-storage capacity.
- Storage availability depends on the customer's provider.
- External provider charges remain the customer's responsibility.
- Provider API limits apply.
- Some operations may not be supported by all providers.
- File metadata may become stale.

## Synchronization limitations

- Initial synchronization is metadata-focused.
- Real-time synchronization is not universally supported.
- Automatic two-way content synchronization is out of scope.
- Automatic deletion propagation is not supported initially.

## Transfer limitations

- Transfer speed depends on provider APIs and network performance.
- Some transfers require data to pass through DockMore infrastructure.
- Large transfers may take considerable time.
- Some providers impose rate limits.
- Cross-provider transfers may incur provider egress costs.
- Verification capabilities differ by provider.

## SaaS limitations

- Features depend on subscription entitlements.
- Shared infrastructure is subject to fair-use policies.
- Downgrades may restrict functionality.
- Payment availability depends on the supported billing provider and region.
- Billing and subscription state may be temporarily delayed while verified webhook events are processed.

## Provider limitations

- Not every provider supports identical folder semantics.
- Not every provider supports native copy or move.
- Some providers have limited metadata.
- Some providers require OAuth reauthorization.
- Some providers expose limited storage usage information.

---

# 29. Features Explicitly Out of Scope for Initial Release

Do not implement these without explicit approval:

- DockMore-owned cloud storage.
- Unlimited storage promises.
- Desktop synchronization client.
- Virtual filesystem or network drive.
- Automatic two-way content synchronization.
- Automatic cross-provider deletion propagation.
- Distributed storage.
- Peer-to-peer storage.
- Team collaboration.
- Organization membership and invitations.
- Enterprise SSO.
- Enterprise compliance certifications.
- AI file analysis.
- Automatic content classification.
- Customer file-content indexing by default.
- Public file-sharing marketplace.
- White-label SaaS.
- Reseller functionality.

Architecture may be designed for future extensibility, but these are not MVP deliverables.

---

# 30. Implementation Roadmap

## Phase 1 — SaaS foundation

- Next.js setup.
- Better Auth.
- MongoDB.
- Personal workspace creation.
- Tenant isolation.
- shadcn/ui design system.
- Marketing website.
- User dashboard.

## Phase 2 — Subscription foundation

- Plan configuration.
- Subscription models.
- Entitlement service.
- Usage metering.
- Free plan.
- Pricing page.
- Billing adapter.
- Payment gateway integration.
- Webhook verification.

## Phase 3 — Storage providers

- Provider contract.
- Provider registry.
- S3 adapter.
- Cloudflare R2.
- Custom S3 endpoints.
- Google Drive OAuth.
- Secure credential storage.

## Phase 4 — File management

- Unified explorer.
- File listing.
- Folder navigation.
- Upload.
- Download.
- Rename.
- Delete.
- Search.
- Favorites.
- Recent files.

## Phase 5 — Transfer engine

- BullMQ.
- Redis.
- Background worker.
- Cross-provider transfers.
- Progress tracking.
- Retry.
- Cancellation.
- Verification.
- Transfer usage metering.

## Phase 6 — Advanced SaaS features

- Scheduled metadata synchronization.
- Advanced search.
- Usage analytics.
- Notifications.
- Subscription upgrade and downgrade.
- Billing history.
- Account management.

## Phase 7 — Administration and production

- Admin dashboard.
- Monitoring.
- Abuse controls.
- Security testing.
- Backup and recovery.
- Performance testing.
- Deployment automation.

## Phase 8 — Future expansion

- Additional storage providers.
- Team workspaces.
- Organization subscriptions.
- Shared storage connections.
- Role-based access.
- Advanced automation.

---

# 31. Development Standards

Every implementation must:

- Use TypeScript.
- Use strict types.
- Validate inputs with Zod.
- Follow established project conventions.
- Keep business logic in services.
- Keep database access in repositories or model-backed data services.
- Use centralized authorization.
- Use centralized entitlement validation.
- Use centralized error handling.
- Use structured logging.
- Avoid duplicate business logic.
- Avoid exposing secrets.
- Avoid unnecessary dependencies.
- Include tests for important business rules.
- Support loading, empty, success, and error states.
- Use shadcn/ui for interface components.

Never:

- Trust client-side subscription status.
- Trust client-provided ownership IDs.
- expose provider credentials.
- bypass entitlement checks.
- access customer records without workspace authorization.
- run long transfers inside HTTP requests.
- silently delete external files.
- assume every provider supports every operation.
- advertise unsupported functionality.

---

# 32. Definition of Done

A feature is complete only when:

1. It meets the product requirements.
2. It follows the architecture.
3. It enforces tenant isolation.
4. It validates all inputs.
5. It checks subscription entitlements where applicable.
6. It handles provider errors.
7. It has appropriate loading and error states.
8. It does not leak credentials.
9. It has appropriate tests.
10. It is documented.
11. It does not violate product limitations.

A feature is not production-ready merely because its UI works.

---

# 33. Non-Negotiable Product Principles

1. Users own their external storage accounts and files.
2. DockMore provides the management platform, not the storage capacity.
3. Every customer-owned resource is tenant-scoped.
4. Every paid capability is enforced server-side.
5. Billing events must be verified.
6. Provider credentials must remain encrypted and server-side.
7. Provider operations must use adapters.
8. Transfers must be recoverable and safe.
9. Metadata caches must not be treated as the source of truth.
10. Subscription downgrades must not cause silent data loss.
11. Disconnecting a provider must never automatically delete external files.
12. Pricing and quotas must be configurable.
13. The application must be transparent about third-party costs and limitations.
14. The initial SaaS product is optimized for personal users, with future team support as an extension.

---

# 34. Final Product Vision

DockMore is a subscription-based BYOS cloud-storage management SaaS.

It gives users a centralized interface for managing files across their existing cloud-storage providers without forcing them to migrate their files into DockMore-owned storage.

Users bring their own storage.

DockMore provides the tools, management, search, transfers, automation, and unified experience.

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
