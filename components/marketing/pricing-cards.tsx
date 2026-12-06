"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PlanDefinition } from "@/config/plans";
import { formatBytes } from "@/lib/utils/format";

export function PricingCards({ plans }: { plans: PlanDefinition[] }) {
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");

  return (
    <div className="space-y-8">
      <div className="flex justify-center">
        <Tabs value={interval} onValueChange={(v) => setInterval(v as "monthly" | "yearly")}>
          <TabsList>
            <TabsTrigger value="monthly">Monthly</TabsTrigger>
            <TabsTrigger value="yearly">Yearly (Save ~20%)</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {plans.map((plan) => {
          const price = interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
          const perMonth =
            interval === "yearly" && price > 0 ? Math.round((price / 12) * 10) / 10 : price;

          return (
            <Card
              key={plan.code}
              className={plan.code === "pro" ? "border-primary shadow-sm" : undefined}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  {plan.code === "pro" && <Badge>Recommended</Badge>}
                </div>
                <CardDescription>{plan.description}</CardDescription>
                <div className="pt-3">
                  <span className="text-3xl font-bold">${perMonth}</span>
                  <span className="text-sm text-muted-foreground">/month</span>
                  {interval === "yearly" && price > 0 && (
                    <p className="text-xs text-muted-foreground">Billed ${price} yearly</p>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <ul className="space-y-2 text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    Up to {plan.limits.maxConnections} connected accounts
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    {plan.limits.monthlyTransferJobs.toLocaleString()} monthly transfers (
                    {formatBytes(plan.limits.monthlyTransferBytes)}/mo)
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    {plan.limits.maxActiveTransfers} concurrent active transfers
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    {plan.limits.maxFileOperations.toLocaleString()} monthly file operations
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    {plan.limits.advancedSearchEnabled
                      ? "Advanced search filters (size & date range)"
                      : "Basic filename & type search"}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    {plan.limits.scheduledSyncEnabled
                      ? `Scheduled sync (every ${plan.limits.maxSyncFrequencyMinutes}m)`
                      : "Manual metadata synchronization"}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    {plan.limits.activityRetentionDays}-day activity log retention
                  </li>
                </ul>

                <div className="pt-3">
                  <Button
                    variant={plan.code === "pro" ? "default" : "outline"}
                    className="w-full"
                    render={
                      <Link
                        href={plan.code === "free" ? "/register" : `/billing?plan=${plan.code}`}
                      />
                    }
                  >
                    {plan.code === "free" ? "Start Free" : `Get ${plan.name}`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
