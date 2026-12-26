import { describe, expect, it } from "vitest";
import { GET as getApiCatalog } from "@/app/.well-known/api-catalog/route";
import { GET as getOAuthAuthServer } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as getOAuthProtectedResource } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as getApiNotFound } from "@/app/api/v1/[...notFound]/route";
import { GET as getMarkdown } from "@/app/api/v1/markdown/route";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { GET as getOpenApi } from "@/app/openapi.json/route";
import { prefersMarkdown } from "@/lib/agent/markdown";
import { DOCKMORE_OAUTH_SCOPES } from "@/lib/agent/openapi";

describe("AI Agent Readiness Endpoints & Negotiation", () => {
  it("parses Accept header quality weights accurately for Markdown negotiation", () => {
    expect(prefersMarkdown("text/markdown")).toBe(true);
    expect(prefersMarkdown("text/markdown;q=1.0, text/html;q=0.9")).toBe(true);
    expect(prefersMarkdown("text/html;q=0.8, text/markdown;q=0.8")).toBe(true);
    expect(prefersMarkdown("text/html;q=1.0, text/markdown;q=0.5")).toBe(false);
    expect(prefersMarkdown("text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")).toBe(
      false,
    );
    expect(prefersMarkdown("*/*")).toBe(false);
    expect(prefersMarkdown("text/markdown;q=0")).toBe(false);
    expect(prefersMarkdown(null)).toBe(false);
  });

  it("serves Markdown for homepage and agent-friendly Markdown 404 for unknown paths", async () => {
    const homeRes = getMarkdown(
      new Request("https://dockmore.osintengine.space/api/v1/markdown?path=/"),
    );
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers.get("Content-Type")).toContain("text/markdown");
    expect(homeRes.headers.get("Vary")).toBe("Accept");
    const homeBody = await homeRes.text();
    expect(homeBody).toContain("DockMore");
    expect(homeBody).toContain("/openapi.json");
    expect(homeBody).toContain("/docs");

    const notFoundRes = getMarkdown(
      new Request("https://dockmore.osintengine.space/api/v1/markdown?path=/__ora-404-probe-test"),
    );
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get("Content-Type")).toContain("text/markdown");
    expect(notFoundRes.headers.get("Vary")).toBe("Accept");
    const notFoundBody = await notFoundRes.text();
    expect(notFoundBody.length).toBeGreaterThanOrEqual(20);
    expect(notFoundBody).toContain("/docs");
    expect(notFoundBody).toContain("/llms.txt");
  });

  it("publishes a valid OpenAPI 3.1.0 spec with unique operationIds and declared OAuth scopes", async () => {
    const res = getOpenApi(new Request("https://dockmore.osintengine.space/openapi.json"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");

    const spec = (await res.json()) as {
      openapi: string;
      components: {
        securitySchemes: {
          oauth2: { flows: { authorizationCode: { scopes: Record<string, string> } } };
        };
      };
      paths: Record<string, Record<string, { operationId?: string; description?: string }>>;
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(
      Object.keys(spec.components.securitySchemes.oauth2.flows.authorizationCode.scopes),
    ).toEqual(Object.keys(DOCKMORE_OAUTH_SCOPES));

    const seenIds = new Set<string>();
    for (const methods of Object.values(spec.paths)) {
      for (const op of Object.values(methods)) {
        expect(op.operationId).toBeTruthy();
        expect(op.description).toBeTruthy();
        expect(seenIds.has(op.operationId as string)).toBe(false);
        seenIds.add(op.operationId as string);
      }
    }
    expect(seenIds.size).toBeGreaterThanOrEqual(14);
  });

  it("publishes llms.txt with When to Use guidance and machine-readable discovery links", async () => {
    const res = getLlmsTxt(new Request("https://dockmore.osintengine.space/llms.txt"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/markdown");
    expect(res.headers.get("Vary")).toBe("Accept");

    const body = await res.text();
    expect(body).toContain("When to Use DockMore");
    expect(body).toContain("/openapi.json");
    expect(body).toContain("/docs");
    expect(body).toContain("/.well-known/oauth-authorization-server");
  });

  it("publishes RFC 9727 api-catalog, RFC 8414 oauth-authorization-server, and RFC 9728 oauth-protected-resource metadata", async () => {
    const catalogRes = getApiCatalog(
      new Request("https://dockmore.osintengine.space/.well-known/api-catalog"),
    );
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.headers.get("Content-Type")).toContain("application/linkset+json");
    const catalog = (await catalogRes.json()) as { linkset: Array<Record<string, unknown>> };
    expect(catalog.linkset).toHaveLength(1);
    expect(catalog.linkset[0]["service-desc"]).toBeDefined();

    const authServerRes = getOAuthAuthServer(
      new Request("https://dockmore.osintengine.space/.well-known/oauth-authorization-server"),
    );
    expect(authServerRes.status).toBe(200);
    const authServer = (await authServerRes.json()) as {
      code_challenge_methods_supported: string[];
      scopes_supported: string[];
    };
    expect(authServer.code_challenge_methods_supported).toContain("S256");
    expect(authServer.scopes_supported).toEqual(Object.keys(DOCKMORE_OAUTH_SCOPES));

    const protectedRes = getOAuthProtectedResource(
      new Request("https://dockmore.osintengine.space/.well-known/oauth-protected-resource"),
    );
    expect(protectedRes.status).toBe(200);
    const protectedJson = (await protectedRes.json()) as {
      scopes_supported: string[];
      authorization_servers: string[];
    };
    expect(protectedJson.scopes_supported).toEqual(Object.keys(DOCKMORE_OAUTH_SCOPES));
    expect(protectedJson.authorization_servers).toHaveLength(1);
  });

  it("returns structured JSON 404 with resolution hint for unknown /api/v1 routes", async () => {
    const res = getApiNotFound();
    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    const body = (await res.json()) as {
      ok: boolean;
      error: { code: string; resolution?: string };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.resolution).toContain("/openapi.json");
  });
});
