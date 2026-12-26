import { SITE_CONFIG } from "@/config/site";

export const DOCKMORE_OAUTH_SCOPES = {
  "connections:read": "List connected storage accounts and supported provider capabilities.",
  "connections:write": "Create, update, validate, or disconnect storage connections.",
  "files:read": "Browse files, folders, previews, and download metadata inside a workspace.",
  "files:write": "Create folders, upload, rename, copy, move, or delete files.",
  "transfers:write": "Queue, retry, or cancel cross-provider copy and move transfer jobs.",
  "search:read": "Search indexed file metadata across connected storage providers.",
  "usage:read": "Inspect workspace usage allowances, quotas, and processing history.",
  "billing:read": "View active plans, subscription status, payments, and invoices.",
  "cloudflare:r2:read": "Inspect Cloudflare accounts, R2 buckets, and live bucket usage metrics.",
  "cloudflare:r2:write": "Create Cloudflare R2 buckets via the connected Cloudflare OAuth account.",
} as const;

export type DockMoreOAuthScope = keyof typeof DOCKMORE_OAUTH_SCOPES;

const ERROR_RESPONSES = {
  "400": {
    description: "Validation or malformed request error",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiErrorResponse" },
      },
    },
  },
  "401": {
    description: "Authentication required or session expired",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiErrorResponse" },
      },
    },
  },
  "404": {
    description: "Requested resource or endpoint was not found",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiErrorResponse" },
      },
    },
  },
  "429": {
    description: "Plan quota or rate limit exceeded",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiErrorResponse" },
      },
    },
  },
} as const;

export function buildOpenApiSpec(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");

  return {
    openapi: "3.1.0",
    info: {
      title: "DockMore API",
      version: "1.0.0",
      summary: "Bring Your Own Storage (BYOS) multi-cloud management API",
      description:
        "Programmatic REST API for DockMore. Manage connected S3-compatible buckets (Cloudflare R2, Amazon S3, Backblaze B2, Wasabi, DigitalOcean Spaces, Custom S3) and OAuth cloud drives (Google Drive, Dropbox, OneDrive, Box), browse and search indexed metadata, queue verified cross-provider transfers, and inspect usage and Cloudflare R2 buckets.",
      contact: {
        name: `${SITE_CONFIG.brandName} Support`,
        email: SITE_CONFIG.supportEmail,
        url: `${normalizedBase}/support`,
      },
      termsOfService: `${normalizedBase}/terms`,
    },
    servers: [
      {
        url: normalizedBase,
        description: "DockMore API Server",
      },
    ],
    tags: [
      { name: "System", description: "Public health and discovery endpoints." },
      { name: "Auth", description: "Configured OAuth 2.0 sign-in providers." },
      { name: "Billing", description: "Public plan definitions and subscription allowances." },
      { name: "Workspace", description: "Authenticated workspace overview and usage metrics." },
      { name: "Connections", description: "Connected cloud storage accounts and catalog." },
      { name: "Files", description: "File browsing and unified metadata search." },
      { name: "Transfers", description: "Background BullMQ cross-provider copy/move jobs." },
      { name: "Cloudflare R2", description: "Cloudflare R2 Control Plane OAuth operations." },
    ],
    components: {
      securitySchemes: {
        oauth2: {
          type: "oauth2",
          description:
            "OAuth 2.0 Authorization Code flow with PKCE (S256). Discover metadata at /.well-known/oauth-authorization-server and /.well-known/oauth-protected-resource.",
          flows: {
            authorizationCode: {
              authorizationUrl: `${normalizedBase}/api/auth/sign-in/social`,
              tokenUrl: `${normalizedBase}/api/auth/get-session`,
              scopes: DOCKMORE_OAUTH_SCOPES,
            },
          },
        },
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "better-auth.session_token",
          description: "Verified Better Auth server session cookie.",
        },
      },
      schemas: {
        ApiErrorResponse: {
          type: "object",
          required: ["ok", "error"],
          properties: {
            ok: { type: "boolean", const: false },
            error: {
              type: "object",
              required: ["code", "message", "category"],
              properties: {
                code: { type: "string", example: "UNAUTHENTICATED" },
                message: { type: "string", example: "Authentication required" },
                category: { type: "string", example: "authentication" },
                resolution: {
                  type: "string",
                  example:
                    "Authenticate via /.well-known/oauth-authorization-server or send a valid session cookie.",
                },
                details: { type: "object", additionalProperties: true },
              },
            },
          },
        },
        HealthResponse: {
          type: "object",
          required: ["ok", "service", "timestamp", "checks"],
          properties: {
            ok: { type: "boolean" },
            service: { type: "string", const: "dockmore" },
            timestamp: { type: "string", format: "date-time" },
            uptimeSeconds: { type: "integer" },
            latencyMs: { type: "integer" },
            memory: {
              type: "object",
              properties: {
                rssMb: { type: "integer" },
                heapUsedMb: { type: "integer" },
              },
            },
            checks: {
              type: "object",
              properties: {
                database: { type: "string", enum: ["ok", "unconfigured", "error"] },
                redis: { type: "string" },
                redisLatencyMs: { type: ["integer", "null"] },
                redisConfigured: { type: "boolean" },
              },
            },
          },
        },
        PlanDefinition: {
          type: "object",
          required: ["code", "name", "monthlyPrice", "yearlyPrice", "currency", "limits"],
          properties: {
            code: { type: "string", enum: ["free", "pro", "power"] },
            name: { type: "string" },
            description: { type: "string" },
            monthlyPrice: { type: "number" },
            yearlyPrice: { type: "number" },
            currency: { type: "string", example: "USD" },
            limits: { type: "object", additionalProperties: true },
            features: { type: "object", additionalProperties: { type: "boolean" } },
          },
        },
        AuthProvider: {
          type: "object",
          required: ["id", "name"],
          properties: {
            id: { type: "string", enum: ["google", "github", "microsoft", "cloudflare"] },
            name: { type: "string" },
          },
        },
        StorageConnection: {
          type: "object",
          required: ["id", "provider", "name", "status", "authType"],
          properties: {
            id: { type: "string" },
            provider: { type: "string" },
            name: { type: "string" },
            status: {
              type: "string",
              enum: ["active", "expired", "error", "disconnected", "reauthorization_required"],
            },
            authType: { type: "string", enum: ["credentials", "oauth"] },
            providerConfig: { type: "object", additionalProperties: true },
            capabilities: { type: "object", additionalProperties: { type: "boolean" } },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        FileItem: {
          type: "object",
          required: ["id", "name", "isFolder"],
          properties: {
            id: { type: "string" },
            connectionId: { type: "string" },
            provider: { type: "string" },
            name: { type: "string" },
            path: { type: "string" },
            mimeType: { type: "string" },
            size: { type: "integer" },
            isFolder: { type: "boolean" },
            modifiedAt: { type: "string", format: "date-time" },
          },
        },
        TransferJob: {
          type: "object",
          required: ["id", "operation", "status"],
          properties: {
            id: { type: "string" },
            operation: { type: "string", enum: ["copy", "move"] },
            status: {
              type: "string",
              enum: [
                "queued",
                "running",
                "verifying",
                "completed",
                "partial_move",
                "failed",
                "cancelled",
              ],
            },
            sourceConnectionId: { type: "string" },
            destinationConnectionId: { type: "string" },
            bytesProcessed: { type: "integer" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        UsageSummary: {
          type: "object",
          properties: {
            planCode: { type: "string" },
            period: { type: "string" },
            metrics: { type: "object", additionalProperties: true },
          },
        },
        CloudflareStatus: {
          type: "object",
          required: ["configured", "connected", "accounts"],
          properties: {
            configured: { type: "boolean" },
            connected: { type: "boolean" },
            email: { type: "string" },
            accounts: {
              type: "array",
              items: {
                type: "object",
                required: ["id", "name"],
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  type: { type: "string" },
                },
              },
            },
            accountLoadError: { type: "string" },
          },
        },
        CloudflareBucket: {
          type: "object",
          required: ["name", "s3Endpoint"],
          properties: {
            name: { type: "string" },
            creationDate: { type: "string", format: "date-time" },
            location: { type: "string" },
            storageClass: { type: "string", enum: ["Standard", "InfrequentAccess"] },
            jurisdiction: { type: "string", enum: ["default", "eu", "fedramp"] },
            s3Endpoint: { type: "string", format: "uri" },
          },
        },
      },
    },
    paths: {
      "/api/v1/health": {
        get: {
          operationId: "getHealth",
          tags: ["System"],
          summary: "Check service health",
          description:
            "Public health check returning MongoDB and Redis connectivity status, uptime, and memory usage.",
          security: [],
          responses: {
            "200": {
              description: "Service healthy",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } },
              },
            },
            "503": {
              description: "Database or Redis degraded",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } },
              },
            },
          },
        },
      },
      "/api/v1/billing/plans": {
        get: {
          operationId: "listPlans",
          tags: ["Billing"],
          summary: "List active subscription plans",
          description:
            "Public endpoint returning active DockMore subscription plans (Free, Pro, Power), pricing, and usage limits.",
          security: [],
          responses: {
            "200": {
              description: "Active plans",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["ok", "data"],
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          plans: {
                            type: "array",
                            items: { $ref: "#/components/schemas/PlanDefinition" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/v1/auth/providers": {
        get: {
          operationId: "listAuthProviders",
          tags: ["Auth"],
          summary: "List enabled social OAuth providers",
          description:
            "Public endpoint returning configured social sign-in OAuth providers (no client IDs or secrets exposed).",
          security: [],
          responses: {
            "200": {
              description: "Configured OAuth providers",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["ok", "data"],
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          providers: {
                            type: "array",
                            items: { $ref: "#/components/schemas/AuthProvider" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/v1/dashboard": {
        get: {
          operationId: "getDashboard",
          tags: ["Workspace"],
          summary: "Get authenticated workspace dashboard",
          description:
            "Returns summary statistics for connected accounts, indexed files, recent transfers, and plan usage.",
          security: [{ oauth2: ["usage:read", "connections:read"] }, { sessionCookie: [] }],
          responses: {
            "200": {
              description: "Dashboard summary",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/connections": {
        get: {
          operationId: "listConnections",
          tags: ["Connections"],
          summary: "List connected storage accounts",
          description:
            "Returns all workspace-scoped storage connections with sanitized metadata and provider capabilities (credentials are never returned).",
          security: [{ oauth2: ["connections:read"] }, { sessionCookie: [] }],
          responses: {
            "200": {
              description: "Workspace storage connections",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          connections: {
                            type: "array",
                            items: { $ref: "#/components/schemas/StorageConnection" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
        post: {
          operationId: "createConnection",
          tags: ["Connections"],
          summary: "Connect an S3-compatible storage bucket",
          description:
            "Validates SSRF rules and bucket connectivity, then stores credentials under AES-256-GCM envelope encryption.",
          security: [{ oauth2: ["connections:write"] }, { sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["provider", "name", "config"],
                  properties: {
                    provider: { type: "string", enum: ["s3"] },
                    name: { type: "string" },
                    config: {
                      type: "object",
                      required: [
                        "preset",
                        "endpoint",
                        "region",
                        "bucket",
                        "accessKeyId",
                        "secretAccessKey",
                      ],
                      properties: {
                        preset: {
                          type: "string",
                          enum: [
                            "cloudflare_r2",
                            "aws_s3",
                            "backblaze_b2",
                            "wasabi",
                            "digitalocean_spaces",
                            "custom_s3",
                          ],
                        },
                        endpoint: { type: "string", format: "uri" },
                        region: { type: "string" },
                        bucket: { type: "string" },
                        accessKeyId: { type: "string" },
                        secretAccessKey: { type: "string" },
                        forcePathStyle: { type: "boolean" },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Connection created",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          connection: { $ref: "#/components/schemas/StorageConnection" },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/connections/providers": {
        get: {
          operationId: "listStorageProviders",
          tags: ["Connections"],
          summary: "List supported storage provider catalog",
          description:
            "Returns the catalog of supported S3-compatible presets and OAuth cloud drive providers with configuration status.",
          security: [{ oauth2: ["connections:read"] }, { sessionCookie: [] }],
          responses: {
            "200": {
              description: "Storage provider catalog",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/files": {
        get: {
          operationId: "listFiles",
          tags: ["Files"],
          summary: "List files in a storage connection",
          description:
            "Lists files and folders for a workspace-scoped connection (or indexed files when browsing across connections).",
          security: [{ oauth2: ["files:read"] }, { sessionCookie: [] }],
          parameters: [
            {
              name: "connectionId",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "Target storage connection ID.",
            },
            {
              name: "folderId",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "Folder ID or S3 key prefix.",
            },
            {
              name: "cursor",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "Pagination cursor from previous response.",
            },
          ],
          responses: {
            "200": {
              description: "Listed files and folders",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          items: {
                            type: "array",
                            items: { $ref: "#/components/schemas/FileItem" },
                          },
                          nextCursor: { type: ["string", "null"] },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/search": {
        get: {
          operationId: "searchFiles",
          tags: ["Files"],
          summary: "Search indexed file metadata",
          description:
            "Searches workspace-isolated metadata cache (names, MIME types, sizes, providers, and modified dates).",
          security: [{ oauth2: ["search:read"] }, { sessionCookie: [] }],
          parameters: [
            {
              name: "q",
              in: "query",
              required: true,
              schema: { type: "string" },
              description: "Search query string.",
            },
            {
              name: "provider",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "Filter by storage provider slug.",
            },
            {
              name: "connectionId",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "Filter by connection ID.",
            },
          ],
          responses: {
            "200": {
              description: "Matching indexed files",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          items: {
                            type: "array",
                            items: { $ref: "#/components/schemas/FileItem" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/transfers": {
        get: {
          operationId: "listTransfers",
          tags: ["Transfers"],
          summary: "List transfer jobs",
          description:
            "Lists queued, active, completed, partial_move, failed, and cancelled transfer jobs in the workspace.",
          security: [{ oauth2: ["usage:read"] }, { sessionCookie: [] }],
          responses: {
            "200": {
              description: "Transfer jobs",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          transfers: {
                            type: "array",
                            items: { $ref: "#/components/schemas/TransferJob" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
        post: {
          operationId: "createTransfer",
          tags: ["Transfers"],
          summary: "Queue a cross-provider copy or move",
          description:
            "Queues a BullMQ background transfer job. Move operations verify destination metadata before deleting the source file.",
          security: [{ oauth2: ["transfers:write"] }, { sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "operation",
                    "sourceConnectionId",
                    "sourceFileId",
                    "destinationConnectionId",
                  ],
                  properties: {
                    operation: { type: "string", enum: ["copy", "move"] },
                    sourceConnectionId: { type: "string" },
                    sourceFileId: { type: "string" },
                    destinationConnectionId: { type: "string" },
                    destinationFolderId: { type: "string" },
                    newName: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Transfer queued",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          transfer: { $ref: "#/components/schemas/TransferJob" },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/usage": {
        get: {
          operationId: "getUsage",
          tags: ["Workspace"],
          summary: "Get workspace usage and entitlements",
          description:
            "Returns DockMore platform usage counters (connections, transfer jobs, transfer bytes processed, operations, syncs) and remaining allowances.",
          security: [{ oauth2: ["usage:read"] }, { sessionCookie: [] }],
          responses: {
            "200": {
              description: "Usage summary",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: { $ref: "#/components/schemas/UsageSummary" },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/cloudflare/status": {
        get: {
          operationId: "getCloudflareStatus",
          tags: ["Cloudflare R2"],
          summary: "Get Cloudflare R2 Control Plane OAuth status",
          description:
            "Returns whether Cloudflare OAuth is configured and connected for the current user, along with discovered Cloudflare accounts.",
          security: [{ oauth2: ["cloudflare:r2:read"] }, { sessionCookie: [] }],
          responses: {
            "200": {
              description: "Cloudflare OAuth status",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: { $ref: "#/components/schemas/CloudflareStatus" },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
      "/api/v1/cloudflare/buckets": {
        get: {
          operationId: "listCloudflareBuckets",
          tags: ["Cloudflare R2"],
          summary: "List Cloudflare R2 buckets",
          description:
            "Lists R2 buckets for a connected Cloudflare account, optionally including live object and storage byte usage.",
          security: [{ oauth2: ["cloudflare:r2:read"] }, { sessionCookie: [] }],
          parameters: [
            {
              name: "accountId",
              in: "query",
              required: true,
              schema: { type: "string" },
              description: "Cloudflare account ID.",
            },
            {
              name: "includeUsage",
              in: "query",
              required: false,
              schema: { type: "boolean" },
              description: "When true, fetches live object/byte usage per bucket.",
            },
          ],
          responses: {
            "200": {
              description: "Cloudflare R2 buckets",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          accountId: { type: "string" },
                          s3Endpoint: { type: "string", format: "uri" },
                          buckets: {
                            type: "array",
                            items: { $ref: "#/components/schemas/CloudflareBucket" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
        post: {
          operationId: "createCloudflareBucket",
          tags: ["Cloudflare R2"],
          summary: "Create a Cloudflare R2 bucket",
          description:
            "Provisions a new R2 bucket in the connected Cloudflare account via the Cloudflare REST v4 API.",
          security: [{ oauth2: ["cloudflare:r2:write"] }, { sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["accountId", "name"],
                  properties: {
                    accountId: { type: "string" },
                    name: {
                      type: "string",
                      pattern: "^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$",
                    },
                    locationHint: {
                      type: "string",
                      enum: ["wnam", "enam", "weur", "eeur", "apac", "oc"],
                    },
                    storageClass: { type: "string", enum: ["Standard", "InfrequentAccess"] },
                    jurisdiction: { type: "string", enum: ["default", "eu", "fedramp"] },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Bucket created",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", const: true },
                      data: {
                        type: "object",
                        properties: {
                          bucket: { $ref: "#/components/schemas/CloudflareBucket" },
                          s3Endpoint: { type: "string", format: "uri" },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...ERROR_RESPONSES,
          },
        },
      },
    },
  };
}

export function buildApiCatalog(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return {
    linkset: [
      {
        anchor: `${normalizedBase}/api/v1`,
        "service-desc": [
          {
            href: `${normalizedBase}/openapi.json`,
            type: "application/openapi+json",
          },
        ],
        "service-doc": [
          {
            href: `${normalizedBase}/docs`,
            type: "text/html",
          },
        ],
        status: [
          {
            href: `${normalizedBase}/api/v1/health`,
            type: "application/json",
          },
        ],
        describedby: [
          {
            href: `${normalizedBase}/llms.txt`,
            type: "text/markdown",
          },
        ],
      },
    ],
  };
}

export function buildOAuthProtectedResourceMetadata(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return {
    resource: normalizedBase,
    authorization_servers: [normalizedBase],
    scopes_supported: Object.keys(DOCKMORE_OAUTH_SCOPES),
    bearer_methods_supported: ["header"],
    resource_documentation: `${normalizedBase}/docs`,
  };
}

export function buildOAuthAuthorizationServerMetadata(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return {
    issuer: normalizedBase,
    authorization_endpoint: `${normalizedBase}/api/auth/sign-in/social`,
    token_endpoint: `${normalizedBase}/api/auth/get-session`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: Object.keys(DOCKMORE_OAUTH_SCOPES),
    service_documentation: `${normalizedBase}/docs`,
  };
}
