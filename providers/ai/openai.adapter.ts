import { ProviderError } from "@/lib/errors";
import {
  type AIGenerateInput,
  type AIGenerateOutput,
  type AIProvider,
  estimateTokenCostUsd,
} from "@/providers/ai/contracts";

interface OpenAIChatResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

export class OpenAIProviderAdapter implements AIProvider {
  readonly id = "openai" as const;
  readonly label = "OpenAI-Compatible";

  private getApiKey(): string | undefined {
    return process.env.OPENAI_API_KEY?.trim() || undefined;
  }

  private getBaseUrl(): string {
    return (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  getDefaultModel(): string {
    return process.env.OPENAI_DEFAULT_MODEL?.trim() || "gpt-4o-mini";
  }

  async generate(input: AIGenerateInput): Promise<AIGenerateOutput> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new ProviderError("OpenAI provider is not configured on this server", {
        code: "AI_PROVIDER_UNCONFIGURED",
        statusCode: 503,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    const signal = input.signal ?? controller.signal;

    try {
      const response = await fetch(`${this.getBaseUrl()}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: input.model,
          temperature: input.temperature,
          max_tokens: input.maxTokens,
          messages: [
            { role: "system", content: input.systemPrompt },
            { role: "user", content: input.userPrompt },
          ],
        }),
        signal,
      });

      const payload = (await response.json().catch(() => ({}))) as OpenAIChatResponse;
      if (!response.ok) {
        throw new ProviderError(
          payload.error?.message || `OpenAI-compatible request failed (${response.status})`,
          { code: "AI_PROVIDER_ERROR", statusCode: 502 },
        );
      }

      const text = payload.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) {
        throw new ProviderError("AI provider returned an empty completion", {
          code: "AI_EMPTY_RESPONSE",
          statusCode: 502,
        });
      }

      const inputTokens = payload.usage?.prompt_tokens ?? 0;
      const outputTokens = payload.usage?.completion_tokens ?? 0;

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
      throw new ProviderError("Failed to communicate with OpenAI-compatible provider", {
        code: "AI_NETWORK_ERROR",
        statusCode: 502,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
