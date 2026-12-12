import type { RazorpayCheckoutClientConfig } from "@/lib/billing/contracts";

const RAZORPAY_CHECKOUT_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const SCRIPT_LOAD_TIMEOUT_MS = 15_000;

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

export interface RazorpayPaymentFailedResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutOptions {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string | 'dark';
  };
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    confirm_close?: boolean;
  };
  handler: (response: RazorpaySuccessResponse) => void;
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: (response: RazorpayPaymentFailedResponse) => void): void;
}

type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

export type RazorpayCheckoutOutcome =
  | { status: "completed"; payload: RazorpaySuccessResponse }
  | { status: "dismissed" }
  | { status: "failed"; reason: string; code?: string };

let scriptLoadPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout can only be loaded in a browser context."));
  }

  if (window.Razorpay) {
    return Promise.resolve();
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`,
    );

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      scriptLoadPromise = null;
      reject(new Error("Timed out while loading Razorpay Checkout. Please check your connection."));
    }, SCRIPT_LOAD_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
    };

    const handleLoad = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!window.Razorpay) {
        scriptLoadPromise = null;
        reject(new Error("Razorpay Checkout failed to initialize."));
        return;
      }
      resolve();
    };

    const handleError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      scriptLoadPromise = null;
      reject(new Error("Failed to load Razorpay Checkout script."));
    };

    if (existing) {
      existing.addEventListener("load", handleLoad, { once: true });
      existing.addEventListener("error", handleError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export async function openRazorpaySubscriptionCheckout(
  config: RazorpayCheckoutClientConfig,
): Promise<RazorpayCheckoutOutcome> {
  await loadRazorpayCheckoutScript();

  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error("Razorpay Checkout is unavailable in this browser session.");
  }

  return new Promise<RazorpayCheckoutOutcome>((resolve) => {
    let settled = false;
    const settle = (outcome: RazorpayCheckoutOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    const rzp = new RazorpayCtor({
      key: config.keyId,
      subscription_id: config.subscriptionId,
      name: config.name,
      description: config.description,
      prefill: config.prefill,
      notes: config.notes,
      theme: { color: "gold" },
      modal: {
        escape: true,
        confirm_close: true,
        ondismiss: () => settle({ status: "dismissed" }),
      },
      handler: (response) => {
        settle({
          status: "completed",
          payload: response,
        });
      },
    });

    rzp.on("payment.failed", (response) => {
      settle({
        status: "failed",
        reason:
          response.error?.description ||
          response.error?.reason ||
          "Payment was declined by Razorpay.",
        code: response.error?.code,
      });
    });

    rzp.open();
  });
}
