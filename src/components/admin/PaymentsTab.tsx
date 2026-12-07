"use client";

// Вкладка «Платежи» в /admin: кто что купил, в каком статусе платёж у нас и у
// провайдера. Только чтение: зачислить вручную (частичная оплата, расхождение
// суммы) — через «Пользователи → кредиты», с заметкой со ссылкой на id платежа.
import { useEffect, useState } from "react";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiJson } from "@/lib/api-client";
import { PAYMENT_STATUS_LABEL, paymentStatusLabel, type PaymentStatus } from "@/lib/payments/packages";

type Item = {
  id: string;
  email: string;
  package_id: string;
  credits: number;
  amount_usd: number;
  status: PaymentStatus;
  provider_status: string | null;
  provider_invoice_id: string | null;
  provider_payment_id: string | null;
  pay_currency: string | null;
  actually_paid: number | string | null;
  created_at: string;
  credited_at: string | null;
};

type Resp = {
  missing: boolean;
  configured: boolean;
  sandbox?: boolean;
  summary: { days: number; paidUsd: number; paidCredits: number; byStatus: Record<string, number>; count: number } | null;
  items: Item[];
};

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Все" },
  { value: "paid", label: "Оплачены" },
  { value: "pending", label: "Ожидают" },
  { value: "partially_paid", label: "Частично" },
  { value: "failed", label: "Ошибка" },
  { value: "expired", label: "Истекли" },
];

const when = (s: string) =>
  new Date(s).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const toneFor = (x: Item) =>
  x.status === "paid"
    ? "text-accent-green"
    : x.status === "partially_paid" || x.provider_status === "amount_mismatch" || x.status === "failed"
      ? "text-[color:var(--status-error)]"
      : "text-muted-foreground";

export function PaymentsTab() {
  const [days, setDays] = useState(30);
  const [status, setStatus] = useState("");
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr("");
    apiJson<Resp>(`/api/admin/payments?days=${days}${status ? `&status=${status}` : ""}`)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setErr(e instanceof Error ? e.message : "Ошибка загрузки"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [days, status]);

  const pill = (active: boolean) =>
    `min-h-8 rounded-md px-3 text-sm font-medium transition ${
      active ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Платежи</h2>
          <p className="text-sm text-muted-foreground">
            Покупки пакетов кредитов криптой (NOWPayments). Кредиты начисляет подписанный вебхук, один раз на платёж.
          </p>
        </div>
        <div className="flex rounded-lg border border-border p-0.5">
          {[7, 30, 90, 365].map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={pill(days === d)}>
              {d} дн
            </button>
          ))}
        </div>
      </div>

      {data && !data.configured ? (
        <p className="rounded-lg border border-[color:var(--status-error)]/40 px-3 py-2 text-sm">
          Ключи NOWPayments не заданы на сервере (NOWPAYMENTS_API_KEY, NOWPAYMENTS_IPN_SECRET) — кнопки оплаты у
          пользователей выключены.
        </p>
      ) : null}
      {data?.sandbox ? (
        <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
          Тестовый режим: счета создаются в песочнице NOWPayments, настоящие деньги не списываются.
        </p>
      ) : null}
      {data?.missing ? (
        <p className="rounded-lg border border-[color:var(--status-error)]/40 px-3 py-2 text-sm">
          Таблицы payments нет — на этой базе не применена миграция 0020_payments.sql.
        </p>
      ) : null}

      {data?.summary ? (
        <div className="flex flex-wrap gap-4 text-sm">
          <span className="rounded-lg border border-border bg-[var(--bg-surface)] px-3 py-2">
            Оплачено: <span className="font-semibold tabular-nums">${data.summary.paidUsd.toFixed(2)}</span>
          </span>
          <span className="rounded-lg border border-border bg-[var(--bg-surface)] px-3 py-2">
            Начислено: <span className="font-semibold tabular-nums">{data.summary.paidCredits.toLocaleString("ru")} кр.</span>
          </span>
          <span className="rounded-lg border border-border bg-[var(--bg-surface)] px-3 py-2 text-muted-foreground">
            {Object.entries(data.summary.byStatus)
              .map(([s, n]) => `${PAYMENT_STATUS_LABEL[s as PaymentStatus] ?? s}: ${n}`)
              .join(" · ") || "Платежей нет"}
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1 rounded-lg border border-border p-0.5 self-start">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" onClick={() => setStatus(f.value)} className={pill(status === f.value)}>
            {f.label}
          </button>
        ))}
      </div>

      {err ? <p className="text-sm text-[color:var(--status-error)]">{err}</p> : null}
      {loading ? <p className="text-sm text-muted-foreground">Загрузка…</p> : null}

      {data && data.items.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Когда</TableHead>
              <TableHead>Пользователь</TableHead>
              <TableHead className="text-right">Кредиты</TableHead>
              <TableHead className="text-right">Сумма</TableHead>
              <TableHead>Монета</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead>Провайдер</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((x) => (
              <TableRow key={x.id}>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{when(x.created_at)}</TableCell>
                <TableCell className="max-w-[220px] truncate">{x.email}</TableCell>
                <TableCell className="text-right tabular-nums">{x.credits.toLocaleString("ru")}</TableCell>
                <TableCell className="text-right tabular-nums">${x.amount_usd.toFixed(2)}</TableCell>
                <TableCell className="text-xs">
                  {x.pay_currency ? x.pay_currency.toUpperCase() : "—"}
                  {x.actually_paid != null ? <span className="text-muted-foreground"> · {String(x.actually_paid)}</span> : null}
                </TableCell>
                <TableCell className={`text-sm ${toneFor(x)}`}>
                  {x.provider_status === "amount_mismatch" ? "Сумма не совпала" : paymentStatusLabel(x)}
                  {x.credited_at ? <div className="text-xs text-muted-foreground">начислено {when(x.credited_at)}</div> : null}
                </TableCell>
                <TableCell className="font-mono text-[11px] text-muted-foreground">
                  <div title="id платежа у нас (order_id)">{x.id.slice(0, 8)}</div>
                  {x.provider_invoice_id ? <div title="invoice id">inv {x.provider_invoice_id}</div> : null}
                  {x.provider_payment_id ? <div title="payment id">pay {x.provider_payment_id}</div> : null}
                  {x.provider_status ? <div>{x.provider_status}</div> : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : data && !loading && !data.missing ? (
        <p className="text-sm text-muted-foreground">Платежей за выбранный период нет.</p>
      ) : null}
    </div>
  );
}
