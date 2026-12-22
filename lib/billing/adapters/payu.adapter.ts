import crypto from "node:crypto";
import type { BillingInterval, PlanCode } from "@/config/plans";
import type {
  BillingProvider,
  CancelSubscriptionInput,
  CheckoutInput,
  CheckoutResult,
  CreateCustomerInput,
  CustomerResult,
  PortalInput,
  PortalResult,
  VerifiedWebhook,
  VerifyCheckoutPaymentInput,
  VerifyCheckoutPaymentResult,
  WebhookInput,
} from "@/lib/billing/contracts";
import { AuthorizationError, ProviderError, ValidationError } from "@/lib/errors";

const HEX_SHA512_REGEX = /^[0-9a-fA-F]{128}$/;

export interface PayuPaymentHashParams {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  salt: string;
}

export interface PayuReverseHashParams {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  status: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  additionalCharges?: string;
  salt: string;
  receivedHash: string;
  expectedKey?: string;
  errorCode?: "INVALID_PAYMENT_SIGNATURE" | "INVALID_WEBHOOK";
}

export function generatePayuPaymentHash(params: PayuPaymentHashParams): string {
  const hashString = [
    params.key,
    params.txnid,
    params.amount,
    params.productinfo,
    params.firstname,
    params.email,
    params.udf1 ?? "",
    params.udf2 ?? "",
    params.udf3 ?? "",
    params.udf4 ?? "",
    params.udf5 ?? "",
    "",
    "",
    "",
    "",
    "",
    params.salt,
  ].join("|");

  return crypto.createHash("sha512").update(hashString, "utf8").digest("hex").toLowerCase();
}

export function generatePayuCommandHash(params: {
  key: string;
  command: string;
  var1: string;
  salt: string;
}): string {
  const hashString = `${params.key}|${params.command}|${params.var1}|${params.salt}`;
  return crypto.createHash("sha512").update(hashString, "utf8").digest("hex").toLowerCase();
}

function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
  const receivedBuf = Buffer.from(receivedHex.toLowerCase(), "hex");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function verifyPayuReverseHash(params: PayuReverseHashParams): void {
  const errorCode = params.errorCode ?? "INVALID_WEBHOOK";
  const received = params.receivedHash.trim();

  if (!received) {
    throw new ValidationError("Missing PayU hash signature", undefined, errorCode);
  }
  if (!HEX_SHA512_REGEX.test(received)) {
    throw new ValidationError("Malformed PayU SHA-512 hash signature", undefined, errorCode);
  }
  if (params.expectedKey && params.key.trim() !== params.expectedKey.trim()) {
    throw new ValidationError("PayU merchant key mismatch", undefined, errorCode);
  }

  const parts = [
    params.salt,
    params.status,
    "",
    "",
    "",
    "",
    "",
    params.udf5 ?? "",
    params.udf4 ?? "",
    params.udf3 ?? "",
    params.udf2 ?? "",
    params.udf1 ?? "",
    params.email,
    params.firstname,
    params.productinfo,
    params.amount,
    params.txnid,
    params.key,
  ];

  const additionalCharges = params.additionalCharges?.trim();
  if (additionalCharges) {
    parts.unshift(additionalCharges);
  }

  const expected = crypto
    .createHash("sha512")
    .update(parts.join("|"), "utf8")
    .digest("hex")
    .toLowerCase();

  if (!timingSafeHexEqual(expected, received)) {
    throw new ValidationError("Invalid PayU hash signature", undefined, errorCode);
  }
}

function getHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function getPayuEnvMode(): "test" | "live" {
  const explicit = process.env.PAYU_ENV?.trim().toLowerCase();
  if (explicit === "live" || explicit === "production") return "live";
  if (explicit === "test" || explicit === "sandbox") return "test";
  return process.env.NODE_ENV === "production" ? "live" : "test";
}

function getPayuEndpoints(): { paymentUrl: string; infoUrl: string } {
  const mode = getPayuEnvMode();
  const paymentUrl =
    process.env.PAYU_PAYMENT_URL?.trim() ||
    (mode === "live" ? "https://secure.payu.in/_payment" : "https://test.payu.in/_payment");
  const infoUrl =
    process.env.PAYU_INFO_URL?.trim() ||
    (mode === "live"
      ? "https://info.payu.in/merchant/postservice?form=2"
      : "https://test.payu.in/merchant/postservice?form=2");
  return { paymentUrl, infoUrl };
}

function getPayuAmountOverride(
  planCode: Exclude<PlanCode, "free">,
  billingInterval: BillingInterval,
): number | undefined {
  const key = `PAYU_AMOUNT_${planCode.toUpperCase()}_${billingInterval.toUpperCase()}`;
  const raw = process.env[key]?.trim();
  if (!raw) return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new ValidationError(`Invalid ${key} value; expected a positive number`);
  }
  return parsed;
}

function computeBillingPeriodEnd(start: Date, interval?: BillingInterval): Date {
  const days = interval === "yearly" ? 365 : 30;
  return new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
}

function sanitizePayuField(value: string, maxLen: number): string {
  return value
    .replace(/[|\r\n]+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function parsePayuPayload(
  rawBody: string,
  headers: Record<string, string | undefined>,
): Record<string, string> {
  const trimmed = rawBody.trim();
  const contentType = getHeader(headers, "content-type")?.toLowerCase() ?? "";

  if (contentType.includes("application/json") || trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new ValidationError(
        "Malformed PayU JSON webhook payload",
        undefined,
        "INVALID_WEBHOOK",
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ValidationError("Invalid PayU JSON webhook payload", undefined, "INVALID_WEBHOOK");
    }
    const result: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (val === null || val === undefined) {
        result[key] = "";
      } else if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
        result[key] = String(val);
      }
    }
    return result;
  }

  const params = new URLSearchParams(rawBody);
  const result: Record<string, string> = {};
  for (const [key, val] of params.entries()) {
    result[key] = val;
  }
  return result;
}

function toPlanCode(value: string | undefined): Exclude<PlanCode, "free"> | undefined {
  if (value === "pro" || value === "power") return value;
  return undefined;
}

function toBillingInterval(value: string | undefined): BillingInterval | undefined {
  if (value === "monthly" || value === "yearly") return value;
  return undefined;
}

function timingSafeStringEqual(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface PayuVerifyPaymentResponse {
  status?: number | string;
  msg?: string;
  transaction_details?: Record<
    string,
    {
      mihpayid?: string;
      txnid?: string;
      amt?: string | number;
      transaction_amount?: string | number;
      productinfo?: string;
      firstname?: string;
      email?: string;
      udf1?: string | null;
      udf2?: string | null;
      udf3?: string | null;
      udf4?: string | null;
      udf5?: string | null;
      status?: string;
      unmappedStatus?: string;
      additional_charges?: string | number;
      additionalCharges?: string | number;
      addedOn?: string;
      originalCurrency?: string;
      error_Message?: string;
      errorMessage?: string;
    }
  >;
}

export class PayuBillingAdapter implements BillingProvider {
  public readonly provider = "payu" as const;
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = globalThis.fetch) {
    this.fetchImpl = fetchImpl;
  }

  isConfigured(): boolean {
    return Boolean(process.env.PAYU_MERCHANT_KEY?.trim() && process.env.PAYU_MERCHANT_SALT?.trim());
  }

  private requireCredentials(): { merchantKey: string; merchantSalt: string } {
    const merchantKey = process.env.PAYU_MERCHANT_KEY?.trim();
    const merchantSalt = process.env.PAYU_MERCHANT_SALT?.trim();
    if (!merchantKey || !merchantSalt) {
      throw new ValidationError(
        "PayU billing is not configured on this server (missing PAYU_MERCHANT_KEY / PAYU_MERCHANT_SALT).",
        undefined,
        "BILLING_NOT_CONFIGURED",
      );
    }
    return { merchantKey, merchantSalt };
  }

  async createCustomer(input: CreateCustomerInput): Promise<CustomerResult> {
    return {
      providerCustomerId: `payu_cust_${input.workspaceId}`,
    };
  }

  async createCheckoutSession(input: CheckoutInput): Promise<CheckoutResult> {
    const { merchantKey, merchantSalt } = this.requireCredentials();
    const { paymentUrl } = getPayuEndpoints();

    const envAmount = getPayuAmountOverride(input.planCode, input.billingInterval);
    const resolvedAmount = envAmount ?? input.amount;
    if (resolvedAmount === undefined || !Number.isFinite(resolvedAmount) || resolvedAmount <= 0) {
      throw new ValidationError(
        `PayU checkout amount is missing or invalid for ${input.planCode} (${input.billingInterval}). Configure PAYU_AMOUNT_${input.planCode.toUpperCase()}_${input.billingInterval.toUpperCase()} or plan pricing.`,
      );
    }

    const amount = resolvedAmount.toFixed(2);
    const txnid = `dm_${crypto.randomBytes(8).toString("hex")}`;
    const planLabel = sanitizePayuField(input.planName || input.planCode.toUpperCase(), 40);
    const intervalLabel = input.billingInterval === "yearly" ? "Yearly" : "Monthly";
    const productinfo = sanitizePayuField(`DockMore ${planLabel} (${intervalLabel})`, 100);
    const firstname = sanitizePayuField(input.name || "Customer", 60) || "Customer";
    const email = sanitizePayuField(input.email, 100);
    const udf1 = sanitizePayuField(input.workspaceId, 255);
    const udf2 = sanitizePayuField(input.userId, 255);
    const udf3 = input.planCode;
    const udf4 = input.billingInterval;
    const udf5 = "";

    const hash = generatePayuPaymentHash({
      key: merchantKey,
      txnid,
      amount,
      productinfo,
      firstname,
      email,
      udf1,
      udf2,
      udf3,
      udf4,
      udf5,
      salt: merchantSalt,
    });

    const surl = input.callbackUrl ?? input.successUrl;
    const furl = input.callbackUrl ?? input.cancelUrl;

    const fields: Record<string, string> = {
      key: merchantKey,
      txnid,
      amount,
      productinfo,
      firstname,
      email,
      surl,
      furl,
      udf1,
      udf2,
      udf3,
      udf4,
      udf5,
      hash,
    };

    const providerCustomerId = input.providerCustomerId ?? `payu_cust_${input.workspaceId}`;

    return {
      provider: "payu",
      mode: "payu_form_post",
      checkoutSessionId: txnid,
      checkoutUrl: paymentUrl,
      providerCustomerId,
      payu: {
        actionUrl: paymentUrl,
        fields,
      },
    };
  }

  async verifyCheckoutPayment(
    input: VerifyCheckoutPaymentInput,
  ): Promise<VerifyCheckoutPaymentResult> {
    const { merchantKey, merchantSalt } = this.requireCredentials();
    const { infoUrl } = getPayuEndpoints();

    const txnid = input.subscriptionId.trim();
    if (!txnid) {
      throw new ValidationError(
        "Missing PayU transaction ID (txnid)",
        undefined,
        "INVALID_PAYMENT_SIGNATURE",
      );
    }

    const command = "verify_payment";
    const commandHash = generatePayuCommandHash({
      key: merchantKey,
      command,
      var1: txnid,
      salt: merchantSalt,
    });

    const body = new URLSearchParams({
      key: merchantKey,
      command,
      var1: txnid,
      hash: commandHash,
    });

    let response: Response;
    try {
      response = await this.fetchImpl(infoUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      });
    } catch (error) {
      throw new ProviderError("Failed to contact PayU verify_payment API", {
        code: "PAYU_API_ERROR",
        statusCode: 502,
        cause: error,
      });
    }

    if (!response.ok) {
      throw new ProviderError(`PayU verify_payment API returned HTTP ${response.status}`, {
        code: "PAYU_API_ERROR",
        statusCode: 502,
      });
    }

    const json = (await response.json()) as PayuVerifyPaymentResponse;
    if (Number(json.status) !== 1 || !json.transaction_details) {
      throw new ValidationError(
        json.msg || "PayU transaction could not be verified",
        undefined,
        "PAYMENT_NOT_CONFIRMED",
      );
    }

    const txn = json.transaction_details[txnid];
    if (!txn) {
      throw new ValidationError(
        "PayU transaction details not found for txnid",
        undefined,
        "PAYMENT_NOT_CONFIRMED",
      );
    }

    const udf1 = txn.udf1?.trim() ?? "";
    const udf2 = txn.udf2?.trim() ?? "";
    const udf3 = txn.udf3?.trim() ?? "";
    const udf4 = txn.udf4?.trim() ?? "";
    const udf5 = txn.udf5?.trim() ?? "";

    if (!udf1 || udf1 !== input.workspaceId) {
      throw new AuthorizationError(
        "PayU transaction does not belong to the active workspace",
        "SUBSCRIPTION_WORKSPACE_MISMATCH",
      );
    }
    if (udf2 && udf2 !== input.userId) {
      throw new AuthorizationError(
        "PayU transaction does not belong to the authenticated user",
        "SUBSCRIPTION_OWNER_MISMATCH",
      );
    }

    const status = (txn.status ?? "").trim().toLowerCase();
    const amountStr = String(txn.amt ?? txn.transaction_amount ?? "0");
    const productinfo = txn.productinfo ?? "";
    const firstname = txn.firstname ?? "";
    const email = txn.email ?? "";
    const additionalCharges =
      txn.additionalCharges !== undefined
        ? String(txn.additionalCharges)
        : txn.additional_charges !== undefined
          ? String(txn.additional_charges)
          : undefined;

    if (input.signature.trim()) {
      verifyPayuReverseHash({
        key: merchantKey,
        expectedKey: merchantKey,
        txnid,
        amount: amountStr,
        productinfo,
        firstname,
        email,
        status: txn.status ?? "",
        udf1,
        udf2,
        udf3,
        udf4,
        udf5,
        additionalCharges:
          additionalCharges && additionalCharges !== "0.00" ? additionalCharges : undefined,
        salt: merchantSalt,
        receivedHash: input.signature,
        errorCode: "INVALID_PAYMENT_SIGNATURE",
      });
    }

    if (status !== "success") {
      throw new ValidationError(
        txn.errorMessage || txn.error_Message || "PayU payment has not been confirmed",
        { status: txn.status },
        "PAYMENT_NOT_CONFIRMED",
      );
    }

    const mihpayid = (txn.mihpayid ?? "").trim();
    if (input.paymentId.trim() && mihpayid && input.paymentId.trim() !== mihpayid) {
      throw new ValidationError(
        "PayU payment ID does not match verified transaction",
        undefined,
        "PAYMENT_MISMATCH",
      );
    }

    const planCode = toPlanCode(udf3);
    if (!planCode) {
      throw new ValidationError("Unable to resolve DockMore plan for PayU transaction");
    }
    const billingInterval = toBillingInterval(udf4);
    const now = new Date();
    const currency = (txn.originalCurrency || process.env.PAYU_CURRENCY || "INR")
      .trim()
      .toUpperCase();
    const amount = Number.parseFloat(amountStr) || 0;
    const providerPaymentId = mihpayid || txnid;

    const event: VerifiedWebhook = {
      provider: "payu",
      eventId: `payu_verify:${txnid}:${providerPaymentId}`,
      rawEventType: "payu.checkout.verified",
      eventType: "subscription.activated",
      workspaceId: input.workspaceId,
      ownerId: input.userId,
      planCode,
      billingInterval,
      providerCustomerId: `payu_cust_${input.workspaceId}`,
      providerSubscriptionId: txnid,
      currentPeriodStart: now,
      currentPeriodEnd: computeBillingPeriodEnd(now, billingInterval),
      cancelAtPeriodEnd: false,
      payment: {
        providerPaymentId,
        providerOrderId: txnid,
        amount,
        currency,
        status: "paid",
        description: "DockMore PayU subscription charge",
        paidAt: now,
      },
    };

    return {
      verified: true,
      event,
    };
  }

  async createPortalSession(input: PortalInput): Promise<PortalResult> {
    return { portalUrl: input.returnUrl };
  }

  async cancelSubscription(_input: CancelSubscriptionInput): Promise<void> {
    // PayU hosted payments do not expose a universal cancellation endpoint for one-time/manual cycles.
    // DockMore records cancellation and period-end downgrade strictly on the server.
  }

  async verifyWebhook(input: WebhookInput): Promise<VerifiedWebhook> {
    const { merchantKey, merchantSalt } = this.requireCredentials();

    const webhookSecret = process.env.PAYU_WEBHOOK_SECRET?.trim();
    const webhookSecretHeader = getHeader(input.headers, "x-payu-webhook-secret")?.trim();
    if (
      webhookSecret &&
      webhookSecretHeader &&
      !timingSafeStringEqual(webhookSecret, webhookSecretHeader)
    ) {
      throw new ValidationError("Invalid PayU webhook secret", undefined, "INVALID_WEBHOOK");
    }

    const payload = parsePayuPayload(input.rawBody, input.headers);

    const key = payload.key ?? "";
    const txnid = payload.txnid ?? "";
    const amountStr = payload.amount ?? payload.amt ?? "";
    const productinfo = payload.productinfo ?? "";
    const firstname = payload.firstname ?? "";
    const email = payload.email ?? "";
    const statusRaw = payload.status ?? "";
    const status = statusRaw.trim().toLowerCase();
    const eventName = (payload.event ?? "").trim().toLowerCase();
    const udf1 = payload.udf1 ?? "";
    const udf2 = payload.udf2 ?? "";
    const udf3 = payload.udf3 ?? "";
    const udf4 = payload.udf4 ?? "";
    const udf5 = payload.udf5 ?? "";
    const receivedHash = payload.hash ?? "";
    const additionalCharges =
      payload.additionalCharges?.trim() || payload.additional_charges?.trim() || undefined;

    verifyPayuReverseHash({
      key,
      expectedKey: merchantKey,
      txnid,
      amount: amountStr,
      productinfo,
      firstname,
      email,
      status: statusRaw,
      udf1,
      udf2,
      udf3,
      udf4,
      udf5,
      additionalCharges:
        additionalCharges && additionalCharges !== "0.00" ? additionalCharges : undefined,
      salt: merchantSalt,
      receivedHash,
      errorCode: "INVALID_WEBHOOK",
    });

    const mihpayid = (payload.mihpayid ?? "").trim();
    const paymentId = mihpayid || txnid;
    const planCode = toPlanCode(udf3);
    const billingInterval = toBillingInterval(udf4);
    const currency = (
      payload.currency ||
      payload.originalCurrency ||
      process.env.PAYU_CURRENCY ||
      "INR"
    )
      .trim()
      .toUpperCase();
    const amount = Number.parseFloat(amountStr) || 0;
    const now = new Date();

    const rawEventType = eventName || `payu.${status || "unknown"}`;
    const eventId =
      payload.event_id?.trim() ||
      getHeader(input.headers, "x-payu-event-id")?.trim() ||
      `payu:${txnid}:${paymentId}:${rawEventType}`;

    const base: VerifiedWebhook = {
      provider: "payu",
      eventId,
      rawEventType,
      eventType: "ignored",
      workspaceId: udf1 || undefined,
      ownerId: udf2 || undefined,
      planCode,
      billingInterval,
      providerCustomerId: udf1 ? `payu_cust_${udf1}` : undefined,
      providerSubscriptionId: txnid || undefined,
    };

    if (
      status === "refund" ||
      status === "refunded" ||
      eventName === "refund.success" ||
      eventName === "payment.refunded"
    ) {
      const refundedAmount = Number.parseFloat(payload.refund_amount || amountStr) || amount;
      return {
        ...base,
        eventType: "payment.refunded",
        ...(paymentId
          ? {
              payment: {
                providerPaymentId: paymentId,
                providerOrderId: txnid || null,
                amount: refundedAmount,
                currency,
                status:
                  refundedAmount > 0 && refundedAmount < amount ? "partially_refunded" : "refunded",
                description: "DockMore PayU refund",
                paidAt: now,
              },
            }
          : {}),
      };
    }

    if (
      status === "cancelled" ||
      status === "usercancelled" ||
      eventName === "subscription.cancelled"
    ) {
      return {
        ...base,
        eventType: "subscription.cancelled",
        cancelAtPeriodEnd: true,
      };
    }

    if (status === "expired" || eventName === "subscription.expired") {
      return {
        ...base,
        eventType: "subscription.expired",
      };
    }

    if (
      status === "failure" ||
      status === "failed" ||
      status === "bounced" ||
      status === "dropped" ||
      eventName === "payment.failed"
    ) {
      return {
        ...base,
        eventType: "subscription.payment_failed",
        ...(paymentId
          ? {
              payment: {
                providerPaymentId: paymentId,
                providerOrderId: txnid || null,
                amount,
                currency,
                status: "failed",
                description: "DockMore PayU payment failed",
                paidAt: null,
              },
            }
          : {}),
      };
    }

    if (status === "success") {
      const isRenewal = eventName === "subscription.charged" || eventName === "recurring.success";
      return {
        ...base,
        eventType: isRenewal ? "subscription.renewed" : "subscription.activated",
        currentPeriodStart: now,
        currentPeriodEnd: computeBillingPeriodEnd(now, billingInterval),
        cancelAtPeriodEnd: false,
        ...(paymentId
          ? {
              payment: {
                providerPaymentId: paymentId,
                providerOrderId: txnid || null,
                amount,
                currency,
                status: "paid",
                description: "DockMore PayU subscription charge",
                paidAt: now,
              },
            }
          : {}),
      };
    }

    return base;
  }
}
