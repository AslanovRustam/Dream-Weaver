import type { DeepPartial } from "../ru.types";

// Labels shared by several tools: scene (mini-game) names, email template
// names, campaign parts, landing mechanics. Read through src/lib/i18n/labels.ts.
const ru = {
  scene: {
    safe: "Сейф", wheel: "Колесо", scratch: "Скретч-карта", slot: "Слот", chests: "Сундуки",
    aviator: "Авиатор", plinko: "Плинко", memory: "Мемори", catcher: "Ловец", basket: "Баскетбол",
    penalty: "Пенальти", roulette: "Рулетка", mines: "Мины", cases: "Кейс", claw: "Кран-машина",
    darts: "Дартс", dice: "Кости", cut: "Разрез", blast: "Бласт", match3: "Три в ряд",
    quiz: "Викторина", ruby: "Золото и рубин", neon: "Неон", emerald: "Изумруд",
    ice: "Серебро и лёд", royal: "Королевский пурпур", fire: "Огонь",
  },
  emailTemplate: {
    welcome: "Приветственный бонус", freespins: "Фриспины в слоте", reactivation: "Мы скучали",
    tournament: "Турнир", cashback: "Кэшбэк недели", match: "Ставка на матч", reload: "Бонус на депозит",
    birthday: "День рождения", vip: "VIP-приглашение", "deposit-reminder": "Незавершённый депозит",
    express: "Экспресс-бустер", "level-up": "Новый уровень", jackpot: "Джекпот-дроп", minimal: "Минимал",
  },
  part: { landing: "Лендинг", playable: "Плейбл", email: "Письмо", banner: "Баннер" },
  mechanic: { wheel: "Колесо", slot: "Слот", crash: "Crash", match: "Матч", scene: "Сцена плейбла" },
    scenePart: {
    bg: "Фон", reward: "Награда в попапе", bomb: "Бомба", door: "Хранилище", dial: "Кодовый диск", inside: "Содержимое",
    token: "Жетон", chest: "Сундук", chestOpen: "Сундук с золотом", chestEmpty: "Пустой сундук", plane: "Самолёт",
    ball: "Мяч", cardBack: "Рубашка карты", coin: "Что ловим", pot: "Котёл", board: "Щит", cone: "Центр колеса",
    dart: "Дротик", cup: "Стакан", gem: "Алмаз", tile: "Закрытая клетка", case: "Кейс", keeper: "Вратарь", mascot: "Ведущий",
    symbols: "Символы",
    plinko_ball: "Шарик", scratch_symbols: "Символы под фольгой", slot_symbols: "Символы барабанов", memory_symbols: "Лица карт",
    claw_symbols: "Призы в автомате", cases_symbols: "Предметы ленты", cut_symbols: "Что режем",
    blast_symbols: "Самоцветы", match3_symbols: "Самоцветы",
  },
  ui: { cancel: "Отмена", continue: "Продолжить", close: "Закрыть", all: "Все", loading: "Загрузка…", adsTitle: "Рекламные кабинеты — GenGO", createWorkspace: "Создать пространство" },
  kind: { casino: "Казино", sport: "Ставки на спорт" },
};

const en: DeepPartial<typeof ru> = {
  scene: {
    safe: "Safe", wheel: "Wheel", scratch: "Scratch card", slot: "Slot", chests: "Chests",
    aviator: "Aviator", plinko: "Plinko", memory: "Memory", catcher: "Catcher", basket: "Basketball",
    penalty: "Penalty", roulette: "Roulette", mines: "Mines", cases: "Case", claw: "Claw machine",
    darts: "Darts", dice: "Dice", cut: "Cut", blast: "Blast", match3: "Match 3",
    quiz: "Quiz", ruby: "Gold & ruby", neon: "Neon", emerald: "Emerald",
    ice: "Silver & ice", royal: "Royal purple", fire: "Fire",
  },
  emailTemplate: {
    welcome: "Welcome bonus", freespins: "Slot free spins", reactivation: "We miss you",
    tournament: "Tournament", cashback: "Weekly cashback", match: "Match bet", reload: "Reload bonus",
    birthday: "Birthday", vip: "VIP invitation", "deposit-reminder": "Unfinished deposit",
    express: "Accumulator booster", "level-up": "Level up", jackpot: "Jackpot drop", minimal: "Minimal",
  },
  part: { landing: "Landing", playable: "Playable", email: "Email", banner: "Banner" },
  mechanic: { wheel: "Wheel", slot: "Slot", crash: "Crash", match: "Match", scene: "Playable scene" },
    scenePart: {
    bg: "Background", reward: "Popup reward", bomb: "Bomb", door: "Vault", dial: "Combination dial", inside: "Contents",
    token: "Token", chest: "Chest", chestOpen: "Chest of gold", chestEmpty: "Empty chest", plane: "Plane",
    ball: "Ball", cardBack: "Card back", coin: "What you catch", pot: "Cauldron", board: "Backboard", cone: "Wheel centre",
    dart: "Dart", cup: "Cup", gem: "Diamond", tile: "Closed tile", case: "Case", keeper: "Goalkeeper", mascot: "Host",
    symbols: "Symbols",
    plinko_ball: "Ball", scratch_symbols: "Symbols under the foil", slot_symbols: "Reel symbols", memory_symbols: "Card faces",
    claw_symbols: "Prizes in the machine", cases_symbols: "Strip items", cut_symbols: "What gets cut",
    blast_symbols: "Gems", match3_symbols: "Gems",
  },
  ui: { cancel: "Cancel", continue: "Continue", close: "Close", all: "All", loading: "Loading…", adsTitle: "Ad accounts — GenGO", createWorkspace: "Create workspace" },
  kind: { casino: "Casino", sport: "Sports betting" },
};

const uk: DeepPartial<typeof ru> = {
  scene: {
    safe: "Сейф", wheel: "Колесо", scratch: "Скретч-картка", slot: "Слот", chests: "Скрині",
    aviator: "Авіатор", plinko: "Плінко", memory: "Меморі", catcher: "Ловець", basket: "Баскетбол",
    penalty: "Пенальті", roulette: "Рулетка", mines: "Міни", cases: "Кейс", claw: "Кран-машина",
    darts: "Дартс", dice: "Кості", cut: "Розріз", blast: "Бласт", match3: "Три в ряд",
    quiz: "Вікторина", ruby: "Золото й рубін", neon: "Неон", emerald: "Смарагд",
    ice: "Срібло й лід", royal: "Королівський пурпур", fire: "Вогонь",
  },
  emailTemplate: {
    welcome: "Вітальний бонус", freespins: "Фриспіни в слоті", reactivation: "Ми сумували",
    tournament: "Турнір", cashback: "Кешбек тижня", match: "Ставка на матч", reload: "Бонус на депозит",
    birthday: "День народження", vip: "VIP-запрошення", "deposit-reminder": "Незавершений депозит",
    express: "Експрес-бустер", "level-up": "Новий рівень", jackpot: "Джекпот-дроп", minimal: "Мінімал",
  },
  part: { landing: "Лендинг", playable: "Плейбл", email: "Лист", banner: "Банер" },
  mechanic: { wheel: "Колесо", slot: "Слот", crash: "Crash", match: "Матч", scene: "Сцена плейбла" },
    scenePart: {
    bg: "Фон", reward: "Нагорода в попапі", bomb: "Бомба", door: "Сховище", dial: "Кодовий диск", inside: "Вміст",
    token: "Жетон", chest: "Скриня", chestOpen: "Скриня із золотом", chestEmpty: "Порожня скриня", plane: "Літак",
    ball: "Мʼяч", cardBack: "Сорочка карти", coin: "Що ловимо", pot: "Казан", board: "Щит", cone: "Центр колеса",
    dart: "Дротик", cup: "Склянка", gem: "Діамант", tile: "Закрита клітинка", case: "Кейс", keeper: "Воротар", mascot: "Ведучий",
    symbols: "Символи",
    plinko_ball: "Кулька", scratch_symbols: "Символи під фольгою", slot_symbols: "Символи барабанів", memory_symbols: "Лиця карт",
    claw_symbols: "Призи в автоматі", cases_symbols: "Предмети стрічки", cut_symbols: "Що ріжемо",
    blast_symbols: "Самоцвіти", match3_symbols: "Самоцвіти",
  },
  ui: { cancel: "Скасувати", continue: "Продовжити", close: "Закрити", all: "Усі", loading: "Завантаження…", adsTitle: "Рекламні кабінети — GenGO", createWorkspace: "Створити простір" },
  kind: { casino: "Казино", sport: "Ставки на спорт" },
};

export const shared = { ru, en, uk };
