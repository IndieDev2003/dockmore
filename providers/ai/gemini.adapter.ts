import { ProviderError } from "@/lib/errors";
import {
  type AIGenerateInput,
  type AIGenerateOutput,
  type AIProvider,
  estimateTokenCostUsd,
} from "@/providers/ai/contracts";

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: { message?: string };
}

export class GeminiProviderAdapter implements AIProvider {
  readonly id = "gemini" as const;
  readonly label = "Google Gemini";

  private getApiKey(): string | undefined {
    return process.env.GEMINI_API_KEY?.trim() || undefined;
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  getDefaultModel(): string {
    return process.env.GEMINI_DEFAULT_MODEL?.trim() || "gemini-2.5-flash";
  }

  async generate(input: AIGenerateInput): Promise<AIGenerateOutput> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new ProviderError("Google Gemini provider is not configured on this server", {
        code: "AI_PROVIDER_UNCONFIGURED",
        statusCode: 503,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    const signal = input.signal ?? controller.signal;

    try {
      const modelPath = encodeURIComponent(input.model);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelPath}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: input.userPrompt }] }],
          generationConfig: {
            temperature: input.temperature,
            maxOutputTokens: input.maxTokens,
          },
        }),
        signal,
      });

      const payload = (await response.json().catch(() => ({}))) as GeminiGenerateResponse;
      if (!response.ok) {
        throw new ProviderError(
          payload.error?.message || `Gemini request failed (${response.status})`,
          { code: "AI_PROVIDER_ERROR", statusCode: 502 },
        );
      }

      const text =
        payload.candidates?.[0]?.content?.parts
          ?.map((part) => part.text ?? "")
          .join("")
          .trim() ?? "";

      if (!text) {
        throw new ProviderError("Gemini returned an empty completion", {
          code: "AI_EMPTY_RESPONSE",
          statusCode: 502,
        });
      }

      const inputTokens = payload.usageMetadata?.promptTokenCount ?? 0;
      const outputTokens = payload.usageMetadata?.candidatesTokenCount ?? 0;

      return {
        provider: this.id,
        model: input.model,
        text,
        inputTokens,
        outputTokens,
        estimatedCostUsd: estimateTokenCostUsd(input.model, inputTokens, outputTokens),
      };
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError("Failed to communicate with Google Gemini provider", {
        code: "AI_NETWORK_ERROR",
        statusCode: 502,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
