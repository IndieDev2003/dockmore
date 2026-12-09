import { expect, test } from "@playwright/test";

const PUBLIC_TRUST_AND_MARKETING_ROUTES = [
  "/",
  "/about",
  "/contact",
  "/pricing",
  "/terms",
  "/privacy",
  "/refund-policy",
  "/cancellation-policy",
  "/shipping-delivery",
  "/support",
  "/faq",
  "/status",
  "/features",
  "/features/cloud-storage-manager",
  "/integrations",
  "/integrations/cloudflare-r2",
  "/providers",
  "/solutions",
  "/compare",
  "/compare/dockmore-vs-traditional-cloud-management",
  "/blogs",
  "/help",
];

test.describe("DockMore Public Pages, SEO, Health & Auth Boundaries", () => {
  test("serves all public marketing, trust, and SEO routes with a single H1 and compliance footer", async ({
    page,
  }) => {
    for (const route of PUBLIC_TRUST_AND_MARKETING_ROUTES) {
      const response = await page.goto(route);
      expect(response?.status(), `Route ${route} should return 200`).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("footer a[href='/refund-policy']")).toBeVisible();
      await expect(page.locator("footer a[href='/cancellation-policy']")).toBeVisible();
    }
  });

  test("serves robots.txt, sitemap.xml, and /api/v1/health without leaking private routes", async ({
    request,
  }) => {
    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain("Disallow: /admin/");
    expect(robotsTxt).toContain("Disallow: /dashboard/");

    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("<urlset");
    expect(sitemapXml).not.toContain("/admin");
    expect(sitemapXml).not.toContain("/dashboard");

    const healthRes = await request.get("/api/v1/health");
    expect(healthRes.status()).toBe(200);
    const healthJson = (await healthRes.json()) as {
      service: string;
      checks: { database: string };
    };
    expect(healthJson.service).toBe("dockmore");
    expect(healthJson.checks).toBeDefined();
  });

  test("redirects unauthenticated visitors away from private dashboard and admin routes", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
  });
});
