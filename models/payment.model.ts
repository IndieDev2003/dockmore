import mongoose, { type Document, type Model, Schema } from "mongoose";

export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "partially_refunded";

export interface PaymentAttrs {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  provider: string;
  providerPaymentId: string;
  providerOrderId: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  description: string;
  paidAt: Date | null;
}

export interface PaymentDocument extends PaymentAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema<PaymentDocument>(
  {
    ownerId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    provider: { type: String, required: true },
    providerPaymentId: { type: String, required: true },
    providerOrderId: { type: String, default: null },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: "USD" },
    status: {
      type: String,
      required: true,
      enum: ["pending", "paid", "failed", "refunded", "partially_refunded"],
      index: true,
    },
    description: { type: String, required: true },
    paidAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "payments",
  },
);

PaymentSchema.index({ provider: 1, providerPaymentId: 1 }, { unique: true });
PaymentSchema.index({ workspaceId: 1, createdAt: -1 });

export const PaymentModel: Model<PaymentDocument> =
  mongoose.models.Payment || mongoose.model<PaymentDocument>("Payment", PaymentSchema);
