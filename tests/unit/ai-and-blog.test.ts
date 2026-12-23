import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeAllowedModels } from "@/modules/ai/ai.service";
import { DEFAULT_AI_PROMPTS, renderPromptTemplate } from "@/modules/ai/prompts";
import { normalizeSlug } from "@/modules/blogs/blog.service";
import {
  CloudflareWorkersAIAdapter,
  extractCloudflareWorkersAIError,
  resolveCloudflareWorkersAIConfig,
} from "@/providers/ai/cloudflare-workers-ai.adapter";
import {
  DEFAULT_WORKERS_AI_ALLOWED_MODELS,
  DEFAULT_WORKERS_AI_MODEL,
  estimateTokenCostUsd,
} from "@/providers/ai/contracts";
import { getAIProvider, listAIProviderStatuses } from "@/providers/ai/registry";

describe("Cloudflare Workers AI (Vercel AI SDK), Prompt Guardrails, and Blog Helpers", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("embeds verified DockMore facts and anti-fabrication rules in prompt templates", () => {
    for (const spec of Object.values(DEFAULT_AI_PROMPTS)) {
      expect(spec.systemPrompt).toContain("Bring Your Own Storage");
      expect(spec.systemPrompt).toContain("NEVER invent unsupported storage integrations");
    }

    const rendered = renderPromptTemplate(DEFAULT_AI_PROMPTS.outline.userPromptTemplate, {
      topic: "Cloudflare R2 Setup",
      audience: "Developers",
      keywords: "r2, byos",
      instructions: "Keep it concise",
    });
    expect(rendered).toContain("Cloudflare R2 Setup");
    expect(rendered).toContain("r2, byos");
  });

  it("reports provider configuration status without exposing secrets and fails cleanly when unconfigured", async () => {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_AI_API_TOKEN;
    delete process.env.CLOUDFLARE_AI_BASE_URL;
    delete process.env.CLOUDFLARE_AI_GATEWAY_ID;
    delete process.env.CLOUDFLARE_AI_DEFAULT_MODEL;

    const statuses = listAIProviderStatuses();
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toEqual({
      id: "cloudflare_workers_ai",
      label: "Cloudflare Workers AI",
      configured: false,
      defaultModel: DEFAULT_WORKERS_AI_MODEL,
    });
    expect(Object.keys(statuses[0])).not.toContain("apiToken");
    expect(Object.keys(statuses[0])).not.toContain("apiKey");

    const workersAI = getAIProvider("cloudflare_workers_ai");
    await expect(
      workersAI.generate({
        model: DEFAULT_WORKERS_AI_MODEL,
        systemPrompt: "sys",
        userPrompt: "usr",
        maxTokens: 100,
        temperature: 0.2,
      }),
    ).rejects.toThrow(/not configured/i);
  });

  it("resolves direct Workers AI, AI Gateway, and custom baseURL endpoints with token precedence", () => {
    expect(
      resolveCloudflareWorkersAIConfig({
        CLOUDFLARE_ACCOUNT_ID: "acct-123",
        CLOUDFLARE_API_TOKEN: "cf-tok",
      }),
    ).toEqual({
      accountId: "acct-123",
      apiToken: "cf-tok",
      baseURL: "https://api.cloudflare.com/client/v4/accounts/acct-123/ai/v1",
      defaultModel: DEFAULT_WORKERS_AI_MODEL,
    });

    expect(
      resolveCloudflareWorkersAIConfig({
        CLOUDFLARE_ACCOUNT_ID: "acct-123",
        CLOUDFLARE_API_TOKEN: "fallback-tok",
        CLOUDFLARE_AI_API_TOKEN: "dedicated-tok",
        CLOUDFLARE_AI_GATEWAY_ID: "dockmore-gw",
        CLOUDFLARE_AI_DEFAULT_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
      }),
    ).toEqual({
      accountId: "acct-123",
      apiToken: "dedicated-tok",
      baseURL: "https://gateway.ai.cloudflare.com/v1/acct-123/dockmore-gw/workers-ai/v1",
      defaultModel: "@cf/meta/llama-3.1-8b-instruct-fast",
    });

    expect(
      resolveCloudflareWorkersAIConfig({
        CLOUDFLARE_AI_API_TOKEN: "dedicated-tok",
        CLOUDFLARE_AI_BASE_URL: "https://custom-gateway.example/v1///",
      }),
    ).toEqual({
      accountId: undefined,
      apiToken: "dedicated-tok",
      baseURL: "https://custom-gateway.example/v1",
      defaultModel: DEFAULT_WORKERS_AI_MODEL,
    });

    expect(resolveCloudflareWorkersAIConfig({ CLOUDFLARE_ACCOUNT_ID: "acct-only" })).toBeNull();
    expect(resolveCloudflareWorkersAIConfig({ CLOUDFLARE_API_TOKEN: "tok-only" })).toBeNull();
  });

  it("invokes Vercel AI SDK generateText with Cloudflare Workers AI OpenAI-compatible model and accounts tokens", async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test";
    process.env.CLOUDFLARE_API_TOKEN = "secret-cf-token";

    const fakeChatModel = { modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" };
    const chatModelSpy = vi.fn(() => fakeChatModel);
    const createProviderSpy = vi.fn(() => ({ chatModel: chatModelSpy }));
    const generateTextSpy = vi.fn(async () => ({
      text: "<h2>Draft Heading</h2><p>BYOS content.</p>",
      usage: { inputTokens: 120, outputTokens: 80 },
    }));

    const adapter = new CloudflareWorkersAIAdapter({
      createProviderFn: createProviderSpy as never,
      generateTextFn: generateTextSpy as never,
    });

    expect(adapter.isConfigured()).toBe(true);
    const output = await adapter.generate({
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      systemPrompt: "System rules",
      userPrompt: "Write an outline",
      maxTokens: 512,
      temperature: 0.3,
    });

    expect(createProviderSpy).toHaveBeenCalledWith({
      name: "cloudflare-workers-ai",
      baseURL: "https://api.cloudflare.com/client/v4/accounts/acct-test/ai/v1",
      apiKey: "secret-cf-token",
    });
    expect(chatModelSpy).toHaveBeenCalledWith("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    expect(generateTextSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        model: fakeChatModel,
        system: "System rules",
        prompt: "Write an outline",
        maxOutputTokens: 512,
        temperature: 0.3,
      }),
    );
    expect(output).toEqual({
      provider: "cloudflare_workers_ai",
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      text: "<h2>Draft Heading</h2><p>BYOS content.</p>",
      inputTokens: 120,
      outputTokens: 80,
      estimatedCostUsd: estimateTokenCostUsd("@cf/meta/llama-3.3-70b-instruct-fp8-fast", 120, 80),
    });
  });

  it("normalizes blog URL slugs safely", () => {
    expect(normalizeSlug("  Hello World! Cloudflare R2 & S3  ")).toBe(
      "hello-world-cloudflare-r2-s3",
    );
    expect(normalizeSlug("///")).toBe("");
  });

  it("includes Gemma 4 26B in defaults and keeps defaultModel inside non-empty allowedModels", () => {
    expect(DEFAULT_WORKERS_AI_ALLOWED_MODELS).toContain("@cf/google/gemma-4-26b-a4b-it");

    expect(
      normalizeAllowedModels(
        [" @cf/meta/llama-3.1-8b-instruct-fast ", "@cf/meta/llama-3.1-8b-instruct-fast", ""],
        "@cf/google/gemma-4-26b-a4b-it",
      ),
    ).toEqual(["@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-3.1-8b-instruct-fast"]);

    expect(
      normalizeAllowedModels(["@cf/meta/llama-3.3-70b-instruct-fp8-fast"], "@cf/custom/model"),
    ).toEqual(["@cf/custom/model", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"]);

    // Unrestricted empty allowlist stays empty.
    expect(normalizeAllowedModels([], "@cf/google/gemma-4-26b-a4b-it")).toEqual([]);

    // Legacy non-@cf/ allowlists migrate to defaults and still guarantee defaultModel.
    const migrated = normalizeAllowedModels(["gpt-4o", "claude-3.5"], "@cf/custom/default");
    expect(migrated[0]).toBe("@cf/custom/default");
    for (const model of DEFAULT_WORKERS_AI_ALLOWED_MODELS) {
      expect(migrated).toContain(model);
    }
  });

  it("extracts actionable Cloudflare Workers AI error details without leaking secrets", async () => {
    const authErr = extractCloudflareWorkersAIError({
      name: "AI_APICallError",
      statusCode: 401,
      message: "Unauthorized with Bearer super-secret-token",
      responseBody: JSON.stringify({
        errors: [{ code: 10000, message: "Authentication error" }],
      }),
    });
    expect(authErr.code).toBe("AI_PROVIDER_AUTH_ERROR");
    expect(authErr.statusCode).toBe(502);
    expect(authErr.upstreamStatus).toBe(401);
    expect(authErr.upstreamCode).toBe(10000);
    expect(authErr.message).toContain("Authentication error");
    expect(authErr.message).not.toContain("super-secret-token");

    const retryWrapped = extractCloudflareWorkersAIError({
      name: "AI_RetryError",
      lastError: {
        name: "AI_APICallError",
        statusCode: 400,
        message: "Bad Request",
        responseBody: JSON.stringify({
          error: { code: "invalid_model", message: "No such model '@cf/bad/model'" },
        }),
      },
    });
    expect(retryWrapped.code).toBe("AI_PROVIDER_BAD_REQUEST");
    expect(retryWrapped.upstreamStatus).toBe(400);
    expect(retryWrapped.upstreamCode).toBe("invalid_model");
    expect(retryWrapped.message).toContain("No such model '@cf/bad/model'");

    const rateLimited = extractCloudflareWorkersAIError({
      statusCode: 429,
      message: "Rate limit exceeded",
    });
    expect(rateLimited.code).toBe("AI_PROVIDER_RATE_LIMITED");
    expect(rateLimited.statusCode).toBe(429);

    const timeoutErr = extractCloudflareWorkersAIError({
      name: "TimeoutError",
      message: "The operation was aborted due to timeout",
    });
    expect(timeoutErr.code).toBe("AI_PROVIDER_TIMEOUT");
    expect(timeoutErr.statusCode).toBe(504);

    // Ensure secret bearer token in fallback message is redacted.
    const bearerErr = extractCloudflareWorkersAIError({
      message: "Request failed: Bearer abc.def.ghi",
    });
    expect(bearerErr.message).toContain("Bearer [redacted]");
    expect(bearerErr.message).not.toContain("abc.def.ghi");

    process.env.CLOUDFLARE_ACCOUNT_ID = "acct-test";
    process.env.CLOUDFLARE_API_TOKEN = "secret-cf-token";
    const adapter = new CloudflareWorkersAIAdapter({
      createProviderFn: (() => ({ chatModel: () => ({}) })) as never,
      generateTextFn: (async () => {
        throw {
          name: "AI_APICallError",
          statusCode: 400,
          message: "Bad Request",
          responseBody: JSON.stringify({
            errors: [{ code: 5007, message: "No such model" }],
          }),
        };
      }) as never,
    });

    await expect(
      adapter.generate({
        model: "@cf/google/gemma-4-26b-a4b-it",
        systemPrompt: "sys",
        userPrompt: "usr",
        maxTokens: 256,
        temperature: 0.3,
      }),
    ).rejects.toMatchObject({
      code: "AI_PROVIDER_BAD_REQUEST",
      statusCode: 502,
      message: expect.stringContaining("No such model"),
    });
  });
});
