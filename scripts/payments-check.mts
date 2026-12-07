// Проверка приёма оплаты: подпись IPN NOWPayments и начисление ровно один раз.
//
//   npx tsx scripts/payments-check.mts
//
// Без сети и базы: секрет IPN — случайный, таблица payments и RPC credit_payment
// подменены памятью с той же семантикой (credited_at — признак «уже начислено»).

import { createHmac, randomBytes, randomUUID } from "node:crypto";

import { handleNowpaymentsIpn, type PaymentStore, type StoredPayment } from "../src/lib/payments/ipn";
import { mapStatus, verifyIpn } from "../src/lib/payments/nowpayments";
import { CREDIT_PACKAGES, PACKAGE_BY_ID, paymentStatusLabel } from "../src/lib/payments/packages";

let failed = 0;
let passed = 0;
const check = (name: string, ok: boolean, extra = "") => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`✗ ${name}${extra ? " — " + extra : ""}`);
  }
};

// Обработчик пишет в лог каждую отбитую атаку — в проверке это шум.
console.error = () => {};
console.warn = () => {};

const SECRET = randomBytes(24).toString("hex");
process.env.NOWPAYMENTS_IPN_SECRET = SECRET;

// Как считает NOWPayments: ключи по алфавиту (рекурсивно), JSON.stringify, HMAC-SHA512.
const sortObj = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.keys(o)
    .sort()
    .reduce<Record<string, unknown>>((r, k) => {
      const v = o[k];
      r[k] = v && typeof v === "object" && !Array.isArray(v) ? sortObj(v as Record<string, unknown>) : v;
      return r;
    }, {});
const sign = (body: Record<string, unknown>, secret = SECRET) =>
  createHmac("sha512", secret).update(JSON.stringify(sortObj(body))).digest("hex");

// ---- пакеты
check("пакеты: id уникальны", PACKAGE_BY_ID.size === CREDIT_PACKAGES.length);
check("пакеты: цена и кредиты положительные", CREDIT_PACKAGES.every((p) => p.priceUsd > 0 && p.credits > 0));

// ---- подпись
const sample = { payment_id: 5077125051, payment_status: "finished", order_id: "x", price_amount: 15, fee: { currency: "btc", depositFee: 0 } };
check("подпись верна", verifyIpn(sample, sign(sample)));
check("подпись в верхнем регистре тоже верна", verifyIpn(sample, sign(sample).toUpperCase()));
const reordered = { fee: { depositFee: 0, currency: "btc" }, price_amount: 15, order_id: "x", payment_status: "finished", payment_id: 5077125051 };
check("порядок ключей не важен (и во вложенных)", verifyIpn(reordered, sign(sample)));
check("подделанное поле не проходит", !verifyIpn({ ...sample, price_amount: 1500 }, sign(sample)));
check("чужой секрет не проходит", !verifyIpn(sample, sign(sample, "other-secret")));
check("без подписи не проходит", !verifyIpn(sample, null));
check("мусор вместо подписи не проходит", !verifyIpn(sample, "abc"));
delete process.env.NOWPAYMENTS_IPN_SECRET;
check("без секрета на сервере ничего не проходит", !verifyIpn(sample, sign(sample)));
process.env.NOWPAYMENTS_IPN_SECRET = SECRET;

// ---- статусы
check("finished → paid", mapStatus("finished") === "paid");
for (const s of ["waiting", "confirming", "confirmed", "sending", undefined])
  check(`${s} → pending (не начисляем)`, mapStatus(s) === "pending");
check("ожидает оплаты без payment_id", paymentStatusLabel({ status: "pending", provider_payment_id: null }) === "Ожидает оплаты");

// ---- хранилище в памяти с семантикой credit_payment
type Row = StoredPayment & { user: string; credits: number; provider_status?: string | null; provider_payment_id?: string | null };
const rows = new Map<string, Row>();
const balance = new Map<string, number>();
const ledger: { user: string; delta: number; payment: string }[] = [];
let failCredit = false;
const store: PaymentStore = {
  async get(id) {
    const r = rows.get(id);
    return r ? { ...r } : null;
  },
  async credit(id, payId) {
    if (failCredit) throw new Error("db down");
    const r = rows.get(id)!;
    if (r.credited_at) return;
    balance.set(r.user, (balance.get(r.user) ?? 0) + r.credits);
    ledger.push({ user: r.user, delta: r.credits, payment: id });
    Object.assign(r, { status: "paid", credited_at: new Date().toISOString(), provider_payment_id: payId ?? r.provider_payment_id });
  },
  async update(id, patch) {
    Object.assign(rows.get(id)!, patch);
  },
};
const newPayment = (pack = "pack_300", user = "u1") => {
  const p = PACKAGE_BY_ID.get(pack)!;
  const id = randomUUID();
  rows.set(id, { id, user, provider: "nowpayments", amount_usd: p.priceUsd, credits: p.credits, status: "pending", credited_at: null, provider_invoice_id: "4522625843" });
  return id;
};
const ipn = (orderId: string, status: string, extra: Record<string, unknown> = {}) => ({
  payment_id: 5524759814,
  invoice_id: 4522625843,
  payment_status: status,
  order_id: orderId,
  price_amount: 15,
  price_currency: "usd",
  pay_currency: "usdttrc20",
  actually_paid: 15.02,
  ...extra,
});
const send = (body: Record<string, unknown>, sig: string | null = sign(body)) =>
  handleNowpaymentsIpn(JSON.stringify(body), sig, store);

// счастливый путь
const p1 = newPayment();
let r = await send(ipn(p1, "waiting"));
check("waiting → 200", r.status === 200);
check("waiting — кредитов нет", (balance.get("u1") ?? 0) === 0);
check("waiting — статус pending и payment_id записан", rows.get(p1)!.status === "pending" && rows.get(p1)!.provider_payment_id === "5524759814");
await send(ipn(p1, "confirming"));
r = await send(ipn(p1, "finished"));
check("finished → 200", r.status === 200);
check("finished — начислено 300", balance.get("u1") === 300);
check("finished — статус paid", rows.get(p1)!.status === "paid" && !!rows.get(p1)!.credited_at);

// повторы и гонка
await send(ipn(p1, "finished"));
await Promise.all([send(ipn(p1, "finished")), send(ipn(p1, "finished")), send(ipn(p1, "finished"))]);
check("повторный и параллельный finished не удваивают", balance.get("u1") === 300 && ledger.filter((l) => l.payment === p1).length === 1);
await send(ipn(p1, "confirming")); // запоздалый промежуточный IPN
check("запоздалый confirming не откатывает paid", rows.get(p1)!.status === "paid");
await send(ipn(p1, "refunded"));
check("refunded — помечаем, кредиты не трогаем молча", rows.get(p1)!.status === "refunded" && balance.get("u1") === 300);

// атаки и мусор
const p2 = newPayment("pack_300", "u2");
r = await send(ipn(p2, "finished"), "0".repeat(128));
check("неверная подпись → 401 и без начисления", r.status === 401 && !balance.get("u2"));
r = await send(ipn(p2, "finished"), sign(ipn(p2, "finished"), "attacker"));
check("подпись чужим секретом → 401", r.status === 401 && !balance.get("u2"));
r = await handleNowpaymentsIpn("{not json", "x", store);
check("битый JSON → 400", r.status === 400);
r = await handleNowpaymentsIpn("x".repeat(70_000), "x", store);
check("слишком большое тело → 413", r.status === 413);
r = await send(ipn("not-a-uuid", "finished"));
check("чужой order_id → 200 без эффекта", r.status === 200 && ledger.length === 1);
r = await send(ipn(randomUUID(), "finished"));
check("несуществующий платёж → 200 без эффекта", r.status === 200 && ledger.length === 1);
r = await send(ipn(p2, "finished", { price_amount: 1 }));
check("сумма меньше цены пакета — не начисляем", !balance.get("u2") && rows.get(p2)!.provider_status === "amount_mismatch");
r = await send(ipn(p2, "finished", { price_currency: "eur" }));
check("не та валюта счёта — не начисляем", !balance.get("u2"));
r = await send(ipn(p2, "finished", { invoice_id: 999 }));
check("чужой invoice_id — не начисляем", !balance.get("u2"));
r = await send(ipn(p2, "partially_paid"));
check("partially_paid — статус, без кредитов", rows.get(p2)!.status === "partially_paid" && !balance.get("u2"));

// сбой базы при начислении: провайдер должен повторить
failCredit = true;
r = await send(ipn(p2, "finished"));
check("ошибка базы → 500 (провайдер повторит)", r.status === 500 && !balance.get("u2"));
failCredit = false;
r = await send(ipn(p2, "finished"));
check("повтор после сбоя начисляет один раз", r.status === 200 && balance.get("u2") === 300);

// крупный пакет — сумма из нашей таблицы
const p3 = newPayment("pack_3000", "u3");
await send(ipn(p3, "finished", { price_amount: 125 }));
check("пакет 3000 за $125 — начислено 3000", balance.get("u3") === 3000);
const p4 = newPayment("pack_3000", "u4");
await send(ipn(p4, "finished", { price_amount: 15 }));
check("пакет 3000, а оплачено как за 300 — не начисляем", !balance.get("u4"));

console.log(`${failed ? "✗" : "✓"} оплата: ${passed} проверок прошло${failed ? `, ${failed} упало` : ""}`);
process.exit(failed ? 1 : 0);
