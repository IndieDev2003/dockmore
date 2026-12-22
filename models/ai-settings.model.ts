import mongoose, { type Document, type Model, Schema } from "mongoose";
import {
  AI_PROVIDER_IDS,
  type AIProviderId,
  DEFAULT_WORKERS_AI_ALLOWED_MODELS,
  DEFAULT_WORKERS_AI_MODEL,
} from "@/providers/ai/contracts";

export interface AISettingsAttrs {
  singletonKey: string;
  defaultProvider: AIProviderId;
  defaultModel: string;
  allowedModels: string[];
  maxOutputTokens: number;
  monthlyTokenBudget: number;
  monthlyCostBudgetUsd: number;
  temperature: number;
  updatedBy: string;
}

export interface AISettingsDocument extends AISettingsAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AISettingsSchema = new Schema<AISettingsDocument>(
  {
    singletonKey: { type: String, required: true, unique: true, default: "default" },
    defaultProvider: {
      type: String,
      required: true,
      enum: [...AI_PROVIDER_IDS],
      default: "cloudflare_workers_ai",
    },
    defaultModel: { type: String, required: true, default: DEFAULT_WORKERS_AI_MODEL },
    allowedModels: {
      type: [String],
      default: [...DEFAULT_WORKERS_AI_ALLOWED_MODELS],
    },
    maxOutputTokens: { type: Number, required: true, default: 2400, min: 256, max: 16000 },
    monthlyTokenBudget: { type: Number, required: true, default: 2_000_000, min: 10_000 },
    monthlyCostBudgetUsd: { type: Number, required: true, default: 25, min: 1 },
    temperature: { type: Number, required: true, default: 0.4, min: 0, max: 1.2 },
    updatedBy: { type: String, default: "system" },
  },
  {
    timestamps: true,
    collection: "aiSettings",
  },
);

export const AISettingsModel: Model<AISettingsDocument> =
  mongoose.models.AISettings || mongoose.model<AISettingsDocument>("AISettings", AISettingsSchema);
