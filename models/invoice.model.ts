import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface InvoiceAttrs {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  provider: string;
  providerInvoiceId: string;
  invoiceNumber: string | null;
  amount: number;
  currency: string;
  status: "draft" | "open" | "paid" | "void" | "uncollectible";
  hostedInvoiceUrl: string | null;
  pdfUrl: string | null;
  issuedAt: Date;
}

export interface InvoiceDocument extends InvoiceAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const InvoiceSchema = new Schema<InvoiceDocument>(
  {
    ownerId: { type: String, required: true, index: true },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    provider: { type: String, required: true },
    providerInvoiceId: { type: String, required: true },
    invoiceNumber: { type: String, default: null },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: "USD" },
    status: {
      type: String,
      required: true,
      enum: ["draft", "open", "paid", "void", "uncollectible"],
    },
    hostedInvoiceUrl: { type: String, default: null },
    pdfUrl: { type: String, default: null },
    issuedAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    collection: "invoices",
  },
);

InvoiceSchema.index({ provider: 1, providerInvoiceId: 1 }, { unique: true });
InvoiceSchema.index({ workspaceId: 1, issuedAt: -1 });

export const InvoiceModel: Model<InvoiceDocument> =
  mongoose.models.Invoice || mongoose.model<InvoiceDocument>("Invoice", InvoiceSchema);
