# DockMore — Bring Your Own Storage (BYOS) SaaS

DockMore is a multi-tenant Bring Your Own Storage (BYOS) SaaS platform that lets users connect, browse, search, organize, and transfer files across multiple external cloud storage providers (Cloudflare R2, Amazon S3, S3-compatible storage, and Google Drive) without moving file ownership into DockMore-managed storage.

## Core Architecture

- **Frontend & API**: Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui, TanStack Query, TanStack Form, Sonner
- **Authentication & Multi-Tenancy**: Better Auth with MongoDB adapter, automatic personal workspace provisioning, free-tier assignment without a card, strict `workspaceId` tenant isolation, and role-protected `/admin` console
- **Database**: MongoDB Atlas / MongoDB via Mongoose (workspaces, subscriptions, payments, invoices, idempotent usage metering, encrypted credentials, metadata cache, transfer jobs, upload sessions, sync jobs, notifications, activity logs)
- **Billing & Entitlements**: Centralized configurable plans (`config/plans.ts` + DB overrides), server-side entitlement & usage-limit enforcement, and provider-independent billing adapters (`Stripe` and `Razorpay`) with verified webhook signature handling and replay protection
- **Background Workers**: Standalone BullMQ + Redis worker process (`dockmore-transfers`, `dockmore-uploads`, `dockmore-downloads`, `dockmore-indexing`, `dockmore-sync`, `dockmore-cleanup`, `dockmore-billing-reconciliation`, `dockmore-notifications`)
- **Security**: AES-256-GCM envelope encryption bound to workspace/connection AAD, SSRF validation for custom S3 endpoints, OAuth 2.0 + PKCE for Google Drive, Redis/memory rate limiting, and security headers

## Getting Started

1. **Install dependencies** (uses pnpm):

   ```bash
   pnpm install
   ```

2. **Configure environment**:

   Copy `.env.example` to `.env.local` and supply `MONGODB_URI`, `BETTER_AUTH_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `REDIS_URL`, and optional Google Drive OAuth, billing (`STRIPE_*` or `RAZORPAY_*`), and `DOCKMORE_ADMIN_EMAILS` settings.

3. **Run development servers**:

   ```bash
   # Next.js web application
   pnpm dev

   # Standalone background worker process (transfers, sync, cleanup, billing reconciliation)
   pnpm worker:dev
   ```

4. **Verify types, tests, lint, and production build**:

   ```bash
   pnpm typecheck
   pnpm test
   pnpm lint
   pnpm build
   ```

## Docker Deployment

```bash
docker compose up --build -d
```

Services started: `caddy` (reverse proxy), `web` (Next.js app), `worker` (BullMQ background workers), and `redis` (queue & rate-limit backend). Provide your MongoDB Atlas `MONGODB_URI` and secrets via `.env.local`.
