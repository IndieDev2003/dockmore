import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText } from "ai";
import { ProviderError } from "@/lib/errors";
import {
  type AIGenerateInput,
  type AIGenerateOutput,
  type AIProvider,
  DEFAULT_WORKERS_AI_MODEL,
  estimateTokenCostUsd,
} from "@/providers/ai/contracts";

export type WorkersAIEnvSource = Record<string, string | undefined>;

export interface CloudflareWorkersAIConfig {
  accountId?: string;
  apiToken: string;
  baseURL: string;
  defaultModel: string;
}

export function resolveCloudflareWorkersAIConfig(
  env: WorkersAIEnvSource = process.env,
): CloudflareWorkersAIConfig | null {
  const apiToken = env.CLOUDFLARE_AI_API_TOKEN?.trim() || env.CLOUDFLARE_API_TOKEN?.trim();
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim() || undefined;
  const gatewayId = env.CLOUDFLARE_AI_GATEWAY_ID?.trim() || undefined;
  const explicitBaseUrl = env.CLOUDFLARE_AI_BASE_URL?.trim().replace(/\/+$/, "") || undefined;

  let baseURL: string | undefined;
  if (explicitBaseUrl) {
    baseURL = explicitBaseUrl;
  } else if (accountId && gatewayId) {
    baseURL = `https://gateway.ai.cloudflare.com/v1/${encodeURIComponent(accountId)}/${encodeURIComponent(gatewayId)}/workers-ai/v1`;
  } else if (accountId) {
    baseURL = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1`;
  }

  if (!apiToken || !baseURL) {
    return null;
  }

  return {
    accountId,
    apiToken,
    baseURL,
    defaultModel: env.CLOUDFLARE_AI_DEFAULT_MODEL?.trim() || DEFAULT_WORKERS_AI_MODEL,
  };
}

interface CloudflareWorkersAIAdapterOptions {
  generateTextFn?: typeof generateText;
  createProviderFn?: typeof createOpenAICompatible;
}

export class CloudflareWorkersAIAdapter implements AIProvider {
  readonly id = "cloudflare_workers_ai" as const;
  readonly label = "Cloudflare Workers AI";
  private readonly generateTextFn: typeof generateText;
  private readonly createProviderFn: typeof createOpenAICompatible;

  constructor(options?: CloudflareWorkersAIAdapterOptions) {
    this.generateTextFn = options?.generateTextFn ?? generateText;
    this.createProviderFn = options?.createProviderFn ?? createOpenAICompatible;
  }

  isConfigured(): boolean {
    return resolveCloudflareWorkersAIConfig() !== null;
  }

  getDefaultModel(): string {
    return process.env.CLOUDFLARE_AI_DEFAULT_MODEL?.trim() || DEFAULT_WORKERS_AI_MODEL;
  }

  async generate(input: AIGenerateInput): Promise<AIGenerateOutput> {
    const config = resolveCloudflareWorkersAIConfig();
    if (!config) {
      throw new ProviderError(
        "Cloudflare Workers AI is not configured on this server. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.",
        {
          code: "AI_PROVIDER_NOT_CONFIGURED",
          statusCode: 503,
        },
      );
    }

    const modelName = input.model.trim() || config.defaultModel;

    try {
      const provider = this.createProviderFn({
        name: "cloudflare-workers-ai",
        baseURL: config.baseURL,
        apiKey: config.apiToken,
      });

      const result = await this.generateTextFn({
        model: provider.chatModel(modelName),
        system: input.systemPrompt,
        prompt: input.userPrompt,
        maxOutputTokens: input.maxTokens,
        temperature: input.temperature,
        abortSignal: input.signal ?? AbortSignal.timeout(45_000),
      });

      const text = result.text.trim();
      if (!text) {
        throw new ProviderError("Cloudflare Workers AI returned an empty completion", {
          code: "AI_EMPTY_COMPLETION",
          statusCode: 502,
        });
      }

      const inputTokens = result.usage.inputTokens ?? 0;
      const outputTokens = result.usage.outputTokens ?? 0;

      return {
        provider: this.id,
        model: modelName,
        text,
        inputTokens,
        outputTokens,
        estimatedCostUsd: estimateTokenCostUsd(modelName, inputTokens, outputTokens),
      };
    } catch (error) {
      if (error instanceof ProviderError) {
        throw error;
      }
      throw new ProviderError("Failed to communicate with Cloudflare Workers AI", {
        code: "AI_PROVIDER_ERROR",
        statusCode: 502,
        cause: error,
      });
    }
  }
}
