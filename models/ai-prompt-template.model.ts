import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { AIOperation } from "@/models/ai-content-generation.model";

export interface PromptTemplateHistoryEntry {
  version: number;
  systemPrompt: string;
  userPromptTemplate: string;
  updatedBy: string;
  updatedAt: Date;
}

export interface AIPromptTemplateAttrs {
  key: AIOperation;
  name: string;
  operation: AIOperation;
  version: number;
  systemPrompt: string;
  userPromptTemplate: string;
  updatedBy: string;
  history: PromptTemplateHistoryEntry[];
}

export interface AIPromptTemplateDocument extends AIPromptTemplateAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const HistoryEntrySchema = new Schema<PromptTemplateHistoryEntry>(
  {
    version: { type: Number, required: true },
    systemPrompt: { type: String, required: true },
    userPromptTemplate: { type: String, required: true },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false },
);

const AIPromptTemplateSchema = new Schema<AIPromptTemplateDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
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
    },
    name: { type: String, required: true, trim: true },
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
    },
    version: { type: Number, required: true, default: 1, min: 1 },
    systemPrompt: { type: String, required: true },
    userPromptTemplate: { type: String, required: true },
    updatedBy: { type: String, default: "system" },
    history: { type: [HistoryEntrySchema], default: [] },
  },
  {
    timestamps: true,
    collection: "aiPromptTemplates",
  },
);

export const AIPromptTemplateModel: Model<AIPromptTemplateDocument> =
  mongoose.models.AIPromptTemplate ||
  mongoose.model<AIPromptTemplateDocument>("AIPromptTemplate", AIPromptTemplateSchema);
