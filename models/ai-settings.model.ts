import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface AISettingsAttrs {
  singletonKey: string;
  defaultProvider: "openai" | "anthropic" | "gemini";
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
      enum: ["openai", "anthropic", "gemini"],
      default: "openai",
    },
    defaultModel: { type: String, required: true, default: "gpt-4o-mini" },
    allowedModels: {
      type: [String],
      default: [
        "gpt-4o-mini",
        "gpt-4.1-mini",
        "claude-3-5-sonnet-latest",
        "claude-3-5-haiku-latest",
        "gemini-2.5-flash",
        "gemini-2.5-pro",
      ],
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
