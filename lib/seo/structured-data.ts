import { SITE_CONFIG } from "@/config/site";
import { buildCanonicalUrl, getBaseUrl } from "@/lib/seo/metadata";

export function buildOrganizationJsonLd() {
  const baseUrl = getBaseUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_CONFIG.legalName,
    url: baseUrl,
    logo: buildCanonicalUrl("/icon-512.png"),
    email: SITE_CONFIG.supportEmail,
    contactPoint: {
      "@type": "ContactPoint",
      email: SITE_CONFIG.supportEmail,
      contactType: "customer support",
    },
    ...(SITE_CONFIG.businessAddress
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: SITE_CONFIG.businessAddress,
          },
        }
      : {}),
  };
}

export function buildWebSiteJsonLd() {
  const baseUrl = getBaseUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_CONFIG.brandName,
    url: baseUrl,
    description: SITE_CONFIG.defaultDescription,
    potentialAction: {
      "@type": "SearchAction",
      target: `${baseUrl}/help/articles?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildSoftwareApplicationJsonLd() {
  const baseUrl = getBaseUrl();
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_CONFIG.brandName,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: baseUrl,
    description: SITE_CONFIG.defaultDescription,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  };
}

export function buildBreadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildFAQPageJsonLd(faqs: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function buildArticleJsonLd(article: {
  title: string;
  description: string;
  path: string;
  publishedAt: string;
  updatedAt: string;
  authorName: string;
  image?: string | null;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    mainEntityOfPage: buildCanonicalUrl(article.path),
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    author: {
      "@type": "Person",
      name: article.authorName,
    },
    publisher: {
      "@type": "Organization",
      name: SITE_CONFIG.legalName,
      logo: {
        "@type": "ImageObject",
        url: buildCanonicalUrl("/icon-512.png"),
      },
    },
    ...(article.image ? { image: [article.image] } : {}),
  };
}
