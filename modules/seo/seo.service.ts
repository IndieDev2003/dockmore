import mongoose from "mongoose";
import { DEFAULT_FAQS, SITE_CONFIG } from "@/config/site";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { isPrivatePath } from "@/lib/seo/metadata";
import { FAQItemModel } from "@/models/faq-item.model";
import { type SEORedirectRule, SEOSettingsModel } from "@/models/seo-settings.model";
import { SitePageModel } from "@/models/site-page.model";
import { recordActivity } from "@/modules/activity/activity.service";

export async function getSEOSettings() {
  await connectDB();
  let doc = await SEOSettingsModel.findOne({ singletonKey: "default" }).lean();
  if (!doc) {
    const created = await SEOSettingsModel.create({
      singletonKey: "default",
      defaultTitle: SITE_CONFIG.defaultTitle,
      defaultDescription: SITE_CONFIG.defaultDescription,
      canonicalBaseUrl: SITE_CONFIG.appUrl,
    });
    doc = created.toObject();
  }

  return {
    defaultTitle: doc.defaultTitle,
    defaultDescription: doc.defaultDescription,
    defaultOgImage: doc.defaultOgImage,
    canonicalBaseUrl: doc.canonicalBaseUrl || SITE_CONFIG.appUrl,
    allowIndexing: doc.allowIndexing,
    customRobotsRules: doc.customRobotsRules,
    redirects: doc.redirects ?? [],
    gatewayOnboardingStatus: {
      stripe: doc.gatewayOnboardingStatus?.stripe ?? "not_started",
      payu: doc.gatewayOnboardingStatus?.payu ?? "not_started",
    },
    updatedBy: doc.updatedBy,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function updateSEOSettings(
  adminUserId: string,
  updates: Partial<{
    defaultTitle: string;
    defaultDescription: string;
    defaultOgImage: string | null;
    canonicalBaseUrl: string;
    allowIndexing: boolean;
    customRobotsRules: string;
    redirects: SEORedirectRule[];
    gatewayOnboardingStatus: {
      stripe: "not_started" | "in_review" | "active";
      payu: "not_started" | "in_review" | "active";
    };
  }>,
) {
  await connectDB();
  if (updates.redirects) {
    for (const r of updates.redirects) {
      if (!r.from.startsWith("/") || !r.to.startsWith("/")) {
        throw new ValidationError("Redirect paths must start with '/'");
      }
      if (isPrivatePath(r.from)) {
        throw new ValidationError(
          `Cannot configure public SEO redirect on private path '${r.from}'`,
        );
      }
    }
  }

  await SEOSettingsModel.findOneAndUpdate(
    { singletonKey: "default" },
    { $set: { ...updates, updatedBy: adminUserId } },
    { upsert: true, new: true },
  );

  await recordActivity({
    userId: adminUserId,
    action: "admin.seo.settings_updated",
    resourceType: "seo",
    resourceName: "seo-settings",
    status: "success",
  });

  return getSEOSettings();
}

export async function listPublicFAQs() {
  if (!process.env.MONGODB_URI) {
    return DEFAULT_FAQS.map((f, idx) => ({
      id: `default-faq-${idx}`,
      ...f,
      order: idx,
      published: true,
    }));
  }

  try {
    await connectDB();
    const docs = await FAQItemModel.find({ published: true })
      .sort({ order: 1, createdAt: 1 })
      .lean();
    if (docs.length === 0) {
      return DEFAULT_FAQS.map((f, idx) => ({
        id: `default-faq-${idx}`,
        ...f,
        order: idx,
        published: true,
      }));
    }
    return docs.map((d) => ({
      id: d._id.toString(),
      question: d.question,
      answer: d.answer,
      category: d.category,
      order: d.order,
      published: d.published,
    }));
  } catch {
    return DEFAULT_FAQS.map((f, idx) => ({
      id: `default-faq-${idx}`,
      ...f,
      order: idx,
      published: true,
    }));
  }
}

export async function listAdminFAQs() {
  await connectDB();
  const docs = await FAQItemModel.find().sort({ order: 1, createdAt: 1 }).lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    question: d.question,
    answer: d.answer,
    category: d.category,
    order: d.order,
    published: d.published,
  }));
}

export async function upsertFAQ(
  adminUserId: string,
  input: {
    id?: string;
    question: string;
    answer: string;
    category?: string;
    order?: number;
    published?: boolean;
  },
) {
  await connectDB();
  if (input.id) {
    if (!mongoose.isValidObjectId(input.id)) {
      throw new ValidationError("Invalid FAQ ID");
    }
    const updated = await FAQItemModel.findByIdAndUpdate(
      input.id,
      {
        $set: {
          question: input.question.trim(),
          answer: input.answer.trim(),
          category: input.category?.trim() || "General",
          order: input.order ?? 0,
          published: input.published ?? true,
        },
      },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundError("FAQ item not found");
    await recordActivity({
      userId: adminUserId,
      action: "admin.seo.faq_updated",
      resourceType: "seo",
      resourceId: updated._id.toString(),
      resourceName: updated.question.slice(0, 60),
      status: "success",
    });
    return {
      id: updated._id.toString(),
      question: updated.question,
      answer: updated.answer,
      category: updated.category,
      order: updated.order,
      published: updated.published,
    };
  }

  const created = await FAQItemModel.create({
    question: input.question.trim(),
    answer: input.answer.trim(),
    category: input.category?.trim() || "General",
    order: input.order ?? 0,
    published: input.published ?? true,
  });

  await recordActivity({
    userId: adminUserId,
    action: "admin.seo.faq_created",
    resourceType: "seo",
    resourceId: created._id.toString(),
    resourceName: created.question.slice(0, 60),
    status: "success",
  });

  return {
    id: created._id.toString(),
    question: created.question,
    answer: created.answer,
    category: created.category,
    order: created.order,
    published: created.published,
  };
}

export async function deleteFAQ(adminUserId: string, id: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(id)) {
    throw new ValidationError("Invalid FAQ ID");
  }
  const deleted = await FAQItemModel.findByIdAndDelete(id).lean();
  if (!deleted) throw new NotFoundError("FAQ item not found");

  await recordActivity({
    userId: adminUserId,
    action: "admin.seo.faq_deleted",
    resourceType: "seo",
    resourceId: id,
    resourceName: deleted.question.slice(0, 60),
    status: "success",
  });
  return { deleted: true };
}

export async function listSitePages() {
  await connectDB();
  const docs = await SitePageModel.find().sort({ path: 1 }).lean();
  return docs.map((d) => ({
    id: d._id.toString(),
    path: d.path,
    title: d.title,
    description: d.description,
    ogImage: d.ogImage,
    noIndex: d.noIndex,
    updatedAt: d.updatedAt.toISOString(),
  }));
}

export async function upsertSitePage(
  adminUserId: string,
  input: {
    path: string;
    title: string;
    description: string;
    ogImage?: string | null;
    noIndex?: boolean;
  },
) {
  await connectDB();
  const normalizedPath = input.path.startsWith("/") ? input.path.trim() : `/${input.path.trim()}`;
  if (isPrivatePath(normalizedPath) && input.noIndex === false) {
    throw new ValidationError("Private application routes cannot be marked indexable");
  }

  const doc = await SitePageModel.findOneAndUpdate(
    { path: normalizedPath },
    {
      $set: {
        title: input.title.trim(),
        description: input.description.trim(),
        ogImage: input.ogImage ?? null,
        noIndex: isPrivatePath(normalizedPath) ? true : Boolean(input.noIndex),
        updatedBy: adminUserId,
      },
    },
    { upsert: true, new: true },
  ).lean();

  await recordActivity({
    userId: adminUserId,
    action: "admin.seo.page_updated",
    resourceType: "seo",
    resourceName: normalizedPath,
    status: "success",
  });

  if (!doc) {
    throw new NotFoundError("Site page could not be saved");
  }

  return {
    id: doc._id.toString(),
    path: doc.path,
    title: doc.title,
    description: doc.description,
    ogImage: doc.ogImage,
    noIndex: doc.noIndex,
  };
}
