export type AIProviderId = "openai" | "anthropic" | "gemini";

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
  let inputPer1M = 0.5;
  let outputPer1M = 1.5;

  if (normalized.includes("claude") && normalized.includes("sonnet")) {
    inputPer1M = 3.0;
    outputPer1M = 15.0;
  } else if (normalized.includes("claude") && normalized.includes("haiku")) {
    inputPer1M = 0.8;
    outputPer1M = 4.0;
  } else if (normalized.includes("gemini") && normalized.includes("pro")) {
    inputPer1M = 1.25;
    outputPer1M = 5.0;
  } else if (normalized.includes("gemini") && normalized.includes("flash")) {
    inputPer1M = 0.15;
    outputPer1M = 0.6;
  } else if (normalized.includes("gpt-4o-mini") || normalized.includes("4.1-mini")) {
    inputPer1M = 0.15;
    outputPer1M = 0.6;
  }

  const cost = (inputTokens / 1_000_000) * inputPer1M + (outputTokens / 1_000_000) * outputPer1M;
  return Number(cost.toFixed(6));
}
