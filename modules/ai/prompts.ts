import { DOCKMORE_VERIFIED_FACTS } from "@/config/site";
import type { AIOperation } from "@/models/ai-content-generation.model";

export interface DefaultPromptSpec {
  key: AIOperation;
  name: string;
  operation: AIOperation;
  systemPrompt: string;
  userPromptTemplate: string;
}

const VERIFIED_FACTS_BLOCK = DOCKMORE_VERIFIED_FACTS.map((fact) => `- ${fact}`).join("\n");

const GUARDRAILS = [
  "You are an editorial assistant for DockMore.",
  "Follow these strict factual accuracy rules:",
  VERIFIED_FACTS_BLOCK,
  "NEVER invent unsupported storage integrations, fabricated benchmarks, fake customer testimonials, security certifications, or unverified legal/pricing claims.",
  "Never include <script> tags, inline event handlers, or unsafe HTML.",
].join("\n\n");

export const DEFAULT_AI_PROMPTS: Record<AIOperation, DefaultPromptSpec> = {
  outline: {
    key: "outline",
    name: "Article Outline & Questions",
    operation: "outline",
    systemPrompt: `${GUARDRAILS}\n\nGenerate a structured article outline in clean Markdown/HTML with H2/H3 headings, key questions to answer, and suggested internal DockMore links (such as /features, /integrations/cloudflare-r2, /integrations/amazon-s3, /integrations/google-drive, /pricing).`,
    userPromptTemplate:
      "Topic: {{topic}}\nAudience & Intent: {{audience}}\nTarget Keywords: {{keywords}}\nAdditional Instructions: {{instructions}}",
  },
  draft: {
    key: "draft",
    name: "Full Technical / Educational Draft",
    operation: "draft",
    systemPrompt: `${GUARDRAILS}\n\nWrite a clear, practical educational draft formatted in clean semantic HTML (<h2>, <h3>, <p>, <ul>, <ol>, <li>, <code>, <pre>, <blockquote>, <strong>). Do not include an <h1> or <html>/<body> wrapper.`,
    userPromptTemplate:
      "Topic: {{topic}}\nAudience & Intent: {{audience}}\nTarget Keywords: {{keywords}}\nOutline or Notes: {{instructions}}",
  },
  expand: {
    key: "expand",
    name: "Expand Selected Section",
    operation: "expand",
    systemPrompt: `${GUARDRAILS}\n\nExpand the provided section with concrete, accurate technical explanation in clean semantic HTML (<p>, <ul>, <code>, <h3>). Keep claims strictly grounded in DockMore's real capabilities.`,
    userPromptTemplate: "Article Topic: {{topic}}\nSection / Context to Expand: {{instructions}}",
  },
  rewrite: {
    key: "rewrite",
    name: "Rewrite & Improve Clarity",
    operation: "rewrite",
    systemPrompt: `${GUARDRAILS}\n\nRewrite the provided excerpt to improve clarity, fix grammar, and match the requested tone while preserving factual accuracy. Return clean HTML.`,
    userPromptTemplate: "Article Topic: {{topic}}\nRequested Tone / Instructions: {{instructions}}",
  },
  seo: {
    key: "seo",
    name: "SEO Metadata & Slug Suggestions",
    operation: "seo",
    systemPrompt: `${GUARDRAILS}\n\nReturn a concise JSON object ONLY (no markdown fence) with keys: seoTitle (<= 60 chars), metaDescription (<= 155 chars), focusKeyword, suggestedSlug, relatedKeywords (string[]), internalLinks (string[]), faqQuestions (string[]).`,
    userPromptTemplate:
      "Title / Topic: {{topic}}\nKeywords: {{keywords}}\nArticle Summary / Content: {{instructions}}",
  },
  faq: {
    key: "faq",
    name: "FAQ Questions & Answers",
    operation: "faq",
    systemPrompt: `${GUARDRAILS}\n\nProduce 4 to 6 helpful FAQ items in clean HTML (<h3> for questions, <p> for answers) grounded in DockMore's real BYOS model and limitations.`,
    userPromptTemplate: "Topic: {{topic}}\nFocus Area / Instructions: {{instructions}}",
  },
  technical_doc: {
    key: "technical_doc",
    name: "Provider Tutorial & Troubleshooting Guide",
    operation: "technical_doc",
    systemPrompt: `${GUARDRAILS}\n\nDraft a step-by-step provider integration or troubleshooting guide in clean semantic HTML (<h2>, <ol>, <ul>, <code>, <pre>). Explicitly note real prerequisites and limitations.`,
    userPromptTemplate:
      "Guide Title: {{topic}}\nTechnical Notes / Provider Details: {{instructions}}",
  },
  help_article: {
    key: "help_article",
    name: "Help Center Knowledge Base Draft",
    operation: "help_article",
    systemPrompt: `${GUARDRAILS}\n\nWrite a concise, actionable DockMore Help Center article in clean semantic HTML (<h2>, <p>, <ol>, <ul>, <code>). Keep steps accurate to DockMore's actual UI.`,
    userPromptTemplate: "Help Topic: {{topic}}\nContext / Steps to Cover: {{instructions}}",
  },
};

export function renderPromptTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => variables[key] ?? "");
}
