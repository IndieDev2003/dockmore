export type PlanCode = "free" | "pro" | "power";
export type BillingInterval = "monthly" | "yearly";

export type UsageMetric =
  | "connections"
  | "transfer_jobs"
  | "transfer_bytes_processed"
  | "file_operations"
  | "sync_executions"
  | "indexing_operations";

export type PlanFeatureKey =
  | "unifiedExplorer"
  | "upload"
  | "download"
  | "crossProviderTransfer"
  | "advancedFilters"
  | "favorites"
  | "recentFiles"
  | "automation"
  | "priorityQueue"
  | "searchEnabled"
  | "advancedSearchEnabled"
  | "metadataSyncEnabled"
  | "scheduledSyncEnabled";

export interface PlanLimits {
  maxConnections: number;
  maxActiveTransfers: number;
  monthlyTransferJobs: number;
  monthlyTransferBytes: number;
  maxFileOperations: number;
  monthlySyncExecutions: number;
  monthlyIndexingOperations: number;
  searchEnabled: boolean;
  advancedSearchEnabled: boolean;
  scheduledSyncEnabled: boolean;
  metadataSyncEnabled: boolean;
  maxSyncFrequencyMinutes: number;
  activityRetentionDays: number;
}

export interface PlanFeatures {
  unifiedExplorer: boolean;
  upload: boolean;
  download: boolean;
  crossProviderTransfer: boolean;
  advancedFilters: boolean;
  favorites: boolean;
  recentFiles: boolean;
  automation: boolean;
  priorityQueue: boolean;
}

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  description: string;
  active: boolean;
  version: number;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  limits: PlanLimits;
  features: PlanFeatures;
}

export const PLAN_ORDER: PlanCode[] = ["free", "pro", "power"];

export const DEFAULT_PLANS: Record<PlanCode, PlanDefinition> = {
  free: {
    code: "free",
    name: "Free",
    description: "Manage a small number of cloud storage accounts with essential file tools.",
    active: true,
    version: 1,
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: "USD",
    limits: {
      maxConnections: 2,
      maxActiveTransfers: 1,
      monthlyTransferJobs: 20,
      monthlyTransferBytes: 5 * 1024 * 1024 * 1024, // 5 GB processed/mo
      maxFileOperations: 500,
      monthlySyncExecutions: 30,
      monthlyIndexingOperations: 5_000,
      searchEnabled: true,
      advancedSearchEnabled: false,
      scheduledSyncEnabled: false,
      metadataSyncEnabled: true,
      maxSyncFrequencyMinutes: 1440,
      activityRetentionDays: 14,
    },
    features: {
      unifiedExplorer: true,
      upload: true,
      download: true,
      crossProviderTransfer: true,
      advancedFilters: false,
      favorites: true,
      recentFiles: true,
      automation: false,
      priorityQueue: false,
    },
  },
  pro: {
    code: "pro",
    name: "Pro",
    description:
      "For individuals actively organizing multiple cloud providers with background sync and advanced search.",
    active: true,
    version: 1,
    monthlyPrice: 12,
    yearlyPrice: 115,
    currency: "USD",
    limits: {
      maxConnections: 10,
      maxActiveTransfers: 5,
      monthlyTransferJobs: 500,
      monthlyTransferBytes: 100 * 1024 * 1024 * 1024, // 100 GB processed/mo
      maxFileOperations: 10_000,
      monthlySyncExecutions: 500,
      monthlyIndexingOperations: 100_000,
      searchEnabled: true,
      advancedSearchEnabled: true,
      scheduledSyncEnabled: false,
      metadataSyncEnabled: true,
      maxSyncFrequencyMinutes: 60,
      activityRetentionDays: 90,
    },
    features: {
      unifiedExplorer: true,
      upload: true,
      download: true,
      crossProviderTransfer: true,
      advancedFilters: true,
      favorites: true,
      recentFiles: true,
      automation: false,
      priorityQueue: true,
    },
  },
  power: {
    code: "power",
    name: "Power",
    description:
      "High-volume cross-cloud transfers, scheduled metadata sync, and priority worker processing.",
    active: true,
    version: 1,
    monthlyPrice: 29,
    yearlyPrice: 279,
    currency: "USD",
    limits: {
      maxConnections: 50,
      maxActiveTransfers: 15,
      monthlyTransferJobs: 5_000,
      monthlyTransferBytes: 1024 * 1024 * 1024 * 1024, // 1 TB processed/mo
      maxFileOperations: 100_000,
      monthlySyncExecutions: 3_000,
      monthlyIndexingOperations: 1_000_000,
      searchEnabled: true,
      advancedSearchEnabled: true,
      scheduledSyncEnabled: true,
      metadataSyncEnabled: true,
      maxSyncFrequencyMinutes: 15,
      activityRetentionDays: 365,
    },
    features: {
      unifiedExplorer: true,
      upload: true,
      download: true,
      crossProviderTransfer: true,
      advancedFilters: true,
      favorites: true,
      recentFiles: true,
      automation: true,
      priorityQueue: true,
    },
  },
};

export function getDefaultPlan(code: PlanCode): PlanDefinition {
  return structuredClone(DEFAULT_PLANS[code]);
}

export function listDefaultPlans(): PlanDefinition[] {
  return PLAN_ORDER.map((code) => getDefaultPlan(code));
}

export function isPlanCode(value: string): value is PlanCode {
  return value === "free" || value === "pro" || value === "power";
}
