# DockMore Storage Provider Configuration Guide

This guide documents DockMore's storage adapter contract, verified provider capabilities, S3-compatible bucket setup (presets, CORS, IAM, SSRF), OAuth cloud drive behaviors, and the checklist for adding new providers.

---

## 1. Provider Adapter Architecture

Every storage integration implements `StorageProviderAdapter` defined in [`providers/contracts/storage-provider.ts`](../providers/contracts/storage-provider.ts) and is instantiated exclusively through [`providers/registry.ts`](../providers/registry.ts):

- `getProviderCatalog()` — returns all 10 catalog entries (6 S3 presets + 4 OAuth drives) with runtime `configured` status and `betterAuthProviderId`.
- `getDefaultCapabilities(provider)` — returns the honest capability flags for a provider type.
- `createProviderAdapter({ provider, credentials, providerConfig, onTokensRefreshed })` — builds an isolated adapter instance with decrypted server-side credentials.
- `assertCapability(capabilities, key, actionLabel)` — throws `ValidationError` (`CAPABILITY_UNSUPPORTED`) when an operation is unsupported.

### Verified Provider Capabilities Matrix

Sourced directly from `*_CAPABILITIES` in each adapter file:

| Capability Flag           |  `s3`   | `google_drive` | `dropbox` | `onedrive` |  `box`  |
| ------------------------- | :-----: | :------------: | :-------: | :--------: | :-----: |
| `supportsFolders`         | `true`  |     `true`     |  `true`   |   `true`   | `true`  |
| `supportsMultipartUpload` | `true`  |    `false`     |  `false`  |  `false`   | `false` |
| `supportsResumableUpload` | `true`  |     `true`     |  `true`   |   `true`   | `true`  |
| `supportsNativeCopy`      | `true`  |     `true`     |  `true`   |   `true`   | `true`  |
| `supportsMove`            | `true`  |     `true`     |  `true`   |   `true`   | `true`  |
| `supportsSearch`          | `false` |     `true`     |  `true`   |   `true`   | `true`  |
| `supportsWebhooks`        | `false` |     `true`     |  `false`  |  `false`   | `false` |
| `supportsSharing`         | `false` |     `true`     |  `false`  |  `false`   | `false` |
| `supportsQuota`           | `false` |     `true`     |  `true`   |   `true`   | `true`  |

> **Honest Quota Note:** Standard S3 APIs do not expose account storage quota (`supportsQuota: false`). DockMore never fabricates storage quotas for S3/R2 buckets. For **Cloudflare R2**, live bucket object/byte metrics are retrieved separately via the Cloudflare R2 Control-Plane OAuth REST API (`/api/v1/cloudflare/buckets`).

---

## 2. S3-Compatible Object Storage ([`providers/s3/s3.adapter.ts`](../providers/s3/s3.adapter.ts))

Powered by AWS SDK v3 (`@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`).

- **Presigned URL TTL:** `300s` (5 minutes) for `PutObject`, `UploadPart`, and `GetObject`.
- **Direct Upload Threshold:** `<= 50 MB` uses single `PUT` (`strategy: "presigned"`); `> 50 MB` (or explicit `multipart: true`) uses multipart uploads (`strategy: "multipart"`).
- **Multipart Chunk Size:** `8 MB` (`MULTIPART_CHUNK_SIZE`) with a `1-hour` session window.

### Supported S3 Presets

| Preset ID             | Provider                       | Endpoint Format                                 | Default Region       | Force Path Style |
| --------------------- | ------------------------------ | ----------------------------------------------- | -------------------- | :--------------: |
| `cloudflare_r2`       | Cloudflare R2                  | `https://<account-id>.r2.cloudflarestorage.com` | `auto`               |     `false`      |
| `aws_s3`              | Amazon S3                      | `https://s3.<region>.amazonaws.com`             | e.g. `us-east-1`     |     `false`      |
| `backblaze_b2`        | Backblaze B2                   | `https://s3.<region>.backblazeb2.com`           | e.g. `us-west-004`   |     `false`      |
| `wasabi`              | Wasabi                         | `https://s3.<region>.wasabisys.com`             | e.g. `us-east-1`     |     `false`      |
| `digitalocean_spaces` | DigitalOcean Spaces            | `https://<region>.digitaloceanspaces.com`       | e.g. `nyc3`          |     `false`      |
| `custom_s3`           | Custom S3 (MinIO, Ceph, Storj) | `https://s3.example.com`                        | `us-east-1` / custom |      `true`      |

> **DigitalOcean Spaces tip:** Do **not** include the Space name inside the endpoint URL—DockMore passes the bucket separately.

### Required Bucket CORS Policy

Direct browser-to-bucket uploads and previews require CORS. **`ETag` must be exposed** or multipart uploads (`> 50 MB`) cannot be assembled on completion.

**Standard S3 CORS JSON (AWS S3, Cloudflare R2, Wasabi, DigitalOcean Spaces, MinIO):**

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

**Backblaze B2 S3 CORS Rules:**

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

### Recommended Least-Privilege IAM Policy

Replace `YOUR-BUCKET-NAME` with your bucket name:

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

### Cloudflare R2 Dual-Layer Setup

1. **Control Plane (OAuth):** Configure `CLOUDFLARE_CLIENT_ID` / `CLOUDFLARE_CLIENT_SECRET` (see [OAuth Guide §4.7](./OAUTH.md#47-cloudflare-social-login--r2-control-plane)) to discover accounts, create R2 buckets, and read live bucket usage from `/connections` and `/usage`.
2. **Data Plane (S3 API Token):** Create an R2 API token with **Object Read & Write** permissions, apply the Standard S3 CORS JSON to the bucket, and connect via **Connect S3 Storage → Cloudflare R2** (`region: auto`, endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).

### SSRF Rules & Self-Hosted MinIO / Ceph

By default, [`lib/security/ssrf.ts`](../lib/security/ssrf.ts) rejects private RFC1918 IPs, loopback (`127.0.0.1`, `::1`), cloud metadata IPs (`169.254.169.254`), `.local`/`.internal` hostnames, embedded credentials, and non-HTTPS URLs in production.

- For trusted single-tenant/LAN MinIO or Ceph deployments, set `ALLOW_PRIVATE_S3_ENDPOINTS=true`.
- Keep `ALLOW_PRIVATE_S3_ENDPOINTS=false` on public multi-tenant deployments.

---

## 3. OAuth 2.0 Cloud Drive Adapters

All OAuth adapters enforce server-only upload/download (`strategy: "server"`, `mode: "stream"`), single-flight token refresh locking, and `onTokensRefreshed` persistence.

| Provider         | Adapter File                                                                   | ID Scheme & Root                                    | Upload Chunking                                                                          | Incremental Sync Mechanism                                                        | Special Notes                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Drive** | [`google-drive.adapter.ts`](../providers/google-drive/google-drive.adapter.ts) | Drive file IDs                                      | Resumable media upload via Drive API v3                                                  | Changes API (`changes.list`) + optional push webhook                              | Uses `drive` + `userinfo.email` scopes; handles Google Workspace exports; live quota.                                                    |
| **Dropbox**      | [`dropbox.adapter.ts`](../providers/dropbox/dropbox.adapter.ts)                | Normalized `path_lower`                             | Single upload `<= 8 MB`; `8 MB` upload session chunks above `8 MB`                       | `/2/files/list_folder/get_latest_cursor` + `continue` (handles `DeletedMetadata`) | 5 scoped permissions; live quota via `/users/get_space_usage`; revokes via `/2/auth/token/revoke`.                                       |
| **OneDrive**     | [`onedrive.adapter.ts`](../providers/onedrive/onedrive.adapter.ts)             | `driveItem.id` (`"root"` root)                      | Simple `PUT` `<= 4 MB`; resumable session in `5 MB` (`16 * 320 KiB`) chunks above `4 MB` | Graph delta link (`/me/drive/root/delta`)                                         | Configurable `MICROSOFT_TENANT_ID` (`common` default); bounded async polling for `copy`; no single-token revoke endpoint.                |
| **Box**          | [`box.adapter.ts`](../providers/box/box.adapter.ts)                            | Typed `file:<id>` / `folder:<id>` (`folder:0` root) | Simple upload `<= 20 MB`; SHA-1 verified chunked sessions above `20 MB`                  | User Events (`stream_type=changes`)                                               | Single-use rotating refresh tokens (persisted under lock); `space_amount <= 0` treated as unlimited quota; revokes via `/oauth2/revoke`. |

> **Upload Limit Note:** Direct browser-to-server OAuth uploads through `POST /api/v1/files/upload` are capped at `100 MB` (`MAX_SERVER_UPLOAD_BYTES` in [`modules/uploads/upload.service.ts`](../modules/uploads/upload.service.ts)). Larger cross-provider transfers should be initiated via `/transfers` (BullMQ worker).

---

## 4. How to Add a New Storage Provider

Follow all 8 layers consistently so schemas, UI, OAuth, cache cleanup, and tests stay aligned:

1. **Schema & Validation ([`lib/validation/schemas.ts`](../lib/validation/schemas.ts)):** Add the provider slug to `PROVIDER_TYPES` (or preset to `S3_PRESETS`).
2. **Mongoose Enums (`models/storage-connection.model.ts`, `models/webhook-subscription.model.ts`):** Derived from `PROVIDER_TYPES`.
3. **Environment & Labels ([`lib/env.ts`](../lib/env.ts), [`.env.example`](../.env.example), `lib/utils/format.ts`):** Add server-only credentials/redirect vars and display labels in `getProviderLabel()`.
4. **Adapter & Registry (`providers/<name>/<name>.adapter.ts`, [`providers/registry.ts`](../providers/registry.ts)):** Implement `StorageProviderAdapter`, export honest `*_CAPABILITIES`, register in `getProviderCatalog()`, `getDefaultCapabilities()`, and `createProviderAdapter()`.
5. **OAuth Lifecycle ([`lib/auth/storage-oauth-providers.ts`](../lib/auth/storage-oauth-providers.ts), [`lib/auth/storage-oauth.ts`](../lib/auth/storage-oauth.ts), [`lib/auth/oauth-state.ts`](../lib/auth/oauth-state.ts), `modules/connections/connection.service.ts`):** Add Better Auth `genericOAuth` config, legacy PKCE callback support if needed, token refresh persistence, and disconnect revocation.
6. **Cache Cleanup (`modules/files/file.service.ts`):** Verify descendant cache cleanup handles the provider's ID scheme (path-keyed vs. ID-keyed).
7. **Dashboard & Marketing UI (`components/connections/connections-view.tsx`, `components/explorer/explorer-view.tsx`, `components/search/search-view.tsx`, [`config/site.ts`](../config/site.ts), `app/(marketing)/providers/page.tsx`):** Add connection cards, explorer/search filters, and accurate `/integrations/<slug>` documentation (auto-indexed by `app/sitemap.ts`).
8. **Automated Tests (`tests/unit/`, `tests/security/security-hardening.test.ts`):** Mock upstream APIs, verify single-flight token refresh, server-only OAuth streaming, and SSRF protection.
