import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  MONGODB_URI: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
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
  CLOUDFLARE_CLIENT_ID: z.string().optional(),
  CLOUDFLARE_CLIENT_SECRET: z.string().optional(),
  CLOUDFLARE_OAUTH_SCOPES: z.string().optional(),
  REDIS_URL: z.string().min(1).optional(),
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
  ALLOW_PRIVATE_S3_ENDPOINTS: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  BILLING_PROVIDER: z.enum(["stripe", "razorpay"]).optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_PRO_MONTHLY: z.string().optional(),
  STRIPE_PRICE_PRO_YEARLY: z.string().optional(),
  STRIPE_PRICE_POWER_MONTHLY: z.string().optional(),
  STRIPE_PRICE_POWER_YEARLY: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_PLAN_PRO_MONTHLY: z.string().optional(),
  RAZORPAY_PLAN_PRO_YEARLY: z.string().optional(),
  RAZORPAY_PLAN_POWER_MONTHLY: z.string().optional(),
  RAZORPAY_PLAN_POWER_YEARLY: z.string().optional(),
  BILLING_GRACE_PERIOD_DAYS: z.coerce.number().int().min(0).max(30).default(5),
  DOCKMORE_ADMIN_EMAILS: z.string().optional(),
  STORAGE_WEBHOOK_SECRET: z.string().optional(),

  // Configurable business & compliance display fields (never fabricate legal IDs)
  NEXT_PUBLIC_BUSINESS_LEGAL_NAME: z.string().optional(),
  NEXT_PUBLIC_SUPPORT_EMAIL: z.string().optional(),
  NEXT_PUBLIC_BUSINESS_ADDRESS: z.string().optional(),
  NEXT_PUBLIC_SUPPORT_HOURS: z.string().optional(),

  // Server-only AI provider credentials & defaults (never expose to browser)
  AI_DEFAULT_PROVIDER: z.enum(["openai", "anthropic", "gemini"]).optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().optional(),
  OPENAI_DEFAULT_MODEL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_DEFAULT_MODEL: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_DEFAULT_MODEL: z.string().optional(),

  // Production hardening & monitoring (server-only)
  REDIS_PASSWORD: z.string().optional(),
  ERROR_REPORTING_WEBHOOK_URL: z.string().url().optional(),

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
