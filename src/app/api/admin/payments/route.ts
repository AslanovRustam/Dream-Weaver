// GET /api/admin/payments?status=<s>&days=<n>
// Super-admin only. Последние платежи (до 300) с почтой пользователя и сводкой:
// сколько оплачено в $ и кредитах за период, сколько платежей в каждом статусе.
// Таблицы payments ещё нет (миграция 0020 не применена) — отдаём missing: true.
import { authErrorResponse, requireSuperAdmin } from "@/lib/auth-server";
import { nowpaymentsConfigured } from "@/lib/payments/nowpayments";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const STATUSES = new Set(["created", "pending", "partially_paid", "paid", "failed", "expired", "refunded"]);

type Row = {
  id: string;
  user_id: string;
  provider: string;
  package_id: string;
  credits: number | string;
  amount_usd: number | string;
  status: string;
  provider_status: string | null;
  provider_invoice_id: string | null;
  provider_payment_id: string | null;
  pay_currency: string | null;
  meta: { actually_paid?: number | string | null } | null;
  created_at: string;
  updated_at: string;
  credited_at: string | null;
};

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);
    const url = new URL(request.url);
    const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 30, 1), 365);
    const status = url.searchParams.get("status") ?? "";
    const since = new Date(Date.now() - days * 86400_000).toISOString();

    const admin = getAdminClient();
    let q = admin
      .from("payments")
      .select(
        "id,user_id,provider,package_id,credits,amount_usd,status,provider_status,provider_invoice_id,provider_payment_id,pay_currency,meta,created_at,updated_at,credited_at",
      )
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(300);
    if (STATUSES.has(status)) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) {
      // 42P01 / PGRST205 — таблицы нет: миграция 0020 не применена на этой базе.
      if (error.code === "42P01" || error.code === "PGRST205") {
        return Response.json({ missing: true, configured: nowpaymentsConfigured(), items: [], summary: null });
      }
      console.error("admin/payments select failed", error);
      return Response.json({ error: error.message }, { status: 500 });
    }
    const rows = (data ?? []) as Row[];

    const ids = [...new Set(rows.map((r) => r.user_id))];
    const emails = new Map<string, string>();
    if (ids.length) {
      const { data: profs } = await admin.from("profiles").select("id,email").in("id", ids);
      for (const p of (profs ?? []) as { id: string; email: string | null }[]) emails.set(p.id, p.email ?? "");
    }

    const byStatus: Record<string, number> = {};
    let paidUsd = 0;
    let paidCredits = 0;
    for (const r of rows) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      if (r.credited_at) {
        paidUsd += Number(r.amount_usd) || 0;
        paidCredits += Number(r.credits) || 0;
      }
    }

    return Response.json({
      missing: false,
      configured: nowpaymentsConfigured(),
      sandbox: process.env.NOWPAYMENTS_SANDBOX === "1",
      summary: { days, paidUsd, paidCredits, byStatus, count: rows.length },
      items: rows.map((r) => ({
        id: r.id,
        email: emails.get(r.user_id) || r.user_id,
        package_id: r.package_id,
        credits: Number(r.credits),
        amount_usd: Number(r.amount_usd),
        status: r.status,
        provider_status: r.provider_status,
        provider_invoice_id: r.provider_invoice_id,
        provider_payment_id: r.provider_payment_id,
        pay_currency: r.pay_currency,
        actually_paid: r.meta?.actually_paid ?? null,
        created_at: r.created_at,
        updated_at: r.updated_at,
        credited_at: r.credited_at,
      })),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
