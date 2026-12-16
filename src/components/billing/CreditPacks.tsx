"use client";

// Пакеты кредитов с оплатой криптой (NOWPayments) и история платежей.
// Кнопка создаёт счёт на сервере и уводит на страницу оплаты провайдера; после
// оплаты провайдер возвращает сюда с ?paid=<id>, а кредиты начисляет webhook —
// поэтому здесь просто ждём, пока платёж станет «paid», и обновляем список.
import { useCallback, useEffect, useState } from "react";
import { Bitcoin, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { apiJson } from "@/lib/api-client";
import { translate, useLocale, useT } from "@/lib/i18n";
import { fetchBalance, refreshMe } from "@/components/AppHeader";
import { estimateBannerCredits, RESIZE_CREDITS_PER_FORMAT } from "@/lib/credit-estimate";

const BANNER_CREDITS_HINT = estimateBannerCredits();
const RESIZE_CREDITS_HINT = RESIZE_CREDITS_PER_FORMAT;
import { CREDIT_PACKAGES, type PaymentStatus } from "@/lib/payments/packages";

type PaymentRow = {
  id: string;
  package_id: string;
  credits: number;
  amount_usd: number;
  status: PaymentStatus;
  pay_currency: string | null;
  invoice_url: string | null;
  created_at: string;
};

const NUM_LOCALE: Record<string, string> = { ru: "ru-RU", uk: "uk-UA", en: "en-US" };

/** Human status label, same logic as paymentStatusLabel() but in the UI language.
 *  "pending" without a provider payment id = invoice open, no money on-chain yet. */
function statusText(p: { status: PaymentStatus; provider_payment_id?: string | null }): string {
  if ((p.status === "pending" || p.status === "created") && !p.provider_payment_id)
    return translate("pages.billing.status.awaiting");
  const hit = translate(`pages.billing.status.${p.status}`);
  return hit.startsWith("pages.") ? p.status : hit;
}

/** view: «packs» — вкладка «Кредиты» (баланс + пакеты), «history» — вкладка «Платежи». */
export function CreditPacks({ view }: { view: "packs" | "history" }) {
  const t = useT();
  const { locale } = useLocale();
  const ru = (n: number) => n.toLocaleString(NUM_LOCALE[locale] ?? "ru-RU");
  const [crypto, setCrypto] = useState<boolean | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [items, setItems] = useState<PaymentRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [waitingFor, setWaitingFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ crypto: boolean; items: PaymentRow[] }>("/api/payments");
      setCrypto(r.crypto);
      setItems(r.items);
      return r.items;
    } catch {
      setCrypto(false);
      return [];
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
    void fetchBalance().then(setBalance);
    const paid = new URLSearchParams(window.location.search).get("paid");
    if (paid) setWaitingFor(paid);
  }, [load]);

  // Вернулись со страницы оплаты: подтверждение сети занимает минуты — опрашиваем.
  useEffect(() => {
    if (!waitingFor) return;
    let n = 0;
    const t = setInterval(async () => {
      const list = await load();
      const p = list.find((x) => x.id === waitingFor);
      if (p?.status === "paid") {
        toast.success(translate("pages.billing.paidToast", { n: ru(Number(p.credits)) }));
        setWaitingFor(null);
        refreshMe();
        void fetchBalance().then(setBalance);
      } else if (p && ["failed", "expired", "partially_paid"].includes(p.status)) {
        toast.error(statusText(p));
        setWaitingFor(null);
      } else if (++n > 60) setWaitingFor(null); // ~10 минут, дальше — по обновлению страницы
    }, 10_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingFor, load]);

  const buy = async (packageId: string) => {
    setBusy(packageId);
    try {
      const r = await apiJson<{ url: string }>("/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({ packageId }),
      });
      window.location.href = r.url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("pages.billing.invoiceFail"));
      setBusy(null);
    }
  };

  if (view === "history") return <History items={items} loaded={loaded} locale={locale} />;

  return (
    <section>
      <div className="mb-6 flex flex-col items-center gap-1 text-center">
        {balance !== null ? (
          <div className="mb-3 rounded-2xl border border-border bg-card px-6 py-3">
            <div className="text-xs text-muted-foreground">{t("pages.billing.yourBalance")}</div>
            <div className="text-2xl font-semibold">{t("pages.billing.cr", { n: ru(Math.floor(balance)) })}</div>
            <div className="text-xs text-muted-foreground">
              {t("pages.billing.balanceApprox", { banners: ru(Math.floor(balance / BANNER_CREDITS_HINT)), resizes: ru(Math.floor(balance / RESIZE_CREDITS_HINT)) })}
            </div>
          </div>
        ) : null}
        <p className="max-w-md text-sm text-muted-foreground">
          {t("pages.billing.packsIntro")}
        </p>
      </div>

      {waitingFor ? (
        <div className="mx-auto mb-5 flex max-w-xl items-center gap-2 rounded-xl border border-accent-green/40 bg-accent-green/5 px-4 py-3 text-sm">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-green" />
          {t("pages.billing.waitingNetwork")}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {CREDIT_PACKAGES.map((p) => (
          <div
            key={p.id}
            className={`flex flex-col rounded-2xl border bg-card p-4 ${p.popular ? "border-accent-green" : "border-border"}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{t(`pages.billing.pack.${p.id}`)}</span>
              {p.popular ? (
                <span className="rounded-full bg-accent-green/15 px-2 py-0.5 text-[10px] font-semibold text-accent-green">
                  {t("pages.billing.bestValue")}
                </span>
              ) : null}
            </div>
            <div className="mt-2 text-2xl font-semibold">{ru(p.credits)}</div>
            <div className="text-xs text-muted-foreground">{t("pages.billing.credits")}</div>
            <div className="mt-3 text-lg font-medium">${ru(p.priceUsd)}</div>
            <div className="text-xs text-muted-foreground">{t("pages.billing.perCredit", { price: `$${(p.priceUsd / p.credits).toFixed(3)}` })}</div>
            <button
              type="button"
              disabled={!crypto || busy !== null}
              onClick={() => buy(p.id)}
              className={`mt-4 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                p.popular ? "bg-accent-green text-on-accent" : "border border-border hover:border-foreground/40"
              }`}
            >
              {busy === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bitcoin className="h-4 w-4" />}
              {t("pages.billing.payCrypto")}
            </button>
          </div>
        ))}
      </div>
      {crypto === false ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          {t("pages.billing.cryptoOff")}
        </p>
      ) : null}

    </section>
  );
}

function History({ items, loaded, locale }: { items: PaymentRow[]; loaded: boolean; locale: string }) {
  const t = useT();
  const ru = (n: number) => n.toLocaleString(NUM_LOCALE[locale] ?? "ru-RU");
  if (!loaded)
    return (
      <div className="flex justify-center py-10 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  if (!items.length)
    return <p className="py-10 text-center text-sm text-muted-foreground">{t("pages.billing.noPayments")}</p>;
  return (
    <section>
        <div className="mx-auto max-w-3xl">
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-sm">
            {items.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span>
                  {t("pages.billing.cr", { n: ru(Number(x.credits)) })} · ${ru(Number(x.amount_usd))}
                  {x.pay_currency ? ` · ${x.pay_currency.toUpperCase()}` : ""}
                </span>
                <span className="text-xs text-muted-foreground">
                  {new Date(x.created_at).toLocaleString(NUM_LOCALE[locale] ?? "ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className={x.status === "paid" ? "text-accent-green" : "text-muted-foreground"}>
                  {statusText(x)}
                  {(x.status === "pending" || x.status === "partially_paid") && x.invoice_url ? (
                    <a href={x.invoice_url} className="ml-2 underline">
                      {t("pages.billing.toPay")}
                    </a>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        </div>
    </section>
  );
}
