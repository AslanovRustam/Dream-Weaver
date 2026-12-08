// Обещания не из ТЗ на креативе (src/lib/offerTruth.ts).
//
//   npx tsx scripts/offer-truth-check.mts

import { humanizeOffer } from "../src/lib/offerText";
import { normalizeJob } from "../src/lib/tz/understand";
import { seenExactly, brandForTz, isGenericBrand, quotedIn, readTextsLine, statedClaims, textsLine, tzTexts, TEXTS_FREE_ANSWER, briefFacts, dropInventedFigures, dropNote, extraClaims, truthBlock, unsupported, claimsIn } from "../src/lib/offerTruth";

let pass = 0;
const fails: string[] = [];
const ok = (c: boolean, m: string) => (c ? pass++ : fails.push(m));
const bad = (text: string, facts: string) => ok(unsupported(text, facts).length > 0, `должно быть лишним: «${text}» при ТЗ «${facts}»`);
const good = (text: string, facts: string) => ok(!unsupported(text, facts).length, `лишнее зря: «${text}» при ТЗ «${facts}» → ${unsupported(text, facts)}`);

const EU = "Онлайн-казино, welcome bonus 150% до 500 EUR, девушка с фишкой";
// Случай со стенда: ТЗ дало бонус, модель дописала условия.
good("WELCOME BONUS", EU);
good("150% UP TO 500 EUR", EU);
good("150% up to €500", EU);
good("PLAY", EU);
good("18+ Play responsibly", EU);
bad("BONUS ON FIRST DEPOSIT", EU);
bad("+ 200 FREE SPINS", EU);
bad("INSTANT PAYOUTS", EU);
bad("200% UP TO 500 EUR", EU);
bad("150% UP TO 1000 EUR", EU);
bad("24/7 SUPPORT", EU);
bad("Cashback every week", EU);
bad("Мгновенные выплаты", EU);
bad("Гарантированный выигрыш", EU);
bad("Только сегодня!", EU);
bad("No deposit needed", EU);
bad("Promo code: WIN", EU);

// Записи одного и того же числа.
const RU = "+200% до 50.000 руб и 222fs, колесо удачи";
good("+200% ДО 50 000 ₽ И 222 ФРИСПИНА", RU);
good("200% + 222 FS", RU);
good("BIS 50K RUB + 222 FREISPIELE", RU);
good("ПРИВЕТСТВЕННЫЙ БОНУС", RU);
bad("250 ФРИСПИНОВ", RU);
bad("ДО 100 000 ₽", RU);
bad("КЭШБЭК 10%", RU);
good("50,000 ₽", "бонус 50К рублей");
good("1 000 000 ₽", "джекпот 1 млн");

// Оффера в ТЗ нет: общие слова можно, обещания — нет.
const NONE = "Слот про Древний Египет, тёмный фон, фараон";
good("ТАЙНЫ ФАРАОНА", NONE);
good("ИГРАТЬ", NONE);
good("777", NONE);
good("18+", NONE);
good("Лига чемпионов 2026", NONE);
good("2:1", NONE);
bad("WELCOME BONUS", NONE);
bad("100% БОНУС", NONE);
bad("JACKPOT 1,000,000", NONE);
bad("x500", NONE);
bad("$100", NONE);
// Цвета бренда и пропорции — не числа оффера.
bad("150%", "казино, цвета #150150, 16:9");
bad("ДО 1000 ₽", "казино, primary #100000");
// Фриспины в ТЗ оправдывают слово «бонус», но не депозит.
good("ЗАБРАТЬ БОНУС", "100 фриспинов новым игрокам");
bad("За первый депозит", "100 фриспинов новым игрокам");
// Пустое ТЗ — не судим.
good("500% БОНУС", "");

// Надписи: целиком, без повторов.
ok(extraClaims(["WELCOME BONUS", "BONUS ON  FIRST DEPOSIT", "BONUS ON FIRST DEPOSIT", "PLAY"], EU).join() === "BONUS ON FIRST DEPOSIT", "extraClaims");

// Перечень лишнего в описании для перерисовки не становится ТЗ.
const fixed = `${EU}\n\nОБЯЗАТЕЛЬНО ИСПРАВИТЬ: Текст «WELCOME BONUS» обязательно. ${dropNote(["200 FREE SPINS", "BONUS ON FIRST DEPOSIT"])}`;
const facts = briefFacts({ prompt: fixed });
bad("200 FREE SPINS", facts);
bad("BONUS ON FIRST DEPOSIT", facts);
good("150% UP TO 500 EUR", facts);

// Форма: выключенный текст — не ТЗ.
bad("300%", briefFacts({ prompt: "казино", banner_text: "300%", banner_text_enabled: false }));
good("300%", briefFacts({ prompt: "казино", banner_text: "300%", banner_text_enabled: true }));
ok(briefFacts(null) === "", "briefFacts: пусто");

// Арт-директор.
ok(dropInventedFigures("Золотой зал. Над столом горит 300% бонус. Мягкий свет 50mm.", EU) === "Золотой зал. Мягкий свет 50mm.", "dropInventedFigures");
ok(dropInventedFigures("Над столом 150% бонус.", EU) === "Над столом 150% бонус.", "dropInventedFigures: своё не трогаем");

// Правило для модели.
const tb = truthBlock(EU);
ok(/150%/.test(tb) && /500/.test(tb) && /do not write about:[^\n]*deposit/.test(tb), "truthBlock: числа ТЗ и запрет депозита");
ok(!/do not write about:[^\n]*\bbonus\b/.test(tb), "truthBlock: бонус из ТЗ разрешён");
ok(/NO offer figures/.test(truthBlock(NONE)) && /\bbonus\b/.test(truthBlock(NONE)), "truthBlock: без оффера");
ok(claimsIn("8 марта, 3 шага, 18+").length === 0, "claimsIn: мелкие числа");

// Что в ТЗ есть — на баннере обязательно.
const COND = "Казино, бонус 150% до 500 EUR. Только на первый депозит. Кэшбэк 10% каждую неделю. Не писать про промокод. Тёмный фон.";
ok(statedClaims(COND).length === 3, `statedClaims: ${statedClaims(COND).join(" | ")}`);
ok(/MUST be on the banner[^\n]*первый депозит[^\n]*Кэшбэк 10%/.test(truthBlock(COND)), "truthBlock: условия обязательны");
ok(!/do not write about:[^\n]*((?<!no )deposit|cashback)/.test(truthBlock(COND)), "truthBlock: условия из ТЗ не запрещены");
ok(!/MUST be on the banner/.test(truthBlock(COND, false)), "truthBlock: тексты выключены — не требуем");
ok(!/MUST be on the banner/.test(truthBlock(NONE)), "truthBlock: нечего требовать");

const J = {
  language: "ru",
  offer: "+200% до 50.000 руб и 222fs",
  conditions: ["Только на первый депозит", "Акция до 5 мая"],
  requirements: [
    { id: "r1", kind: "legal", exact: "18+" },
    { id: "r2", kind: "text", exact: "Колесо удачи" },
    { id: "r3", kind: "visual", exact: "" },
  ],
};
const T = tzTexts(J, { headline: "Колесо удачи", sub: "", cta: "Крутить" });
ok(T.length === 6 && T[0] === "Колесо удачи" && T.at(-1) === "Крутить", `tzTexts: ${T.join(" | ")}`);
ok(T.some((t) => /222 фриспина/.test(t)) && T.includes("Только на первый депозит") && T.includes("Акция до 5 мая") && T.includes("18+"), "tzTexts: оффер и условия");
ok(tzTexts(J, { headline: "+200% до 50 000 ₽", sub: "222 фриспина" }).filter((t) => /200/.test(t)).length === 1, "tzTexts: оффер не дублируем");
ok(readTextsLine(`Зал.\n\n${textsLine(T)}\n\nПравка`)?.join() === T.join(), "textsLine ↔ readTextsLine");
ok(readTextsLine("обычное описание") === null && readTextsLine(textsLine([]))?.length === 0, "readTextsLine: нет строки / нет текстов");
ok(/render EVERY one[^\n]*первый депозит/.test(truthBlock(textsLine(T))) && /gives NO advertising texts/.test(truthBlock(textsLine([]))), "truthBlock: тексты ТЗ");

ok(quotedIn("Колесо  удачи!", "слот «колесо удачи», фон") && !quotedIn("Поймай удачу", "слот «колесо удачи»"), "quotedIn");
const bundle = (text: string) => ({ text, images: [], links: [], sources: [] });
const raw = (over: object, b: object) => ({ banners: [{ name: "Б", aspect: "16:9", headline: "", sub: "", cta: "", src: {}, ...b }], ...over });
const run = (text: string, over: object, b: object, product: "banner" | "gif" = "banner") => normalizeJob(raw(over, b) as Record<string, unknown>, bundle(text), [], product);
let j = run("Слот про фараона. Кнопка «Играть»", {}, { headline: "Сокровища ждут", cta: "Играть", src: { headline: "", cta: "Играть" } });
ok(j.banners[0].headline === "" && j.banners[0].cta === "Играть", "придуманный заголовок убран, кнопка из ТЗ осталась");
ok(j.questions.length === 1 && j.questions[0].options[0] === TEXTS_FREE_ANSWER, "просим заголовок у клиента");
j = run("Слот про фараона", { textsFree: true }, { headline: "Сокровища ждут", sub: "200% бонус", cta: "Играть" });
ok(j.banners[0].headline === "Сокровища ждут" && j.banners[0].sub === "" && j.questions.length === 0, "вольность: текст можно, обещание нельзя");
j = run(`Слот\n\nCLARIFICATIONS (ответы):\n- В ТЗ нет текстов → ${TEXTS_FREE_ANSWER}`, {}, { headline: "Сокровища ждут", cta: "Играть" });
ok(j.textsFree === true && j.banners[0].headline === "Сокровища ждут", "вольность ответом");
j = run("Слот\n\nCLARIFICATIONS (ответы):\n- В ТЗ нет текстов → Без текстов", {}, { headline: "Сокровища ждут" });
ok(j.banners[0].headline === "" && !j.questions.length, "без текстов: не придумываем и не переспрашиваем");
j = run("Бонус 100% на первый депозит", { offer: "Бонус 100%" }, { headline: "100% bonus", cta: "", src: { headline: "Бонус 100%" } });
ok(j.banners[0].headline === "100% bonus" && j.questions[0]?.field === "cta", "перевод по цитате; спрашиваем только кнопку");
j = run("Оживи баннер", { plan: { source: "attached" } }, {}, "gif");
ok(!j.questions.length, "готовый баннер для GIF: тексты не спрашиваем");

for (const x of ["Онлайн-казино", "online casino", "Казино", "букмекер", "не указан", "—"]) ok(isGenericBrand(x), `не бренд: ${x}`);
for (const x of ["Astria", "Casino Royal", "Pin-Up Casino", "Казино Вулкан", ""]) ok(!isGenericBrand(x), `бренд: ${x}`);
const SAVED = { name: "Astria", logo: "data:a" };
ok(brandForTz({ name: "" }, SAVED).logo === "", "логотип формы к ТЗ без бренда не ставим");
ok(brandForTz({ name: "Other" }, SAVED).logo === "", "логотип чужого бренда не ставим");
ok(brandForTz({ name: "ASTRIA" }, SAVED).logo === "data:a", "тот же бренд — его логотип");
ok(brandForTz({ name: "Astria", logo: "data:b" }, SAVED).logo === "data:b", "логотип из ТЗ главнее");
ok(run("Баннер", { brand: { name: "Онлайн-казино" } }, {}).brand.name === "", "«Онлайн-казино» — не бренд");

// Тысячи — как пишет язык креатива: английское «₦50,000» из ТЗ не превращается в «₦50 000».
for (const [t, l, want] of [
  ["100% Welcome Bonus up to ₦50,000", "en", "100% Welcome Bonus up to ₦50,000"],
  ["up to 50000 USD", "en", "up to 50,000\u00a0$"],
  ["222fs+50.000rub", "ru", "222 фриспина + 50\u00a0000\u00a0₽"],
  ["Bonus bis 50.000€", "de", "Bonus bis 50.000€"],
  ["odds 1.85", "en", "odds 1.85"],
] as const)
  ok(humanizeOffer(t, l) === want, `тысячи (${l}) «${t}» → «${humanizeOffer(t, l)}»`);

// Проверка по ТЗ: точный текст, который модель сама выписала с баннера, — есть.
ok(seenExactly("Фріспіни", ["ФРІСПІНИ", "Запускай слоти та лови драйв", "ЧЕКАЮТЬ!"]), "seenExactly: регистр");
ok(seenExactly("Фріспіни", ["Фрiспiни чекають"]), "seenExactly: латинская i");
ok(seenExactly("100% Welcome Bonus up to ₦50,000", ["100% WELCOME BONUS", "UP TO ₦50 000"]), "seenExactly: строки и тысячи");
ok(!seenExactly("Bet Now", ["BET", "Champions League Night", "NOW"]), "seenExactly: порядок слов");
ok(seenExactly("150% на первый депозит до 300 000 ₸ + 100 фриспинов", ["150%", "НА ПЕРВЫЙ ДЕПОЗИТ ДО 300 000 ₸", "+ 100 FS"]), "seenExactly: FS = фриспинов");
ok(seenExactly("100 free spins", ["100 FS"]), "seenExactly: free spins = FS");
ok(!seenExactly("150% на первый депозит до 300 000 ₸ + 100 фриспинов", ["150%", "НА ПЕРВЫЙ ДЕПОЗИТ ДО 300К ₸", "+ 100 FS"]), "seenExactly: 300К ≠ 300 000");
ok(!seenExactly("200 FS", ["100 FS"]), "seenExactly: другое число");

if (fails.length) {
  console.log(fails.map((f) => "✗ " + f).join("\n"));
  console.log(`\n${fails.length} проблем, ${pass} проверок прошли`);
  process.exit(1);
}
console.log(`✓ все ${pass} проверок прошли`);
