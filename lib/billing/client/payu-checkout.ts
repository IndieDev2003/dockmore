import type { PayuCheckoutClientConfig } from "@/lib/billing/contracts";

/**
 * Submits a hidden HTML POST form to PayU Hosted Checkout (`/_payment`).
 * Only non-secret merchant key, transaction details, and server-computed SHA-512 hash
 * are included in `config.fields`.
 */
export function submitPayuHostedCheckout(config: PayuCheckoutClientConfig): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("PayU Hosted Checkout can only be submitted in a browser context.");
  }

  const form = document.createElement("form");
  form.method = "POST";
  form.action = config.actionUrl;
  form.style.display = "none";

  for (const [name, value] of Object.entries(config.fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
}
