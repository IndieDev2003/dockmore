# DockMore OAuth Implementation & Configuration Guide

DockMore separates **user sign-in authentication** from **external storage authorization** while encrypting every token at rest. This guide documents all **4 OAuth flows**, internal token lifecycle guarantees, step-by-step provider setup, and error code troubleshooting.

---

## 1. Overview of All 4 OAuth Flows

| Flow                                       | Provider IDs                                                                 | Purpose                                                              | Primary Mechanism                                                        | Source Files                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **1. Social Login OAuth**                  | `google`, `github`, `microsoft`, `cloudflare`                                | User sign-in, signup, and `/settings` account linking                | Better Auth `socialProviders`                                            | [`lib/auth/oauth-config.ts`](../lib/auth/oauth-config.ts), [`lib/auth/auth.ts`](../lib/auth/auth.ts)                               |
| **2. Better Auth Storage OAuth (Primary)** | `storage_google_drive`, `storage_dropbox`, `storage_onedrive`, `storage_box` | Connect OAuth cloud drives for file browsing/uploads/transfers       | Better Auth `genericOAuth` plugin + bridge into `StorageConnectionModel` | [`lib/auth/storage-oauth.ts`](../lib/auth/storage-oauth.ts), [`lib/auth/storage-oauth-sync.ts`](../lib/auth/storage-oauth-sync.ts) |
| **3. Cloudflare R2 Control-Plane OAuth**   | `storage_cloudflare_r2`                                                      | Account discovery, R2 bucket creation, and live bucket usage metrics | Better Auth `genericOAuth` + Cloudflare REST v4 service                  | [`modules/cloudflare/cloudflare-r2.service.ts`](../modules/cloudflare/cloudflare-r2.service.ts)                                    |
| **4. Legacy Direct PKCE Storage OAuth**    | `google` / `dropbox` / `onedrive` / `box`                                    | Direct server callback fallback routes                               | Encrypted PKCE state cookie + adapter token exchange                     | [`lib/auth/oauth-state.ts`](../lib/auth/oauth-state.ts), `app/api/v1/connections/**`                                               |

```mermaid
flowchart LR
  User["Browser"]
  BA["Better Auth (/api/auth/*)"]
  Bridge["/api/v1/connections/oauth/better-auth/complete"]
  Sync["syncBetterAuthStorageConnection()"]
  SC["StorageConnectionModel\n(AES-256-GCM envelope)"]
  CF["Cloudflare R2 Service\n(/api/v1/cloudflare/*)"]

  User -->|"Social Login (google/github/microsoft/cloudflare)"| BA
  User -->|"Link Storage Drive (storage_*)"| BA
  BA -->|"OAuth callback + encrypted Better Auth account"| Bridge
  Bridge --> Sync --> SC
  User -->|"Link Cloudflare R2 (storage_cloudflare_r2)"| BA
  BA -->|"Reads/refreshes Better Auth account"| CF
```

---

## 2. Internal Implementation Details

### Flow 1: Better Auth Social Login (`google`, `github`, `microsoft`, `cloudflare`)

- **Config & Fallbacks ([`lib/auth/oauth-config.ts`](../lib/auth/oauth-config.ts)):**
  - `AUTH_GOOGLE_*` → falls back to `GOOGLE_*`
  - `AUTH_GITHUB_*` → falls back to `GITHUB_*`
  - `AUTH_MICROSOFT_*` (plus `AUTH_MICROSOFT_TENANT_ID`) → falls back to `MICROSOFT_*` (default tenant `"common"`)
  - **Cloudflare isolation rule:** If `AUTH_CLOUDFLARE_CLIENT_ID` is set, social auth uses **only** `AUTH_CLOUDFLARE_*` variables so a public PKCE login app never accidentally inherits `CLOUDFLARE_CLIENT_SECRET` or `CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD` from R2. If `AUTH_CLOUDFLARE_CLIENT_ID` is unset, it falls back to `CLOUDFLARE_*`.
- **Runtime Config Fingerprinting ([`lib/auth/auth.ts`](../lib/auth/auth.ts)):** `computeAuthConfigFingerprint()` hashes OAuth, email, and secret env vars so `getAuth()` rebuilds the cached Better Auth instance automatically when config changes.
- **Dynamic UI Discovery:** `GET /api/v1/auth/providers` returns only configured providers; `/login`, `/register`, and `/settings` render buttons dynamically.
- **Account Linking & Safety Hooks:**
  - `account.encryptOAuthTokens: true`, `account.updateAccountOnSignIn: true`.
  - `accountLinking.trustedProviders` includes all 4 social providers and all 5 `storage_*` IDs (`allowDifferentEmails: true`, `allowUnlinkingAll: false`, `updateUserInfoOnLink: false`).
  - A `before` hook on `/unlink-account` prevents removing a user's last non-storage sign-in method (`FAILED_TO_UNLINK_LAST_ACCOUNT`).
  - OAuth-only users can add a local password via `POST /api/v1/account/set-password`.
  - `databaseHooks.account.create/delete.after` emit `security_oauth_linked` and `security_oauth_unlinked` notifications for sign-in providers (ignoring `credential` and `storage_*`).

### Flow 2: Better Auth Storage OAuth (Primary)

- Registered in Better Auth via `genericOAuth({ config: buildBetterAuthStorageOAuthConfigs() })` in [`lib/auth/storage-oauth.ts`](../lib/auth/storage-oauth.ts).
- Every storage provider config enforces:
  - `pkce: true`
  - `disableSignUp: true`
  - Server-side `getUserInfo()` profile lookup for account display/ID.
- **Sign-In Block:** A `before` hook on `/sign-in/social` rejects any `storage_*` provider ID (`STORAGE_PROVIDER_SIGNIN_NOT_ALLOWED`), preventing storage connections from being abused as login methods.
- **Connection Bridge ([`app/api/v1/connections/oauth/better-auth/complete/route.ts`](../app/api/v1/connections/oauth/better-auth/complete/route.ts) → [`lib/auth/storage-oauth-sync.ts`](../lib/auth/storage-oauth-sync.ts)):**
  1. Verifies tenant session (`requireTenantContext`).
  2. Finds the matching Better Auth `account` record and decrypts `accessToken` / `refreshToken` using `symmetricDecrypt` (handles `$ba$`-prefixed or hex ciphertexts).
  3. Rejects with `MISSING_REFRESH_TOKEN` if the provider did not issue a refresh token.
  4. Fetches account email/ID and calls `createOrUpdateOAuthConnection()`, which stores credentials in `StorageConnectionModel` under **AES-256-GCM envelope encryption**.
  5. **Orphan Cleanup:** If creating the `StorageConnection` fails (e.g., workspace reached its plan's connected account limit), the newly linked Better Auth account record is deleted so stale tokens are not left behind.
  6. **Token Sync-Back:** When an adapter refreshes tokens, `updateBetterAuthStorageTokens()` encrypts and updates the Better Auth account record as well.
  7. **Disconnect Cleanup:** `deleteBetterAuthStorageAccount()` removes the linked Better Auth record on disconnect.

### Flow 3: Cloudflare R2 Control-Plane OAuth (`storage_cloudflare_r2`)

- **Endpoints:**
  - Authorize: `https://dash.cloudflare.com/oauth2/auth`
  - Token: `https://dash.cloudflare.com/oauth2/token`
  - Revoke: `https://dash.cloudflare.com/oauth2/revoke`
  - REST API: `https://api.cloudflare.com/client/v4` (`/user`, `/accounts?per_page=50`, `/accounts/:id/r2/buckets`, `.../usage`)
- **Token Endpoint Auth Modes:** Controlled by `CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD` (or `AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD` for login):
  - `client_secret_basic` (default when a secret is set) — HTTP Basic header with form-encoded `clientId:clientSecret`
  - `client_secret_post` — `client_id` & `client_secret` in POST body
  - `none` (default when only `clientId` is set) — public PKCE client with `client_id` only and no secret
  - Implemented cleanly in `buildCloudflareTokenEndpointRequest()` in [`modules/cloudflare/cloudflare-r2.service.ts`](../modules/cloudflare/cloudflare-r2.service.ts).
- **Scopes:** `CLOUDFLARE_OAUTH_SCOPES` (comma- or space-separated), defaulting to:
  `user-details.read,account-settings.read,workers-r2.read,workers-r2.write,offline_access`
- **Refresh & Disconnect:** Refreshes automatically when within `60s` of expiry. `DELETE /api/v1/cloudflare/status` performs best-effort revocation against `/oauth2/revoke` and deletes the Better Auth account record.

> **Important Distinction:** Cloudflare R2 Control-Plane OAuth handles account discovery, bucket creation, and live bucket usage. Browsing, uploading, downloading, and transferring **files inside** an R2 bucket still requires connecting the bucket as an S3-compatible connection with an **R2 S3 API token** (Access Key ID + Secret Access Key).

### Flow 4: Legacy Direct PKCE Flow

Used by `/api/v1/connections/google/{authorize,callback}` and `/api/v1/connections/oauth/[provider]/{authorize,callback}`:

- [`lib/auth/oauth-state.ts`](../lib/auth/oauth-state.ts) generates a random 24-byte `state` and PKCE S256 pair (`codeVerifier` / `codeChallenge`).
- Encrypts `{ state, codeVerifier, customName, workspaceId, issuedAt }` using `encryptCredentials()` with AAD `dockmore:oauth:<providerKey>:<userId>` inside cookie `dockmore_<provider>_oauth_state` (`10-minute` TTL).
- Verifies returned `state` using `crypto.timingSafeEqual` before exchanging the authorization code.

---

## 3. Token Security, Refresh & Revocation Invariants

- **Strict Server-Side Token Handling:** Every OAuth storage adapter returns `{ strategy: "server" }` from `initUpload()` and `{ mode: "stream" }` from `getDownloadAccess()`. OAuth tokens never reach browser JavaScript.
- **Single-Flight Refresh Locking:** Adapters serialize concurrent refresh attempts behind an in-flight `refreshPromise` and invoke `onTokensRefreshed` immediately upon success. This is critical for **Box**, which issues **single-use rotating refresh tokens**.
- **Provider Revocation Behavior on Disconnect:**

| Provider               | Revocation Endpoint Called?     | Notes                                                                                                                  |
| ---------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Google Drive**       | Yes                             | Revokes refresh token via Google OAuth.                                                                                |
| **Dropbox**            | Yes                             | Calls `POST https://api.dropboxapi.com/2/auth/token/revoke`.                                                           |
| **Box**                | Yes                             | Calls `POST https://api.box.com/oauth2/revoke`.                                                                        |
| **Cloudflare R2**      | Yes (best-effort)               | Calls `POST https://dash.cloudflare.com/oauth2/revoke`.                                                                |
| **Microsoft OneDrive** | No (not supported by Microsoft) | Deletes DockMore's encrypted credentials immediately. Users revoke app consent via Microsoft Account privacy settings. |

---

## 4. Provider-by-Provider Setup Guides

Replace `http://localhost:3000` with your production `https://` origin (`BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL`).

### 4.1 Callback URL Reference

| Provider                 | Social Login Callback                             | Better Auth Storage Callback (Primary)                       | Legacy Storage Callback                                             |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| **Google**               | `${BETTER_AUTH_URL}/api/auth/callback/google`     | `${BETTER_AUTH_URL}/api/auth/callback/storage_google_drive`  | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/google/callback`         |
| **GitHub**               | `${BETTER_AUTH_URL}/api/auth/callback/github`     | —                                                            | —                                                                   |
| **Microsoft / OneDrive** | `${BETTER_AUTH_URL}/api/auth/callback/microsoft`  | `${BETTER_AUTH_URL}/api/auth/callback/storage_onedrive`      | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/onedrive/callback` |
| **Dropbox**              | —                                                 | `${BETTER_AUTH_URL}/api/auth/callback/storage_dropbox`       | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/dropbox/callback`  |
| **Box**                  | —                                                 | `${BETTER_AUTH_URL}/api/auth/callback/storage_box`           | `${NEXT_PUBLIC_APP_URL}/api/v1/connections/oauth/box/callback`      |
| **Cloudflare**           | `${BETTER_AUTH_URL}/api/auth/callback/cloudflare` | `${BETTER_AUTH_URL}/api/auth/callback/storage_cloudflare_r2` | —                                                                   |

### 4.2 Google (Drive + Optional Login)

1. In **Google Cloud Console**, enable **Google Drive API**.
2. Configure OAuth consent screen with scopes:
   - `https://www.googleapis.com/auth/drive` _(required to access pre-existing files; `drive.file` only sees app-created files)_
   - `https://www.googleapis.com/auth/userinfo.email`
3. Create **Web application** OAuth client and register the callback URIs above.
4. Set env vars (DockMore sends `access_type=offline` and `prompt=consent` to guarantee a refresh token):

   ```dotenv
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/v1/connections/google/callback
   # Optional dedicated login client:
   AUTH_GOOGLE_CLIENT_ID=
   AUTH_GOOGLE_CLIENT_SECRET=
   ```

### 4.3 GitHub (Social Login)

1. In **GitHub → Settings → Developer settings → OAuth Apps**, create an app.
2. Set Authorization callback URL to `${BETTER_AUTH_URL}/api/auth/callback/github`.
3. Set `AUTH_GITHUB_CLIENT_ID` and `AUTH_GITHUB_CLIENT_SECRET`.

### 4.4 Dropbox

1. In **Dropbox App Console**, create a **Scoped access** app (**Full Dropbox** or **App folder**).
2. Under **Permissions**, enable all 5 scopes and click **Submit**:
   `account_info.read`, `files.metadata.read`, `files.metadata.write`, `files.content.read`, `files.content.write`.
3. Under **Settings → Redirect URIs**, register both storage callbacks.
4. Set `DROPBOX_CLIENT_ID`, `DROPBOX_CLIENT_SECRET`, and `DROPBOX_REDIRECT_URI`.

### 4.5 Microsoft Entra ID (OneDrive + Optional Login)

1. In **Microsoft Entra admin center → App registrations**, create a registration matching your `MICROSOFT_TENANT_ID` (`common` for personal + org accounts, `consumers` for personal only, or a specific tenant ID).
2. Add **Web** redirect URIs from the table above.
3. Add **Microsoft Graph → Delegated permissions**: `Files.ReadWrite`, `offline_access`, `User.Read`.
4. Under **Certificates & secrets**, copy the secret **Value** (not Secret ID).
5. Set:

   ```dotenv
   MICROSOFT_CLIENT_ID=
   MICROSOFT_CLIENT_SECRET=
   MICROSOFT_TENANT_ID=common
   MICROSOFT_REDIRECT_URI=http://localhost:3000/api/v1/connections/oauth/onedrive/callback
   # Optional dedicated login client:
   AUTH_MICROSOFT_CLIENT_ID=
   AUTH_MICROSOFT_CLIENT_SECRET=
   AUTH_MICROSOFT_TENANT_ID=common
   ```

### 4.6 Box

1. In **Box Developer Console**, create a **Custom App** using **User Authentication (OAuth 2.0)**.
2. Register both Box redirect URIs under **Configuration → OAuth 2.0 Redirect URIs**.
3. Enable **Read and write all files and folders stored in Box** and save.
4. Set `BOX_CLIENT_ID`, `BOX_CLIENT_SECRET`, and `BOX_REDIRECT_URI`.
   _(Avoid sharing the same active Box token set across two separate DockMore databases due to single-use refresh token rotation.)_

### 4.7 Cloudflare (Social Login + R2 Control Plane)

1. In **Cloudflare Dashboard → Manage Account → OAuth clients → Create client**:
   - **Response type:** `code`
   - **Grant types:** `authorization_code` (and `refresh_token` for R2 control plane)
   - **Token endpoint auth method:** `client_secret_basic`, `client_secret_post`, or `none` (public PKCE)
   - **Redirect URIs:** register `${BETTER_AUTH_URL}/api/auth/callback/cloudflare` (login) and/or `${BETTER_AUTH_URL}/api/auth/callback/storage_cloudflare_r2` (R2).
   - **Scopes:** `user-details.read` for login; `user-details.read`, `account-settings.read`, `workers-r2.read`, `workers-r2.write`, `offline_access` for R2.
2. **Option A — Shared client:**

   ```dotenv
   CLOUDFLARE_CLIENT_ID=your-client-id
   CLOUDFLARE_CLIENT_SECRET=your-client-secret # omit for public PKCE "none"
   CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD=client_secret_basic # client_secret_basic | client_secret_post | none
   CLOUDFLARE_OAUTH_SCOPES=user-details.read,account-settings.read,workers-r2.read,workers-r2.write,offline_access
   ```
3. **Option B — Separate clients (recommended least privilege):**

   ```dotenv
   AUTH_CLOUDFLARE_CLIENT_ID=your-login-client-id
   AUTH_CLOUDFLARE_CLIENT_SECRET=your-login-client-secret
   AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD=client_secret_basic

   CLOUDFLARE_CLIENT_ID=your-r2-client-id
   CLOUDFLARE_CLIENT_SECRET=your-r2-client-secret
   CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD=client_secret_basic
   CLOUDFLARE_OAUTH_SCOPES=user-details.read,account-settings.read,workers-r2.read,workers-r2.write,offline_access
   ```

---

## 5. OAuth Error Code Reference

User-facing messages are mapped in [`lib/auth/oauth-providers.ts`](../lib/auth/oauth-providers.ts):

| Error Code                                      | Cause                                                                                              | Fix                                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `redirect_uri_mismatch`                         | Provider redirect URI differs from `BETTER_AUTH_URL` or browser host (`localhost` vs `127.0.0.1`). | Match scheme, host, and port across browser URL, `BETTER_AUTH_URL`, and provider console. |
| `state_mismatch` / `state_not_found`            | Encrypted state cookie expired (> 10 min), cleared, or mismatched origin.                          | Restart OAuth flow from the same host/tab.                                                |
| `missing_refresh_token`                         | Provider omitted a refresh token (common with Google after prior consent).                         | Revoke DockMore in the provider's account permissions portal and reconnect.               |
| `storage_provider_signin_not_allowed`           | Attempted to call `/sign-in/social` with a `storage_*` provider ID.                                | Connect storage drives from `/connections`, not `/login`.                                 |
| `failed_to_unlink_last_account`                 | Tried to unlink the user's only non-storage sign-in method.                                        | Set a password or link another social provider first.                                     |
| `usage_limit_reached` / `plan_upgrade_required` | Workspace reached its plan's connected account quota.                                              | Upgrade plan or disconnect an existing storage connection.                                |
| `better_auth_account_not_found`                 | Better Auth linked account missing when completing storage bridge.                                 | Reconnect the provider from `/connections`.                                               |
| `cloudflare_oauth_not_connected`                | R2 control-plane API called without an active Cloudflare OAuth link.                               | Connect Cloudflare in `/connections` first.                                               |
| `invalid_origin`                                | Request origin is not in `trustedOrigins`.                                                         | Ensure `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` match your deployed origin.            |
