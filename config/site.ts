export interface FeatureLandingSpec {
  slug: string;
  title: string;
  headline: string;
  description: string;
  badge: string;
  summary: string;
  capabilities: string[];
  limitations: string[];
  relatedLinks: { label: string; href: string }[];
}

export interface ProviderLandingSpec {
  slug: string;
  name: string;
  headline: string;
  description: string;
  badge: string;
  supports: string[];
  connectionSteps: string[];
  operations: { operation: string; supported: string; notes: string }[];
  requiredPermissions: string[];
  limitations: string[];
  pricingImplications: string[];
}

export interface ComparisonLandingSpec {
  slug: string;
  title: string;
  headline: string;
  description: string;
  summary: string;
  rows: { dimension: string; left: string; right: string }[];
  leftLabel: string;
  rightLabel: string;
  keyTakeaways: string[];
}

export interface DefaultFAQSpec {
  question: string;
  answer: string;
  category: string;
}

export interface DefaultHelpArticleSpec {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  tags: string[];
  contentHtml: string;
}

export const SITE_CONFIG = {
  brandName: "DockMore",
  legalName: process.env.NEXT_PUBLIC_BUSINESS_LEGAL_NAME?.trim() || "DockMore",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "support@dockmore.example",
  businessAddress: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS?.trim() || null,
  supportHours:
    process.env.NEXT_PUBLIC_SUPPORT_HOURS?.trim() ||
    "Monday to Friday, 09:00–18:00 UTC (ticket responses within 1–2 business days)",
  appUrl: process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
  defaultTitle: "DockMore — Bring Your Own Storage (BYOS) Cloud Management",
  defaultDescription:
    "Connect, browse, search, organize, and transfer files across Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, S3-compatible buckets, Google Drive, Dropbox, OneDrive, and Box from one secure workspace.",
} as const;

export const DOCKMORE_VERIFIED_FACTS = [
  "DockMore is a Bring Your Own Storage (BYOS) SaaS platform; it does not provide, bundle, or resell external cloud storage capacity.",
  "Supported S3-compatible providers: Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, and Custom S3-compatible endpoints (with SSRF protection).",
  "Supported OAuth 2.0 cloud drives: Google Drive, Dropbox, Microsoft OneDrive, and Box.",
  "Planned next-wave providers (not yet released): Google Cloud Storage native API, Azure Blob Storage, pCloud, and Nextcloud / WebDAV.",
  "Provider credentials and OAuth tokens are encrypted server-side using AES-256-GCM envelope encryption and are never exposed to the browser.",
  "DockMore uses a separate BullMQ + Redis worker process for cross-provider transfers, metadata indexing, sync, cleanup, and billing reconciliation.",
  "Move operations copy to the destination, verify destination metadata (size/checksum where supported), and only then delete the source file.",
  "Metadata synchronization supports manual refresh and scheduled refresh on eligible paid plans; universal real-time sync and automatic two-way content sync are not part of the initial release.",
  "Subscription tiers are Free ($0/mo), Pro ($12/mo or $115/yr), and Power ($29/mo or $279/yr), billed independently of the customer's storage provider bills.",
  "Disconnecting a provider or cancelling a subscription never deletes files inside the customer's external storage accounts.",
] as const;

export const FEATURE_PAGES: FeatureLandingSpec[] = [
  {
    slug: "cloud-storage-manager",
    title: "Cloud Storage Manager",
    headline: "One cloud storage manager for all your existing buckets and drives",
    description:
      "Connect Cloudflare R2, Amazon S3, S3-compatible storage, and Google Drive into a single multi-tenant workspace without migrating your files.",
    badge: "Core Platform",
    summary:
      "DockMore acts as a centralized control plane over your existing storage accounts. You keep full ownership and billing with your cloud providers while gaining unified browsing, upload, download, and organization tools.",
    capabilities: [
      "Connect multiple storage providers inside one personal workspace.",
      "AES-256-GCM envelope encryption for S3 access keys and Google OAuth tokens.",
      "Workspace-scoped Favorites, Recent Files, and Activity Logs.",
      "Disconnecting a connection or deleting your DockMore account never deletes external files.",
    ],
    limitations: [
      "DockMore does not sell or include external storage capacity.",
      "Provider API rate limits and egress pricing remain governed by your storage provider.",
    ],
    relatedLinks: [
      { label: "Multi-Cloud Management", href: "/features/multi-cloud-management" },
      { label: "Supported Providers", href: "/providers" },
      { label: "Pricing & Quotas", href: "/pricing" },
    ],
  },
  {
    slug: "multi-cloud-management",
    title: "Multi-Cloud Management",
    headline: "Manage object storage and personal drives with honest provider semantics",
    description:
      "Operate across Amazon S3, Cloudflare R2, custom S3 endpoints, and Google Drive while respecting each provider's real API behavior.",
    badge: "Multi-Cloud",
    summary:
      "Instead of forcing incompatible clouds behind a leaky virtual filesystem, DockMore identifies every item by workspace, connection, and provider file ID while exposing real provider capabilities.",
    capabilities: [
      "Switch seamlessly between All Files (indexed view) and live per-connection browsing.",
      "Respects folder semantics on Google Drive and key-prefix semantics on S3/R2.",
      "Server-side entitlement and usage enforcement across all connected accounts.",
      "SSRF-protected custom S3 endpoints with HTTPS enforcement and private-IP blocking.",
    ],
    limitations: [
      "S3/R2 APIs do not expose account-wide storage quotas; DockMore never fabricates S3 capacity numbers.",
      "Organization/team workspaces and shared connections are planned for a future release.",
    ],
    relatedLinks: [
      { label: "Cloudflare R2 Integration", href: "/integrations/cloudflare-r2" },
      { label: "Amazon S3 Integration", href: "/integrations/amazon-s3" },
      { label: "Google Drive Integration", href: "/integrations/google-drive" },
    ],
  },
  {
    slug: "cloud-file-transfer",
    title: "Cloud File Transfer",
    headline: "Verified cross-provider file transfers processed by background workers",
    description:
      "Copy or move files between S3, Cloudflare R2, and Google Drive using BullMQ background workers with destination verification before source deletion.",
    badge: "Transfer Engine",
    summary:
      "Long-running file transfers run outside HTTP request lifecycles on dedicated Redis + BullMQ workers with idempotency, progress tracking, cancellation, and retries.",
    capabilities: [
      "Native intra-connection copy when source and destination share the same connection.",
      "Cross-provider streaming with multipart destination upload support.",
      "Mandatory destination verification before deleting source files on Move operations.",
      "Partial-move reporting if destination succeeds and source deletion fails.",
    ],
    limitations: [
      "Cross-cloud transfers pass through DockMore worker infrastructure and count toward monthly plan transfer allowances.",
      "Provider API throughput and external provider egress fees still apply.",
    ],
    relatedLinks: [
      {
        label: "Transfer Approaches Compared",
        href: "/compare/cloud-to-cloud-file-transfer-approaches",
      },
      { label: "Cloud Storage Explorer", href: "/features/cloud-storage-explorer" },
    ],
  },
  {
    slug: "unified-file-search",
    title: "Unified File Search",
    headline: "Find files across every connected provider from one search bar",
    description:
      "Search indexed file names, MIME types, sizes, providers, and modification timestamps across your connected storage accounts.",
    badge: "Metadata Search",
    summary:
      "DockMore indexes file metadata per workspace so you can locate assets across R2 buckets, S3 buckets, and Google Drive without opening separate provider consoles.",
    capabilities: [
      "Workspace-isolated metadata search across all connected storage accounts.",
      "Filter by connection, provider, file type, and date on eligible plans.",
      "Manual metadata refresh on all plans and faster sync intervals on paid plans.",
      "Private file contents are never sent to AI models or indexed for full-text search by default.",
    ],
    limitations: [
      "Cached metadata can become stale between manual or scheduled refreshes.",
      "Full-text content indexing inside private files is not performed.",
    ],
    relatedLinks: [
      { label: "Storage Automation & Sync", href: "/features/storage-automation" },
      { label: "Cloud Storage Explorer", href: "/features/cloud-storage-explorer" },
    ],
  },
  {
    slug: "cloud-storage-explorer",
    title: "Cloud Storage Explorer",
    headline: "A fast, unified web explorer for folders, previews, uploads, and downloads",
    description:
      "Browse folders, preview images, PDFs, audio, video, and code files, and run direct presigned or streamed uploads and downloads.",
    badge: "Unified Explorer",
    summary:
      "Perform everyday file management—folder creation, renaming, copy, move, delete, favorites, and recent files—in one consistent shadcn/ui workspace.",
    capabilities: [
      "Direct-to-provider presigned and multipart uploads for S3 and Cloudflare R2.",
      "Server-authorized short-lived download URLs and secure streaming for OAuth providers.",
      "Built-in file preview dialog for images, PDFs, text/code, audio, and video.",
      "Bulk delete reporting with per-item success and failure visibility.",
    ],
    limitations: [
      "Browser preview support depends on file MIME type and size.",
      "No permanently public URLs are generated for private customer files.",
    ],
    relatedLinks: [
      { label: "Cloud File Transfer", href: "/features/cloud-file-transfer" },
      { label: "S3-Compatible Storage", href: "/integrations/s3-compatible-storage" },
    ],
  },
  {
    slug: "storage-automation",
    title: "Storage Automation & Metadata Sync",
    headline: "Scheduled metadata synchronization and background queue orchestration",
    description:
      "Keep indexed metadata fresh with manual refreshes, Google Drive incremental change tokens, and scheduled sync on eligible plans.",
    badge: "Background Jobs",
    summary:
      "DockMore's BullMQ workers handle metadata synchronization, incomplete upload cleanup, notifications, and subscription reconciliation reliably in the background.",
    capabilities: [
      "Manual metadata refresh available across plans subject to monthly quotas.",
      "Google Drive incremental Changes API with persisted sync cursors.",
      "Scheduled metadata synchronization and priority transfer queues on eligible paid plans.",
      "Automatic cleanup of expired incomplete multipart upload sessions.",
    ],
    limitations: [
      "Real-time webhook synchronization is not universal across all providers.",
      "Automatic two-way file content sync and automatic deletion propagation are out of scope.",
    ],
    relatedLinks: [
      { label: "Pricing & Plan Limits", href: "/pricing" },
      { label: "Help Center", href: "/help" },
    ],
  },
];

export const PROVIDER_PAGES: ProviderLandingSpec[] = [
  {
    slug: "cloudflare-r2",
    name: "Cloudflare R2",
    headline: "Manage Cloudflare R2 buckets alongside S3 and Google Drive",
    description:
      "Connect Cloudflare R2 using S3-compatible API tokens, browse prefixes, run direct presigned multipart uploads, and transfer files across clouds.",
    badge: "Object Storage",
    supports: [
      "Direct presigned GET and PUT URLs for browser uploads and downloads.",
      "Multipart uploads for large files with server-side completion verification.",
      "Folder prefix creation, rename (copy + delete), bulk delete, and paginated metadata indexing.",
    ],
    connectionSteps: [
      "Create an R2 API token in your Cloudflare dashboard scoped to Object Read & Write for your target bucket.",
      "Note your Cloudflare Account ID, Bucket Name, Access Key ID, and Secret Access Key.",
      "In DockMore Connections, choose Cloudflare R2, paste the credentials, and run Validate Connection.",
    ],
    operations: [
      {
        operation: "List & browse prefixes",
        supported: "Yes",
        notes: "Paginated S3 ListObjectsV2",
      },
      {
        operation: "Direct presigned upload/download",
        supported: "Yes",
        notes: "Short-lived signed URLs",
      },
      {
        operation: "Multipart upload",
        supported: "Yes",
        notes: "Aborts incomplete uploads on cleanup",
      },
      {
        operation: "Cross-provider copy / move",
        supported: "Yes",
        notes: "Verified before source delete",
      },
      {
        operation: "Live bucket storage quota",
        supported: "No",
        notes: "Not exposed by the S3 API",
      },
    ],
    requiredPermissions: [
      "Object Read & Write (or s3:ListBucket, s3:GetObject, s3:PutObject, s3:DeleteObject, s3:AbortMultipartUpload).",
      "Bucket CORS configuration allowing your DockMore app origin for direct browser presigned uploads.",
    ],
    limitations: [
      "S3 API does not return bucket capacity limits.",
      "Rename is implemented at the object level via copy + verify + delete.",
    ],
    pricingImplications: [
      "Cloudflare R2 storage capacity and Class A/B API operations are billed directly by Cloudflare.",
      "DockMore counts connection slots, file operations, and cross-provider transfer bytes against your DockMore plan.",
    ],
  },
  {
    slug: "amazon-s3",
    name: "Amazon S3",
    headline: "Unified Amazon S3 bucket browsing, uploads, search, and cross-cloud transfers",
    description:
      "Connect AWS S3 buckets with least-privilege IAM keys, browse objects, use presigned multipart uploads, and transfer data to or from R2 and Google Drive.",
    badge: "Object Storage",
    supports: [
      "AWS SDK v3 integration with regional endpoint support.",
      "Presigned browser uploads/downloads and multipart upload orchestration.",
      "Server-side metadata indexing and verified cross-cloud transfers.",
    ],
    connectionSteps: [
      "Create an IAM user or role key pair with least-privilege permissions limited to the target S3 bucket.",
      "Configure bucket CORS for PUT/GET/HEAD from your DockMore origin if using direct browser uploads.",
      "Add the bucket, AWS region, and IAM credentials in DockMore Connections and validate connectivity.",
    ],
    operations: [
      {
        operation: "List & browse prefixes",
        supported: "Yes",
        notes: "Delimiter-based folder navigation",
      },
      {
        operation: "Direct presigned upload/download",
        supported: "Yes",
        notes: "Short-lived signed URLs",
      },
      { operation: "Multipart upload", supported: "Yes", notes: "Server-verified part ETags" },
      {
        operation: "Cross-provider copy / move",
        supported: "Yes",
        notes: "Streamed via BullMQ worker",
      },
      { operation: "Live bucket storage quota", supported: "No", notes: "Not exposed by S3 API" },
    ],
    requiredPermissions: [
      "s3:ListBucket on the target bucket ARN.",
      "s3:GetObject, s3:PutObject, s3:DeleteObject, s3:AbortMultipartUpload, s3:ListMultipartUploadParts on bucket/*.",
    ],
    limitations: [
      "S3 does not expose total account/bucket quota via standard S3 object APIs.",
      "AWS Glacier / Deep Archive restored state constraints apply if objects are archived.",
    ],
    pricingImplications: [
      "AWS charges directly for S3 storage, PUT/GET/LIST requests, and internet data transfer (egress) when moving files out of AWS.",
      "DockMore charges only for your DockMore management subscription.",
    ],
  },
  {
    slug: "google-drive",
    name: "Google Drive",
    headline: "Connect Google Drive with OAuth 2.0 + PKCE and incremental metadata sync",
    description:
      "Browse Google Drive folders, preview files, upload and download via secure server-authorized streams, and transfer assets between Drive and object storage.",
    badge: "OAuth Cloud Drive",
    supports: [
      "OAuth 2.0 authorization with state validation and PKCE.",
      "Live Google Drive storageQuota display (real quota from Drive About API).",
      "Incremental metadata sync via Google Drive Changes API and page tokens.",
    ],
    connectionSteps: [
      "Open Connections in DockMore and click Connect Google Drive.",
      "Review the requested Google permissions and approve access on Google's consent screen.",
      "DockMore stores your encrypted refresh token server-side and immediately validates your Drive connection.",
    ],
    operations: [
      { operation: "Browse folders & files", supported: "Yes", notes: "Folder ID hierarchy" },
      {
        operation: "Upload & download",
        supported: "Yes",
        notes: "Server-streamed; OAuth tokens never sent to browser",
      },
      {
        operation: "Rename, copy, move, delete",
        supported: "Yes",
        notes: "Uses Google Drive API v3",
      },
      { operation: "Incremental sync", supported: "Yes", notes: "Changes API with saved cursor" },
      {
        operation: "Live storage quota",
        supported: "Yes",
        notes: "Uses Drive about.get storageQuota",
      },
    ],
    requiredPermissions: [
      "Google Drive OAuth scope configured for workspace browsing/management (least-privilege principles; drive.file alone cannot browse pre-existing Drive files created outside the app).",
    ],
    limitations: [
      "Google Workspace native formats (Docs, Sheets, Slides) have export semantics rather than raw binary byte sizes.",
      "OAuth tokens are never passed to the browser, so uploads/downloads stream through DockMore's authorized API.",
    ],
    pricingImplications: [
      "Google Drive storage capacity remains billed under your Google account.",
      "DockMore meters transfer jobs, file operations, and sync executions according to your plan.",
    ],
  },
  {
    slug: "s3-compatible-storage",
    name: "Custom S3-Compatible Storage",
    headline: "Connect S3-compatible providers with SSRF-validated HTTPS endpoints",
    description:
      "Integrate custom S3-compatible object storage endpoints using path-style or virtual-hosted addressing with strict outbound SSRF protections.",
    badge: "S3-Compatible",
    supports: [
      "Custom HTTPS endpoint URL, region, bucket, and access keys.",
      "DNS and IP validation blocking loopback, private, and link-local metadata endpoints.",
      "Presigned uploads, downloads, multipart transfers, and metadata indexing.",
    ],
    connectionSteps: [
      "Ensure your S3-compatible endpoint is reachable over public HTTPS with a valid TLS certificate.",
      "Gather your endpoint URL, region, bucket name, access key ID, and secret access key.",
      "Add a Custom S3-Compatible connection in DockMore and run Test Connection.",
    ],
    operations: [
      { operation: "List & browse prefixes", supported: "Yes", notes: "S3 ListObjectsV2" },
      {
        operation: "Direct presigned upload/download",
        supported: "Yes",
        notes: "Requires provider CORS support",
      },
      { operation: "Multipart upload", supported: "Yes", notes: "S3 multipart API" },
      {
        operation: "Cross-provider copy / move",
        supported: "Yes",
        notes: "Verified via BullMQ worker",
      },
      { operation: "Live bucket quota", supported: "No", notes: "Not part of standard S3 API" },
    ],
    requiredPermissions: [
      "Bucket read, write, list, delete, and multipart upload permissions on your S3-compatible provider.",
    ],
    limitations: [
      "Loopback, private RFC1918, and link-local endpoints are blocked by default for SSRF security unless explicitly enabled by an instance administrator.",
      "Compatibility depends on the provider's adherence to AWS S3 v4 signatures and ListObjectsV2.",
    ],
    pricingImplications: [
      "Your storage vendor bills directly for capacity, requests, and bandwidth.",
    ],
  },
  {
    slug: "backblaze-b2",
    name: "Backblaze B2",
    headline: "Connect Backblaze B2 Cloud Storage via S3-compatible application keys",
    description:
      "Browse Backblaze B2 buckets, run presigned browser uploads and multipart transfers, index metadata, and move files across providers.",
    badge: "Object Storage",
    supports: [
      "Backblaze B2 S3-compatible endpoint integration with AWS SDK v3.",
      "Presigned browser uploads/downloads and verified multipart uploads.",
      "Cross-cloud transfers between B2, R2, S3, and connected OAuth drives.",
    ],
    connectionSteps: [
      "Create a Backblaze B2 Application Key scoped to your target bucket with read/write/list access.",
      "Copy your B2 bucket's S3-compatible endpoint (for example, https://s3.us-west-004.backblazeb2.com).",
      "Select Backblaze B2 in DockMore Connections, enter your endpoint, region, bucket, and key pair, and verify connectivity.",
    ],
    operations: [
      {
        operation: "List & browse prefixes",
        supported: "Yes",
        notes: "Delimiter-based folder view",
      },
      {
        operation: "Direct presigned upload/download",
        supported: "Yes",
        notes: "Short-lived signed URLs",
      },
      { operation: "Multipart upload", supported: "Yes", notes: "S3 multipart API" },
      {
        operation: "Cross-provider copy / move",
        supported: "Yes",
        notes: "Verified via BullMQ worker",
      },
      {
        operation: "Live bucket storage quota",
        supported: "No",
        notes: "Not exposed via S3 object API",
      },
    ],
    requiredPermissions: [
      "listBuckets, listFiles, readFiles, writeFiles, and deleteFiles capabilities on the target Backblaze B2 application key.",
    ],
    limitations: [
      "The S3-compatible API does not report bucket capacity or account billing usage.",
      "Bucket CORS rules must allow PUT/GET/HEAD from your DockMore origin for direct browser uploads.",
    ],
    pricingImplications: [
      "Backblaze charges directly for B2 storage, Class B/C transactions, and egress beyond free allowances.",
      "DockMore charges only for your DockMore workspace subscription.",
    ],
  },
  {
    slug: "wasabi",
    name: "Wasabi",
    headline: "Manage Wasabi hot cloud storage buckets in one unified BYOS workspace",
    description:
      "Connect Wasabi S3 buckets with regional endpoints, orchestrate presigned and multipart uploads, search indexed metadata, and transfer files safely.",
    badge: "Object Storage",
    supports: [
      "Wasabi regional S3-compatible endpoints via AWS SDK v3.",
      "Presigned uploads, downloads, and multipart uploads with ETag verification.",
      "Server-side metadata indexing and queued cross-cloud copy/move jobs.",
    ],
    connectionSteps: [
      "Create an IAM access key and policy in the Wasabi console scoped to your bucket.",
      "Note your bucket's Wasabi regional endpoint (for example, https://s3.us-east-1.wasabisys.com).",
      "Choose Wasabi in DockMore Connections, provide your bucket credentials, and run Test & Connect.",
    ],
    operations: [
      { operation: "List & browse prefixes", supported: "Yes", notes: "S3 ListObjectsV2" },
      {
        operation: "Direct presigned upload/download",
        supported: "Yes",
        notes: "Short-lived signed URLs",
      },
      { operation: "Multipart upload", supported: "Yes", notes: "S3 multipart API" },
      {
        operation: "Cross-provider copy / move",
        supported: "Yes",
        notes: "Streamed via BullMQ worker",
      },
      { operation: "Live bucket quota", supported: "No", notes: "Not exposed via standard S3 API" },
    ],
    requiredPermissions: [
      "s3:ListBucket, s3:GetObject, s3:PutObject, s3:DeleteObject, s3:AbortMultipartUpload, and s3:ListMultipartUploadParts on the bucket.",
    ],
    limitations: [
      "Standard S3 object APIs do not return Wasabi account quota metrics.",
      "Wasabi minimum storage duration policies apply directly on your Wasabi account when deleting or overwriting objects.",
    ],
    pricingImplications: [
      "Wasabi charges directly for stored capacity and any applicable API or egress policies on your Wasabi plan.",
      "DockMore bills separately for platform subscriptions and worker allowances.",
    ],
  },
  {
    slug: "digitalocean-spaces",
    name: "DigitalOcean Spaces",
    headline: "Browse and transfer DigitalOcean Spaces alongside your other clouds",
    description:
      "Connect DigitalOcean Spaces object storage buckets with Spaces access keys, browse folders, upload directly, and transfer across providers.",
    badge: "Object Storage",
    supports: [
      "DigitalOcean Spaces S3-compatible endpoints via AWS SDK v3.",
      "Presigned browser uploads, downloads, and multipart uploads.",
      "Centralized metadata indexing, search, favorites, and worker-verified moves.",
    ],
    connectionSteps: [
      "Generate a Spaces Access Key and Secret Key from the DigitalOcean API settings.",
      "Copy your regional Spaces endpoint (for example, https://nyc3.digitaloceanspaces.com).",
      "Select DigitalOcean Spaces in DockMore Connections, enter your Space name, region, and keys, and verify access.",
    ],
    operations: [
      { operation: "List & browse prefixes", supported: "Yes", notes: "Delimiter folder browsing" },
      {
        operation: "Direct presigned upload/download",
        supported: "Yes",
        notes: "Requires Space CORS config",
      },
      { operation: "Multipart upload", supported: "Yes", notes: "Server-verified parts" },
      {
        operation: "Cross-provider copy / move",
        supported: "Yes",
        notes: "Queued BullMQ transfer",
      },
      { operation: "Live bucket quota", supported: "No", notes: "Not exposed via S3 object API" },
    ],
    requiredPermissions: [
      "Read/Write Spaces access key permissions covering the target DigitalOcean Space.",
    ],
    limitations: [
      "Live Space capacity usage is not exposed by the S3-compatible object API.",
      "Configure CORS in DigitalOcean Space Settings to enable direct browser presigned uploads.",
    ],
    pricingImplications: [
      "DigitalOcean charges directly for Spaces subscriptions, overage storage, and outbound bandwidth.",
      "DockMore bills only for your DockMore platform tier.",
    ],
  },
  {
    slug: "dropbox",
    name: "Dropbox",
    headline: "Connect Dropbox with OAuth 2.0 + PKCE, live quota, and cursor sync",
    description:
      "Manage Dropbox files and folders alongside S3 buckets, monitor real Dropbox storage quota, and sync changes incrementally with cursor tokens.",
    badge: "OAuth Cloud Drive",
    supports: [
      "OAuth 2.0 + PKCE offline authorization with encrypted server-side token storage.",
      "Live Dropbox space allocation and usage display via /users/get_space_usage.",
      "Incremental cursor sync via Dropbox list_folder/get_latest_cursor and list_folder/continue.",
    ],
    connectionSteps: [
      "Ensure DROPBOX_CLIENT_ID and DROPBOX_CLIENT_SECRET are configured on your DockMore deployment.",
      "Open Connections and click Connect Dropbox to review permissions on Dropbox's consent screen.",
      "DockMore stores your encrypted refresh token server-side and immediately validates account access.",
    ],
    operations: [
      { operation: "Browse folders & files", supported: "Yes", notes: "Normalized path hierarchy" },
      {
        operation: "Upload & download",
        supported: "Yes",
        notes: "Server-streamed; session upload > 8 MB",
      },
      { operation: "Rename, copy, move, delete", supported: "Yes", notes: "Dropbox API v2" },
      {
        operation: "Incremental sync",
        supported: "Yes",
        notes: "Cursor-based list_folder/continue",
      },
      { operation: "Live storage quota", supported: "Yes", notes: "Uses /2/users/get_space_usage" },
    ],
    requiredPermissions: [
      "account_info.read, files.metadata.read, files.metadata.write, files.content.read, and files.content.write.",
    ],
    limitations: [
      "OAuth credentials never leave the server; uploads and downloads stream through DockMore's authorized API.",
      "Dropbox Paper or proprietary shortcuts may have export/read limitations depending on Dropbox API support.",
    ],
    pricingImplications: [
      "Dropbox storage capacity remains billed under your Dropbox plan.",
      "DockMore meters connections, file operations, transfer bytes, and sync executions according to your DockMore tier.",
    ],
  },
  {
    slug: "onedrive",
    name: "Microsoft OneDrive",
    headline: "Connect Microsoft OneDrive via Microsoft Graph OAuth 2.0 + PKCE",
    description:
      "Browse OneDrive folders, run resumable Graph upload sessions, monitor real quota, and sync changes using Microsoft Graph delta links.",
    badge: "OAuth Cloud Drive",
    supports: [
      "Microsoft identity platform OAuth 2.0 + PKCE with configurable tenant ID (personal & work/school).",
      "Resumable Graph upload sessions for files larger than 4 MB and async native copy monitoring.",
      "Incremental metadata delta sync using @odata.deltaLink.",
    ],
    connectionSteps: [
      "Ensure MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET are configured in your DockMore server environment.",
      "Click Connect Microsoft OneDrive in DockMore Connections and sign in with your Microsoft account.",
      "Approve the requested OneDrive permissions to activate the connection in your workspace.",
    ],
    operations: [
      { operation: "Browse folders & files", supported: "Yes", notes: "Graph DriveItem hierarchy" },
      {
        operation: "Upload & download",
        supported: "Yes",
        notes: "Server-streamed; upload session > 4 MB",
      },
      {
        operation: "Rename, copy, move, delete",
        supported: "Yes",
        notes: "Async copy monitor polling",
      },
      {
        operation: "Incremental sync",
        supported: "Yes",
        notes: "Graph /root/delta with deltaLink",
      },
      { operation: "Live storage quota", supported: "Yes", notes: "Reads Graph /me/drive quota" },
    ],
    requiredPermissions: ["Files.ReadWrite, offline_access, and User.Read via Microsoft Graph."],
    limitations: [
      "Microsoft identity platform does not offer a single-token OAuth revoke endpoint; disconnecting deletes DockMore's encrypted tokens immediately and can be paired with revoking app consent in your Microsoft account.",
      "OAuth tokens never reach the browser; transfers stream securely through DockMore's API and worker.",
    ],
    pricingImplications: [
      "OneDrive capacity and Microsoft 365 subscriptions remain billed by Microsoft.",
      "DockMore meters platform usage (connections, transfers, operations, syncs) under your DockMore plan.",
    ],
  },
  {
    slug: "box",
    name: "Box",
    headline: "Manage Box folders, chunked uploads, and event sync in DockMore",
    description:
      "Connect Box accounts with OAuth 2.0 + PKCE, support chunked uploads with SHA-1 verification, inspect quota, and transfer files across clouds.",
    badge: "OAuth Cloud Drive",
    supports: [
      "Box OAuth 2.0 + PKCE with single-flight rotating refresh token persistence.",
      "Multipart uploads up to 20 MB and SHA-1 verified chunked upload sessions for larger files.",
      "User Events change cursor sync and live space usage reporting (honestly handling Enterprise unlimited accounts).",
    ],
    connectionSteps: [
      "Configure BOX_CLIENT_ID and BOX_CLIENT_SECRET in your DockMore server environment.",
      "Click Connect Box in DockMore Connections and grant access in Box's OAuth screen.",
      "DockMore encrypts your rotating refresh token with AES-256-GCM and validates your Box drive.",
    ],
    operations: [
      { operation: "Browse folders & files", supported: "Yes", notes: "Typed file/folder Box IDs" },
      {
        operation: "Upload & download",
        supported: "Yes",
        notes: "Server-streamed; chunked session > 20 MB",
      },
      { operation: "Rename, copy, move, delete", supported: "Yes", notes: "Box Content API v2.0" },
      { operation: "Incremental sync", supported: "Yes", notes: "Box /2.0/events change stream" },
      {
        operation: "Live storage quota",
        supported: "Yes",
        notes: "Omits total on unlimited plans",
      },
    ],
    requiredPermissions: ["Box application read/write files and folders scope (root_readwrite)."],
    limitations: [
      "Box uses single-use rotating refresh tokens; disconnecting an app on Box requires reauthorization.",
      "Enterprise accounts with unlimited Box allocation do not have a finite total limit reported.",
    ],
    pricingImplications: [
      "Box storage, seats, and API tiers remain billed under your Box contract.",
      "DockMore bills solely for your DockMore management plan.",
    ],
  },
];

export const COMPARISON_PAGES: ComparisonLandingSpec[] = [
  {
    slug: "dockmore-vs-traditional-cloud-management",
    title: "DockMore vs Traditional Cloud Storage Management",
    headline: "DockMore BYOS vs switching between provider consoles and desktop clients",
    description:
      "An objective comparison of managing Cloudflare R2, Amazon S3, and Google Drive in DockMore versus separate provider web consoles or desktop sync tools.",
    summary:
      "Traditional workflows force teams to juggle separate provider dashboards, inconsistent credentials, and manual download-then-reupload scripts when moving data.",
    leftLabel: "DockMore (BYOS SaaS)",
    rightLabel: "Separate Provider Consoles / Scripts",
    rows: [
      {
        dimension: "Multi-provider visibility",
        left: "Unified explorer + indexed metadata search across R2, S3, and Google Drive",
        right: "Separate logins, consoles, and search bars per provider",
      },
      {
        dimension: "Cross-provider transfers",
        left: "Queued BullMQ background copy/move with destination verification",
        right: "Manual download-and-reupload or custom CLI scripts",
      },
      {
        dimension: "Credential security",
        left: "AES-256-GCM envelope encrypted server-side; never exposed to browser",
        right: "Long-lived keys often stored in local developer dotfiles",
      },
      {
        dimension: "Storage cost model",
        left: "Zero storage markup; pay providers directly + DockMore platform plan",
        right: "Pay providers directly",
      },
      {
        dimension: "Offline desktop sync",
        left: "Out of scope for initial web SaaS release",
        right: "Requires separate desktop sync agents per provider",
      },
    ],
    keyTakeaways: [
      "Use DockMore when you want a browser-based, multi-cloud control plane and reliable server-side transfers without giving up ownership of your buckets or drives.",
      "Use native provider IAM consoles for low-level infrastructure administration such as lifecycle rules or VPC policies.",
    ],
  },
  {
    slug: "cloudflare-r2-vs-amazon-s3",
    title: "Cloudflare R2 vs Amazon S3 Management Workflows",
    headline: "Managing Cloudflare R2 and Amazon S3 together in DockMore",
    description:
      "Understand the practical workflow differences between Cloudflare R2 and Amazon S3 when browsing, uploading, and transferring files.",
    summary:
      "Both Cloudflare R2 and Amazon S3 expose S3-compatible APIs, making them easy to operate side-by-side in DockMore while accounting for their billing and endpoint differences.",
    leftLabel: "Cloudflare R2 in DockMore",
    rightLabel: "Amazon S3 in DockMore",
    rows: [
      {
        dimension: "Authentication",
        left: "Cloudflare R2 S3 API token (Account ID endpoint)",
        right: "AWS IAM Access Key ID & Secret Access Key + Region",
      },
      {
        dimension: "Direct uploads",
        left: "Presigned PUT and multipart uploads",
        right: "Presigned PUT and multipart uploads",
      },
      {
        dimension: "Egress considerations",
        left: "Refer to Cloudflare R2 pricing for egress terms",
        right: "AWS bills internet egress when transferring out of S3",
      },
      {
        dimension: "Quota API",
        left: "Not exposed by S3 API",
        right: "Not exposed by S3 API",
      },
    ],
    keyTakeaways: [
      "DockMore lets you keep archival or AWS-integrated workloads on Amazon S3 while moving distribution assets to Cloudflare R2 with verified background transfers.",
    ],
  },
  {
    slug: "managing-multiple-cloud-accounts",
    title: "Managing Multiple Cloud Accounts",
    headline: "How to organize multiple buckets and drives without merging filesystems",
    description:
      "Why DockMore scopes files by workspace, connection, and provider ID instead of creating a fragile merged virtual filesystem.",
    summary:
      "Combining object stores and hierarchical drives into a single flat folder tree creates naming collisions and silent sync conflicts. DockMore keeps connections explicit while offering a unified search and explorer experience.",
    leftLabel: "DockMore Explicit Connection Model",
    rightLabel: "Merged Virtual Filesystem Claims",
    rows: [
      {
        dimension: "File identity",
        left: "workspaceId + connectionId + providerFileId",
        right: "Ambiguous merged paths prone to collisions",
      },
      {
        dimension: "Quota reporting",
        left: "Shows live quota where API supports it (Google Drive) and marks S3 unavailable",
        right: "Often sums incompatible or estimated quotas",
      },
      {
        dimension: "Disconnection safety",
        left: "Removes DockMore metadata & keys; external files remain untouched",
        right: "Risk of accidental deletion propagation",
      },
    ],
    keyTakeaways: [
      "Explicit connection scoping avoids accidental overwrites and makes cross-account moves predictable and auditable.",
    ],
  },
  {
    slug: "cloud-to-cloud-file-transfer-approaches",
    title: "Cloud-to-Cloud File Transfer Approaches",
    headline: "Background worker transfers vs browser-based or ad-hoc CLI copies",
    description:
      "Compare DockMore's BullMQ background transfer architecture with browser-bound uploads or manual CLI scripts.",
    summary:
      "Browser tabs time out and laptop sleeps interrupt multi-gigabyte copies. DockMore decouples transfers into resilient background jobs.",
    leftLabel: "DockMore BullMQ Worker Transfers",
    rightLabel: "Browser / Manual CLI Transfers",
    rows: [
      {
        dimension: "Execution lifecycle",
        left: "Runs in dedicated worker process independent of HTTP request or open browser tab",
        right: "Stops if browser closes or local machine sleeps",
      },
      {
        dimension: "Move safety",
        left: "Copies, verifies destination metadata, then deletes source; reports partial move on delete error",
        right: "Depends on manual user verification",
      },
      {
        dimension: "Retries & idempotency",
        left: "Idempotency keys + exponential backoff retries + manual retry/cancel",
        right: "Manual restart required on transient failure",
      },
    ],
    keyTakeaways: [
      "Background workers prevent data loss on moves and let you monitor queued, running, completed, and partial-move states in one dashboard.",
    ],
  },
];

export const DEFAULT_FAQS: DefaultFAQSpec[] = [
  {
    category: "BYOS & Storage",
    question: "Does DockMore include or sell cloud storage space?",
    answer:
      "No. DockMore is a Bring Your Own Storage (BYOS) management platform. You connect your own Cloudflare R2, Amazon S3, S3-compatible, or Google Drive accounts and pay your storage providers directly for storage capacity and provider bandwidth.",
  },
  {
    category: "BYOS & Storage",
    question: "Which storage providers are supported right now?",
    answer:
      "DockMore supports Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, Custom S3-Compatible HTTPS endpoints (with SSRF validation), Google Drive, Dropbox, Microsoft OneDrive, and Box.",
  },
  {
    category: "Security",
    question: "How are my API keys and OAuth tokens protected?",
    answer:
      "Storage credentials and OAuth refresh tokens are encrypted server-side using AES-256-GCM envelope encryption bound to your workspace and connection ID. Decrypted credentials are never sent to the browser.",
  },
  {
    category: "Transfers",
    question: "How do cross-provider Move operations prevent data loss?",
    answer:
      "Move jobs first copy the file to the destination provider, verify the destination object metadata (such as size and checksum where supported), and only delete the source file after verification succeeds. If source deletion fails, DockMore reports a partial move so no data is silently lost.",
  },
  {
    category: "Billing & Plans",
    question: "Can I use DockMore without adding a credit card?",
    answer:
      "Yes. You can register and use the Free plan without entering any payment details. Paid plans (Pro and Power) are optional upgrades for higher connection, transfer, file operation, and metadata sync allowances.",
  },
  {
    category: "Billing & Plans",
    question: "What happens to my files if I cancel my subscription or delete my account?",
    answer:
      "Cancelling a subscription or disconnecting a provider never deletes files inside your external cloud storage accounts. Paid plan access continues until the end of your current billing period when cancelled, after which your workspace returns to Free plan limits while preserving your connections and external data.",
  },
  {
    category: "Billing & Plans",
    question: "How do refunds work?",
    answer:
      "Duplicate charges, accidental renewals reported promptly, and verified billing errors are eligible for review under our Refund Policy. Reach out to support with your invoice or payment reference for fast resolution.",
  },
];

export const DEFAULT_HELP_ARTICLES: DefaultHelpArticleSpec[] = [
  {
    slug: "getting-started-with-dockmore-byos",
    title: "Getting Started with DockMore (Bring Your Own Storage)",
    excerpt:
      "How personal workspaces, storage connections, and BYOS billing work on your first day with DockMore.",
    category: "Getting Started",
    tags: ["byos", "workspace", "onboarding"],
    contentHtml:
      "<h2>What DockMore Does</h2><p>DockMore connects to your existing cloud storage accounts so you can browse, upload, download, search, and transfer files from one interface. DockMore never hosts your files in DockMore-owned storage.</p><h2>First Steps</h2><ol><li>Create your free DockMore account (no payment method required).</li><li>Open <strong>Connections</strong> in the sidebar to add Cloudflare R2, Amazon S3, Custom S3-Compatible storage, or Google Drive.</li><li>Browse live folders in <strong>Explorer</strong> or trigger a metadata sync to populate <strong>All Files</strong> and <strong>Search</strong>.</li></ol>",
  },
  {
    slug: "connecting-cloudflare-r2-and-s3",
    title: "Connecting Cloudflare R2, Amazon S3, and Custom S3 Endpoints",
    excerpt:
      "Required IAM/API permissions, CORS requirements for direct presigned uploads, and endpoint security rules.",
    category: "Storage Connections",
    tags: ["s3", "cloudflare-r2", "cors"],
    contentHtml:
      "<h2>Required Permissions</h2><p>Provide an Access Key ID and Secret Access Key with read, write, list, delete, and multipart upload permissions scoped to your target bucket.</p><h2>Bucket CORS for Browser Uploads</h2><p>Direct presigned uploads send file parts straight from your browser to your S3 or R2 bucket. Configure your bucket CORS policy to allow <code>PUT</code>, <code>GET</code>, and <code>HEAD</code> from your DockMore application origin and expose the <code>ETag</code> response header for multipart uploads.</p><h2>Custom S3 Endpoint Security</h2><p>Custom S3 endpoints must use HTTPS and resolve to public IP addresses. Private, loopback, and cloud metadata IP ranges are blocked to prevent SSRF attacks.</p>",
  },
  {
    slug: "connecting-google-drive-oauth",
    title: "Connecting Google Drive Safely via OAuth 2.0",
    excerpt:
      "How DockMore uses OAuth 2.0 with PKCE, why tokens stay server-side, and how incremental sync works.",
    category: "Storage Connections",
    tags: ["google-drive", "oauth", "sync"],
    contentHtml:
      "<h2>OAuth 2.0 + PKCE Flow</h2><p>When you connect Google Drive, DockMore generates a cryptographically signed state token and PKCE challenge. After approval, DockMore encrypts your refresh token using AES-256-GCM envelope encryption.</p><h2>Streaming Uploads &amp; Downloads</h2><p>Because OAuth access tokens are never sent to the browser, Google Drive uploads and downloads stream through DockMore's authenticated API endpoints.</p><h2>Incremental Metadata Sync</h2><p>Google Drive connections support incremental change tracking using Drive Changes API page tokens so refreshes only update modified metadata.</p>",
  },
  {
    slug: "cross-provider-transfers-and-moves",
    title: "Understanding Cross-Provider Copies, Moves, and Partial Moves",
    excerpt:
      "How BullMQ background workers execute transfers, verify destinations, and handle errors safely.",
    category: "Transfers",
    tags: ["transfers", "bullmq", "verification"],
    contentHtml:
      "<h2>Asynchronous Background Execution</h2><p>All cross-provider transfers are queued in Redis and processed by dedicated BullMQ workers so large transfers do not time out in your browser.</p><h2>Verification Before Deletion</h2><p>For <strong>Move</strong> jobs, DockMore copies the object to the destination connection, verifies destination metadata, and only then deletes the source file. If source deletion fails, the job is marked as a <strong>partial move</strong> so you can safely inspect both locations.</p>",
  },
];
