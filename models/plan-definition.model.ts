import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { PlanCode, PlanFeatures, PlanLimits } from "@/config/plans";

export interface PlanDefinitionAttrs {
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

export interface PlanDefinitionDocument extends PlanDefinitionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PlanDefinitionSchema = new Schema<PlanDefinitionDocument>(
  {
    code: { type: String, required: true, unique: true, enum: ["free", "pro", "power"] },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    version: { type: Number, required: true, default: 1 },
    monthlyPrice: { type: Number, required: true, min: 0 },
    yearlyPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: "USD" },
    limits: { type: Schema.Types.Mixed, required: true },
    features: { type: Schema.Types.Mixed, required: true },
  },
  {
    timestamps: true,
    collection: "planDefinitions",
  },
);

export const PlanDefinitionModel: Model<PlanDefinitionDocument> =
  mongoose.models.PlanDefinition ||
  mongoose.model<PlanDefinitionDocument>("PlanDefinition", PlanDefinitionSchema);
