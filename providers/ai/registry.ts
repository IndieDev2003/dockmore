import { ValidationError } from "@/lib/errors";
import { AnthropicProviderAdapter } from "@/providers/ai/anthropic.adapter";
import type { AIProvider, AIProviderId, AIProviderStatus } from "@/providers/ai/contracts";
import { GeminiProviderAdapter } from "@/providers/ai/gemini.adapter";
import { OpenAIProviderAdapter } from "@/providers/ai/openai.adapter";

const ADAPTERS: Record<AIProviderId, AIProvider> = {
  openai: new OpenAIProviderAdapter(),
  anthropic: new AnthropicProviderAdapter(),
  gemini: new GeminiProviderAdapter(),
};

export function getAIProvider(id: AIProviderId): AIProvider {
  const adapter = ADAPTERS[id];
  if (!adapter) {
    throw new ValidationError(`Unsupported AI provider: ${id}`);
  }
  return adapter;
}

export function listAIProviderStatuses(): AIProviderStatus[] {
  return (Object.values(ADAPTERS) as AIProvider[]).map((provider) => ({
    id: provider.id,
    label: provider.label,
    configured: provider.isConfigured(),
    defaultModel: provider.getDefaultModel(),
  }));
}
