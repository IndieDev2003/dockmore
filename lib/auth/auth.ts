import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { buildBetterAuthSocialProviders } from "@/lib/auth/oauth-config";
import { getAuthProviderLabel } from "@/lib/auth/oauth-providers";
import { getMongoDb } from "@/lib/db/mongo-client";
import { connectDB } from "@/lib/db/mongoose";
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
  if (params.providerId === "credential") {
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

async function createAuthInstance() {
  const db = await getMongoDb();
  const baseURL =
    process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const trustedOrigins = ["dockmore://*", "dockmore-dev://*"];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl && appUrl !== baseURL && !trustedOrigins.includes(appUrl)) {
    trustedOrigins.push(appUrl);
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
      async sendResetPassword({ user, url }) {
        // Production deployments should plug in a transactional email provider here.
        // Never log raw reset tokens in production logs.
        logger.info("Password reset requested", {
          userId: user.id,
          email: user.email,
          ...(process.env.NODE_ENV !== "production" ? { resetUrl: url } : {}),
        });
      },
    },
    account: {
      encryptOAuthTokens: true,
      updateAccountOnSignIn: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ["google", "github", "microsoft"],
        allowDifferentEmails: false,
        allowUnlinkingAll: false,
        updateUserInfoOnLink: true,
      },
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
    plugins: [expo(), nextCookies()],
  });
}

export type AuthInstance = Awaited<ReturnType<typeof createAuthInstance>>;

declare global {
  var __dockmoreAuthPromise: Promise<AuthInstance> | undefined;
}

export async function getAuth(): Promise<AuthInstance> {
  if (!globalThis.__dockmoreAuthPromise) {
    globalThis.__dockmoreAuthPromise = createAuthInstance().catch((error) => {
      globalThis.__dockmoreAuthPromise = undefined;
      throw error;
    });
  }
  return globalThis.__dockmoreAuthPromise;
}
