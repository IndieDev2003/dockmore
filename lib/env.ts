import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  MONGODB_URI: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  AUTH_GOOGLE_CLIENT_ID: z.string().optional(),
  AUTH_GOOGLE_CLIENT_SECRET: z.string().optional(),
  AUTH_GITHUB_CLIENT_ID: z.string().optional(),
  AUTH_GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  AUTH_MICROSOFT_CLIENT_ID: z.string().optional(),
  AUTH_MICROSOFT_CLIENT_SECRET: z.string().optional(),
  AUTH_MICROSOFT_TENANT_ID: z.string().optional(),
  AUTH_CLOUDFLARE_CLIENT_ID: z.string().optional(),
  AUTH_CLOUDFLARE_CLIENT_SECRET: z.string().optional(),
  AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: z.preprocess(
    emptyToUndefined,
    z.enum(["client_secret_basic", "client_secret_post", "none"]).optional(),
  ),
  CLOUDFLARE_CLIENT_ID: z.string().optional(),
  CLOUDFLARE_CLIENT_SECRET: z.string().optional(),
  CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: z.preprocess(
    emptyToUndefined,
    z.enum(["client_secret_basic", "client_secret_post", "none"]).optional(),
  ),
  CLOUDFLARE_OAUTH_SCOPES: z.string().optional(),
  REDIS_URL: z.string().min(1).optional(),
  TRANSFER_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(3),
  CREDENTIAL_ENCRYPTION_KEY: z.string().min(1).optional(),
  CREDENTIAL_KEY_VERSION: z.string().min(1).default("v1"),
  CREDENTIAL_ENCRYPTION_KEYS: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  DROPBOX_CLIENT_ID: z.string().optional(),
  DROPBOX_CLIENT_SECRET: z.string().optional(),
  DROPBOX_REDIRECT_URI: z.string().optional(),
  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_TENANT_ID: z.string().default("common"),
  MICROSOFT_REDIRECT_URI: z.string().optional(),
  BOX_CLIENT_ID: z.string().optional(),
  BOX_CLIENT_SECRET: z.string().optional(),
  BOX_REDIRECT_URI: z.string().optional(),
  ALLOW_PRIVATE_S3_ENDPOINTS: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"])
      .optional()
      .transform((v) => v === "true"),
  ),
  BILLING_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["stripe", "payu"]).optional()),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_PRO_MONTHLY: z.string().optional(),
  STRIPE_PRICE_PRO_YEARLY: z.string().optional(),
  STRIPE_PRICE_POWER_MONTHLY: z.string().optional(),
  STRIPE_PRICE_POWER_YEARLY: z.string().optional(),
  PAYU_MERCHANT_KEY: z.string().optional(),
  PAYU_MERCHANT_SALT: z.string().optional(),
  PAYU_ENV: z.preprocess(emptyToUndefined, z.enum(["test", "live"]).optional()),
  PAYU_WEBHOOK_SECRET: z.string().optional(),
  PAYU_CURRENCY: z.string().optional(),
  PAYU_PAYMENT_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  PAYU_INFO_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  PAYU_AMOUNT_PRO_MONTHLY: z.string().optional(),
  PAYU_AMOUNT_PRO_YEARLY: z.string().optional(),
  PAYU_AMOUNT_POWER_MONTHLY: z.string().optional(),
  PAYU_AMOUNT_POWER_YEARLY: z.string().optional(),
  BILLING_GRACE_PERIOD_DAYS: z.coerce.number().int().min(0).max(30).default(5),
  DOCKMORE_ADMIN_EMAILS: z.string().optional(),
  STORAGE_WEBHOOK_SECRET: z.string().optional(),

  // Configurable business & compliance display fields (never fabricate legal IDs)
  NEXT_PUBLIC_BUSINESS_LEGAL_NAME: z.string().optional(),
  NEXT_PUBLIC_SUPPORT_EMAIL: z.string().optional(),
  NEXT_PUBLIC_BUSINESS_ADDRESS: z.string().optional(),
  NEXT_PUBLIC_SUPPORT_HOURS: z.string().optional(),

  // Server-only Cloudflare Workers AI configuration (never expose to browser)
  AI_DEFAULT_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["cloudflare_workers_ai"]).optional()),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  CLOUDFLARE_AI_API_TOKEN: z.string().optional(),
  CLOUDFLARE_AI_DEFAULT_MODEL: z.string().optional(),
  CLOUDFLARE_AI_GATEWAY_ID: z.string().optional(),
  CLOUDFLARE_AI_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),

  // Production hardening & monitoring (server-only)
  REDIS_PASSWORD: z.string().optional(),
  ERROR_REPORTING_WEBHOOK_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),

  // Transactional email (Resend — server-only)
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),
  EMAIL_VERIFICATION_REQUIRED: z.preprocess(
    emptyToUndefined,
    z
      .enum(["true", "false"])
      .optional()
      .transform((v) => v === "true"),
  ),

  // Optional Search Console site verification tokens
  GOOGLE_SITE_VERIFICATION: z.string().optional(),
  BING_SITE_VERIFICATION: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) {
    return cachedEnv;
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid environment configuration: ${parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function requireEnv(key: "MONGODB_URI" | "BETTER_AUTH_SECRET" | "REDIS_URL"): string {
  const value = process.env[key];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}
