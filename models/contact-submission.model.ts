import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface ContactSubmissionAttrs {
  name: string;
  email: string;
  subject: string;
  message: string;
  category: string;
  status: "new" | "reviewed" | "archived";
}

export interface ContactSubmissionDocument extends ContactSubmissionAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ContactSubmissionSchema = new Schema<ContactSubmissionDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: String, default: "general", maxlength: 60 },
    status: {
      type: String,
      enum: ["new", "reviewed", "archived"],
      default: "new",
      index: true,
    },
  },
  {
    timestamps: true,
    collection: "contactSubmissions",
  },
);

export const ContactSubmissionModel: Model<ContactSubmissionDocument> =
  mongoose.models.ContactSubmission ||
  mongoose.model<ContactSubmissionDocument>("ContactSubmission", ContactSubmissionSchema);
