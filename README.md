# DockMore — Personal Unified Cloud Storage Manager (BYOS)

DockMore lets you connect multiple cloud storage providers (Cloudflare R2, Amazon S3, S3-compatible storage, and Google Drive) and manage all your files from one centralized, secure workspace while keeping full ownership of your data.

## Core Architecture

- **Frontend & API**: Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui, TanStack Query, Sonner
- **Authentication**: Better Auth with MongoDB adapter (email/password, sessions, password reset, account deletion)
- **Database**: MongoDB Atlas / MongoDB via Mongoose (encrypted credentials, metadata cache, transfer jobs, upload sessions, sync jobs, favorites, recent files, activity logs, preferences)
- **Background Workers**: Standalone Node.js worker process using BullMQ + Redis (`dockmore-transfers`, `dockmore-uploads`, `dockmore-downloads`, `dockmore-indexing`, `dockmore-sync`, `dockmore-cleanup`)
- **Security**: AES-256-GCM envelope encryption with versioned keys & AAD ownership binding, SSRF validation for custom S3 endpoints, OAuth 2.0 + PKCE for Google Drive, strict user-ownership checks on every endpoint

## Getting Started

1. **Install dependencies** (uses pnpm):

   ```bash
   pnpm install
   ```

2. **Configure environment**:

   Copy `.env.example` to `.env.local` and supply your `MONGODB_URI`, `BETTER_AUTH_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `REDIS_URL`, and optional Google Drive OAuth credentials.

3. **Run development servers**:

   ```bash
   # Next.js web application
   pnpm dev

   # Standalone background worker process (for cross-cloud transfers & cleanup)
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

Services started: `caddy` (reverse proxy), `web` (Next.js app), `worker` (BullMQ background workers), and `redis` (queue backend). Provide your MongoDB Atlas `MONGODB_URI` and secrets via `.env.local`.
