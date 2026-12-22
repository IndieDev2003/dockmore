import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { handleBillingWebhook } from "@/modules/billing/billing.service";

export async function POST(request: Request) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin).replace(
    /\/+$/,
    "",
  );

  try {
    const rawBody = await request.text();
    const headers: Record<string, string | undefined> = {};
    request.headers.forEach((value, key) => {
      headers[key] = value;
    });

    await handleBillingWebhook({
      provider: "payu",
      rawBody,
      headers,
    });

    const params = new URLSearchParams(rawBody);
    const status = (params.get("status") ?? "").trim().toLowerCase();

    if (status === "success") {
      return NextResponse.redirect(`${appUrl}/billing?checkout=verified`, 303);
    }
    if (status === "usercancelled" || status === "cancelled") {
      return NextResponse.redirect(`${appUrl}/billing?checkout=cancelled`, 303);
    }
    return NextResponse.redirect(`${appUrl}/billing?checkout=failed`, 303);
  } catch (error) {
    logger.warn("PayU callback verification failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.redirect(`${appUrl}/billing?checkout=failed`, 303);
  }
}
