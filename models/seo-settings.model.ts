import mongoose, { type Document, type Model, Schema } from "mongoose";

export interface SEORedirectRule {
  from: string;
  to: string;
  permanent: boolean;
}

export interface GatewayOnboardingStatus {
  stripe: "not_started" | "in_review" | "active";
  razorpay: "not_started" | "in_review" | "active";
}

export interface SEOSettingsAttrs {
  singletonKey: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultOgImage: string | null;
  canonicalBaseUrl: string;
  allowIndexing: boolean;
  customRobotsRules: string;
  redirects: SEORedirectRule[];
  gatewayOnboardingStatus: GatewayOnboardingStatus;
  updatedBy: string;
}

export interface SEOSettingsDocument extends SEOSettingsAttrs, Document {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RedirectRuleSchema = new Schema<SEORedirectRule>(
  {
    from: { type: String, required: true, trim: true },
    to: { type: String, required: true, trim: true },
    permanent: { type: Boolean, default: true },
  },
  { _id: false },
);

const SEOSettingsSchema = new Schema<SEOSettingsDocument>(
  {
    singletonKey: { type: String, required: true, unique: true, default: "default" },
    defaultTitle: {
      type: String,
      default: "DockMore — Bring Your Own Storage (BYOS) Cloud Management",
      maxlength: 160,
    },
    defaultDescription: {
      type: String,
      default:
        "Connect, browse, search, organize, and transfer files across Cloudflare R2, Amazon S3, S3-compatible buckets, and Google Drive from one secure workspace.",
      maxlength: 320,
    },
    defaultOgImage: { type: String, default: null },
    canonicalBaseUrl: { type: String, default: "" },
    allowIndexing: { type: Boolean, default: true },
    customRobotsRules: { type: String, default: "", maxlength: 2000 },
    redirects: { type: [RedirectRuleSchema], default: [] },
    gatewayOnboardingStatus: {
      stripe: {
        type: String,
        enum: ["not_started", "in_review", "active"],
        default: "not_started",
      },
      razorpay: {
        type: String,
        enum: ["not_started", "in_review", "active"],
        default: "not_started",
      },
    },
    updatedBy: { type: String, default: "system" },
  },
  {
    timestamps: true,
    collection: "seoSettings",
  },
);

export const SEOSettingsModel: Model<SEOSettingsDocument> =
  mongoose.models.SEOSettings ||
  mongoose.model<SEOSettingsDocument>("SEOSettings", SEOSettingsSchema);
