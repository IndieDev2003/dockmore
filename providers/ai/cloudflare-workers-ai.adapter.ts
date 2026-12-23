import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText } from "ai";
import { ProviderError } from "@/lib/errors";
import { logger } from "@/lib/logger";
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

export interface ParsedCloudflareWorkersAIError {
  code: string;
  statusCode: number;
  message: string;
  upstreamStatus?: number;
  upstreamCode?: string | number;
}

function sanitizeErrorDetail(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function unwrapUpstreamError(error: unknown): Record<string, unknown> | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current !== "object" || current === null) {
      return null;
    }
    const rec = current as Record<string, unknown>;
    if (rec.lastError && typeof rec.lastError === "object") {
      current = rec.lastError;
      continue;
    }
    if (Array.isArray(rec.errors) && rec.errors.length > 0) {
      const last = rec.errors[rec.errors.length - 1];
      if (typeof last === "object" && last !== null && "message" in last && "name" in last) {
        current = last;
        continue;
      }
    }
    if (
      rec.statusCode === undefined &&
      rec.responseBody === undefined &&
      rec.name !== "AbortError" &&
      rec.name !== "TimeoutError" &&
      rec.cause &&
      typeof rec.cause === "object"
    ) {
      current = rec.cause;
      continue;
    }
    return rec;
  }
  return typeof current === "object" && current !== null
    ? (current as Record<string, unknown>)
    : null;
}

function parseResponseBodyError(body: unknown): {
  detail?: string;
  upstreamCode?: string | number;
} {
  let parsed: unknown = body;
  if (typeof body === "string") {
    const trimmed = body.trim();
    if (!trimmed) {
      return {};
    }
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      return { detail: sanitizeErrorDetail(trimmed) };
    }
  }

  if (typeof parsed !== "object" || parsed === null) {
    return {};
  }

  const obj = parsed as Record<string, unknown>;

  // Cloudflare REST v4 error format: { errors: [{ code, message }] }
  if (Array.isArray(obj.errors) && obj.errors.length > 0) {
    const first = obj.errors[0];
    if (typeof first === "object" && first !== null) {
      const cfErr = first as Record<string, unknown>;
      const msg =
        typeof cfErr.message === "string" ? sanitizeErrorDetail(cfErr.message) : undefined;
      const code =
        typeof cfErr.code === "string" || typeof cfErr.code === "number" ? cfErr.code : undefined;
      if (msg) {
        return { detail: msg, upstreamCode: code };
      }
    }
  }

  // OpenAI-compatible error format: { error: { code, message } }
  if (typeof obj.error === "object" && obj.error !== null) {
    const oaiErr = obj.error as Record<string, unknown>;
    const msg =
      typeof oaiErr.message === "string" ? sanitizeErrorDetail(oaiErr.message) : undefined;
    const code =
      typeof oaiErr.code === "string" || typeof oaiErr.code === "number" ? oaiErr.code : undefined;
    if (msg) {
      return { detail: msg, upstreamCode: code };
    }
  }

  if (typeof obj.message === "string") {
    return { detail: sanitizeErrorDetail(obj.message) };
  }

  return {};
}

export function extractCloudflareWorkersAIError(error: unknown): ParsedCloudflareWorkersAIError {
  const unwrapped = unwrapUpstreamError(error);
  const name = typeof unwrapped?.name === "string" ? unwrapped.name : undefined;

  if (name === "AbortError" || name === "TimeoutError") {
    return {
      code: "AI_PROVIDER_TIMEOUT",
      statusCode: 504,
      message: "Cloudflare Workers AI request timed out. Try again or use a faster model.",
    };
  }

  const upstreamStatus =
    typeof unwrapped?.statusCode === "number" && Number.isFinite(unwrapped.statusCode)
      ? unwrapped.statusCode
      : undefined;

  const fromBody = parseResponseBodyError(unwrapped?.responseBody);
  const rawMessage =
    typeof unwrapped?.message === "string"
      ? unwrapped.message
      : error instanceof Error
        ? error.message
        : undefined;
  const fallbackDetail = rawMessage ? sanitizeErrorDetail(rawMessage) : undefined;
  const detail = fromBody.detail || fallbackDetail;
  const upstreamCode = fromBody.upstreamCode;

  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return {
      code: "AI_PROVIDER_AUTH_ERROR",
      statusCode: 502,
      upstreamStatus,
      upstreamCode,
      message: `Cloudflare Workers AI authentication failed (HTTP ${upstreamStatus})${detail ? `: ${detail}` : ""}. Verify CLOUDFLARE_ACCOUNT_ID and that CLOUDFLARE_API_TOKEN has Workers AI permissions.`,
    };
  }

  if (upstreamStatus === 400 || upstreamStatus === 404 || upstreamStatus === 422) {
    return {
      code: "AI_PROVIDER_BAD_REQUEST",
      statusCode: 502,
      upstreamStatus,
      upstreamCode,
      message: `Cloudflare Workers AI rejected the request (HTTP ${upstreamStatus})${detail ? `: ${detail}` : ""}`,
    };
  }

  if (upstreamStatus === 429) {
    return {
      code: "AI_PROVIDER_RATE_LIMITED",
      statusCode: 429,
      upstreamStatus,
      upstreamCode,
      message: `Cloudflare Workers AI rate limit exceeded (HTTP 429)${detail ? `: ${detail}` : ""}`,
    };
  }

  return {
    code: "AI_PROVIDER_ERROR",
    statusCode: 502,
    upstreamStatus,
    upstreamCode,
    message: detail
      ? `Failed to communicate with Cloudflare Workers AI: ${detail}`
      : "Failed to communicate with Cloudflare Workers AI",
  };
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
        abortSignal: input.signal ?? AbortSignal.timeout(90_000),
      });

      const text = result.text.trim();
      if (!text) {
        const finishReason =
          typeof result.finishReason === "string" ? result.finishReason : undefined;
        const hint =
          finishReason === "length"
            ? " (finishReason=length; try increasing Max Output Tokens)"
            : finishReason
              ? ` (finishReason=${finishReason})`
              : "";
        throw new ProviderError(`Cloudflare Workers AI returned an empty completion${hint}`, {
          code: "AI_EMPTY_COMPLETION",
          statusCode: 502,
          details: { model: modelName, ...(finishReason ? { finishReason } : {}) },
        });
      }

      const inputTokens = result.usage?.inputTokens ?? 0;
      const outputTokens = result.usage?.outputTokens ?? 0;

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
      const parsed = extractCloudflareWorkersAIError(error);
      logger.error("Cloudflare Workers AI request failed", {
        model: modelName,
        baseURL: config.baseURL,
        code: parsed.code,
        upstreamStatus: parsed.upstreamStatus,
        upstreamCode: parsed.upstreamCode,
        message: parsed.message,
      });
      throw new ProviderError(parsed.message, {
        code: parsed.code,
        statusCode: parsed.statusCode,
        details: {
          model: modelName,
          ...(parsed.upstreamStatus ? { upstreamStatus: parsed.upstreamStatus } : {}),
          ...(parsed.upstreamCode !== undefined ? { upstreamCode: parsed.upstreamCode } : {}),
        },
        cause: error,
      });
    }
  }
}
