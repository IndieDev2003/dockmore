import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import robots from "@/app/robots";
import { buildCanonicalUrl, buildPageMetadata, isPrivatePath } from "@/lib/seo/metadata";
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildFAQPageJsonLd,
  buildOrganizationJsonLd,
  buildSoftwareApplicationJsonLd,
  buildWebSiteJsonLd,
} from "@/lib/seo/structured-data";

describe("SEO Metadata, Manifest, Robots, and Structured Data", () => {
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
    expect(adminMeta.openGraph?.images).toBeUndefined();
  });

  it("generates canonical URLs, default OpenGraph image, and Twitter summary_large_image for public pages", () => {
    const meta = buildPageMetadata({
      title: "Cloudflare R2 Integration",
      description: "Connect Cloudflare R2 to DockMore.",
      path: "/integrations/cloudflare-r2",
    });

    expect(meta.robots).toEqual({ index: true, follow: true });
    expect(meta.alternates?.canonical).toBe(buildCanonicalUrl("/integrations/cloudflare-r2"));
    expect(meta.openGraph?.title).toBe("Cloudflare R2 Integration");
    expect(meta.openGraph?.images).toEqual([{ url: buildCanonicalUrl("/opengraph-image") }]);
    expect((meta.twitter as { card?: string } | undefined)?.card).toBe("summary_large_image");
  });

  it("builds valid JSON-LD schemas for Organization, WebSite, SoftwareApplication, Article, BreadcrumbList, and FAQPage", () => {
    const orgLd = buildOrganizationJsonLd();
    expect(orgLd["@type"]).toBe("Organization");
    expect(orgLd.logo).toBe(buildCanonicalUrl("/icon-512.png"));

    const webSiteLd = buildWebSiteJsonLd();
    expect(webSiteLd["@type"]).toBe("WebSite");
    expect(webSiteLd.potentialAction["@type"]).toBe("SearchAction");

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
    expect(articleLd.publisher.logo.url).toBe(buildCanonicalUrl("/icon-512.png"));

    const crumbsLd = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Blog", path: "/blogs" },
    ]);
    expect(crumbsLd.itemListElement).toHaveLength(2);

    const faqLd = buildFAQPageJsonLd([{ question: "Q1?", answer: "A1" }]);
    expect(faqLd["@type"]).toBe("FAQPage");
    expect(faqLd.mainEntity).toHaveLength(1);
  });

  it("provides a valid web app manifest and robots directives", () => {
    const m = manifest();
    expect(m.short_name).toBe("DockMore");
    expect(m.theme_color).toBe("#171717");
    expect(m.icons?.some((icon) => icon.src === "/icon-192.png")).toBe(true);
    expect(m.icons?.some((icon) => icon.src === "/icon-512.png")).toBe(true);

    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toContain("/admin/");
    expect(rule.disallow).toContain("/dashboard/");
    expect(r.sitemap).toBe(buildCanonicalUrl("/sitemap.xml"));
  });
});
