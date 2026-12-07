// Локальная симуляция IPN NOWPayments — когда провайдер не может достучаться до
// localhost. Подписывает тело тем же NOWPAYMENTS_IPN_SECRET, что у сервера (берёт
// из .env.local, сам секрет не печатает), и шлёт на локальный вебхук.
//
//   node scripts/payments-ipn-sim.mjs <paymentId> <amountUsd> [status] [baseUrl]
//
//   paymentId — id строки payments (он же order_id; виден в /admin → Платежи и в ?paid=…)
//   amountUsd — цена пакета, как в счёте (15, 50, 125…)
//   status    — waiting | confirming | finished | partially_paid | failed | expired (по умолчанию finished)
//   baseUrl   — по умолчанию http://localhost:3006
//
// Только для разработки: на проде IPN шлёт сам NOWPayments.
import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";

const [id, amount, status = "finished", base = "http://localhost:3006"] = process.argv.slice(2);
if (!id || !amount) {
  console.error("usage: node scripts/payments-ipn-sim.mjs <paymentId> <amountUsd> [status] [baseUrl]");
  process.exit(2);
}
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
  console.error("Симулятор шлёт только на локальный сервер (http://localhost:…)");
  process.exit(2);
}
if (!process.env.NOWPAYMENTS_IPN_SECRET && existsSync(".env.local")) process.loadEnvFile(".env.local");
const secret = process.env.NOWPAYMENTS_IPN_SECRET;
if (!secret) {
  console.error("NOWPAYMENTS_IPN_SECRET не задан (.env.local)");
  process.exit(2);
}

const sortObj = (o) =>
  Object.keys(o)
    .sort()
    .reduce((r, k) => {
      const v = o[k];
      r[k] = v && typeof v === "object" && !Array.isArray(v) ? sortObj(v) : v;
      return r;
    }, {});

const body = {
  payment_id: Math.floor(Date.now() / 1000),
  payment_status: status,
  order_id: id,
  price_amount: Number(amount),
  price_currency: "usd",
  pay_currency: "usdttrc20",
  actually_paid: Number(amount),
};
const sig = createHmac("sha512", secret).update(JSON.stringify(sortObj(body))).digest("hex");
const res = await fetch(`${base}/api/payments/webhook/nowpayments`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-nowpayments-sig": sig },
  body: JSON.stringify(body),
});
console.log(`${status} → ${res.status} ${await res.text()}`);
