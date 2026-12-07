import { betterAuth } from "better-auth";
import { expo } from "@better-auth/expo"
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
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

async function createAuthInstance() {
  const db = await getMongoDb();

  return betterAuth({
    appName: "DockMore",
    baseURL:
      process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [
      "dockmore://*",
      "dockmore-dev://*"
    ],
    database: mongodbAdapter(db),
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
    plugins: [expo(),nextCookies()],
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
