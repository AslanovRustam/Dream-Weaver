// Проверка ресайзов по ТЗ: какие пункты требуем от размера и как пишем замечания.
// npx tsx scripts/resize-check-check.mts
import { isTinySize, resizeIssues, resizeRequirements } from "../src/lib/tz/resizeCheck";
import type { TzRequirement } from "../src/lib/tz/understand";

let n = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    console.error(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
    process.exit(1);
  }
  n++;
};

const reqs: TzRequirement[] = [
  { id: "r1", text: "Заголовок", kind: "text", exact: "Bet on the final!" },
  { id: "r2", text: "Оффер", kind: "offer", exact: "100% Welcome Bonus up to ₦50,000" },
  { id: "r3", text: "Кнопка", kind: "text", exact: "Bet now" },
  { id: "r4", text: "Юр. строка 18+", kind: "legal" },
  { id: "r5", text: "Стадион на фоне", kind: "visual" },
  { id: "r6", text: "Форматы 300×250", kind: "format" },
  { id: "r7", text: "Подзаголовок", kind: "text", exact: "Only today" },
];
const banner = { headline: "Bet on the final!", sub: "Only today", cta: "Bet now" };

eq("tiny 320", isTinySize({ w: 320, h: 50 }), true);
eq("tiny 1080", isTinySize({ w: 1080, h: 1080 }), false);
eq("tiny 728x90", isTinySize({ w: 728, h: 90 }), true);

const ids = (r: TzRequirement[]) => r.map((x) => x.id);
eq("big: всё критичное, без визуала и форматов", ids(resizeRequirements(reqs, banner, { w: 1080, h: 1920 })), ["r1", "r2", "r3", "r4", "r7"]);
eq("tiny: без заголовка и подзаголовка", ids(resizeRequirements(reqs, banner, { w: 728, h: 90 })), ["r2", "r3", "r4"]);
// Мелкая полоса ради читаемого оффера убирает дисклеймер, лого и кнопку — требуем только оффер.
eq("micro 320×50: только оффер", ids(resizeRequirements(reqs, banner, { w: 320, h: 50 })), ["r2"]);
eq("micro 468×60: только оффер", ids(resizeRequirements(reqs, banner, { w: 468, h: 60 })), ["r2"]);
eq("tiny: регистр и знаки не мешают", ids(resizeRequirements(reqs, { ...banner, headline: "BET ON THE FINAL" }, { w: 300, h: 250 })), ["r2", "r3", "r4"]);
eq("tiny: заголовок = кнопка — остаётся", ids(resizeRequirements(reqs, { ...banner, cta: "Bet on the final!" }, { w: 300, h: 250 })), ["r1", "r2", "r3", "r4"]);
eq("без баннера — всё критичное", ids(resizeRequirements(reqs, undefined, { w: 300, h: 250 })), ["r1", "r2", "r3", "r4", "r7"]);
const kz: TzRequirement[] = [{ id: "o", text: "Оффер", kind: "offer", exact: "150% на первый депозит до 300 000 ₸ + 100 фриспинов" }];
eq("мелкий: сжатый оффер допустим", resizeRequirements(kz, undefined, { w: 320, h: 50 })[0].alt, "150% на первый депозит до 300K ₸ + 100 FS");
eq("крупный: только дословно", resizeRequirements(kz, undefined, { w: 1200, h: 628 })[0].alt, undefined);
eq("без чисел — без короткой формы", resizeRequirements(reqs, banner, { w: 320, h: 50 }).find((r) => r.id === "r3")?.alt, undefined);

eq(
  "замечания",
  resizeIssues(
    {
      results: [
        { id: "r2", ok: false, note: "" },
        { id: "r3", ok: true, note: "" },
        { id: "r4", ok: false, note: "" },
        { id: "zz", ok: false, note: "" },
      ],
      faceCovered: true,
      cutOff: true,
      extra: ["+50 FS"],
    },
    reqs,
  ),
  ["нет «100% Welcome Bonus up to ₦50,000»", "нет юр. строки", "надпись обрезана краем или не читается", "надпись закрывает лицо", "лишнее обещание «+50 FS»"],
);
eq("всё ок — пусто", resizeIssues({ results: [{ id: "r2", ok: true, note: "" }], faceCovered: false, cutOff: false }, reqs), []);

console.log(`resize-check: ${n} ok`);
