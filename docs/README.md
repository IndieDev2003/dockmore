# DockMore Documentation

Welcome to the complete technical and operational documentation suite for **DockMore** — a multi-tenant **Bring Your Own Storage (BYOS)** cloud-storage management SaaS.

> **Product philosophy:** Bring your own storage. Pay for better management. Keep control of your files. DockMore never hosts or sells external storage capacity; customer files remain inside their own cloud storage accounts.

---

## Documentation Map

| Guide                                                        | Purpose                                                                                                                                                                                                                                                     | Audience                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| [Architecture & App Structure](./ARCHITECTURE.md)            | System topology, repository directory map, Next.js App Router pages, full REST API catalog, 35 Mongoose models, and test layout.                                                                                                                            | Engineers, Architects, Contributors               |
| [Inner Workings & Runtime Internals](./INNER_WORKINGS.md)    | Request lifecycle, tenant bootstrap, admin RBAC, explorer indexing, 3-strategy uploads, downloads/previews, verified cross-provider transfers, entitlements/billing (Stripe & PayU), BullMQ workers, encryption, SSRF, rate limiting, AI Studio, and email. | Backend & Full-Stack Engineers, Security Auditors |
| [OAuth Implementation & Setup](./OAUTH.md)                   | All 4 OAuth flows (Better Auth social login, Better Auth storage OAuth, Cloudflare R2 control plane, legacy PKCE direct flow), token security, refresh locking, disconnect revocation, provider setup guides, and error codes.                              | Engineers, Self-Hosters, Operators                |
| [Storage Provider Configuration](./STORAGE_CONFIGURATION.md) | `StorageProviderAdapter` contract, verified capabilities matrix, S3-compatible presets (R2, AWS S3, Backblaze B2, Wasabi, DO Spaces, Custom S3), CORS & IAM policies, SSRF rules, OAuth cloud drives, and checklist for adding a new provider.              | Engineers, DevOps, Users                          |
| [Deployment & Self-Hosting](../DEPLOYMENT.md)                | Production Docker Compose + Caddy TLS deployment, bare-metal `systemd` setup, complete environment variable reference, MongoDB/Redis setup, webhooks, backups, restore testing, and troubleshooting.                                                        | DevOps, Self-Hosters                              |
| [Production Operations Runbook](./OPERATIONS.md)             | Day-2 operations: secret rotation, health/observability endpoints, error forwarding, backups, billing reconciliation, and rollbacks.                                                                                                                        | SREs, Operators                                   |
| [Project README & Quick Start](../README.md)                 | Local development setup, CLI commands, user walkthrough, and troubleshooting cheatsheet.                                                                                                                                                                    | New Developers, End Users                         |

---

## Verified Technology Stack

Sourced directly from [`package.json`](../package.json), [`Dockerfile`](../Dockerfile), and [`docker-compose.yml`](../docker-compose.yml):

| Layer                    | Technology                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework & Runtime**  | Next.js `16.5.0` (App Router, `cacheComponents`, `partialPrefetching`, `reactCompiler`), React `19.3.1`, TypeScript `5`, Node.js `24-alpine` (Docker)                                                                                       |
| **UI & Styling**         | Tailwind CSS `4`, shadcn/ui (`4.24.1`) + `@base-ui/react`, Lucide & Phosphor icons, `next-themes`, Sonner                                                                                                                                   |
| **Client State & Forms** | `@tanstack/react-query` `5`, `@tanstack/react-form` `1`, `zod` `4`                                                                                                                                                                          |
| **Authentication**       | `better-auth` `1.7` (MongoDB adapter, `genericOAuth`, `@better-auth/expo`, `nextCookies`)                                                                                                                                                   |
| **Database & Queues**    | MongoDB + Mongoose `9.13`, Redis `8-alpine` + `ioredis` `6`, BullMQ `6`                                                                                                                                                                     |
| **Storage Integrations** | AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`), Google Drive API v3 (`@googleapis/drive`, `google-auth-library`), native `fetch` adapters for Dropbox API v2, Microsoft Graph v1.0 (OneDrive), and Box Content API v2.0 |
| **Billing**              | Provider-independent adapter layer supporting **Stripe** and **PayU**                                                                                                                                                                       |
| **CMS, AI & Email**      | Tiptap `3`, `sanitize-html`, Vercel AI SDK (`ai` `7` + `@ai-sdk/openai-compatible`) with Cloudflare Workers AI, Resend (`resend` `6`)                                                                                                       |
| **Quality & Testing**    | Vitest `5` (unit, security, performance), Playwright `1`, Biome `2.6`                                                                                                                                                                       |
| **Deployment**           | Docker Compose + Caddy `2-alpine` reverse proxy                                                                                                                                                                                             |

---

## Where to Start (By Role)

- **New Developer (Local Setup):**
  1. Follow [Quick Start in `README.md`](../README.md#3-quick-start-local-development).
  2. Read [Architecture & App Structure](./ARCHITECTURE.md) to learn directory boundaries and API conventions.
  3. Read [Inner Workings](./INNER_WORKINGS.md) before modifying uploads, transfers, billing, or tenant authorization.
- **Self-Hoster / DevOps Engineer:**
  1. Follow [Deployment & Self-Hosting](../DEPLOYMENT.md) to generate secrets and deploy `caddy` + `web` + `worker` + `redis`.
  2. Configure storage buckets and OAuth apps with [Storage Provider Configuration](./STORAGE_CONFIGURATION.md) and [OAuth Implementation & Setup](./OAUTH.md).
  3. Bookmark [Production Operations Runbook](./OPERATIONS.md) for backups, monitoring, key rotation, and rollbacks.
- **Security Auditor / Reviewer:**
  1. Review multi-tenant isolation, RBAC, envelope encryption, and SSRF controls in [Inner Workings](./INNER_WORKINGS.md#9-security-architecture--hardening).
  2. Review PKCE, encrypted state cookies, token isolation, and revocation honesty in [OAuth Implementation & Setup](./OAUTH.md).
  3. Inspect automated checks under `tests/security/` and run `pnpm test:security`.
- **Contributor Adding a Storage Provider:**
  1. Read the [8-Step Provider Extension Checklist](./STORAGE_CONFIGURATION.md#4-how-to-add-a-new-storage-provider).
  2. Match all invariants in [`AGENTS.md`](../AGENTS.md).
