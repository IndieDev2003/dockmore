import mongoose, { type Document, type Model, Schema } from "mongoose";
import { AI_PROVIDER_IDS, type AIProviderId } from "@/providers/ai/contracts";

export type AIOperation =
  | "outline"
  | "draft"
  | "expand"
  | "rewrite"
  | "seo"
  | "faq"
  | "technical_doc"
  | "help_article";

export interface AIContentGenerationAttrs {
  provider: AIProviderId;
  modelName: string;
  operation: AIOperation;
  promptTemplateId: string;
  promptTemplateVersion: number;
  adminUserId: string;
  blogPostId: mongoose.Types.ObjectId | null;
  topic: string;
  instructions: string;
  outputText: string;
  status: "completed" | "failed" | "cancelled";
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  humanReviewStatus: "pending" | "approved" | "rejected";
  errorMessage: string | null;
}

export interface AIContentGenerationDocument extends AIContentGenerationAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AIContentGenerationSchema = new Schema<AIContentGenerationDocument>(
  {
    provider: {
      type: String,
      required: true,
      enum: [...AI_PROVIDER_IDS],
      index: true,
    },
    modelName: { type: String, required: true },
    operation: {
      type: String,
      required: true,
      enum: [
        "outline",
        "draft",
        "expand",
        "rewrite",
        "seo",
        "faq",
        "technical_doc",
        "help_article",
      ],
      index: true,
    },
    promptTemplateId: { type: String, required: true },
    promptTemplateVersion: { type: Number, required: true, min: 1 },
    adminUserId: { type: String, required: true, index: true },
    blogPostId: { type: Schema.Types.ObjectId, ref: "BlogPost", default: null, index: true },
    topic: { type: String, required: true, maxlength: 500 },
    instructions: { type: String, default: "", maxlength: 4000 },
    outputText: { type: String, default: "" },
    status: {
      type: String,
      required: true,
      enum: ["completed", "failed", "cancelled"],
      default: "completed",
    },
    inputTokens: { type: Number, default: 0, min: 0 },
    outputTokens: { type: Number, default: 0, min: 0 },
    estimatedCostUsd: { type: Number, default: 0, min: 0 },
    humanReviewStatus: {
      type: String,
      required: true,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    errorMessage: { type: String, default: null },
  },
  {
    timestamps: true,
    collection: "aiContentGenerations",
  },
);

AIContentGenerationSchema.index({ createdAt: -1 });
AIContentGenerationSchema.index({ adminUserId: 1, createdAt: -1 });

export const AIContentGenerationModel: Model<AIContentGenerationDocument> =
  mongoose.models.AIContentGeneration ||
  mongoose.model<AIContentGenerationDocument>("AIContentGeneration", AIContentGenerationSchema);
