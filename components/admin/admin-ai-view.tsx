"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, CheckCircle2, Save, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils/format";

interface AIProviderStatus {
  id: "openai" | "anthropic" | "gemini";
  label: string;
  configured: boolean;
  defaultModel: string;
}

interface AISettings {
  defaultProvider: "openai" | "anthropic" | "gemini";
  defaultModel: string;
  allowedModels: string[];
  maxOutputTokens: number;
  monthlyTokenBudget: number;
  monthlyCostBudgetUsd: number;
  temperature: number;
  providers: AIProviderStatus[];
}

interface PromptTemplateItem {
  key: string;
  name: string;
  operation: string;
  version: number;
  systemPrompt: string;
  userPromptTemplate: string;
  updatedBy: string;
  updatedAt: string;
  historyCount: number;
}

interface AIGenerationRow {
  id: string;
  provider: string;
  modelName: string;
  operation: string;
  topic: string;
  status: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  humanReviewStatus: string;
  createdAt: string;
}

interface AIUsageSummary {
  totalGenerations: number;
  totalTokens: number;
  totalCostUsd: number;
}

export function AdminAIView() {
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["admin-ai-settings"],
    queryFn: () => apiFetch<{ settings: AISettings }>("/api/v1/admin/ai/settings"),
  });

  const templatesQuery = useQuery({
    queryKey: ["admin-ai-templates"],
    queryFn: () => apiFetch<{ templates: PromptTemplateItem[] }>("/api/v1/admin/ai/templates"),
  });

  const historyQuery = useQuery({
    queryKey: ["admin-ai-history"],
    queryFn: () =>
      apiFetch<{ generations: AIGenerationRow[]; usage: AIUsageSummary }>(
        "/api/v1/admin/ai/history",
      ),
  });

  const [defaultProvider, setDefaultProvider] = useState<"openai" | "anthropic" | "gemini">(
    "openai",
  );
  const [defaultModel, setDefaultModel] = useState("gpt-4o-mini");
  const [maxOutputTokens, setMaxOutputTokens] = useState(2400);
  const [monthlyTokenBudget, setMonthlyTokenBudget] = useState(2000000);
  const [monthlyCostBudgetUsd, setMonthlyCostBudgetUsd] = useState(25);
  const [temperature, setTemperature] = useState(0.4);
  const [allowedModelsText, setAllowedModelsText] = useState("");

  const [selectedTemplate, setSelectedTemplate] = useState<PromptTemplateItem | null>(null);

  useEffect(() => {
    const s = settingsQuery.data?.settings;
    if (!s) return;
    setDefaultProvider(s.defaultProvider);
    setDefaultModel(s.defaultModel);
    setMaxOutputTokens(s.maxOutputTokens);
    setMonthlyTokenBudget(s.monthlyTokenBudget);
    setMonthlyCostBudgetUsd(s.monthlyCostBudgetUsd);
    setTemperature(s.temperature);
    setAllowedModelsText(s.allowedModels.join(", "));
  }, [settingsQuery.data]);

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/admin/ai/settings", {
        method: "PATCH",
        body: JSON.stringify({
          defaultProvider,
          defaultModel,
          maxOutputTokens,
          monthlyTokenBudget,
          monthlyCostBudgetUsd,
          temperature,
          allowedModels: allowedModelsText
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean),
        }),
      }),
    onSuccess: () => {
      toast.success("AI settings saved");
      void queryClient.invalidateQueries({ queryKey: ["admin-ai-settings"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const saveTemplateMutation = useMutation({
    mutationFn: (tpl: PromptTemplateItem) =>
      apiFetch("/api/v1/admin/ai/templates", {
        method: "PATCH",
        body: JSON.stringify({
          key: tpl.key,
          name: tpl.name,
          systemPrompt: tpl.systemPrompt,
          userPromptTemplate: tpl.userPromptTemplate,
        }),
      }),
    onSuccess: () => {
      toast.success("Prompt template saved (new version recorded)");
      setSelectedTemplate(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-ai-templates"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const settings = settingsQuery.data?.settings;
  const templates = templatesQuery.data?.templates ?? [];
  const generations = historyQuery.data?.generations ?? [];
  const usage = historyQuery.data?.usage;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Bot className="size-5 text-primary" />
          AI Studio, Prompts &amp; Usage
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure model providers, usage budgets, and versioned prompt templates. Provider API
          keys are kept strictly server-side in environment variables.
        </p>
      </div>

      {usage && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Monthly Generations</CardDescription>
              <CardTitle className="text-2xl">{usage.totalGenerations}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Monthly Tokens</CardDescription>
              <CardTitle className="text-2xl">{usage.totalTokens.toLocaleString()}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Estimated Monthly Cost</CardDescription>
              <CardTitle className="text-2xl">${usage.totalCostUsd.toFixed(4)}</CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      <Tabs defaultValue="settings" className="space-y-4">
        <TabsList>
          <TabsTrigger value="settings">Providers &amp; Budgets</TabsTrigger>
          <TabsTrigger value="prompts">Prompt Templates ({templates.length})</TabsTrigger>
          <TabsTrigger value="history">Generation History ({generations.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="settings" className="space-y-4">
          {settingsQuery.isLoading || !settings ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                {settings.providers.map((p) => (
                  <Card key={p.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{p.label}</CardTitle>
                        <Badge variant={p.configured ? "secondary" : "outline"} className="gap-1">
                          {p.configured ? (
                            <CheckCircle2 className="size-3.5 text-emerald-500" />
                          ) : (
                            <XCircle className="size-3.5 text-muted-foreground" />
                          )}
                          {p.configured ? "Configured" : "Not configured"}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        Default model: {p.defaultModel}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                ))}
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Model &amp; Budget Guardrails</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                  <div className="space-y-1">
                    <Label>Default Provider</Label>
                    <Select
                      value={defaultProvider}
                      onValueChange={(v) =>
                        setDefaultProvider((v as typeof defaultProvider) ?? "openai")
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="openai">OpenAI-Compatible</SelectItem>
                        <SelectItem value="anthropic">Anthropic</SelectItem>
                        <SelectItem value="gemini">Google Gemini</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Default Model</Label>
                    <Input value={defaultModel} onChange={(e) => setDefaultModel(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label>Max Output Tokens</Label>
                    <Input
                      type="number"
                      value={maxOutputTokens}
                      onChange={(e) => setMaxOutputTokens(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Monthly Token Budget</Label>
                    <Input
                      type="number"
                      value={monthlyTokenBudget}
                      onChange={(e) => setMonthlyTokenBudget(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Monthly Cost Budget (USD)</Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={monthlyCostBudgetUsd}
                      onChange={(e) => setMonthlyCostBudgetUsd(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Temperature</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="1.2"
                      value={temperature}
                      onChange={(e) => setTemperature(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2 md:col-span-3">
                    <Label>Allowed Models (comma-separated)</Label>
                    <Input
                      value={allowedModelsText}
                      onChange={(e) => setAllowedModelsText(e.target.value)}
                    />
                  </div>
                  <div>
                    <Button
                      size="sm"
                      disabled={saveSettingsMutation.isPending}
                      onClick={() => saveSettingsMutation.mutate()}
                    >
                      <Save className="size-3.5" />
                      Save AI Settings
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="prompts" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((tpl) => (
              <Card key={tpl.key}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">{tpl.name}</CardTitle>
                    <Badge variant="outline">v{tpl.version}</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    Operation: {tpl.operation} · Revisions: {tpl.historyCount}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="line-clamp-2 text-xs text-muted-foreground">{tpl.systemPrompt}</p>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setSelectedTemplate(structuredClone(tpl))}
                  >
                    Edit Template
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>

          {selectedTemplate && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Edit Prompt Template: {selectedTemplate.name}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  <Label>System Prompt</Label>
                  <Textarea
                    rows={6}
                    value={selectedTemplate.systemPrompt}
                    onChange={(e) =>
                      setSelectedTemplate({ ...selectedTemplate, systemPrompt: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>User Prompt Template</Label>
                  <Textarea
                    rows={4}
                    value={selectedTemplate.userPromptTemplate}
                    onChange={(e) =>
                      setSelectedTemplate({
                        ...selectedTemplate,
                        userPromptTemplate: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={saveTemplateMutation.isPending}
                    onClick={() => saveTemplateMutation.mutate(selectedTemplate)}
                  >
                    Save New Version
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedTemplate(null)}>
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent AI Generations</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Topic</TableHead>
                    <TableHead>Op</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead>Tokens</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {generations.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell className="max-w-xs truncate text-xs font-medium">
                        {g.topic}
                      </TableCell>
                      <TableCell className="text-xs">{g.operation}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {g.provider} · {g.modelName}
                      </TableCell>
                      <TableCell className="text-xs">
                        {g.inputTokens + g.outputTokens} (${g.estimatedCostUsd.toFixed(4)})
                      </TableCell>
                      <TableCell>
                        <Badge variant={g.status === "completed" ? "secondary" : "destructive"}>
                          {g.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(g.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
