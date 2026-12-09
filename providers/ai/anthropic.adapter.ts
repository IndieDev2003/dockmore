import { ProviderError } from "@/lib/errors";
import {
  type AIGenerateInput,
  type AIGenerateOutput,
  type AIProvider,
  estimateTokenCostUsd,
} from "@/providers/ai/contracts";

interface AnthropicMessageResponse {
  content?: Array<{ type?: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
}

export class AnthropicProviderAdapter implements AIProvider {
  readonly id = "anthropic" as const;
  readonly label = "Anthropic";

  private getApiKey(): string | undefined {
    return process.env.ANTHROPIC_API_KEY?.trim() || undefined;
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  getDefaultModel(): string {
    return process.env.ANTHROPIC_DEFAULT_MODEL?.trim() || "claude-3-5-sonnet-latest";
  }

  async generate(input: AIGenerateInput): Promise<AIGenerateOutput> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new ProviderError("Anthropic provider is not configured on this server", {
        code: "AI_PROVIDER_UNCONFIGURED",
        statusCode: 503,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    const signal = input.signal ?? controller.signal;

    try {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: input.model,
          max_tokens: input.maxTokens,
          temperature: input.temperature,
          system: input.systemPrompt,
          messages: [{ role: "user", content: input.userPrompt }],
        }),
        signal,
      });

      const payload = (await response.json().catch(() => ({}))) as AnthropicMessageResponse;
      if (!response.ok) {
        throw new ProviderError(
          payload.error?.message || `Anthropic request failed (${response.status})`,
          { code: "AI_PROVIDER_ERROR", statusCode: 502 },
        );
      }

      const text =
        payload.content
          ?.filter((block) => block.type === "text" && block.text)
          .map((block) => block.text)
          .join("\n")
          .trim() ?? "";

      if (!text) {
        throw new ProviderError("Anthropic returned an empty completion", {
          code: "AI_EMPTY_RESPONSE",
          statusCode: 502,
        });
      }

      const inputTokens = payload.usage?.input_tokens ?? 0;
      const outputTokens = payload.usage?.output_tokens ?? 0;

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
      throw new ProviderError("Failed to communicate with Anthropic provider", {
        code: "AI_NETWORK_ERROR",
        statusCode: 502,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
