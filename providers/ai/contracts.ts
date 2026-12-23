export const AI_PROVIDER_IDS = ["cloudflare_workers_ai"] as const;

export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];

export const DEFAULT_WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export const DEFAULT_WORKERS_AI_ALLOWED_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-3.1-8b-instruct-fast",
  "@cf/meta/llama-3.1-8b-instruct",
  "@cf/qwen/qwen2.5-coder-32b-instruct",
  "@cf/mistralai/mistral-small-3.1-24b-instruct",
  "@cf/google/gemma-3-12b-it",
  "@cf/google/gemma-4-26b-a4b-it",
] as const;

export interface AIGenerateInput {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}

export interface AIGenerateOutput {
  provider: AIProviderId;
  model: string;
  text: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface AIProviderStatus {
  id: AIProviderId;
  label: string;
  configured: boolean;
  defaultModel: string;
}

export interface AIProvider {
  readonly id: AIProviderId;
  readonly label: string;
  isConfigured(): boolean;
  getDefaultModel(): string;
  generate(input: AIGenerateInput): Promise<AIGenerateOutput>;
}

export function estimateTokenCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const normalized = model.toLowerCase();
  let inputPer1M = 0.2;
  let outputPer1M = 0.8;

  if (normalized.includes("llama-3.3-70b")) {
    inputPer1M = 0.29;
    outputPer1M = 2.25;
  } else if (normalized.includes("8b")) {
    inputPer1M = 0.045;
    outputPer1M = 0.38;
  } else if (
    normalized.includes("gemma") ||
    normalized.includes("mistral") ||
    normalized.includes("qwen")
  ) {
    inputPer1M = 0.2;
    outputPer1M = 0.8;
  }

  const cost = (inputTokens / 1_000_000) * inputPer1M + (outputTokens / 1_000_000) * outputPer1M;
  return Number(cost.toFixed(6));
}
