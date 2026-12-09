import { describe, expect, it } from "vitest";
import { buildCanonicalUrl, buildPageMetadata, isPrivatePath } from "@/lib/seo/metadata";
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildFAQPageJsonLd,
  buildSoftwareApplicationJsonLd,
} from "@/lib/seo/structured-data";

describe("SEO Metadata and Structured Data", () => {
  it("identifies private routes and forces noindex even if noIndex=false is passed", () => {
    expect(isPrivatePath("/admin")).toBe(true);
    expect(isPrivatePath("/admin/blogs")).toBe(true);
    expect(isPrivatePath("/dashboard/support")).toBe(true);
    expect(isPrivatePath("/explorer")).toBe(true);
    expect(isPrivatePath("/api/v1/files")).toBe(true);
    expect(isPrivatePath("/features/cloud-storage-manager")).toBe(false);

    const adminMeta = buildPageMetadata({
      title: "Admin",
      description: "Private admin area",
      path: "/admin/users",
      noIndex: false,
    });
    expect(adminMeta.robots).toEqual({ index: false, follow: false });
    expect(adminMeta.alternates).toBeUndefined();
  });

  it("generates canonical URLs and OpenGraph metadata for public pages", () => {
    const meta = buildPageMetadata({
      title: "Cloudflare R2 Integration",
      description: "Connect Cloudflare R2 to DockMore.",
      path: "/integrations/cloudflare-r2",
    });

    expect(meta.robots).toEqual({ index: true, follow: true });
    expect(meta.alternates?.canonical).toBe(buildCanonicalUrl("/integrations/cloudflare-r2"));
    expect(meta.openGraph?.title).toBe("Cloudflare R2 Integration");
  });

  it("builds valid JSON-LD schemas for SoftwareApplication, Article, BreadcrumbList, and FAQPage", () => {
    const appLd = buildSoftwareApplicationJsonLd();
    expect(appLd["@type"]).toBe("SoftwareApplication");
    expect(appLd.offers.price).toBe("0");

    const articleLd = buildArticleJsonLd({
      title: "BYOS Architecture",
      description: "Overview",
      path: "/blogs/byos-architecture",
      publishedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      authorName: "DockMore Team",
    });
    expect(articleLd["@type"]).toBe("Article");

    const crumbsLd = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Blog", path: "/blogs" },
    ]);
    expect(crumbsLd.itemListElement).toHaveLength(2);

    const faqLd = buildFAQPageJsonLd([{ question: "Q1?", answer: "A1" }]);
    expect(faqLd["@type"]).toBe("FAQPage");
    expect(faqLd.mainEntity).toHaveLength(1);
  });
});
