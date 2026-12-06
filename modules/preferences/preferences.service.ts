import { connectDB } from "@/lib/db/mongoose";
import { UserPreferenceModel } from "@/models/user-preference.model";

export interface UserPreferencesDto {
  defaultExplorerView: "grid" | "list";
  theme: "light" | "dark" | "system";
  itemsPerPage: number;
  autoSyncEnabled: boolean;
}

const DEFAULT_PREFERENCES: UserPreferencesDto = {
  defaultExplorerView: "list",
  theme: "system",
  itemsPerPage: 50,
  autoSyncEnabled: false,
};

export async function getUserPreferences(userId: string): Promise<UserPreferencesDto> {
  await connectDB();
  const doc = await UserPreferenceModel.findOne({ userId }).lean();
  if (!doc) {
    return { ...DEFAULT_PREFERENCES };
  }
  return {
    defaultExplorerView: doc.defaultExplorerView,
    theme: doc.theme,
    itemsPerPage: doc.itemsPerPage,
    autoSyncEnabled: doc.autoSyncEnabled,
  };
}

export async function updateUserPreferences(
  userId: string,
  updates: Partial<UserPreferencesDto>,
): Promise<UserPreferencesDto> {
  await connectDB();
  const doc = await UserPreferenceModel.findOneAndUpdate(
    { userId },
    { $set: updates },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();

  if (!doc) {
    return { ...DEFAULT_PREFERENCES, ...updates };
  }

  return {
    defaultExplorerView: doc.defaultExplorerView,
    theme: doc.theme,
    itemsPerPage: doc.itemsPerPage,
    autoSyncEnabled: doc.autoSyncEnabled,
  };
}
