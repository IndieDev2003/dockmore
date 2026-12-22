import { ValidationError } from "@/lib/errors";
import { CloudflareWorkersAIAdapter } from "@/providers/ai/cloudflare-workers-ai.adapter";
import type { AIProvider, AIProviderId, AIProviderStatus } from "@/providers/ai/contracts";

const ADAPTERS: Record<AIProviderId, AIProvider> = {
  cloudflare_workers_ai: new CloudflareWorkersAIAdapter(),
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
