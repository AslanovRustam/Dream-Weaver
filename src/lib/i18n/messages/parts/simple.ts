import type { DeepPartial } from "../ru.types";

// "simple" namespace: Russian is the source; en/uk are checked against its shape.
// Each block is declared once with all three languages; b() makes TypeScript
// require every Russian key in en and uk too (no missing, no invented keys).
function b<T>(ru: T, en: NoInfer<T>, uk: NoInfer<T>) {
  return { ru, en, uk };
}

const autoSteps = b(
  { retry: "Запустить снова" },
  { retry: "Run again" },
  { retry: "Запустити знову" },
);

const check = b(
  {
    accepted: "Принято как есть.",
    title: "Не всё по ТЗ — даже после исправления",
    faceCovered: "Надпись или кнопка закрывает лицо персонажа",
    extra: "Обещание, которого нет в ТЗ: «{x}»",
    retry: "Попробовать ещё · {cost} кр.",
    accept: "Принять как есть",
  },
  {
    accepted: "Accepted as is.",
    title: "Not everything matches the brief — even after the fix",
    faceCovered: "Text or button covers the character's face",
    extra: "A promise that isn't in the brief: “{x}”",
    retry: "Try again · {cost} cr.",
    accept: "Accept as is",
  },
  {
    accepted: "Прийнято як є.",
    title: "Не все за ТЗ — навіть після виправлення",
    faceCovered: "Напис або кнопка закриває обличчя персонажа",
    extra: "Обіцянка, якої немає в ТЗ: «{x}»",
    retry: "Спробувати ще · {cost} кр.",
    accept: "Прийняти як є",
  },
);

const mode = b(
  { aria: "Режим", simple: "Простой", advanced: "Продвинутый" },
  { aria: "Mode", simple: "Simple", advanced: "Advanced" },
  { aria: "Режим", simple: "Простий", advanced: "Розширений" },
);

const next = b(
  {
    title: "Дальше по этому ТЗ",
    banner: "Баннер",
    bannerLayers: "Баннер",
    gif: "GIF из этого баннера",
    videoAd: "Видео из этого баннера",
    landing: "Лендинг в этом стиле",
    playable: "Плейбл",
    email: "Письмо под эту акцию",
    campaign: "Вся кампания",
  },
  {
    title: "Next with this brief",
    banner: "Banner",
    bannerLayers: "Banner",
    gif: "GIF from this banner",
    videoAd: "Video from this banner",
    landing: "Landing in this style",
    playable: "Playable",
    email: "Email for this promo",
    campaign: "Whole campaign",
  },
  {
    title: "Далі за цим ТЗ",
    banner: "Банер",
    bannerLayers: "Банер",
    gif: "GIF з цього банера",
    videoAd: "Відео з цього банера",
    landing: "Лендинг у цьому стилі",
    playable: "Плейбл",
    email: "Лист під цю акцію",
    campaign: "Уся кампанія",
  },
);

const tzEdit = b(
  {
    placeholder: "Что поправить? Например: фон темнее, персонаж — мужчина, кнопку крупнее",
    ex1: "Фон темнее",
    ex2: "Крупнее оффер",
    ex3: "Другой персонаж",
    apply: "Поправить",
  },
  {
    placeholder: "What to fix? E.g.: darker background, male character, bigger button",
    ex1: "Darker background",
    ex2: "Bigger offer",
    ex3: "Different character",
    apply: "Fix",
  },
  {
    placeholder: "Що виправити? Наприклад: фон темніший, персонаж — чоловік, кнопку більшу",
    ex1: "Фон темніший",
    ex2: "Більший офер",
    ex3: "Інший персонаж",
    apply: "Виправити",
  },
);

const tzInput = b(
{
    justNow: "только что",
    minAgo: "{n} мин назад",
    hAgo: "{n} ч назад",
    label: "Что нужно сделать",
    placeholder:
      "Напишите задачу своими словами или вставьте ТЗ целиком: оффер, гео, тексты, форматы, ссылки на сайт и референсы.\nМожно перетащить сюда файл ТЗ (.docx, .pdf) и картинки.",
    cta: "Создать",
    continueFrom: "Продолжить по ТЗ из «{tool}» · {ago}",
    useLast: "Подставить",
    removeFile: "Убрать файл",
    removeImage: "Убрать картинку",
    attach: "Файл ТЗ или картинка",
    linksHint: "ссылки в тексте откроем сами",
    examples: "Например:",
    working: "Работаю…",
  },
  {
    justNow: "just now",
    minAgo: "{n} min ago",
    hAgo: "{n} h ago",
    label: "What needs to be done",
    placeholder:
      "Describe the task in your own words or paste the whole brief: offer, geo, texts, formats, website links and references.\nYou can drop a brief file (.docx, .pdf) and images here.",
    cta: "Create",
    continueFrom: "Continue with the brief from “{tool}” · {ago}",
    useLast: "Use it",
    removeFile: "Remove file",
    removeImage: "Remove image",
    attach: "Brief file or image",
    linksHint: "we'll open links in the text ourselves",
    examples: "For example:",
    working: "Working…",
  },
  {
    justNow: "щойно",
    minAgo: "{n} хв тому",
    hAgo: "{n} год тому",
    label: "Що потрібно зробити",
    placeholder:
      "Напишіть задачу своїми словами або вставте ТЗ повністю: офер, гео, тексти, формати, посилання на сайт і референси.\nМожна перетягнути сюди файл ТЗ (.docx, .pdf) і картинки.",
    cta: "Створити",
    continueFrom: "Продовжити за ТЗ з «{tool}» · {ago}",
    useLast: "Підставити",
    removeFile: "Прибрати файл",
    removeImage: "Прибрати картинку",
    attach: "Файл ТЗ або картинка",
    linksHint: "посилання в тексті відкриємо самі",
    examples: "Наприклад:",
    working: "Працюю…",
  },
);

const tzJob = b(
{
    title: "Как я понял ТЗ",
    offer: "Оффер",
    langGeo: "Язык / гео",
    brand: "Бренд",
    refs: "Референсы",
    role: { style: "стиль", main: "главный визуал", brand: "бренд", character: "персонаж", layout: "композиция", irrelevant: "не используем" },
    linkFailed: "не открылась: {error}",
    requirements: "Требования ТЗ",
    requirementsChecked: "Требования ТЗ — проверка готового результата",
    assumptions: "Чего не было в ТЗ — решил сам",
    cannot: "Что не сделать как написано",
    notRead: "не прочитано",
  },
  {
    title: "How I understood the brief",
    offer: "Offer",
    langGeo: "Language / geo",
    brand: "Brand",
    refs: "References",
    role: { style: "style", main: "main visual", brand: "brand", character: "character", layout: "layout", irrelevant: "not used" },
    linkFailed: "failed to open: {error}",
    requirements: "Brief requirements",
    requirementsChecked: "Brief requirements — result check",
    assumptions: "Not in the brief — decided myself",
    cannot: "What can't be done as written",
    notRead: "not read",
  },
  {
    title: "Як я зрозумів ТЗ",
    offer: "Офер",
    langGeo: "Мова / гео",
    brand: "Бренд",
    refs: "Референси",
    role: { style: "стиль", main: "головний візуал", brand: "бренд", character: "персонаж", layout: "композиція", irrelevant: "не використовуємо" },
    linkFailed: "не відкрилося: {error}",
    requirements: "Вимоги ТЗ",
    requirementsChecked: "Вимоги ТЗ — перевірка готового результату",
    assumptions: "Чого не було в ТЗ — вирішив сам",
    cannot: "Що не зробити як написано",
    notRead: "не прочитано",
  },
);

const plan = b(
{
    askTitle: "Уточню пару моментов перед запуском",
    title: "План перед запуском",
    custom: "Свой ответ",
    yourAnswer: "Ваш ответ",
    runWithAnswers: "Учесть ответы и запустить",
    run: "Запускаем",
    editTz: "Поправить ТЗ",
    answerHint: "Ответьте на вопросы — от них зависят тексты.",
  },
  {
    askTitle: "A couple of questions before we start",
    title: "Plan before launch",
    custom: "My own answer",
    yourAnswer: "Your answer",
    runWithAnswers: "Use answers and run",
    run: "Run",
    editTz: "Edit brief",
    answerHint: "Answer the questions — the texts depend on them.",
  },
  {
    askTitle: "Уточню кілька моментів перед запуском",
    title: "План перед запуском",
    custom: "Своя відповідь",
    yourAnswer: "Ваша відповідь",
    runWithAnswers: "Врахувати відповіді й запустити",
    run: "Запускаємо",
    editTz: "Виправити ТЗ",
    answerHint: "Дайте відповідь на запитання — від них залежать тексти.",
  },
);

const cr = b(
"{n} кр.",
  "{n} cr.",
  "{n} кр.",
);

const landing = b(
{
    type: { blocks: "Блочный лендинг", wheel: "Колесо фортуны", slot: "Слот-машина", crash: "Crash-игра", match: "Матч-прогноз", scene: "Премиум-сцена" },
    open: {
      wheel: "Открываю конструктор колеса",
      slot: "Открываю конструктор слота",
      crash: "Открываю конструктор crash-игры",
      match: "Открываю конструктор матч-прогноза",
    },
    kit: { bonuses: "бонусы", games: "игры", trust: "доверие", steps: "шаги", winners: "лента выигрышей", timer: "таймер", reviews: "отзывы", faq: "FAQ" },
    buildBlocks: "Собираю лендинг из блоков и открываю редактор",
    openScene: "Открываю конструктор сцены «{scene}»",
    deciding: "Решаю тип лендинга",
    toolName: "Лендинг-генератор",
    building: "Собираю лендинг",
    row: { type: "Тип лендинга", blocks: "Блоки", blockLang: "Язык блоков" },
    gameOff: "мини-игра выключена",
    blockLangNote: "Готовые тексты блоков есть на русском, украинском и английском — служебные подписи будут на {lang}, тексты из ТЗ — как в ТЗ.",
    blockLangIn: { ru: "русском", uk: "украинском", en: "английском" },
    estimate: "Разбор ТЗ и блочный лендинг — бесплатно. Картинки для лендинга с мини-игрой сгенерирует её конструктор, по своим ценам.",
    optMechanic: "Можно с мини-игрой: колесо, слот, сцена",
    costNote: "Картинки для мини-игры сгенерирует её конструктор — цену покажет он.",
  },
  {
    type: { blocks: "Block landing", wheel: "Wheel of fortune", slot: "Slot machine", crash: "Crash game", match: "Match prediction", scene: "Premium scene" },
    open: {
      wheel: "Opening the wheel builder",
      slot: "Opening the slot builder",
      crash: "Opening the crash game builder",
      match: "Opening the match prediction builder",
    },
    kit: { bonuses: "bonuses", games: "games", trust: "trust", steps: "steps", winners: "winners feed", timer: "timer", reviews: "reviews", faq: "FAQ" },
    buildBlocks: "Building the landing from blocks and opening the editor",
    openScene: "Opening the scene builder “{scene}”",
    deciding: "Choosing the landing type",
    toolName: "Landing generator",
    building: "Building the landing",
    row: { type: "Landing type", blocks: "Blocks", blockLang: "Block language" },
    gameOff: "mini-game turned off",
    blockLangNote: "Ready-made block texts exist in Russian, Ukrainian and English — service labels will be in {lang}, texts from the brief stay as in the brief.",
    blockLangIn: { ru: "Russian", uk: "Ukrainian", en: "English" },
    estimate: "Brief analysis and block landing are free. Images for a landing with a mini-game are generated by its builder at its own prices.",
    optMechanic: "Mini-game allowed: wheel, slot, scene",
    costNote: "Images for the mini-game are generated by its builder — it will show the price.",
  },
  {
    type: { blocks: "Блоковий лендинг", wheel: "Колесо фортуни", slot: "Слот-машина", crash: "Crash-гра", match: "Матч-прогноз", scene: "Преміум-сцена" },
    open: {
      wheel: "Відкриваю конструктор колеса",
      slot: "Відкриваю конструктор слота",
      crash: "Відкриваю конструктор crash-гри",
      match: "Відкриваю конструктор матч-прогнозу",
    },
    kit: { bonuses: "бонуси", games: "ігри", trust: "довіра", steps: "кроки", winners: "стрічка виграшів", timer: "таймер", reviews: "відгуки", faq: "FAQ" },
    buildBlocks: "Збираю лендинг із блоків і відкриваю редактор",
    openScene: "Відкриваю конструктор сцени «{scene}»",
    deciding: "Вирішую тип лендингу",
    toolName: "Лендинг-генератор",
    building: "Збираю лендинг",
    row: { type: "Тип лендингу", blocks: "Блоки", blockLang: "Мова блоків" },
    gameOff: "міні-гру вимкнено",
    blockLangNote: "Готові тексти блоків є російською, українською та англійською — службові підписи будуть {lang}, тексти з ТЗ — як у ТЗ.",
    blockLangIn: { ru: "російською", uk: "українською", en: "англійською" },
    estimate: "Розбір ТЗ і блоковий лендинг — безкоштовно. Картинки для лендингу з міні-грою згенерує її конструктор за своїми цінами.",
    optMechanic: "Можна з міні-грою: колесо, слот, сцена",
    costNote: "Картинки для міні-гри згенерує її конструктор — ціну покаже він.",
  },
);

const common = b(
{
    tzFail: "Не удалось разобрать ТЗ",
    continueFail: "Не удалось продолжить",
    editFail: "Не удалось внести правку",
    interrupted: "Прервано перезагрузкой",
    continue: "Продолжить",
    continueSame: "Продолжить с того же места",
    retry: "Повторить",
    runAgain: "Запустить снова",
    newTz: "Новое ТЗ",
    reading: "Читаю ТЗ, файлы и ссылки",
    waitAnswers: "Жду ответов на вопросы по ТЗ",
    handoff: "ТЗ передано из другого инструмента",
    decision: "Решение: {x}",
    planningBanner: "Выбираю шаблон и пишу описание баннера",
    generatingBanner: "Генерирую баннер",
    fixing: "Исправляю то, что не прошло проверку",
    checkingBanner: "Проверяю баннер по требованиям ТЗ",
    fromTz: "из ТЗ",
    show: "Показать",
    row: {
      headline: "Заголовок",
      sub: "Подзаголовок",
      cta: "Кнопка",
      pageOffer: "Оффер на странице",
      template: "Шаблон",
      sizes: "Размеры",
      banner: "Баннер",
    },
  },
  {
    tzFail: "Couldn't parse the brief",
    continueFail: "Couldn't continue",
    editFail: "Couldn't apply the edit",
    interrupted: "Interrupted by a page reload",
    continue: "Continue",
    continueSame: "Continue from the same point",
    retry: "Retry",
    runAgain: "Run again",
    newTz: "New brief",
    reading: "Reading the brief, files and links",
    waitAnswers: "Waiting for answers to the brief questions",
    handoff: "Brief handed over from another tool",
    decision: "Decision: {x}",
    planningBanner: "Choosing a template and writing the banner description",
    generatingBanner: "Generating the banner",
    fixing: "Fixing what failed the check",
    checkingBanner: "Checking the banner against the brief",
    fromTz: "from the brief",
    show: "Show",
    row: {
      headline: "Headline",
      sub: "Subheadline",
      cta: "Button",
      pageOffer: "Offer on the page",
      template: "Template",
      sizes: "Sizes",
      banner: "Banner",
    },
  },
  {
    tzFail: "Не вдалося розібрати ТЗ",
    continueFail: "Не вдалося продовжити",
    editFail: "Не вдалося внести правку",
    interrupted: "Перервано перезавантаженням",
    continue: "Продовжити",
    continueSame: "Продовжити з того ж місця",
    retry: "Повторити",
    runAgain: "Запустити знову",
    newTz: "Нове ТЗ",
    reading: "Читаю ТЗ, файли й посилання",
    waitAnswers: "Чекаю відповідей на запитання щодо ТЗ",
    handoff: "ТЗ передано з іншого інструмента",
    decision: "Рішення: {x}",
    planningBanner: "Обираю шаблон і пишу опис банера",
    generatingBanner: "Генерую банер",
    fixing: "Виправляю те, що не пройшло перевірку",
    checkingBanner: "Перевіряю банер за вимогами ТЗ",
    fromTz: "з ТЗ",
    show: "Показати",
    row: {
      headline: "Заголовок",
      sub: "Підзаголовок",
      cta: "Кнопка",
      pageOffer: "Офер на сторінці",
      template: "Шаблон",
      sizes: "Розміри",
      banner: "Банер",
    },
  },
);

const email = b(
{
    inCopy: "есть в тексте письма",
    notInCopy: "нет в тексте письма",
    step: {
      reading: "Читаю ТЗ, файлы и ссылки — выбираю шаблон и пишу тексты",
      building: "Собираю письмо: бренд, лого, цвета, ссылки",
      heroFromTz: "Ставлю картинку из ТЗ",
      hero: "Рисую картинку письма",
      checking: "Проверяю письмо по требованиям ТЗ",
    },
    placeholder:
      "Напишите, какое письмо нужно, или вставьте ТЗ целиком: повод, оффер, гео и язык, тексты, ссылка на сайт и лендинг, юридические строки.\nМожно перетащить сюда файл ТЗ (.docx, .pdf), лого и референсы.",
    optHero: "Сгенерировать картинку письма ИИ",
    costNote: "Кредиты — только за картинку письма; тексты бесплатно.",
    row: { subject: "Тема", preheader: "Прехедер", offer: "Оффер в письме", image: "Картинка" },
    image: {
      fromTz: "из ТЗ, как есть",
      none: "без картинки — в шапке бренд",
      ai: "рисует ИИ, без текста на картинке",
      notNeeded: "не нужна этому письму",
    },
    added: "Дописал в письмо обязательные строки из ТЗ",
    heroError: "Картинка не получилась: {error}. Письмо готово и без неё — картинку можно нарисовать ещё раз.",
    ready: "Письмо готово",
    editPlaceholder: "Что поправить? Например: тема короче, кнопка «Играть», картинку светлее",
    ex1: "Тема короче",
    ex2: "Тон дружелюбнее",
    ex3: "Картинку светлее",
    ex4: "Другой персонаж на картинке",
    editCost: "тексты — бесплатно, картинка ≈ {n} кр.",
    otherImage: "Другая картинка",
    drawImage: "Нарисовать картинку",
  },
  {
    inCopy: "present in the email text",
    notInCopy: "missing from the email text",
    step: {
      reading: "Reading the brief, files and links — choosing a template and writing texts",
      building: "Building the email: brand, logo, colours, links",
      heroFromTz: "Placing the image from the brief",
      hero: "Drawing the email image",
      checking: "Checking the email against the brief",
    },
    placeholder:
      "Describe the email you need or paste the whole brief: occasion, offer, geo and language, texts, website and landing link, legal lines.\nYou can drop a brief file (.docx, .pdf), logo and references here.",
    optHero: "Generate the email image with AI",
    costNote: "Credits are only for the email image; texts are free.",
    row: { subject: "Subject", preheader: "Preheader", offer: "Offer in the email", image: "Image" },
    image: {
      fromTz: "from the brief, as is",
      none: "no image — brand in the header",
      ai: "drawn by AI, no text on the image",
      notNeeded: "not needed for this email",
    },
    added: "Added the required lines from the brief to the email",
    heroError: "The image failed: {error}. The email is ready without it — you can draw the image again.",
    ready: "Email is ready",
    editPlaceholder: "What to fix? E.g.: shorter subject, button “Play”, lighter image",
    ex1: "Shorter subject",
    ex2: "Friendlier tone",
    ex3: "Lighter image",
    ex4: "Different character in the image",
    editCost: "texts are free, image ≈ {n} cr.",
    otherImage: "Another image",
    drawImage: "Draw an image",
  },
  {
    inCopy: "є в тексті листа",
    notInCopy: "немає в тексті листа",
    step: {
      reading: "Читаю ТЗ, файли й посилання — обираю шаблон і пишу тексти",
      building: "Збираю лист: бренд, лого, кольори, посилання",
      heroFromTz: "Ставлю картинку з ТЗ",
      hero: "Малюю картинку листа",
      checking: "Перевіряю лист за вимогами ТЗ",
    },
    placeholder:
      "Напишіть, який лист потрібен, або вставте ТЗ повністю: привід, офер, гео й мова, тексти, посилання на сайт і лендинг, юридичні рядки.\nМожна перетягнути сюди файл ТЗ (.docx, .pdf), лого й референси.",
    optHero: "Згенерувати картинку листа ШІ",
    costNote: "Кредити — лише за картинку листа; тексти безкоштовно.",
    row: { subject: "Тема", preheader: "Прехедер", offer: "Офер у листі", image: "Картинка" },
    image: {
      fromTz: "з ТЗ, як є",
      none: "без картинки — у шапці бренд",
      ai: "малює ШІ, без тексту на картинці",
      notNeeded: "не потрібна цьому листу",
    },
    added: "Дописав у лист обов'язкові рядки з ТЗ",
    heroError: "Картинка не вийшла: {error}. Лист готовий і без неї — картинку можна намалювати ще раз.",
    ready: "Лист готовий",
    editPlaceholder: "Що виправити? Наприклад: тема коротша, кнопка «Грати», картинку світлішу",
    ex1: "Тема коротша",
    ex2: "Тон дружніший",
    ex3: "Картинку світлішу",
    ex4: "Інший персонаж на картинці",
    editCost: "тексти — безкоштовно, картинка ≈ {n} кр.",
    otherImage: "Інша картинка",
    drawImage: "Намалювати картинку",
  },
);

const mechanic = b(
{
    typeLower: { wheel: "колесо фортуны", slot: "слот-машина", crash: "crash-игра", match: "матч-прогноз", scene: "лендинг-сцена", blocks: "блочный лендинг" },
    note: {
      otherType: "По ТЗ лучше подошёл бы другой лендинг ({better}) — собрал {built}, как вы открыли.",
      english: "Подписи механики и блоков — на английском: готового перевода на язык ТЗ нет.",
      noOffer: "В ТЗ нет оффера — бонусы на странице общие, проверьте их.",
      noLogo: "На сайте бренда не нашлось чистого логотипа — на странице название текстом.",
      defaultBg: "Фон по умолчанию: подобрать сцену по ТЗ не удалось.",
    },
    log: {
      rewrite: "Переписываю тексты с правкой: «{text}»",
      writing: "Пишу заголовок, кнопку и призы на языке «{lang}»",
      blockTexts: ", тексты блоков ({n})",
      pick: "Подбираю сцену фона{icons} и персонажа под стиль ТЗ",
      pickPair: "Подбираю сцену фона{icons} и персонажей под стиль ТЗ",
      icons: ", иконки механики",
      lookup: "Ищу лого и цвет бренда на {site}",
      translating: "Перевожу подписи механики и блоков ({lang})",
      textsReady: "Тексты готовы: «{headline}»",
      noTexts: "Тексты от ИИ не пришли — беру тексты из ТЗ",
      bgReady: "Сцена фона готова",
      charReady: "Персонаж придуман",
      brandFound: "Бренд с сайта: {brand}",
      brandFail: "Сайт бренда не открылся — лого не нашли",
      fromHub: "ТЗ разобрано на странице лендинга — беру его решения",
      answers: "Учитываю ответы и перечитываю ТЗ",
      edit: "Правка: «{text}»",
      redrawing: "Перерисовываю: {what}",
    },
    art: {
      bonuses: "картинки бонусов",
      games: "обложки игр",
      floaters: "парящие объекты",
      bg: "фон",
      charLeft: "персонаж слева",
      charRight: "персонаж справа",
      character: "персонаж",
      chars: "персонажей",
      icons: "иконки",
    },
    gate: "Простой режим разбирает ТЗ и рисует графику — войдите, чтобы продолжить",
    artFail: "Не удалось запустить сборку графики",
    editCost: "Тексты — бесплатно; {parts} кр.",
    artVerb: { done: "Готово", error: "Не вышло", queued: "В очереди", running: "Рисую" },
    row: { why: "Почему механика", pageLang: "Язык страницы", color: "Цвет", bg: "Фон", chars: "Персонажи", ref: "Референс стиля" },
    logo: "лого",
    refValue: "картинка из ТЗ — фон и персонажи рисуются от неё",
    placeholder:
      "Опишите лендинг своими словами или вставьте ТЗ целиком: оффер, гео и язык, бренд и сайт, призы, стиль, ссылки на референсы.\nМожно перетащить сюда файл ТЗ (.docx, .pdf) и картинки — лого, референсы стиля, персонажа.",
    optArt: "Сгенерировать графику ИИ ({art})",
    step: {
      handoff: "ТЗ уже разобрано на странице лендинга",
      editing: "Вношу правку: «{text}»",
      planning: "Пишу тексты и призы, ищу бренд, подбираю сцену",
      filling: "Собираю лендинг: язык, бренд, цвета, блоки",
      redrawing: "Перерисовываю то, что задела правка",
      drawing: "Рисую графику: {art}",
    },
    notEnough: "Тексты и блоки уже на странице — графику можно добавить позже.",
    failedArt: "Не получилось: {list}. Попробуйте правкой словами ниже.",
    costArt: "Графика: {note}. Кредиты списываются за каждую готовую картинку.",
    costFree: "Без графики ИИ — только тексты и блоки, бесплатно.",
    editPlaceholder: "Что поправить? Например: фон темнее, персонаж — девушка, заголовок короче",
    exStadium: "Стадион ночью",
    exEmblems: "Другие эмблемы",
    exHeadline: "Заголовок короче",
    exDarker: "Фон темнее",
    exChar: "Другой персонаж",
    download: "Скачать HTML",
  },
  {
    typeLower: { wheel: "wheel of fortune", slot: "slot machine", crash: "crash game", match: "match prediction", scene: "scene landing", blocks: "block landing" },
    note: {
      otherType: "Another landing would suit the brief better ({better}) — I built a {built}, as you opened it.",
      english: "Mechanic and block labels are in English: there's no ready translation into the brief's language.",
      noOffer: "The brief has no offer — the bonuses on the page are generic, please check them.",
      noLogo: "No clean logo found on the brand website — the name is shown as text on the page.",
      defaultBg: "Default background: couldn't pick a scene from the brief.",
    },
    log: {
      rewrite: "Rewriting texts with the edit: “{text}”",
      writing: "Writing the headline, button and prizes in “{lang}”",
      blockTexts: ", block texts ({n})",
      pick: "Picking the background scene{icons} and the character to match the brief style",
      pickPair: "Picking the background scene{icons} and the characters to match the brief style",
      icons: ", mechanic icons",
      lookup: "Looking up the brand logo and colour on {site}",
      translating: "Translating mechanic and block labels ({lang})",
      textsReady: "Texts ready: “{headline}”",
      noTexts: "No texts came from the AI — using the texts from the brief",
      bgReady: "Background scene ready",
      charReady: "Character designed",
      brandFound: "Brand from the website: {brand}",
      brandFail: "Brand website didn't open — no logo found",
      fromHub: "The brief was parsed on the landing page — using its decisions",
      answers: "Taking the answers into account and re-reading the brief",
      edit: "Edit: “{text}”",
      redrawing: "Redrawing: {what}",
    },
    art: {
      bonuses: "bonus images",
      games: "game covers",
      floaters: "floating objects",
      bg: "background",
      charLeft: "left character",
      charRight: "right character",
      character: "character",
      chars: "characters",
      icons: "icons",
    },
    gate: "Simple mode parses the brief and draws graphics — sign in to continue",
    artFail: "Couldn't start building the graphics",
    editCost: "Texts are free; {parts} cr.",
    artVerb: { done: "Done", error: "Failed", queued: "Queued", running: "Drawing" },
    row: { why: "Why this mechanic", pageLang: "Page language", color: "Colour", bg: "Background", chars: "Characters", ref: "Style reference" },
    logo: "logo",
    refValue: "image from the brief — background and characters are drawn from it",
    placeholder:
      "Describe the landing in your own words or paste the whole brief: offer, geo and language, brand and website, prizes, style, reference links.\nYou can drop a brief file (.docx, .pdf) and images here — logo, style references, character.",
    optArt: "Generate graphics with AI ({art})",
    step: {
      handoff: "The brief is already parsed on the landing page",
      editing: "Applying the edit: “{text}”",
      planning: "Writing texts and prizes, finding the brand, picking the scene",
      filling: "Building the landing: language, brand, colours, blocks",
      redrawing: "Redrawing what the edit affected",
      drawing: "Drawing graphics: {art}",
    },
    notEnough: "Texts and blocks are already on the page — graphics can be added later.",
    failedArt: "Failed: {list}. Try an edit in words below.",
    costArt: "Graphics: {note}. Credits are charged for each finished image.",
    costFree: "No AI graphics — texts and blocks only, free.",
    editPlaceholder: "What to fix? E.g.: darker background, female character, shorter headline",
    exStadium: "Stadium at night",
    exEmblems: "Different emblems",
    exHeadline: "Shorter headline",
    exDarker: "Darker background",
    exChar: "Different character",
    download: "Download HTML",
  },
  {
    typeLower: { wheel: "колесо фортуни", slot: "слот-машина", crash: "crash-гра", match: "матч-прогноз", scene: "лендинг-сцена", blocks: "блоковий лендинг" },
    note: {
      otherType: "За ТЗ краще підійшов би інший лендинг ({better}) — зібрав {built}, як ви відкрили.",
      english: "Підписи механіки й блоків — англійською: готового перекладу мовою ТЗ немає.",
      noOffer: "У ТЗ немає оферу — бонуси на сторінці загальні, перевірте їх.",
      noLogo: "На сайті бренду не знайшлося чистого логотипа — на сторінці назва текстом.",
      defaultBg: "Фон за замовчуванням: підібрати сцену за ТЗ не вдалося.",
    },
    log: {
      rewrite: "Переписую тексти з правкою: «{text}»",
      writing: "Пишу заголовок, кнопку й призи мовою «{lang}»",
      blockTexts: ", тексти блоків ({n})",
      pick: "Підбираю сцену фону{icons} і персонажа під стиль ТЗ",
      pickPair: "Підбираю сцену фону{icons} і персонажів під стиль ТЗ",
      icons: ", іконки механіки",
      lookup: "Шукаю лого й колір бренду на {site}",
      translating: "Перекладаю підписи механіки й блоків ({lang})",
      textsReady: "Тексти готові: «{headline}»",
      noTexts: "Тексти від ШІ не прийшли — беру тексти з ТЗ",
      bgReady: "Сцена фону готова",
      charReady: "Персонажа придумано",
      brandFound: "Бренд із сайту: {brand}",
      brandFail: "Сайт бренду не відкрився — лого не знайшли",
      fromHub: "ТЗ розібрано на сторінці лендингу — беру його рішення",
      answers: "Враховую відповіді й перечитую ТЗ",
      edit: "Правка: «{text}»",
      redrawing: "Перемальовую: {what}",
    },
    art: {
      bonuses: "картинки бонусів",
      games: "обкладинки ігор",
      floaters: "ширяючі об'єкти",
      bg: "фон",
      charLeft: "персонаж ліворуч",
      charRight: "персонаж праворуч",
      character: "персонаж",
      chars: "персонажів",
      icons: "іконки",
    },
    gate: "Простий режим розбирає ТЗ і малює графіку — увійдіть, щоб продовжити",
    artFail: "Не вдалося запустити збирання графіки",
    editCost: "Тексти — безкоштовно; {parts} кр.",
    artVerb: { done: "Готово", error: "Не вийшло", queued: "У черзі", running: "Малюю" },
    row: { why: "Чому механіка", pageLang: "Мова сторінки", color: "Колір", bg: "Фон", chars: "Персонажі", ref: "Референс стилю" },
    logo: "лого",
    refValue: "картинка з ТЗ — фон і персонажі малюються від неї",
    placeholder:
      "Опишіть лендинг своїми словами або вставте ТЗ повністю: офер, гео й мова, бренд і сайт, призи, стиль, посилання на референси.\nМожна перетягнути сюди файл ТЗ (.docx, .pdf) і картинки — лого, референси стилю, персонажа.",
    optArt: "Згенерувати графіку ШІ ({art})",
    step: {
      handoff: "ТЗ уже розібрано на сторінці лендингу",
      editing: "Вношу правку: «{text}»",
      planning: "Пишу тексти й призи, шукаю бренд, підбираю сцену",
      filling: "Збираю лендинг: мова, бренд, кольори, блоки",
      redrawing: "Перемальовую те, що зачепила правка",
      drawing: "Малюю графіку: {art}",
    },
    notEnough: "Тексти й блоки вже на сторінці — графіку можна додати пізніше.",
    failedArt: "Не вийшло: {list}. Спробуйте правкою словами нижче.",
    costArt: "Графіка: {note}. Кредити списуються за кожну готову картинку.",
    costFree: "Без графіки ШІ — лише тексти й блоки, безкоштовно.",
    editPlaceholder: "Що виправити? Наприклад: фон темніший, персонаж — дівчина, заголовок коротший",
    exStadium: "Стадіон уночі",
    exEmblems: "Інші емблеми",
    exHeadline: "Заголовок коротший",
    exDarker: "Фон темніший",
    exChar: "Інший персонаж",
    download: "Завантажити HTML",
  },
);

const scene = b(
{
    row: { scene: "Сцена", win: "Выигрыш", sectors: "Сектора", theme: "Тема графики", networks: "Площадки" },
    step: {
      fromHub: "Беру уже понятое ТЗ",
      planning: "Выбираю игру, пишу тексты, ставлю бренд и цвета",
      artLanding: "Рисую графику сцены и блоков под тему",
      art: "Рисую графику сцены под тему",
    },
    placeholder:
      "Напишите задачу своими словами или вставьте ТЗ целиком: оффер, гео, игра или механика, тексты, площадки, ссылка.\nМожно перетащить сюда файл ТЗ (.docx, .pdf), логотип и референсы.",
    optArtLanding: "Нарисовать графику сцены и блоков лендинга под тему (ИИ)",
    optArt: "Нарисовать графику сцены под тему (ИИ)",
    tz: "ТЗ",
    costLanding: "Графика сцены и картинки блоков лендинга; разбор ТЗ — бесплатно.",
    cost: "Вся графика сцены под тему; разбор ТЗ — бесплатно.",
    costFree: "Без графики ИИ — только тексты и цвета.",
    cancelArt: "Отменить оставшуюся графику",
    clickUrl: "Ссылка по кнопке",
    clickUrlPlaceholder: "https://… — оффер или трекинговая ссылка",
    doneLanding: "Готово — превью справа играется. Скачайте лендинг кнопкой под превью.",
    donePlayable: "Готово — превью справа играется. Скачайте файлы кнопкой под превью.",
    previewUpdating: "Превью справа обновляется по ходу работы.",
    editPlaceholder: "Что поправить? Например: фон темнее, заголовок короче, другая игра",
    exReward: "Ярче награда",
  },
  {
    row: { scene: "Scene", win: "Win", sectors: "Sectors", theme: "Graphics theme", networks: "Networks" },
    step: {
      fromHub: "Using the already parsed brief",
      planning: "Choosing the game, writing texts, setting brand and colours",
      artLanding: "Drawing scene and block graphics for the theme",
      art: "Drawing scene graphics for the theme",
    },
    placeholder:
      "Describe the task in your own words or paste the whole brief: offer, geo, game or mechanic, texts, networks, link.\nYou can drop a brief file (.docx, .pdf), logo and references here.",
    optArtLanding: "Draw scene and landing block graphics for the theme (AI)",
    optArt: "Draw scene graphics for the theme (AI)",
    tz: "Brief",
    costLanding: "Scene graphics and landing block images; brief analysis is free.",
    cost: "All scene graphics for the theme; brief analysis is free.",
    costFree: "No AI graphics — texts and colours only.",
    cancelArt: "Cancel remaining graphics",
    clickUrl: "Button link",
    clickUrlPlaceholder: "https://… — offer or tracking link",
    doneLanding: "Done — the preview on the right is playable. Download the landing with the button under the preview.",
    donePlayable: "Done — the preview on the right is playable. Download the files with the button under the preview.",
    previewUpdating: "The preview on the right updates as work progresses.",
    editPlaceholder: "What to fix? E.g.: darker background, shorter headline, a different game",
    exReward: "Brighter reward",
  },
  {
    row: { scene: "Сцена", win: "Виграш", sectors: "Сектори", theme: "Тема графіки", networks: "Майданчики" },
    step: {
      fromHub: "Беру вже зрозуміле ТЗ",
      planning: "Обираю гру, пишу тексти, ставлю бренд і кольори",
      artLanding: "Малюю графіку сцени й блоків під тему",
      art: "Малюю графіку сцени під тему",
    },
    placeholder:
      "Напишіть задачу своїми словами або вставте ТЗ повністю: офер, гео, гра чи механіка, тексти, майданчики, посилання.\nМожна перетягнути сюди файл ТЗ (.docx, .pdf), логотип і референси.",
    optArtLanding: "Намалювати графіку сцени й блоків лендингу під тему (ШІ)",
    optArt: "Намалювати графіку сцени під тему (ШІ)",
    tz: "ТЗ",
    costLanding: "Графіка сцени й картинки блоків лендингу; розбір ТЗ — безкоштовно.",
    cost: "Уся графіка сцени під тему; розбір ТЗ — безкоштовно.",
    costFree: "Без графіки ШІ — лише тексти й кольори.",
    cancelArt: "Скасувати решту графіки",
    clickUrl: "Посилання за кнопкою",
    clickUrlPlaceholder: "https://… — офер або трекінгове посилання",
    doneLanding: "Готово — превʼю праворуч грається. Завантажте лендинг кнопкою під превʼю.",
    donePlayable: "Готово — превʼю праворуч грається. Завантажте файли кнопкою під превʼю.",
    previewUpdating: "Превʼю праворуч оновлюється в процесі роботи.",
    editPlaceholder: "Що виправити? Наприклад: фон темніший, заголовок коротший, інша гра",
    exReward: "Яскравіша нагорода",
  },
);

const banner = b(
{
    optResizes: "Сразу сделать ресайзы под площадки из ТЗ",
    optAll: "Если в ТЗ несколько разных баннеров — сделать все",
    optTwo: "Два варианта на разных шаблонах — выберу лучший по ТЗ (×2 к цене баннера)",
    generatingN: "Генерирую баннер {i} из {n}",
    variant: "вариант {v}",
    letterA: "А",
    letterB: "Б",
    resizing: "Делаю ресайзы под площадки и сверяю их с ТЗ",
    resizes: "Ресайзы",
    editHint: "Поправить словами — перегенерирую и проверю по ТЗ",
    editCost: "≈ {n} кр. за правку",
    candidates: "Варианты на разных шаблонах",
    score: "по ТЗ: {ok}/{n}",
    noCheck: "без проверки",
    chosen: "выбран",
    creatives: "Креативы в ТЗ: {n}",
    make: "Сделать",
    resizeOk: "Ресайзы по ТЗ: {ok} из {n}",
    resizeChecking: "проверяю {n}…",
    resizeHint: "Переделать размер — «⋯ → Перегенерировать» у плитки; новый вариант проверю сам.",
  },
  {
    optResizes: "Make resizes for the brief's placements right away",
    optAll: "If the brief has several different banners — make them all",
    optTwo: "Two variants on different templates — I'll pick the best by the brief (×2 banner price)",
    generatingN: "Generating banner {i} of {n}",
    variant: "variant {v}",
    letterA: "A",
    letterB: "B",
    resizing: "Making resizes for placements and checking them against the brief",
    resizes: "Resizes",
    editHint: "Edit in words — I'll regenerate and check against the brief",
    editCost: "≈ {n} cr. per edit",
    candidates: "Variants on different templates",
    score: "brief: {ok}/{n}",
    noCheck: "not checked",
    chosen: "chosen",
    creatives: "Creatives in the brief: {n}",
    make: "Make",
    resizeOk: "Resizes matching the brief: {ok} of {n}",
    resizeChecking: "checking {n}…",
    resizeHint: "To redo a size — “⋯ → Regenerate” on the tile; I'll check the new variant myself.",
  },
  {
    optResizes: "Одразу зробити ресайзи під майданчики з ТЗ",
    optAll: "Якщо в ТЗ кілька різних банерів — зробити всі",
    optTwo: "Два варіанти на різних шаблонах — оберу кращий за ТЗ (×2 до ціни банера)",
    generatingN: "Генерую банер {i} з {n}",
    variant: "варіант {v}",
    letterA: "А",
    letterB: "Б",
    resizing: "Роблю ресайзи під майданчики й звіряю їх із ТЗ",
    resizes: "Ресайзи",
    editHint: "Виправити словами — перегенерую й перевірю за ТЗ",
    editCost: "≈ {n} кр. за правку",
    candidates: "Варіанти на різних шаблонах",
    score: "за ТЗ: {ok}/{n}",
    noCheck: "без перевірки",
    chosen: "обрано",
    creatives: "Креативи в ТЗ: {n}",
    make: "Зробити",
    resizeOk: "Ресайзи за ТЗ: {ok} з {n}",
    resizeChecking: "перевіряю {n}…",
    resizeHint: "Переробити розмір — «⋯ → Перегенерувати» у плитки; новий варіант перевірю сам.",
  },
);

const gif = b(
{
    motion: {
      auto: "по сети и формату",
      scene: "сцена — надписи влетают, оффер бьётся, кнопка выскакивает",
      light: "лёгкое — двигаются кнопка, блик и искры",
      slides: "по кадрам — заголовок, оффер, бренд по очереди",
      flat: "только блик и искры поверх баннера",
    },
    weight: {
      capped: "до {real} — {where} до {kb}, но {net} больше не принимает",
      upTo: "до {real} — {where}",
      fromField: "из поля",
      noLimit: "без лимита",
      netRule: "требование сети",
      netGuide: "ориентир сетей, в ТЗ не указан",
      sizeUpTo: "{size} до {real}",
      fromTzRest: "из ТЗ: {list}; остальные — {base}",
      fromTzList: "из ТЗ: {list}",
    },
    bannerAttached: "готовый из ТЗ — анимирую его, не перерисовывая",
    bannerNew: "новый",
    bannerNewTpl: "новый по шаблону «{tpl}»",
    row: { network: "Сеть", weight: "Вес", motion: "Движение", loops: "Повторы", result: "Итог" },
    notAccepted: "{net} не принимает",
    loopsN: "{n} раз",
    loopsMax: "(не дольше {s} с)",
    loopsFit: "сколько влезет в {s} с",
    loopsInfinite: "бесконечно",
    builtDone: "GIF готово {n}",
    builtOk: ", по требованиям сети проходят {n}",
    builtAllOk: ", все проходят требования сети",
    builtFailed: ", не собралось {n}",
    step: {
      attached: "Беру баннер из ТЗ и проверяю по требованиям",
      verdict: "Жду решения: баннер не во всём по ТЗ",
      gif: "Собираю слои и GIF под сеть",
    },
    placeholder:
      "Напишите задачу своими словами или вставьте ТЗ целиком: оффер, гео, тексты, сеть (Google Ads, ExoClick…), размеры GIF, ссылки.\nМожно приложить готовый баннер — анимируем его; нет баннера — сделаем новый. Файл ТЗ (.docx, .pdf) и картинки — перетащить сюда.",
    optAttached: "Если в ТЗ приложен готовый баннер — анимировать его",
    savedAttached: "Баннер из ТЗ — сохранён в Историю, слои GIF сохранятся в его карточку.",
    savedNew: "Новый баннер — уже в Истории, слои GIF сохранятся в его карточку.",
    retried: "Баннер перегенерирован один раз: первая версия не прошла проверку по ТЗ.",
    noRedraw: "Готовый баннер не перерисовываю — что не прошло проверку, отмечено ниже.",
    rebuildKb: "Пересобрать до {kb} — бесплатно",
    rebuildTz: "Пересобрать под вес из ТЗ — бесплатно",
    showAgain: "Показать GIF снова — слои уже в Истории",
    editBannerHint: "Поправить баннер словами — перегенерирую, проверю и соберу GIF заново",
    editGifHint: "Поправить GIF словами",
    editBannerPlaceholder: "Что поправить? Например: фон темнее, крупнее оффер, персонаж — мужчина",
    editGifPlaceholder: "Баннер клиента не перерисовываю — правьте анимацию, сеть и размеры: «по кадрам», «добавь 728×90», «под ExoClick»",
    ex1: "По кадрам",
    ex2: "Только блик",
    ex3: "Добавь 728×90",
  },
  {
    motion: {
      auto: "based on network and format",
      scene: "scene — texts fly in, the offer pulses, the button pops out",
      light: "light — the button, shine and sparks move",
      slides: "frame by frame — headline, offer, brand in turn",
      flat: "only shine and sparks over the banner",
    },
    weight: {
      capped: "up to {real} — {where} up to {kb}, but {net} doesn't accept more",
      upTo: "up to {real} — {where}",
      fromField: "from the field",
      noLimit: "no limit",
      netRule: "network requirement",
      netGuide: "typical network limit, not set in the brief",
      sizeUpTo: "{size} up to {real}",
      fromTzRest: "from the brief: {list}; others — {base}",
      fromTzList: "from the brief: {list}",
    },
    bannerAttached: "ready-made from the brief — animating it without redrawing",
    bannerNew: "new",
    bannerNewTpl: "new, on template “{tpl}”",
    row: { network: "Network", weight: "Weight", motion: "Motion", loops: "Loops", result: "Result" },
    notAccepted: "{net} doesn't accept",
    loopsN: "{n} times",
    loopsMax: "(no longer than {s} s)",
    loopsFit: "as many as fit in {s} s",
    loopsInfinite: "infinite",
    builtDone: "GIFs ready: {n}",
    builtOk: ", meeting network requirements: {n}",
    builtAllOk: ", all meet network requirements",
    builtFailed: ", failed to build: {n}",
    step: {
      attached: "Taking the banner from the brief and checking it against the requirements",
      verdict: "Waiting for a decision: the banner doesn't fully match the brief",
      gif: "Building layers and GIFs for the network",
    },
    placeholder:
      "Describe the task in your own words or paste the whole brief: offer, geo, texts, network (Google Ads, ExoClick…), GIF sizes, links.\nYou can attach a ready banner — we'll animate it; no banner — we'll make a new one. Drop a brief file (.docx, .pdf) and images here.",
    optAttached: "If the brief has a ready banner attached — animate it",
    savedAttached: "Banner from the brief — saved to History, GIF layers will be saved to its card.",
    savedNew: "New banner — already in History, GIF layers will be saved to its card.",
    retried: "The banner was regenerated once: the first version failed the brief check.",
    noRedraw: "I don't redraw a ready banner — what failed the check is marked below.",
    rebuildKb: "Rebuild to {kb} — free",
    rebuildTz: "Rebuild to the brief's weight — free",
    showAgain: "Show GIFs again — layers are already in History",
    editBannerHint: "Edit the banner in words — I'll regenerate, check and rebuild the GIFs",
    editGifHint: "Edit the GIF in words",
    editBannerPlaceholder: "What to fix? E.g.: darker background, bigger offer, male character",
    editGifPlaceholder: "I don't redraw the client's banner — edit the animation, network and sizes: “frame by frame”, “add 728×90”, “for ExoClick”",
    ex1: "Frame by frame",
    ex2: "Shine only",
    ex3: "Add 728×90",
  },
  {
    motion: {
      auto: "за мережею й форматом",
      scene: "сцена — написи влітають, офер пульсує, кнопка вискакує",
      light: "легке — рухаються кнопка, відблиск та іскри",
      slides: "по кадрах — заголовок, офер, бренд по черзі",
      flat: "лише відблиск та іскри поверх банера",
    },
    weight: {
      capped: "до {real} — {where} до {kb}, але {net} більше не приймає",
      upTo: "до {real} — {where}",
      fromField: "з поля",
      noLimit: "без ліміту",
      netRule: "вимога мережі",
      netGuide: "орієнтир мереж, у ТЗ не вказано",
      sizeUpTo: "{size} до {real}",
      fromTzRest: "з ТЗ: {list}; решта — {base}",
      fromTzList: "з ТЗ: {list}",
    },
    bannerAttached: "готовий із ТЗ — анімую його, не перемальовуючи",
    bannerNew: "новий",
    bannerNewTpl: "новий за шаблоном «{tpl}»",
    row: { network: "Мережа", weight: "Вага", motion: "Рух", loops: "Повтори", result: "Підсумок" },
    notAccepted: "{net} не приймає",
    loopsN: "{n} раз",
    loopsMax: "(не довше {s} с)",
    loopsFit: "скільки влізе в {s} с",
    loopsInfinite: "нескінченно",
    builtDone: "GIF готово {n}",
    builtOk: ", за вимогами мережі проходять {n}",
    builtAllOk: ", усі проходять вимоги мережі",
    builtFailed: ", не зібралося {n}",
    step: {
      attached: "Беру банер із ТЗ і перевіряю за вимогами",
      verdict: "Чекаю рішення: банер не в усьому за ТЗ",
      gif: "Збираю шари й GIF під мережу",
    },
    placeholder:
      "Напишіть задачу своїми словами або вставте ТЗ повністю: офер, гео, тексти, мережа (Google Ads, ExoClick…), розміри GIF, посилання.\nМожна прикласти готовий банер — анімуємо його; немає банера — зробимо новий. Файл ТЗ (.docx, .pdf) і картинки — перетягнути сюди.",
    optAttached: "Якщо в ТЗ прикладено готовий банер — анімувати його",
    savedAttached: "Банер із ТЗ — збережено в Історію, шари GIF збережуться в його картку.",
    savedNew: "Новий банер — уже в Історії, шари GIF збережуться в його картку.",
    retried: "Банер перегенеровано один раз: перша версія не пройшла перевірку за ТЗ.",
    noRedraw: "Готовий банер не перемальовую — що не пройшло перевірку, позначено нижче.",
    rebuildKb: "Перезібрати до {kb} — безкоштовно",
    rebuildTz: "Перезібрати під вагу з ТЗ — безкоштовно",
    showAgain: "Показати GIF знову — шари вже в Історії",
    editBannerHint: "Виправити банер словами — перегенерую, перевірю й зберу GIF заново",
    editGifHint: "Виправити GIF словами",
    editBannerPlaceholder: "Що виправити? Наприклад: фон темніший, більший офер, персонаж — чоловік",
    editGifPlaceholder: "Банер клієнта не перемальовую — правте анімацію, мережу й розміри: «по кадрах», «додай 728×90», «під ExoClick»",
    ex1: "По кадрах",
    ex2: "Лише відблиск",
    ex3: "Додай 728×90",
  },
);

const examples = b(
{
    default: {
      deposit: {
        label: "Бонус на депозит",
        text: "Акция для Узбекистана: 100% на первый депозит до 5 000 000 сум + 50 фриспинов. Тексты на узбекском, кнопка «O'ynash». Стиль — восточная сказка: ночь, золото, лампа джинна. 18+.",
      },
      ucl: {
        label: "Финал Лиги чемпионов",
        text: "Промо ставок на финал Лиги чемпионов, Реал — Боруссия, 1 июня. Фрибет 500 ₽ за первую ставку. Русский язык, динамичный стадион, вспышки, золото кубка. Кнопка «Сделать ставку». 18+.",
      },
      halloween: {
        label: "Хэллоуин в казино",
        text: "Хэллоуинский турнир в казино: призовой фонд €10 000 и 200 фриспинов на слот. Английский язык. Тыквы, туман, фиолетово-оранжевые неоновые огни, ведьма-маскот. Кнопка «Join now».",
      },
      slot: {
        label: "Новый слот",
        text: "Анонс нового слота «Sweet Bonanza Xmas»: 100 фриспинов новым игрокам. Новогодние сладости, снег, яркие конфеты. Русский и казахский рынок, тексты на русском. 18+.",
      },
    },
    landing: {
      wheel: {
        label: "Колесо фортуны",
        text: "Лендинг для казино: крути колесо — выиграй 150% на первый депозит + 100 фриспинов. Русский язык, неон и золото, ночной Лас-Вегас. Кнопка «Забрать бонус». 18+.",
      },
      match: {
        label: "Матч-прогноз",
        text: "Лендинг под матч Реал — Барселона, 26 октября: угадай исход, фрибет 1 000 ₽ за первую ставку. Русский язык, вечерний стадион, прожекторы. Кнопка «Сделать ставку». 18+.",
      },
      plinko: {
        label: "Плинко",
        text: "Промо-лендинг игры Plinko: брось шарик — до ×1000 и 50 фриспинов новым игрокам. Английский язык, неоновый розово-фиолетовый стиль. Кнопка «Play now». 18+.",
      },
      blocks: {
        label: "Страница бонуса без игры",
        text: "Простая страница без мини-игры: приветственный пакет 200% до 30 000 ₽ + 150 фриспинов, преимущества, шаги «регистрация → депозит → игра», отзывы. Русский язык, тёмный строгий стиль с золотом. 18+.",
      },
    },
    email: {
      welcome: {
        label: "Приветственное письмо",
        text: "Приветственное письмо новым игрокам казино StarSpin: бонус 100% до 50 000 ₽ + 100 фриспинов, вейджер x35, минимальный депозит 500 ₽. Русский язык, кнопка «Забрать бонус», ссылка https://starspin.example/welcome. Шаги активации. 18+, играйте ответственно.",
      },
      reactivation: {
        label: "Возвращение игрока",
        text: "Реактивация: игроки, которые не заходили 30 дней. 30 фриспинов в Book of Dead без депозита, действуют 3 дня. Английский язык, тёплый тон «We miss you». Египетская тема, золото и бирюза. 18+ Gamble responsibly.",
      },
      tournament: {
        label: "Турнир по слотам",
        text: "Анонс турнира в слотах Pragmatic Play: призовой фонд €20 000, 1–7 декабря, топ-100 игроков получают призы. Немецкий язык, шаги участия, кнопка «Jetzt teilnehmen». Новогодний стиль, снег и неон. 18+.",
      },
      match: {
        label: "Матч дня",
        text: "Беттинг-рассылка: матч дня Барселона — Реал, повышенный коэффициент 2.75 на победу Барселоны, ставка до €100. Испанский язык, кнопка «Apostar ahora». Ночной стадион, гранатово-синие цвета. 18+ Juega con responsabilidad.",
      },
    },
    banner: {
      deposit: {
        label: "Бонус на депозит",
        text: "Баннеры под акцию для Узбекистана: 100% на первый депозит до 5 000 000 сум + 50 фриспинов. Форматы 1080×1080, сторис 1080×1920 и 1200×628 для Facebook. Тексты на узбекском, кнопка «O'ynash». Восточная сказка: ночь, золото, лампа джинна. 18+.",
      },
      ucl: {
        label: "Финал Лиги чемпионов",
        text: "Баннер для ставок на финал Лиги чемпионов, Реал — Боруссия, 1 июня. Фрибет 500 ₽ за первую ставку. Русский язык, стадион, вспышки, кубок. Кнопка «Сделать ставку». Форматы: пост и сторис. 18+.",
      },
      halloween: {
        label: "Хэллоуин, 2 варианта",
        text: "Два варианта баннера для A/B: хэллоуинский турнир, призовой фонд €10 000 и 200 фриспинов. Вариант А — ведьма-маскот, вариант Б — тыквы и туман. Английский, кнопка «Join now», 16:9.",
      },
      slot: {
        label: "Новый слот",
        text: "Анонс нового слота: новогодние сладости, снег, яркие конфеты. 100 фриспинов новым игрокам. Тексты на русском, кнопка «Играть». Квадрат для соцсетей.",
      },
    },
    gif: {
      google: {
        label: "GIF для Google Ads",
        text: "Анимированные GIF для КМС Google Ads: онлайн-казино, 150% на первый депозит + 100 фриспинов. Размеры 300×250, 728×90, 160×600, 320×50. Тексты на русском, кнопка «Играть», 18+. Стиль — ночной неон и золото.",
      },
      animate: {
        label: "Оживить готовый баннер",
        text: "Прикладываю готовый баннер — сделайте из него GIF под ExoClick, 300×250 и 300×100, до 150 КБ. В самом баннере ничего не менять: только лёгкая анимация — блик и пульсирующая кнопка.",
      },
      frames: {
        label: "Беттинг по кадрам",
        text: "GIF для TrafficStars: фрибет 1000 ₽ на матч «Спартак» — «Зенит», 12 мая. Кадры по очереди: матч → фрибет → кнопка «Сделать ставку». Размеры 300×250 и 320×50. Русский язык, 18+.",
      },
      slot: {
        label: "Слот, без лимита веса",
        text: "GIF для сайта партнёра, вес не ограничен: новый слот с драконами и золотом, 200 фриспинов без депозита. Английский язык, кнопка «Play now». Максимум движения. Размеры 1080×1080 и 1200×628.",
      },
    },
    wheel: {
      deposit: {
        label: "Колесо: бонус на депозит",
        text: "Колесо фортуны для казино, Казахстан. Главный приз: 150% на первый депозит + 100 фриспинов. Русский язык, кнопка «Крутить». Стиль — степь на закате, золото и бирюза, весёлый маскот-барс. 18+.",
      },
      halloween: {
        label: "Колесо на Хэллоуин",
        text: "Halloween wheel for an online casino, English. Prize: 200 free spins on «Book of Dead». Pumpkins, fog, purple and orange neon, a friendly witch mascot. Button «Spin now». 18+, T&C apply.",
      },
      march8: {
        label: "Колесо к 8 Марта",
        text: "Колесо фортуны к 8 Марта для казино. Оффер: 100% до 50 000 ₽ + 50 FS. Премиальный стиль: чёрный и золото, тюльпаны, мягкий свет, две девушки-маскота по бокам колеса. Русский язык. 18+.",
      },
    },
    slot: {
      freespins: {
        label: "Слот: фриспины новичкам",
        text: "Лендинг-слот для новых игроков: 100 фриспинов + 100% на первый депозит до 30 000 ₽. Русский язык. Египет: пирамиды, скарабеи, золото, Клеопатра-маскот. Кнопка «Крутить». 18+.",
      },
      xmas: {
        label: "Новогодний слот",
        text: "Новогодний слот-лендинг: 50 фриспинов в «Sweet Bonanza Xmas». Снег, конфеты, гирлянды, Дед Мороз. Украинский язык, кнопка «Грати». 18+.",
      },
      brazil: {
        label: "Slot for Brazil",
        text: "Slot landing for Brazil, Portuguese. 200% bônus até R$ 1.000 + 50 rodadas grátis. Carnival theme: feathers, samba, bright green and yellow. Button «Jogar agora». 18+.",
      },
    },
    crash: {
      rocket: {
        label: "Crash: ракета и кэшаут",
        text: "Crash-лендинг: ракета взлетает, множитель растёт — успей забрать. Бонус 100% на первый депозит до 20 000 ₽. Космос, неон, фиолетово-голубая гамма, пилот-маскот. Русский. 18+.",
      },
      plane: {
        label: "Crash в стиле самолёта",
        text: "Crash game landing in Spanish for Mexico: a red jet plane flies, multiplier grows. Bono 150% hasta $5,000 MXN. Sunset sky, clouds, gold coins. Button «Jugar». 18+.",
      },
      uzbekistan: {
        label: "Crash для Узбекистана",
        text: "Crash-лендинг для Узбекистана, тексты на узбекском. Оффер: 100% birinchi depozitga 5 000 000 so'm gacha. Ночь, Самарканд, золото. Кнопка «O'ynash».",
      },
    },
    match: {
      ucl: {
        label: "Финал Лиги чемпионов",
        text: "Матч-прогноз на финал Лиги чемпионов: Реал — Боруссия, 1 июня, 22:00. Фрибет 500 ₽ за первую ставку на матч. Русский язык, ночной стадион, золото кубка. 18+.",
      },
      hockey: {
        label: "Дерби в хоккее",
        text: "Лендинг на хоккейное дерби СКА — ЦСКА, суббота 19:30. Кэшбек 10% на ставки на матч. Лёд, прожекторы, сине-красные цвета. Кнопка «Сделать ставку».",
      },
      ufc: {
        label: "UFC fight night",
        text: "Match prediction landing for a UFC main event in English: two fighters, Saturday 03:00. Free bet $20 on your first bet. Octagon, dramatic lights, red and gold. Button «Bet now». 18+.",
      },
    },
    playable: {
      aviator: {
        label: "Aviator, Бразилия",
        text: "Плейбл для Бразилии под AppLovin и Unity: игра как Aviator — самолёт взлетает, множитель растёт. Оффер: 200 rodadas grátis no primeiro depósito. Тексты на португальском, кнопка «Jogar agora». Яркий закат, неон. 18+.",
      },
      wheel: {
        label: "Колесо, Узбекистан",
        text: "Плейбл-колесо фортуны для Узбекистана: 100% на первый депозит до 5 000 000 сум + 50 фриспинов. Тексты на узбекском, кнопка «O'ynash». Восточная сказка: ночь, золото, лампа джинна. Размещение — Meta и Google Ads.",
      },
      penalty: {
        label: "Пенальти, фрибет",
        text: "Плейбл для беттинга: игрок бьёт пенальти и забирает фрибет 1000 ₽ за первую ставку. Русский язык, вечерний стадион, прожекторы. Кнопка «Забрать фрибет». MRAID-сети. 18+.",
      },
      safe: {
        label: "Сейф, Хэллоуин",
        text: "Хэллоуинский плейбл: вскрыть сейф ведьмы и забрать 150 free spins. Английский язык, тыквы, туман, фиолетово-оранжевый неон. Кнопка «Claim now».",
      },
    },
    scene: {
      wheel: {
        label: "Колесо, Казахстан",
        text: "Лендинг с колесом фортуны для Казахстана: 150% на первый депозит + 100 фриспинов. Тексты на русском, кнопка «Крутить колесо». Тёплое золото, вечерний казино-зал. Ссылка: https://example.com/promo. 18+.",
      },
      penalty: {
        label: "Пенальти, финал",
        text: "Лендинг к финалу Лиги чемпионов: игрок бьёт пенальти и получает фрибет 500 ₽ за первую ставку. Русский язык, ночной стадион, вспышки, золото кубка. Кнопка «Сделать ставку». 18+.",
      },
      scratch: {
        label: "Скретч-карта, Мексика",
        text: "Лендинг для Мексики: стираешь скретч-карту — под ней 200 giros gratis. Испанский язык, яркая фиеста, папель пикадо, золотые монеты. Кнопка «Reclamar».",
      },
      plinko: {
        label: "Plinko, Европа",
        text: "Лендинг под Plinko для Европы: шарик падает на множители, бонус €500 + 100 FS. Английский язык, неоновая аркада. Кнопка «Play Plinko». 18+, T&Cs apply.",
      },
    },
  },
  {
    default: {
      deposit: {
        label: "Deposit bonus",
        text: "Promo for Uzbekistan: 100% on the first deposit up to 5,000,000 UZS + 50 free spins. Texts in Uzbek, button “O'ynash”. Style — oriental fairy tale: night, gold, genie lamp. 18+.",
      },
      ucl: {
        label: "Champions League final",
        text: "Betting promo for the Champions League final, Real — Borussia, June 1. 500 ₽ free bet for the first bet. Russian language, dynamic stadium, flashes, gold of the cup. Button “Сделать ставку”. 18+.",
      },
      halloween: {
        label: "Casino Halloween",
        text: "Halloween casino tournament: €10,000 prize pool and 200 free spins on a slot. English language. Pumpkins, fog, purple-orange neon lights, a witch mascot. Button “Join now”.",
      },
      slot: {
        label: "New slot",
        text: "Announcement of the new slot “Sweet Bonanza Xmas”: 100 free spins for new players. New Year sweets, snow, bright candies. Russian and Kazakh market, texts in Russian. 18+.",
      },
    },
    landing: {
      wheel: {
        label: "Wheel of fortune",
        text: "Casino landing: spin the wheel — win 150% on the first deposit + 100 free spins. Russian language, neon and gold, Las Vegas at night. Button “Забрать бонус”. 18+.",
      },
      match: {
        label: "Match prediction",
        text: "Landing for the Real — Barcelona match, October 26: guess the outcome, 1,000 ₽ free bet for the first bet. Russian language, evening stadium, floodlights. Button “Сделать ставку”. 18+.",
      },
      plinko: {
        label: "Plinko",
        text: "Promo landing for the Plinko game: drop the ball — up to ×1000 and 50 free spins for new players. English language, neon pink-purple style. Button “Play now”. 18+.",
      },
      blocks: {
        label: "Bonus page without a game",
        text: "A simple page without a mini-game: welcome package 200% up to 30,000 ₽ + 150 free spins, benefits, steps “sign up → deposit → play”, reviews. Russian language, dark strict style with gold. 18+.",
      },
    },
    email: {
      welcome: {
        label: "Welcome email",
        text: "Welcome email for new StarSpin casino players: 100% bonus up to 50,000 ₽ + 100 free spins, wager x35, minimum deposit 500 ₽. Russian language, button “Забрать бонус”, link https://starspin.example/welcome. Activation steps. 18+, play responsibly.",
      },
      reactivation: {
        label: "Player win-back",
        text: "Reactivation: players who haven't logged in for 30 days. 30 no-deposit free spins in Book of Dead, valid for 3 days. English language, warm “We miss you” tone. Egyptian theme, gold and turquoise. 18+ Gamble responsibly.",
      },
      tournament: {
        label: "Slot tournament",
        text: "Announcement of a Pragmatic Play slot tournament: €20,000 prize pool, December 1–7, top 100 players get prizes. German language, steps to join, button “Jetzt teilnehmen”. New Year style, snow and neon. 18+.",
      },
      match: {
        label: "Match of the day",
        text: "Betting newsletter: match of the day Barcelona — Real, boosted odds 2.75 on a Barcelona win, stake up to €100. Spanish language, button “Apostar ahora”. Night stadium, garnet and blue colours. 18+ Juega con responsabilidad.",
      },
    },
    banner: {
      deposit: {
        label: "Deposit bonus",
        text: "Banners for a promo in Uzbekistan: 100% on the first deposit up to 5,000,000 UZS + 50 free spins. Formats 1080×1080, story 1080×1920 and 1200×628 for Facebook. Texts in Uzbek, button “O'ynash”. Oriental fairy tale: night, gold, genie lamp. 18+.",
      },
      ucl: {
        label: "Champions League final",
        text: "Betting banner for the Champions League final, Real — Borussia, June 1. 500 ₽ free bet for the first bet. Russian language, stadium, flashes, cup. Button “Сделать ставку”. Formats: post and story. 18+.",
      },
      halloween: {
        label: "Halloween, 2 variants",
        text: "Two banner variants for A/B: Halloween tournament, €10,000 prize pool and 200 free spins. Variant A — witch mascot, variant B — pumpkins and fog. English, button “Join now”, 16:9.",
      },
      slot: {
        label: "New slot",
        text: "Announcement of a new slot: New Year sweets, snow, bright candies. 100 free spins for new players. Texts in Russian, button “Играть”. Square for social media.",
      },
    },
    gif: {
      google: {
        label: "GIF for Google Ads",
        text: "Animated GIFs for the Google Ads Display Network: online casino, 150% on the first deposit + 100 free spins. Sizes 300×250, 728×90, 160×600, 320×50. Texts in Russian, button “Играть”, 18+. Style — night neon and gold.",
      },
      animate: {
        label: "Animate a ready banner",
        text: "I'm attaching a ready banner — make a GIF from it for ExoClick, 300×250 and 300×100, up to 150 KB. Don't change anything in the banner itself: only light animation — shine and a pulsing button.",
      },
      frames: {
        label: "Betting frame by frame",
        text: "GIF for TrafficStars: 1000 ₽ free bet on the Spartak — Zenit match, May 12. Frames in turn: match → free bet → button “Сделать ставку”. Sizes 300×250 and 320×50. Russian language, 18+.",
      },
      slot: {
        label: "Slot, no weight limit",
        text: "GIF for a partner website, weight not limited: a new slot with dragons and gold, 200 no-deposit free spins. English language, button “Play now”. Maximum motion. Sizes 1080×1080 and 1200×628.",
      },
    },
    wheel: {
      deposit: {
        label: "Wheel: deposit bonus",
        text: "Wheel of fortune for a casino, Kazakhstan. Main prize: 150% on the first deposit + 100 free spins. Russian language, button “Крутить”. Style — steppe at sunset, gold and turquoise, a cheerful snow leopard mascot. 18+.",
      },
      halloween: {
        label: "Halloween wheel",
        text: "Halloween wheel for an online casino, English. Prize: 200 free spins on «Book of Dead». Pumpkins, fog, purple and orange neon, a friendly witch mascot. Button «Spin now». 18+, T&C apply.",
      },
      march8: {
        label: "Wheel for March 8",
        text: "Wheel of fortune for March 8 for a casino. Offer: 100% up to 50,000 ₽ + 50 FS. Premium style: black and gold, tulips, soft light, two girl mascots on both sides of the wheel. Russian language. 18+.",
      },
    },
    slot: {
      freespins: {
        label: "Slot: free spins for newcomers",
        text: "Slot landing for new players: 100 free spins + 100% on the first deposit up to 30,000 ₽. Russian language. Egypt: pyramids, scarabs, gold, Cleopatra mascot. Button “Крутить”. 18+.",
      },
      xmas: {
        label: "New Year slot",
        text: "New Year slot landing: 50 free spins in “Sweet Bonanza Xmas”. Snow, candies, garlands, Father Frost. Ukrainian language, button “Грати”. 18+.",
      },
      brazil: {
        label: "Slot for Brazil",
        text: "Slot landing for Brazil, Portuguese. 200% bônus até R$ 1.000 + 50 rodadas grátis. Carnival theme: feathers, samba, bright green and yellow. Button «Jogar agora». 18+.",
      },
    },
    crash: {
      rocket: {
        label: "Crash: rocket and cash-out",
        text: "Crash landing: the rocket takes off, the multiplier grows — cash out in time. 100% bonus on the first deposit up to 20,000 ₽. Space, neon, purple-blue palette, pilot mascot. Russian. 18+.",
      },
      plane: {
        label: "Plane-style crash",
        text: "Crash game landing in Spanish for Mexico: a red jet plane flies, multiplier grows. Bono 150% hasta $5,000 MXN. Sunset sky, clouds, gold coins. Button «Jugar». 18+.",
      },
      uzbekistan: {
        label: "Crash for Uzbekistan",
        text: "Crash landing for Uzbekistan, texts in Uzbek. Offer: 100% birinchi depozitga 5 000 000 so'm gacha. Night, Samarkand, gold. Button “O'ynash”.",
      },
    },
    match: {
      ucl: {
        label: "Champions League final",
        text: "Match prediction for the Champions League final: Real — Borussia, June 1, 22:00. 500 ₽ free bet for the first bet on the match. Russian language, night stadium, gold of the cup. 18+.",
      },
      hockey: {
        label: "Hockey derby",
        text: "Landing for the hockey derby SKA — CSKA, Saturday 19:30. 10% cashback on bets on the match. Ice, floodlights, blue and red colours. Button “Сделать ставку”.",
      },
      ufc: {
        label: "UFC fight night",
        text: "Match prediction landing for a UFC main event in English: two fighters, Saturday 03:00. Free bet $20 on your first bet. Octagon, dramatic lights, red and gold. Button «Bet now». 18+.",
      },
    },
    playable: {
      aviator: {
        label: "Aviator, Brazil",
        text: "Playable for Brazil for AppLovin and Unity: an Aviator-like game — the plane takes off, the multiplier grows. Offer: 200 rodadas grátis no primeiro depósito. Texts in Portuguese, button “Jogar agora”. Bright sunset, neon. 18+.",
      },
      wheel: {
        label: "Wheel, Uzbekistan",
        text: "Wheel of fortune playable for Uzbekistan: 100% on the first deposit up to 5,000,000 UZS + 50 free spins. Texts in Uzbek, button “O'ynash”. Oriental fairy tale: night, gold, genie lamp. Placement — Meta and Google Ads.",
      },
      penalty: {
        label: "Penalty, free bet",
        text: "Betting playable: the player takes a penalty and claims a 1000 ₽ free bet for the first bet. Russian language, evening stadium, floodlights. Button “Забрать фрибет”. MRAID networks. 18+.",
      },
      safe: {
        label: "Safe, Halloween",
        text: "Halloween playable: crack the witch's safe and claim 150 free spins. English language, pumpkins, fog, purple-orange neon. Button “Claim now”.",
      },
    },
    scene: {
      wheel: {
        label: "Wheel, Kazakhstan",
        text: "Wheel of fortune landing for Kazakhstan: 150% on the first deposit + 100 free spins. Texts in Russian, button “Крутить колесо”. Warm gold, evening casino hall. Link: https://example.com/promo. 18+.",
      },
      penalty: {
        label: "Penalty, final",
        text: "Landing for the Champions League final: the player takes a penalty and gets a 500 ₽ free bet for the first bet. Russian language, night stadium, flashes, gold of the cup. Button “Сделать ставку”. 18+.",
      },
      scratch: {
        label: "Scratch card, Mexico",
        text: "Landing for Mexico: scratch the card — 200 giros gratis underneath. Spanish language, bright fiesta, papel picado, gold coins. Button “Reclamar”.",
      },
      plinko: {
        label: "Plinko, Europe",
        text: "Plinko landing for Europe: the ball drops onto multipliers, bonus €500 + 100 FS. English language, neon arcade. Button “Play Plinko”. 18+, T&Cs apply.",
      },
    },
  },
  {
    default: {
      deposit: {
        label: "Бонус на депозит",
        text: "Акція для Узбекистану: 100% на перший депозит до 5 000 000 сумів + 50 фриспінів. Тексти узбецькою, кнопка «O'ynash». Стиль — східна казка: ніч, золото, лампа джина. 18+.",
      },
      ucl: {
        label: "Фінал Ліги чемпіонів",
        text: "Промо ставок на фінал Ліги чемпіонів, Реал — Боруссія, 1 червня. Фрібет 500 ₽ за першу ставку. Російська мова, динамічний стадіон, спалахи, золото кубка. Кнопка «Сделать ставку». 18+.",
      },
      halloween: {
        label: "Гелловін у казино",
        text: "Гелловінський турнір у казино: призовий фонд €10 000 і 200 фриспінів на слот. Англійська мова. Гарбузи, туман, фіолетово-помаранчеві неонові вогні, відьма-маскот. Кнопка «Join now».",
      },
      slot: {
        label: "Новий слот",
        text: "Анонс нового слота «Sweet Bonanza Xmas»: 100 фриспінів новим гравцям. Новорічні солодощі, сніг, яскраві цукерки. Російський і казахський ринок, тексти російською. 18+.",
      },
    },
    landing: {
      wheel: {
        label: "Колесо фортуни",
        text: "Лендинг для казино: крути колесо — вигравай 150% на перший депозит + 100 фриспінів. Російська мова, неон і золото, нічний Лас-Вегас. Кнопка «Забрать бонус». 18+.",
      },
      match: {
        label: "Матч-прогноз",
        text: "Лендинг під матч Реал — Барселона, 26 жовтня: вгадай результат, фрібет 1 000 ₽ за першу ставку. Російська мова, вечірній стадіон, прожектори. Кнопка «Сделать ставку». 18+.",
      },
      plinko: {
        label: "Плінко",
        text: "Промо-лендинг гри Plinko: кинь кульку — до ×1000 і 50 фриспінів новим гравцям. Англійська мова, неоновий рожево-фіолетовий стиль. Кнопка «Play now». 18+.",
      },
      blocks: {
        label: "Сторінка бонусу без гри",
        text: "Проста сторінка без міні-гри: вітальний пакет 200% до 30 000 ₽ + 150 фриспінів, переваги, кроки «реєстрація → депозит → гра», відгуки. Російська мова, темний строгий стиль із золотом. 18+.",
      },
    },
    email: {
      welcome: {
        label: "Вітальний лист",
        text: "Вітальний лист новим гравцям казино StarSpin: бонус 100% до 50 000 ₽ + 100 фриспінів, вейджер x35, мінімальний депозит 500 ₽. Російська мова, кнопка «Забрать бонус», посилання https://starspin.example/welcome. Кроки активації. 18+, грайте відповідально.",
      },
      reactivation: {
        label: "Повернення гравця",
        text: "Реактивація: гравці, які не заходили 30 днів. 30 фриспінів у Book of Dead без депозиту, діють 3 дні. Англійська мова, теплий тон «We miss you». Єгипетська тема, золото й бірюза. 18+ Gamble responsibly.",
      },
      tournament: {
        label: "Турнір зі слотів",
        text: "Анонс турніру в слотах Pragmatic Play: призовий фонд €20 000, 1–7 грудня, топ-100 гравців отримують призи. Німецька мова, кроки участі, кнопка «Jetzt teilnehmen». Новорічний стиль, сніг і неон. 18+.",
      },
      match: {
        label: "Матч дня",
        text: "Бетинг-розсилка: матч дня Барселона — Реал, підвищений коефіцієнт 2.75 на перемогу Барселони, ставка до €100. Іспанська мова, кнопка «Apostar ahora». Нічний стадіон, гранатово-сині кольори. 18+ Juega con responsabilidad.",
      },
    },
    banner: {
      deposit: {
        label: "Бонус на депозит",
        text: "Банери під акцію для Узбекистану: 100% на перший депозит до 5 000 000 сумів + 50 фриспінів. Формати 1080×1080, сторіс 1080×1920 і 1200×628 для Facebook. Тексти узбецькою, кнопка «O'ynash». Східна казка: ніч, золото, лампа джина. 18+.",
      },
      ucl: {
        label: "Фінал Ліги чемпіонів",
        text: "Банер для ставок на фінал Ліги чемпіонів, Реал — Боруссія, 1 червня. Фрібет 500 ₽ за першу ставку. Російська мова, стадіон, спалахи, кубок. Кнопка «Сделать ставку». Формати: пост і сторіс. 18+.",
      },
      halloween: {
        label: "Гелловін, 2 варіанти",
        text: "Два варіанти банера для A/B: гелловінський турнір, призовий фонд €10 000 і 200 фриспінів. Варіант А — відьма-маскот, варіант Б — гарбузи й туман. Англійська, кнопка «Join now», 16:9.",
      },
      slot: {
        label: "Новий слот",
        text: "Анонс нового слота: новорічні солодощі, сніг, яскраві цукерки. 100 фриспінів новим гравцям. Тексти російською, кнопка «Играть». Квадрат для соцмереж.",
      },
    },
    gif: {
      google: {
        label: "GIF для Google Ads",
        text: "Анімовані GIF для КМС Google Ads: онлайн-казино, 150% на перший депозит + 100 фриспінів. Розміри 300×250, 728×90, 160×600, 320×50. Тексти російською, кнопка «Играть», 18+. Стиль — нічний неон і золото.",
      },
      animate: {
        label: "Оживити готовий банер",
        text: "Прикладаю готовий банер — зробіть із нього GIF під ExoClick, 300×250 і 300×100, до 150 КБ. У самому банері нічого не змінювати: лише легка анімація — відблиск і пульсуюча кнопка.",
      },
      frames: {
        label: "Бетинг по кадрах",
        text: "GIF для TrafficStars: фрібет 1000 ₽ на матч «Спартак» — «Зеніт», 12 травня. Кадри по черзі: матч → фрібет → кнопка «Сделать ставку». Розміри 300×250 і 320×50. Російська мова, 18+.",
      },
      slot: {
        label: "Слот, без ліміту ваги",
        text: "GIF для сайту партнера, вага не обмежена: новий слот із драконами й золотом, 200 фриспінів без депозиту. Англійська мова, кнопка «Play now». Максимум руху. Розміри 1080×1080 і 1200×628.",
      },
    },
    wheel: {
      deposit: {
        label: "Колесо: бонус на депозит",
        text: "Колесо фортуни для казино, Казахстан. Головний приз: 150% на перший депозит + 100 фриспінів. Російська мова, кнопка «Крутить». Стиль — степ на заході сонця, золото й бірюза, веселий маскот-барс. 18+.",
      },
      halloween: {
        label: "Колесо на Гелловін",
        text: "Halloween wheel for an online casino, English. Prize: 200 free spins on «Book of Dead». Pumpkins, fog, purple and orange neon, a friendly witch mascot. Button «Spin now». 18+, T&C apply.",
      },
      march8: {
        label: "Колесо до 8 Березня",
        text: "Колесо фортуни до 8 Березня для казино. Офер: 100% до 50 000 ₽ + 50 FS. Преміальний стиль: чорний і золото, тюльпани, м'яке світло, дві дівчини-маскоти з боків колеса. Російська мова. 18+.",
      },
    },
    slot: {
      freespins: {
        label: "Слот: фриспіни новачкам",
        text: "Лендинг-слот для нових гравців: 100 фриспінів + 100% на перший депозит до 30 000 ₽. Російська мова. Єгипет: піраміди, скарабеї, золото, Клеопатра-маскот. Кнопка «Крутить». 18+.",
      },
      xmas: {
        label: "Новорічний слот",
        text: "Новорічний слот-лендинг: 50 фриспінів у «Sweet Bonanza Xmas». Сніг, цукерки, гірлянди, Дід Мороз. Українська мова, кнопка «Грати». 18+.",
      },
      brazil: {
        label: "Slot for Brazil",
        text: "Slot landing for Brazil, Portuguese. 200% bônus até R$ 1.000 + 50 rodadas grátis. Carnival theme: feathers, samba, bright green and yellow. Button «Jogar agora». 18+.",
      },
    },
    crash: {
      rocket: {
        label: "Crash: ракета й кешаут",
        text: "Crash-лендинг: ракета злітає, множник росте — встигни забрати. Бонус 100% на перший депозит до 20 000 ₽. Космос, неон, фіолетово-блакитна гама, пілот-маскот. Російська. 18+.",
      },
      plane: {
        label: "Crash у стилі літака",
        text: "Crash game landing in Spanish for Mexico: a red jet plane flies, multiplier grows. Bono 150% hasta $5,000 MXN. Sunset sky, clouds, gold coins. Button «Jugar». 18+.",
      },
      uzbekistan: {
        label: "Crash для Узбекистану",
        text: "Crash-лендинг для Узбекистану, тексти узбецькою. Офер: 100% birinchi depozitga 5 000 000 so'm gacha. Ніч, Самарканд, золото. Кнопка «O'ynash».",
      },
    },
    match: {
      ucl: {
        label: "Фінал Ліги чемпіонів",
        text: "Матч-прогноз на фінал Ліги чемпіонів: Реал — Боруссія, 1 червня, 22:00. Фрібет 500 ₽ за першу ставку на матч. Російська мова, нічний стадіон, золото кубка. 18+.",
      },
      hockey: {
        label: "Хокейне дербі",
        text: "Лендинг на хокейне дербі СКА — ЦСКА, субота 19:30. Кешбек 10% на ставки на матч. Лід, прожектори, синьо-червоні кольори. Кнопка «Сделать ставку».",
      },
      ufc: {
        label: "UFC fight night",
        text: "Match prediction landing for a UFC main event in English: two fighters, Saturday 03:00. Free bet $20 on your first bet. Octagon, dramatic lights, red and gold. Button «Bet now». 18+.",
      },
    },
    playable: {
      aviator: {
        label: "Aviator, Бразилія",
        text: "Плейбл для Бразилії під AppLovin і Unity: гра як Aviator — літак злітає, множник росте. Офер: 200 rodadas grátis no primeiro depósito. Тексти португальською, кнопка «Jogar agora». Яскравий захід сонця, неон. 18+.",
      },
      wheel: {
        label: "Колесо, Узбекистан",
        text: "Плейбл-колесо фортуни для Узбекистану: 100% на перший депозит до 5 000 000 сумів + 50 фриспінів. Тексти узбецькою, кнопка «O'ynash». Східна казка: ніч, золото, лампа джина. Розміщення — Meta і Google Ads.",
      },
      penalty: {
        label: "Пенальті, фрібет",
        text: "Плейбл для бетингу: гравець б'є пенальті й забирає фрібет 1000 ₽ за першу ставку. Російська мова, вечірній стадіон, прожектори. Кнопка «Забрать фрибет». MRAID-мережі. 18+.",
      },
      safe: {
        label: "Сейф, Гелловін",
        text: "Гелловінський плейбл: зламати сейф відьми й забрати 150 free spins. Англійська мова, гарбузи, туман, фіолетово-помаранчевий неон. Кнопка «Claim now».",
      },
    },
    scene: {
      wheel: {
        label: "Колесо, Казахстан",
        text: "Лендинг із колесом фортуни для Казахстану: 150% на перший депозит + 100 фриспінів. Тексти російською, кнопка «Крутить колесо». Тепле золото, вечірня казино-зала. Посилання: https://example.com/promo. 18+.",
      },
      penalty: {
        label: "Пенальті, фінал",
        text: "Лендинг до фіналу Ліги чемпіонів: гравець б'є пенальті й отримує фрібет 500 ₽ за першу ставку. Російська мова, нічний стадіон, спалахи, золото кубка. Кнопка «Сделать ставку». 18+.",
      },
      scratch: {
        label: "Скретч-картка, Мексика",
        text: "Лендинг для Мексики: стираєш скретч-картку — під нею 200 giros gratis. Іспанська мова, яскрава фієста, папель пікадо, золоті монети. Кнопка «Reclamar».",
      },
      plinko: {
        label: "Plinko, Європа",
        text: "Лендинг під Plinko для Європи: кулька падає на множники, бонус €500 + 100 FS. Англійська мова, неонова аркада. Кнопка «Play Plinko». 18+, T&Cs apply.",
      },
    },
  },
);

// @@BLOCKS@@

const parts = {
  autoSteps,
  check,
  mode,
  next,
  tzEdit,
  tzInput,
  tzJob,
  plan,
  cr,
  landing,
  common,
  email,
  mechanic,
  scene,
  banner,
  gif,
  examples,
  // @@REGISTRY@@
};

type Parts = typeof parts;
type Lang = "ru" | "en" | "uk";
function pick<L extends Lang>(l: L): { [K in keyof Parts]: Parts[K]["ru"] } {
  return Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v[l]])) as { [K in keyof Parts]: Parts[K]["ru"] };
}

const ru = pick("ru");

const en: DeepPartial<typeof ru> = pick("en");

const uk: DeepPartial<typeof ru> = pick("uk");

export const simple = { ru, en, uk };
