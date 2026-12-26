import crypto from "node:crypto";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins";
import { buildBetterAuthSocialProviders } from "@/lib/auth/oauth-config";
import { getAuthProviderLabel } from "@/lib/auth/oauth-providers";
import { buildBetterAuthStorageOAuthConfigs } from "@/lib/auth/storage-oauth";
import {
  BETTER_AUTH_STORAGE_PROVIDER_IDS,
  isBetterAuthStorageProviderId,
} from "@/lib/auth/storage-oauth-providers";
import { getMongoDb } from "@/lib/db/mongo-client";
import { connectDB } from "@/lib/db/mongoose";
import { isResendConfigured, sendEmail } from "@/lib/email/resend";
import { buildResetPasswordTemplate, buildVerifyEmailTemplate } from "@/lib/email/templates";
import { logger } from "@/lib/logger";
import { ActivityLogModel } from "@/models/activity-log.model";
import { FavoriteModel } from "@/models/favorite.model";
import { FileCacheModel } from "@/models/file-cache.model";
import { NotificationModel } from "@/models/notification.model";
import { RecentFileModel } from "@/models/recent-file.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { SubscriptionModel } from "@/models/subscription.model";
import { SyncJobModel } from "@/models/sync-job.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { UploadSessionModel } from "@/models/upload-session.model";
import { UsageAggregationModel } from "@/models/usage-aggregation.model";
import { UsageRecordModel } from "@/models/usage-record.model";
import { UserPreferenceModel } from "@/models/user-preference.model";
import { UserProfileModel } from "@/models/user-profile.model";
import { WebhookSubscriptionModel } from "@/models/webhook-subscription.model";
import { WorkspaceModel } from "@/models/workspace.model";
import { createNotification } from "@/modules/notifications/notification.service";
import { ensureUserBootstrap } from "@/modules/workspaces/workspace.service";

async function notifyAccountChange(params: {
  userId: string;
  providerId: string;
  action: "linked" | "unlinked";
}): Promise<void> {
  if (params.providerId === "credential" || isBetterAuthStorageProviderId(params.providerId)) {
    return;
  }
  try {
    await connectDB();
    const workspace = await WorkspaceModel.findOne({
      ownerId: params.userId,
      type: "personal",
    });
    if (!workspace) {
      return;
    }
    const label = getAuthProviderLabel(params.providerId);
    if (params.action === "linked") {
      await createNotification({
        ownerId: params.userId,
        workspaceId: workspace._id,
        type: "security_oauth_linked",
        title: `${label} account linked`,
        message: `Your ${label} account can now be used to sign in to DockMore.`,
        severity: "info",
        actionUrl: "/settings?tab=security",
      });
    } else {
      await createNotification({
        ownerId: params.userId,
        workspaceId: workspace._id,
        type: "security_oauth_unlinked",
        title: `${label} account unlinked`,
        message: `Your ${label} account was unlinked from your DockMore sign-in methods.`,
        severity: "warning",
        actionUrl: "/settings?tab=security",
      });
    }
  } catch (error) {
    logger.warn("Failed to record OAuth account security notification", {
      userId: params.userId,
      providerId: params.providerId,
      action: params.action,
      error,
    });
  }
}

const AUTH_CONFIG_VERSION = "2026-12-22-oauth-v3";

function computeAuthConfigFingerprint(): string {
  const keys = [
    "BETTER_AUTH_URL",
    "NEXT_PUBLIC_APP_URL",
    "BETTER_AUTH_SECRET",
    "AUTH_GOOGLE_CLIENT_ID",
    "AUTH_GOOGLE_CLIENT_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "AUTH_GITHUB_CLIENT_ID",
    "AUTH_GITHUB_CLIENT_SECRET",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "AUTH_MICROSOFT_CLIENT_ID",
    "AUTH_MICROSOFT_CLIENT_SECRET",
    "AUTH_MICROSOFT_TENANT_ID",
    "MICROSOFT_CLIENT_ID",
    "MICROSOFT_CLIENT_SECRET",
    "MICROSOFT_TENANT_ID",
    "AUTH_CLOUDFLARE_CLIENT_ID",
    "AUTH_CLOUDFLARE_CLIENT_SECRET",
    "AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD",
    "CLOUDFLARE_CLIENT_ID",
    "CLOUDFLARE_CLIENT_SECRET",
    "CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD",
    "CLOUDFLARE_OAUTH_SCOPES",
    "DROPBOX_CLIENT_ID",
    "DROPBOX_CLIENT_SECRET",
    "BOX_CLIENT_ID",
    "BOX_CLIENT_SECRET",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "EMAIL_REPLY_TO",
    "EMAIL_VERIFICATION_REQUIRED",
  ] as const;

  const digest = crypto.createHash("sha256");
  digest.update(AUTH_CONFIG_VERSION);
  for (const key of keys) {
    digest.update(`|${key}=${process.env[key]?.trim() ?? ""}`);
  }
  return digest.digest("hex");
}

async function createAuthInstance() {
  const db = await getMongoDb();
  const baseURL =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "http://localhost:3000";
  const trustedOrigins = ["dockmore://*", "dockmore-dev://*"];
  for (const candidate of [
    baseURL,
    process.env.NEXT_PUBLIC_APP_URL?.trim(),
    ...(process.env.NODE_ENV !== "production"
      ? ["http://localhost:3000", "http://127.0.0.1:3000"]
      : []),
  ]) {
    if (candidate && !trustedOrigins.includes(candidate)) {
      trustedOrigins.push(candidate);
    }
  }

  return betterAuth({
    appName: "DockMore",
    baseURL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins,
    database: mongodbAdapter(db),
    socialProviders: buildBetterAuthSocialProviders(),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      requireEmailVerification: process.env.EMAIL_VERIFICATION_REQUIRED === "true",
      async sendResetPassword({ user, url }) {
        await sendEmail({
          to: user.email,
          ...buildResetPasswordTemplate({ name: user.name, url }),
          tags: [{ name: "category", value: "password_reset" }],
        });
        // Never log raw reset tokens in production logs.
        logger.info("Password reset requested", {
          userId: user.id,
          email: user.email,
          ...(process.env.NODE_ENV !== "production" ? { resetUrl: url } : {}),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: isResendConfigured(),
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user, url }) {
        await sendEmail({
          to: user.email,
          ...buildVerifyEmailTemplate({ name: user.name, url }),
          tags: [{ name: "category", value: "email_verification" }],
        });
        logger.info("Email verification requested", {
          userId: user.id,
          email: user.email,
          ...(process.env.NODE_ENV !== "production" ? { verifyUrl: url } : {}),
        });
      },
    },
    account: {
      encryptOAuthTokens: true,
      updateAccountOnSignIn: true,
      accountLinking: {
        enabled: true,
        trustedProviders: [
          "google",
          "github",
          "microsoft",
          "cloudflare",
          ...BETTER_AUTH_STORAGE_PROVIDER_IDS,
        ],
        requireLocalEmailVerified: false,
        allowDifferentEmails: true,
        allowUnlinkingAll: false,
        updateUserInfoOnLink: false,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/social") {
          const provider = (ctx.body as { provider?: unknown } | undefined)?.provider;
          if (typeof provider === "string" && isBetterAuthStorageProviderId(provider)) {
            throw new APIError("BAD_REQUEST", {
              code: "STORAGE_PROVIDER_SIGNIN_NOT_ALLOWED",
              message:
                "Storage OAuth providers cannot be used to sign in. Connect them from Storage Connections instead.",
            });
          }
        }

        if (ctx.path === "/unlink-account") {
          const accountId = (ctx.body as { accountId?: unknown } | undefined)?.accountId;
          if (typeof accountId === "string") {
            const sessionData = await getSessionFromCtx(ctx);
            if (sessionData?.user?.id) {
              const accounts = await ctx.context.internalAdapter.findAccounts(sessionData.user.id);
              const target = accounts.find((acc) => acc.id === accountId);
              if (target && !isBetterAuthStorageProviderId(target.providerId)) {
                const signInAccounts = accounts.filter(
                  (acc) => !isBetterAuthStorageProviderId(acc.providerId),
                );
                if (signInAccounts.length <= 1) {
                  throw new APIError("BAD_REQUEST", {
                    code: "FAILED_TO_UNLINK_LAST_ACCOUNT",
                    message:
                      "You cannot unlink your only sign-in method. Set a password or link another provider first.",
                  });
                }
              }
            }
          }
        }
      }),
    },
    onAPIError: {
      errorURL: "/login",
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            try {
              await ensureUserBootstrap({
                id: user.id,
                name: user.name ?? "",
                email: user.email,
              });
            } catch (error) {
              logger.error("Failed to bootstrap workspace for new user", {
                userId: user.id,
                error,
              });
            }
          },
        },
      },
      account: {
        create: {
          after: async (account) => {
            await notifyAccountChange({
              userId: account.userId,
              providerId: account.providerId,
              action: "linked",
            });
          },
        },
        delete: {
          after: async (account) => {
            await notifyAccountChange({
              userId: account.userId,
              providerId: account.providerId,
              action: "unlinked",
            });
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh daily
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60, // 5 minutes
      },
    },
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          // Remove DockMore application metadata only; NEVER delete user files from cloud providers.
          // Payment and Invoice records are retained for accounting compliance.
          try {
            await connectDB();
            await Promise.all([
              StorageConnectionModel.deleteMany({ userId: user.id }),
              FileCacheModel.deleteMany({ userId: user.id }),
              FavoriteModel.deleteMany({ userId: user.id }),
              RecentFileModel.deleteMany({ userId: user.id }),
              TransferJobModel.deleteMany({ userId: user.id }),
              UploadSessionModel.deleteMany({ userId: user.id }),
              SyncJobModel.deleteMany({ userId: user.id }),
              ActivityLogModel.deleteMany({ userId: user.id }),
              UserPreferenceModel.deleteMany({ userId: user.id }),
              WebhookSubscriptionModel.deleteMany({ userId: user.id }),
              NotificationModel.deleteMany({ ownerId: user.id }),
              UsageRecordModel.deleteMany({ ownerId: user.id }),
              UsageAggregationModel.deleteMany({ ownerId: user.id }),
              SubscriptionModel.deleteMany({ ownerId: user.id }),
              WorkspaceModel.deleteMany({ ownerId: user.id }),
              UserProfileModel.deleteMany({ userId: user.id }),
            ]);
            logger.info("Cleaned up DockMore records for deleted user", { userId: user.id });
          } catch (error) {
            logger.error("Error cleaning up DockMore records on user deletion", {
              userId: user.id,
              error,
            });
          }
        },
      },
    },
    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
    },
    plugins: [
      expo(),
      genericOAuth({
        config: buildBetterAuthStorageOAuthConfigs(),
      }),
      nextCookies(),
    ],
  });
}

export type AuthInstance = Awaited<ReturnType<typeof createAuthInstance>>;

declare global {
  var __dockmoreAuthCache:
    | {
        key: string;
        promise: Promise<AuthInstance>;
      }
    | undefined;
}

export async function getAuth(): Promise<AuthInstance> {
  const key = computeAuthConfigFingerprint();
  if (!globalThis.__dockmoreAuthCache || globalThis.__dockmoreAuthCache.key !== key) {
    globalThis.__dockmoreAuthCache = {
      key,
      promise: createAuthInstance().catch((error) => {
        if (globalThis.__dockmoreAuthCache?.key === key) {
          globalThis.__dockmoreAuthCache = undefined;
        }
        throw error;
      }),
    };
  }
  return globalThis.__dockmoreAuthCache.promise;
}
