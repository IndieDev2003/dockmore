import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface FAQItemAttrs {
  question: string;
  answer: string;
  category: string;
  order: number;
  published: boolean;
}

export interface FAQItemDocument extends FAQItemAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FAQItemSchema = new Schema<FAQItemDocument>(
  {
    question: { type: String, required: true, trim: true, maxlength: 300 },
    answer: { type: String, required: true, trim: true, maxlength: 3000 },
    category: { type: String, required: true, trim: true, default: "General", maxlength: 80 },
    order: { type: Number, default: 0 },
    published: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: "faqItems",
  },
);

FAQItemSchema.index({ published: 1, order: 1 });

export const FAQItemModel: Model<FAQItemDocument> =
  mongoose.models.FAQItem || mongoose.model<FAQItemDocument>("FAQItem", FAQItemSchema);
