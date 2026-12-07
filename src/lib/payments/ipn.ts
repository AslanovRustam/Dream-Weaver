// Разбор IPN от NOWPayments без привязки к базе: роут подставляет хранилище на
// Supabase, проверка (scripts/payments-check.mts) — память. Так логика «подпись →
// сверка суммы → начисление один раз → статусы» проверяется без сети и кредитов.
import { mapStatus, verifyIpn, type Ipn } from "./nowpayments";
import type { PaymentStatus } from "./packages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StoredPayment = {
  id: string;
  provider: string;
  amount_usd: number | string;
  status: PaymentStatus;
  credited_at: string | null;
  provider_invoice_id: string | null;
};

export type PaymentPatch = {
  status?: PaymentStatus;
  provider_status?: string | null;
  provider_payment_id?: string | null;
  pay_currency?: string | null;
  meta?: Record<string, unknown>;
  updated_at?: string;
};

export type PaymentStore = {
  get(id: string): Promise<StoredPayment | null>;
  /** RPC credit_payment: начисляет ровно один раз, повтор — без эффекта. Бросает при ошибке базы. */
  credit(id: string, providerPaymentId: string | null, meta: Record<string, unknown>): Promise<void>;
  update(id: string, patch: PaymentPatch): Promise<void>;
};

export type IpnResult = { status: number; body: string };

export async function handleNowpaymentsIpn(raw: string, signature: string | null, store: PaymentStore): Promise<IpnResult> {
  if (raw.length > 64_000) return { status: 413, body: "too large" };
  let ipn: Ipn;
  try {
    ipn = JSON.parse(raw);
  } catch {
    return { status: 400, body: "bad json" };
  }
  if (!ipn || typeof ipn !== "object" || !verifyIpn(ipn, signature)) {
    console.warn("[payments] IPN with bad signature");
    return { status: 401, body: "bad signature" };
  }
  const ok: IpnResult = { status: 200, body: "ok" };
  const orderId = String(ipn.order_id ?? "");
  if (!UUID.test(orderId)) return ok; // не наш заказ — 200, чтобы провайдер не ретраил

  const pay = await store.get(orderId);
  if (!pay || pay.provider !== "nowpayments") return ok;
  // Подпись верна, но счёт должен быть именно тем, что мы выставили для этого платежа.
  if (pay.provider_invoice_id && ipn.invoice_id != null && String(ipn.invoice_id) !== pay.provider_invoice_id) {
    console.error("[payments] invoice mismatch", { orderId, ipn: ipn.invoice_id });
    return ok;
  }

  const status = mapStatus(ipn.payment_status);
  const paymentId = ipn.payment_id != null ? String(ipn.payment_id) : null;
  const meta = {
    provider_status: ipn.payment_status ?? null,
    pay_currency: ipn.pay_currency ?? null,
    actually_paid: ipn.actually_paid ?? null,
  };
  const now = new Date().toISOString();

  if (status === "paid") {
    // Счёт выставлен в USD на цену пакета — сумму всё равно сверяем с нашей строкой.
    const sameAmount =
      String(ipn.price_currency ?? "").toLowerCase() === "usd" &&
      Math.abs(Number(ipn.price_amount) - Number(pay.amount_usd)) < 0.01;
    if (!sameAmount) {
      console.error("[payments] amount mismatch", { orderId, ipn: ipn.price_amount, expected: pay.amount_usd });
      if (!pay.credited_at)
        await store.update(pay.id, { provider_status: "amount_mismatch", provider_payment_id: paymentId, meta, updated_at: now });
      return ok;
    }
    try {
      await store.credit(pay.id, paymentId, meta);
    } catch (e) {
      console.error("[payments] credit_payment failed", e);
      return { status: 500, body: "retry" }; // провайдер повторит IPN
    }
    await store.update(pay.id, { provider_status: ipn.payment_status ?? null, pay_currency: ipn.pay_currency ?? null, meta });
    return ok;
  }

  // Промежуточные статусы. Начисленный платёж назад не откатываем; возврат только
  // помечаем — кредиты снимает админ вручную, если нужно.
  if (pay.credited_at && status !== "refunded") return ok;
  await store.update(pay.id, {
    status,
    provider_status: ipn.payment_status ?? null,
    provider_payment_id: paymentId,
    pay_currency: ipn.pay_currency ?? null,
    meta,
    updated_at: now,
  });
  return ok;
}
