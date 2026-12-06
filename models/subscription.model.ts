import mongoose, { type Document, type Model, Schema } from "mongoose";
import type { BillingInterval, PlanCode } from "@/config/plans";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled"
  | "expired"
  | "suspended";

export interface SubscriptionAttrs {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  planCode: PlanCode;
  status: SubscriptionStatus;
  billingProvider: string | null;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  billingInterval: BillingInterval | null;
  currency: string;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  gracePeriodEndsAt: Date | null;
  planVersion: number;
}

export interface SubscriptionDocument extends SubscriptionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionSchema = new Schema<SubscriptionDocument>(
  {
    ownerId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      unique: true,
      index: true,
    },
    planCode: {
      type: String,
      required: true,
      enum: ["free", "pro", "power"],
      default: "free",
    },
    status: {
      type: String,
      required: true,
      enum: ["trialing", "active", "past_due", "cancelled", "expired", "suspended"],
      default: "active",
      index: true,
    },
    billingProvider: { type: String, default: null },
    providerCustomerId: { type: String, default: null },
    providerSubscriptionId: { type: String, default: null },
    billingInterval: { type: String, enum: ["monthly", "yearly", null], default: null },
    currency: { type: String, required: true, default: "USD" },
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, required: true, default: false },
    gracePeriodEndsAt: { type: Date, default: null },
    planVersion: { type: Number, required: true, default: 1 },
  },
  {
    timestamps: true,
    collection: "subscriptions",
  },
);

SubscriptionSchema.index({ providerSubscriptionId: 1 }, { sparse: true });
SubscriptionSchema.index({ status: 1, currentPeriodEnd: 1 });

export const SubscriptionModel: Model<SubscriptionDocument> =
  mongoose.models.Subscription ||
  mongoose.model<SubscriptionDocument>("Subscription", SubscriptionSchema);
