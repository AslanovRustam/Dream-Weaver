// POST /api/payments/webhook/nowpayments — IPN от NOWPayments.
// Без входа пользователя: доверие — только подпись x-nowpayments-sig.
// Кредиты начисляются на finished, если оплаченная сумма = цена пакета;
// повторы IPN безопасны (credit_payment начисляет один раз). Логика — в lib/payments/ipn.ts.
import { handleNowpaymentsIpn, type PaymentStore, type StoredPayment } from "@/lib/payments/ipn";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function supabaseStore(): PaymentStore {
  const supa = getAdminClient();
  return {
    async get(id) {
      const { data, error } = await supa
        .from("payments")
        .select("id, provider, amount_usd, status, credited_at, provider_invoice_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return (data as StoredPayment | null) ?? null;
    },
    async credit(id, providerPaymentId, meta) {
      const { error } = await supa.rpc("credit_payment", {
        p_payment_id: id,
        p_provider_payment_id: providerPaymentId,
        p_meta: meta,
      });
      if (error) throw error;
    },
    async update(id, patch) {
      const { error } = await supa.from("payments").update(patch).eq("id", id);
      if (error) console.error("[payments] update failed", error);
    },
  };
}

export async function POST(request: Request) {
  const raw = await request.text();
  try {
    const r = await handleNowpaymentsIpn(raw, request.headers.get("x-nowpayments-sig"), supabaseStore());
    return new Response(r.body, { status: r.status });
  } catch (e) {
    console.error("[payments] IPN failed", e);
    return new Response("retry", { status: 500 });
  }
}
