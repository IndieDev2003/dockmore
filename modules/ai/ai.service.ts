import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { AppError, AuthorizationError, RateLimitError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeRichHtml } from "@/lib/security/sanitize";
import { AIContentGenerationModel, type AIOperation } from "@/models/ai-content-generation.model";
import { AIPromptTemplateModel } from "@/models/ai-prompt-template.model";
import { AISettingsModel } from "@/models/ai-settings.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { DEFAULT_AI_PROMPTS, renderPromptTemplate } from "@/modules/ai/prompts";
import {
  type AIProviderId,
  DEFAULT_WORKERS_AI_ALLOWED_MODELS,
  DEFAULT_WORKERS_AI_MODEL,
} from "@/providers/ai/contracts";
import { getAIProvider, listAIProviderStatuses } from "@/providers/ai/registry";

export function normalizeAllowedModels(
  allowedModels: readonly string[],
  defaultModel: string,
): string[] {
  const cleaned = Array.from(new Set(allowedModels.map((m) => m.trim()).filter(Boolean)));
  if (cleaned.length === 0) {
    return [];
  }

  // Migrate pre-Cloudflare allowlists that contain no @cf/ model identifiers.
  const base = cleaned.some((m) => m.startsWith("@cf/"))
    ? cleaned
    : [...DEFAULT_WORKERS_AI_ALLOWED_MODELS];

  const trimmedDefault = defaultModel.trim();
  if (trimmedDefault && !base.includes(trimmedDefault)) {
    return [trimmedDefault, ...base];
  }

  return base;
}

export async function getAISettings() {
  await connectDB();
  let doc = await AISettingsModel.findOne({ singletonKey: "default" }).lean();
  if (!doc) {
    const initialDefaultModel =
      process.env.CLOUDFLARE_AI_DEFAULT_MODEL?.trim() || DEFAULT_WORKERS_AI_MODEL;
    const created = await AISettingsModel.create({
      singletonKey: "default",
      defaultProvider: "cloudflare_workers_ai",
      defaultModel: initialDefaultModel,
      allowedModels: normalizeAllowedModels(DEFAULT_WORKERS_AI_ALLOWED_MODELS, initialDefaultModel),
    });
    doc = created.toObject();
  }

  // Normalize pre-migration settings documents that still point at removed providers/models.
  const defaultProvider: AIProviderId =
    doc.defaultProvider === "cloudflare_workers_ai" ? doc.defaultProvider : "cloudflare_workers_ai";
  const defaultModel = doc.defaultModel?.startsWith("@cf/")
    ? doc.defaultModel
    : process.env.CLOUDFLARE_AI_DEFAULT_MODEL?.trim() || DEFAULT_WORKERS_AI_MODEL;
  const allowedModels = normalizeAllowedModels(doc.allowedModels, defaultModel);

  return {
    defaultProvider,
    defaultModel,
    allowedModels,
    maxOutputTokens: doc.maxOutputTokens,
    monthlyTokenBudget: doc.monthlyTokenBudget,
    monthlyCostBudgetUsd: doc.monthlyCostBudgetUsd,
    temperature: doc.temperature,
    updatedBy: doc.updatedBy,
    updatedAt: doc.updatedAt.toISOString(),
    providers: listAIProviderStatuses(),
  };
}

export async function updateAISettings(
  adminUserId: string,
  updates: Partial<{
    defaultProvider: AIProviderId;
    defaultModel: string;
    allowedModels: string[];
    maxOutputTokens: number;
    monthlyTokenBudget: number;
    monthlyCostBudgetUsd: number;
    temperature: number;
  }>,
) {
  await connectDB();
  const nextUpdates = { ...updates };
  if (updates.defaultModel !== undefined || updates.allowedModels !== undefined) {
    const existing = await AISettingsModel.findOne({ singletonKey: "default" }).lean();
    const effectiveDefaultModel =
      updates.defaultModel?.trim() ||
      (existing?.defaultModel?.startsWith("@cf/")
        ? existing.defaultModel
        : process.env.CLOUDFLARE_AI_DEFAULT_MODEL?.trim() || DEFAULT_WORKERS_AI_MODEL);
    const effectiveAllowedModels = updates.allowedModels ??
      existing?.allowedModels ?? [...DEFAULT_WORKERS_AI_ALLOWED_MODELS];

    if (updates.defaultModel !== undefined) {
      nextUpdates.defaultModel = effectiveDefaultModel;
    }
    nextUpdates.allowedModels = normalizeAllowedModels(
      effectiveAllowedModels,
      effectiveDefaultModel,
    );
  }

  const doc = await AISettingsModel.findOneAndUpdate(
    { singletonKey: "default" },
    { $set: { ...nextUpdates, updatedBy: adminUserId } },
    { upsert: true, new: true },
  ).lean();

  await recordActivity({
    userId: adminUserId,
    action: "admin.ai.settings_updated",
    resourceType: "ai",
    resourceName: doc?.defaultProvider ?? "cloudflare_workers_ai",
    status: "success",
    details: {
      defaultProvider: doc?.defaultProvider,
      defaultModel: doc?.defaultModel,
      maxOutputTokens: doc?.maxOutputTokens,
    },
  });

  return getAISettings();
}

export async function listPromptTemplates() {
  await connectDB();
  const existing = await AIPromptTemplateModel.find().lean();
  const map = new Map(existing.map((t) => [t.key, t]));

  const operations = Object.keys(DEFAULT_AI_PROMPTS) as AIOperation[];
  for (const op of operations) {
    if (!map.has(op)) {
      const spec = DEFAULT_AI_PROMPTS[op];
      const created = await AIPromptTemplateModel.create({
        key: spec.key,
        name: spec.name,
        operation: spec.operation,
        version: 1,
        systemPrompt: spec.systemPrompt,
        userPromptTemplate: spec.userPromptTemplate,
        updatedBy: "system",
        history: [],
      });
      map.set(op, created.toObject());
    }
  }

  return operations.map((op) => {
    const t = map.get(op);
    if (!t) {
      throw new ValidationError(`Missing prompt template for ${op}`);
    }
    return {
      key: t.key,
      name: t.name,
      operation: t.operation,
      version: t.version,
      systemPrompt: t.systemPrompt,
      userPromptTemplate: t.userPromptTemplate,
      updatedBy: t.updatedBy,
      updatedAt: t.updatedAt.toISOString(),
      historyCount: t.history.length,
    };
  });
}

export async function updatePromptTemplate(
  adminUserId: string,
  key: AIOperation,
  input: { name?: string; systemPrompt: string; userPromptTemplate: string },
) {
  await connectDB();
  await listPromptTemplates();

  const current = await AIPromptTemplateModel.findOne({ key });
  if (!current) {
    throw new ValidationError("Prompt template not found");
  }

  current.history.push({
    version: current.version,
    systemPrompt: current.systemPrompt,
    userPromptTemplate: current.userPromptTemplate,
    updatedBy: current.updatedBy,
    updatedAt: current.updatedAt,
  });

  if (input.name) current.name = input.name.trim();
  current.systemPrompt = input.systemPrompt;
  current.userPromptTemplate = input.userPromptTemplate;
  current.version += 1;
  current.updatedBy = adminUserId;
  await current.save();

  await recordActivity({
    userId: adminUserId,
    action: "admin.ai.prompt_template_updated",
    resourceType: "ai",
    resourceId: current.key,
    resourceName: current.name,
    status: "success",
    details: { version: current.version },
  });

  return {
    key: current.key,
    name: current.name,
    operation: current.operation,
    version: current.version,
    systemPrompt: current.systemPrompt,
    userPromptTemplate: current.userPromptTemplate,
    updatedBy: current.updatedBy,
    updatedAt: current.updatedAt.toISOString(),
    historyCount: current.history.length,
  };
}

export async function getAIUsageSummary() {
  await connectDB();
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  const [monthlyAgg, byProviderAgg] = await Promise.all([
    AIContentGenerationModel.aggregate<{
      totalTokens: number;
      totalCostUsd: number;
      count: number;
    }>([
      { $match: { createdAt: { $gte: monthStart }, status: "completed" } },
      {
        $group: {
          _id: null,
          totalTokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } },
          totalCostUsd: { $sum: "$estimatedCostUsd" },
          count: { $sum: 1 },
        },
      },
    ]),
    AIContentGenerationModel.aggregate<{
      _id: { provider: string; modelName: string };
      count: number;
      tokens: number;
      costUsd: number;
    }>([
      { $match: { createdAt: { $gte: monthStart } } },
      {
        $group: {
          _id: { provider: "$provider", modelName: "$modelName" },
          count: { $sum: 1 },
          tokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } },
          costUsd: { $sum: "$estimatedCostUsd" },
        },
      },
    ]),
  ]);

  const totals = monthlyAgg[0] ?? { totalTokens: 0, totalCostUsd: 0, count: 0 };

  return {
    monthStart: monthStart.toISOString(),
    totalGenerations: totals.count,
    totalTokens: totals.totalTokens,
    totalCostUsd: Number(totals.totalCostUsd.toFixed(4)),
    breakdown: byProviderAgg.map((entry) => ({
      provider: entry._id.provider,
      modelName: entry._id.modelName,
      count: entry.count,
      tokens: entry.tokens,
      costUsd: Number(entry.costUsd.toFixed(4)),
    })),
  };
}

export async function runAIGeneration(params: {
  adminUserId: string;
  operation: AIOperation;
  topic: string;
  audience?: string;
  keywords?: string;
  instructions?: string;
  provider?: AIProviderId;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  blogPostId?: string | null;
}) {
  await connectDB();

  const rl = await checkRateLimit(`ai-gen:${params.adminUserId}`, {
    limit: 20,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    throw new RateLimitError("AI generation rate limit reached. Try again shortly.");
  }

  const settings = await getAISettings();
  const usage = await getAIUsageSummary();

  if (
    usage.totalTokens >= settings.monthlyTokenBudget ||
    usage.totalCostUsd >= settings.monthlyCostBudgetUsd
  ) {
    throw new AuthorizationError(
      "Monthly AI token or cost budget has been reached. Adjust AI settings to continue.",
      "AI_BUDGET_EXCEEDED",
    );
  }

  const templates = await listPromptTemplates();
  const template = templates.find((t) => t.operation === params.operation);
  if (!template) {
    throw new ValidationError(`Unsupported AI operation: ${params.operation}`);
  }

  const providerId = params.provider ?? settings.defaultProvider;
  const provider = getAIProvider(providerId);
  const modelName = params.model?.trim() || settings.defaultModel || provider.getDefaultModel();

  if (settings.allowedModels.length > 0 && !settings.allowedModels.includes(modelName)) {
    throw new ValidationError(
      `Model '${modelName}' is not in the administrator allowedModels list.`,
    );
  }

  const maxTokens = Math.min(
    Math.max(params.maxTokens ?? settings.maxOutputTokens, 128),
    settings.maxOutputTokens,
  );
  const temperature = Math.min(Math.max(params.temperature ?? settings.temperature, 0), 1.2);

  const userPrompt = renderPromptTemplate(template.userPromptTemplate, {
    topic: params.topic.trim(),
    audience: params.audience?.trim() || "Cloud infrastructure engineers, developers, and teams",
    keywords: params.keywords?.trim() || "",
    instructions: params.instructions?.trim() || "",
  });

  const blogObjId =
    params.blogPostId && mongoose.isValidObjectId(params.blogPostId)
      ? new mongoose.Types.ObjectId(params.blogPostId)
      : null;

  try {
    const result = await provider.generate({
      model: modelName,
      systemPrompt: template.systemPrompt,
      userPrompt,
      maxTokens,
      temperature,
    });

    const sanitizedOutput =
      params.operation === "seo" ? result.text : sanitizeRichHtml(result.text);

    const record = await AIContentGenerationModel.create({
      provider: providerId,
      modelName: result.model,
      operation: params.operation,
      promptTemplateId: template.key,
      promptTemplateVersion: template.version,
      adminUserId: params.adminUserId,
      blogPostId: blogObjId,
      topic: params.topic.trim().slice(0, 500),
      instructions: (params.instructions ?? "").slice(0, 4000),
      outputText: sanitizedOutput,
      status: "completed",
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      estimatedCostUsd: result.estimatedCostUsd,
      humanReviewStatus: "pending",
      errorMessage: null,
    });

    await recordActivity({
      userId: params.adminUserId,
      action: `admin.ai.generate.${params.operation}`,
      resourceType: "ai",
      resourceId: record._id.toString(),
      resourceName: params.topic.slice(0, 80),
      status: "success",
      details: {
        provider: providerId,
        modelName: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      },
    });

    return {
      id: record._id.toString(),
      provider: record.provider,
      modelName: record.modelName,
      operation: record.operation,
      outputText: record.outputText,
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      estimatedCostUsd: record.estimatedCostUsd,
      humanReviewStatus: record.humanReviewStatus,
      createdAt: record.createdAt.toISOString(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI generation failed";
    logger.warn("AI generation error", {
      provider: providerId,
      modelName,
      operation: params.operation,
      ...(error instanceof AppError ? { code: error.code } : {}),
      message,
    });

    await AIContentGenerationModel.create({
      provider: providerId,
      modelName,
      operation: params.operation,
      promptTemplateId: template.key,
      promptTemplateVersion: template.version,
      adminUserId: params.adminUserId,
      blogPostId: blogObjId,
      topic: params.topic.trim().slice(0, 500),
      instructions: (params.instructions ?? "").slice(0, 4000),
      outputText: "",
      status: "failed",
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      humanReviewStatus: "pending",
      errorMessage: message,
    }).catch(() => undefined);

    throw error;
  }
}

export async function listAIGenerations(limit = 40) {
  await connectDB();
  const docs = await AIContentGenerationModel.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .lean();

  return docs.map((d) => ({
    id: d._id.toString(),
    provider: d.provider,
    modelName: d.modelName,
    operation: d.operation,
    promptTemplateId: d.promptTemplateId,
    promptTemplateVersion: d.promptTemplateVersion,
    adminUserId: d.adminUserId,
    blogPostId: d.blogPostId?.toString() ?? null,
    topic: d.topic,
    outputText: d.outputText,
    status: d.status,
    inputTokens: d.inputTokens,
    outputTokens: d.outputTokens,
    estimatedCostUsd: d.estimatedCostUsd,
    humanReviewStatus: d.humanReviewStatus,
    errorMessage: d.errorMessage,
    createdAt: d.createdAt.toISOString(),
  }));
}
