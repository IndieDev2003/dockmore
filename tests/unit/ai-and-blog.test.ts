import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_AI_PROMPTS, renderPromptTemplate } from "@/modules/ai/prompts";
import { normalizeSlug } from "@/modules/blogs/blog.service";
import { getAIProvider, listAIProviderStatuses } from "@/providers/ai/registry";

describe("AI Provider Abstraction, Prompt Guardrails, and Blog Helpers", () => {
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
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const statuses = listAIProviderStatuses();
    expect(statuses).toHaveLength(3);
    for (const s of statuses) {
      expect(s.configured).toBe(false);
      expect(Object.keys(s)).not.toContain("apiKey");
    }

    const openai = getAIProvider("openai");
    await expect(
      openai.generate({
        model: "gpt-4o-mini",
        systemPrompt: "sys",
        userPrompt: "usr",
        maxTokens: 100,
        temperature: 0.2,
      }),
    ).rejects.toThrow(/not configured/i);
  });

  it("normalizes blog URL slugs safely", () => {
    expect(normalizeSlug("  Hello World! Cloudflare R2 & S3  ")).toBe(
      "hello-world-cloudflare-r2-s3",
    );
    expect(normalizeSlug("///")).toBe("");
  });
});
