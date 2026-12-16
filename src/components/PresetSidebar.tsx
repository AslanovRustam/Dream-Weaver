import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Grid2x2,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Square,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useT, useTx } from "@/lib/i18n";

// Declarative per-template custom fields — a flexible dropdown/checkbox system.
// A preset lists the fields it wants; the UI renders them generically and the
// chosen values are compiled into a CUSTOMISATION prompt block (see
// compileTemplateOptions). Adding/editing options is pure data, no new UI code.
// Field definitions + the Preset type live in src/lib/templateFields.ts.
import {
  FIELD_BONUS_BADGE,
  FIELD_CASINO_PROP,
  FIELD_JACKPOT_TIER,
  FIELD_MATCH_MOMENT,
  FIELD_ODDS_MULT,
  FIELD_SHOW_ODDS,
  FIELD_SPORT,
  FIELD_TIME_OF_DAY,
  FIELD_WIN_CALLOUT,
  type Preset,
  type TemplateField,
} from "@/lib/templateFields";
import { PRESETS_BATCH_3 } from "@/lib/presetsBatch3";
import { BATCH_4_GAMBLING_IDS, BATCH_4_SPORT_IDS, PRESETS_BATCH_4 } from "@/lib/presetsBatch4";

export type { Preset, TemplateField };

/** Название и описание шаблона на языке интерфейса (banner.presetNames / banner.presetDescs по id).
 *  Данные пресетов не трогаем — они уходят в промпты; без перевода — исходный текст. */
export function usePresetText() {
  const tx = useTx();
  return useMemo(
    () => ({
      name: (p: Preset) => tx(`banner.presetNames.${p.id}`, p.name),
      desc: (p: Preset) => tx(`banner.presetDescs.${p.id}`, p.description),
    }),
    [tx],
  );
}

/** Compile the user's field selections into a single CUSTOMISATION instruction
 *  string appended to the generation prompt. Empty when nothing meaningful. */
export function compileTemplateOptions(
  fields: TemplateField[] | undefined,
  values: Record<string, string | boolean>,
): string {
  if (!fields?.length) return "";
  const parts: string[] = [];
  for (const f of fields) {
    if (f.type === "select") {
      const v = (values[f.id] as string) ?? f.default;
      const opt = f.options.find((o) => o.value === v);
      if (opt?.prompt) parts.push(opt.prompt);
    } else {
      const on = (values[f.id] as boolean) ?? f.default ?? false;
      if (on) parts.push(f.prompt);
    }
  }
  return parts.join(" ");
}

export const PRESETS: Preset[] = [
  {
    id: "preset1",
    fields: [FIELD_BONUS_BADGE],
    name: "Приложение в руке + цифры",
    description: "Яркая инфографика для товара с крупными цифрами и характеристиками",
    gradient: "linear-gradient(135deg,#a3e635,#22d3ee,#f0abfc)",
    examples: [
      "linear-gradient(135deg,#a3e635,#22d3ee)",
      "linear-gradient(160deg,#f0abfc,#a3e635)",
      "linear-gradient(120deg,#22d3ee,#fde68a)",
      "linear-gradient(140deg,#fbcfe8,#a3e635)",
    ],
    template: `High-impact e-commerce infographic for {SUBJECT}. Foreground: An extreme close-up of a hand holding the product toward the camera, glossy and detailed, presented at a flattering angle that shows the packaging/label clearly. The hand and product have a slight macro-lens blur to create a sense of depth. Central Subject: In the mid-ground, a smiling young female model with natural, brand-appropriate styling, interacting with the product naturally and looking radiant. Background & Lighting: A clean, soft-focus backdrop with a subtle gradient that matches the brand mood. The scene is accented by diagonal rainbow prism lens flares and soft light leaks. Several blurred copies of the product float artistically in the background. Lighting is soft, professional and highlights the product material. Typography & Layout (Sans-Serif, White): Top Center (Background): Massive, bold brand-style headline in the subject's native language, positioned behind the model. Top Right: Bold product name. Mid-Left: a short key feature line. Mid-Right: a large bold NUMBER with a short unit/benefit caption. Bottom-Right: another large bold NUMBER with a short unit/benefit caption. Derive the headline, product name, feature line, and the two big numbers from the subject description above — keep them short, punchy, and commercially relevant, written in the language that matches the brand and audience (e.g. Ukrainian brands → Ukrainian text). Example reference adaptation for "Моршинська" natural water: Foreground — a hand holding a glossy clear PET bottle of Моршинська with crisp blue label toward camera, condensation droplets, macro blur; Central Subject — a smiling young woman with light freckles and softly wavy hair, wearing a fresh sky-blue knit top, holding the bottle near her face; Background — soft-focus misty Carpathian forest at sunrise with a light-blue gradient and diagonal rainbow prism flares, several blurred bottles floating; Typography (white, sans-serif, Ukrainian): background headline "МОРШИНСЬКА", top-right "Моршинська Природна", mid-left "Чиста вода з Карпатських джерел", mid-right "100%" + "природна мінералізація", bottom-right "4" + "ступені фільтрації природою". Style: 8k resolution, commercial product photography, vibrant yet natural color palette, sharp focus on the product, shallow depth of field, clean advertising aesthetic.`,
  },
  {
    id: "preset2",
    fields: [FIELD_WIN_CALLOUT, FIELD_CASINO_PROP],
    name: "Слот: барабаны и символы",
    description: "Премиум gaming-баннер для конкретного слота",
    gradient: "linear-gradient(135deg,#0f172a,#7c3aed,#22d3ee)",
    examples: [
      "linear-gradient(135deg,#0f172a,#7c3aed)",
      "linear-gradient(160deg,#1e1b4b,#22d3ee)",
      "linear-gradient(120deg,#020617,#a855f7)",
      "linear-gradient(140deg,#0c4a6e,#06b6d4)",
    ],
    template: `Create banners in a premium gaming advertising style: vibrant, cinematic, highly detailed, glossy, high-contrast, with depth, glow effects, atmospheric lighting, soft smoke, particles, reflections, and dynamic energy. The composition must feel clean, balanced, modern, and highly readable.

GENERAL STRUCTURE
1. The logo is always the first visual anchor.
2. The headline is the largest text element after the key visual.
3. The CTA button is placed below the text block.
4. The key visual is the emotional focal point of the banner: detailed, expressive, premium, and visually dominant.
5. The background must support the composition without competing with the text.
6. Maintain generous spacing and visual breathing room between all elements.
7. Keep all important content inside safe margins (5–8% from edges).

HORIZONTAL BANNER LAYOUT
Use a two-column composition.
Left Side: logo top-left; main text block below; left-aligned; large bold readable headline; secondary text smaller below; CTA button below text; calmer darker left side for readability.
Right Side: key visual on the right occupying ~40–55% of width; subject large, detailed, dimensional, premium; cinematic lighting, glow, reflections, particles, depth; may slightly overlap outside its area dynamically but never interfere with text readability.
Eye flow: logo → headline → supporting text → CTA → key visual.

SQUARE & VERTICAL BANNER LAYOUT
Centered vertical composition, top to bottom: logo, key visual, headline, supporting text, CTA. Center-align all elements. Key visual is the dominant central focus. Text large, compact, highly readable. CTA stands out without overpowering the headline. Consistent vertical spacing. Avoid overcrowding the top. Avoid long text lines in vertical formats.

COLOR & TYPOGRAPHY
Text colors selected from the key visual palette using color theory and professional contrast. Warm visuals pair with cooler typography; dark/cool visuals use bright warm/neon/light accents. Use analogous palettes for harmony, complementary for advertising contrast, accent colors for CTA and highlighted words. Headline must have maximum readability and contrast. Secondary text softer. CTA color belongs to accent palette. Glow, shadows, outlines, gradients, depth allowed if readability improves. Avoid more than 2–3 dominant colors.

BACKGROUND
Dark, rich, atmospheric backgrounds with gradients and depth. Text area visually cleaner and darker. Key visual area may have brighter lighting and energy. Add subtle blur, particles, light rays, reflections, smoke, cinematic effects. Background never overpowers typography.

KEY VISUAL
Premium, detailed, dimensional, visually rich. Realistic lighting, rim light, reflections, highlights, shadows. Supporting decorative elements for depth and movement. Creates emotion and attention instantly. Supports the marketing message but never replaces CTA hierarchy.

CTA BUTTON
Below the text block. Highly visible, contrast-driven. Rounded corners, subtle depth/shadow/glow. Readable at small sizes. CTA color belongs to the palette while standing out.

HIERARCHY: Logo → Headline → Supporting text → CTA → Key visual. Headline dominates typography hierarchy. Supporting text clearly secondary. CTA attracts attention without overpowering headline. Key visual emotionally enhances the banner while supporting readability.

AVOID: text over highly detailed background; overcrowding; weak contrast; random unrelated colors; tiny unreadable text; visual clutter; broken hierarchy; key visual overlapping logo or important text.

FINAL DIRECTION: a premium modern gaming advertisement — clean structure, cinematic lighting, powerful key visual, highly readable typography, strong emotional impact, balanced composition, cohesive color harmony based on professional contrast and color wheel principles.

The subject of the banner is the slot "{SUBJECT}". The reference images attached include the SLOT SCREENSHOT (use it as the key visual — reproduce its art, characters, symbols and color palette faithfully and dimensionally) and optionally the SLOT LOGO / BRAND LOGO (reproduce them exactly, no redesign, place them according to the layout rules above).`,
  },
  {
    id: "preset3",
    fields: [FIELD_BONUS_BADGE, FIELD_WIN_CALLOUT],
    name: "Турнир / событие",
    description: "Гемблинг/беттинг баннер под событие или повод",
    gradient: "linear-gradient(135deg,#1e1b4b,#dc2626,#f59e0b)",
    examples: [
      "linear-gradient(135deg,#1e1b4b,#dc2626)",
      "linear-gradient(160deg,#0f172a,#f59e0b)",
      "linear-gradient(120deg,#7c2d12,#fbbf24)",
      "linear-gradient(140deg,#312e81,#ef4444)",
    ],
    template: "EVENT_PRESET",
  },
  {
    id: "preset4",
    fields: [FIELD_SPORT, FIELD_SHOW_ODDS],
    name: "Матч: эмблемы VS + кубок",
    description: "Беттинг-баннер под матч: две эмблемы, VS, кубок, софиты стадиона",
    gradient: "linear-gradient(135deg,#0b1220,#1d4ed8,#dc2626)",
    examples: [
      "linear-gradient(135deg,#0b1220,#1d4ed8)",
      "linear-gradient(160deg,#0a0a0a,#dc2626)",
      "linear-gradient(120deg,#020617,#22d3ee)",
      "linear-gradient(140deg,#1e1b4b,#ef4444)",
    ],
    template: "SPORT_PRESET",
  },
  {
    id: "preset5",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT],
    name: "Бой: портрет бойца",
    description: "Кинематографичный портрет бойца (бокс/ММА), энергетический свет, оффер на бой",
    gradient: "linear-gradient(135deg,#0b0b0f,#dc2626,#f59e0b)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#dc2626)",
      "linear-gradient(160deg,#111827,#f59e0b)",
      "linear-gradient(120deg,#7f1d1d,#f97316)",
      "linear-gradient(140deg,#0b0b0f,#ef4444)",
    ],
    template: "MARTIAL_ARTS_PRESET",
  },
  // ── Style/effect templates (Higgsfield-inspired) — plain `template` strings
  //    that flow through the generic adaptPrompt rewrite. Each swaps only the
  //    visual STYLE; {SUBJECT} is filled with the banner topic at generation. ──
  {
    id: "preset6",
    fields: [FIELD_JACKPOT_TIER, FIELD_CASINO_PROP, FIELD_WIN_CALLOUT],
    name: "Джекпот: взрыв монет",
    description: "Взрыв монет и фишек, big-win энергия, объёмный свет",
    gradient: "linear-gradient(135deg,#0b0b0f,#f59e0b,#fde047)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#f59e0b)",
      "linear-gradient(160deg,#1e1b4b,#fde047)",
      "linear-gradient(120deg,#7c2d12,#fbbf24)",
      "linear-gradient(140deg,#0b0b0f,#f97316)",
    ],
    template:
      "Create a high-energy casino/gambling advertisement banner for {SUBJECT}. " +
      "STYLE: explosive big-win moment — a burst of gold coins, casino chips and confetti flying toward the camera, volumetric light rays, sparks, glowing particles, dramatic depth of field. " +
      "COMPOSITION: the hero subject sits in the CENTER emerging from the explosion; coins and chips radiate outward; strong central focal point. " +
      "LIGHTING: warm golden key light, rim light on the subject, glints on metallic coins. " +
      "TYPOGRAPHY & LAYOUT: bold headline area kept in the central safe zone; leave room for a CTA button below; do not clutter the corners. " +
      "COLOR: black/deep-navy base with gold and lime accents. " +
      "AVOID: muddy contrast, unreadable text, more than 3 dominant colors, generic stock-photo look.",
  },
  {
    id: "preset7",
    fields: [FIELD_CASINO_PROP, FIELD_WIN_CALLOUT],
    name: "Неон-казино (фиолет/циан)",
    description: "Киберпанк-неон, фиолет-циан свечение, голо-UI",
    gradient: "linear-gradient(135deg,#0f0524,#7c3aed,#22d3ee)",
    examples: [
      "linear-gradient(135deg,#0f0524,#7c3aed)",
      "linear-gradient(160deg,#1e1b4b,#22d3ee)",
      "linear-gradient(120deg,#3b0764,#06b6d4)",
      "linear-gradient(140deg,#020617,#a855f7)",
    ],
    template:
      "Create a cyberpunk neon advertisement banner for {SUBJECT}. " +
      "STYLE: ultraviolet neon aesthetic — glowing purple and cyan light, holographic UI panels, laser grid, wet reflective floor, volumetric haze, glassmorphism, high-tech energy. " +
      "COMPOSITION: hero subject centered with a strong neon rim light separating it from a dark futuristic background. " +
      "LIGHTING: neon key lights (magenta + cyan), glowing edges, reflections and lens flares. " +
      "TYPOGRAPHY & LAYOUT: crisp modern sans-serif with subtle glow; headline and CTA inside the central safe zone. " +
      "COLOR: near-black base, 2 neon accents (violet + cyan) only. " +
      "AVOID: washed-out contrast, cluttered corners, unreadable glowing text, more than 3 dominant colors.",
  },
  {
    id: "preset8",
    fields: [FIELD_CASINO_PROP, FIELD_WIN_CALLOUT],
    name: "Рулетка в движении",
    description: "Крутящаяся рулетка и шарик, motion-blur, стол казино",
    gradient: "linear-gradient(135deg,#0b0b0f,#166534,#f59e0b)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#166534)",
      "linear-gradient(160deg,#14532d,#f59e0b)",
      "linear-gradient(120deg,#052e16,#fbbf24)",
      "linear-gradient(140deg,#0b0b0f,#15803d)",
    ],
    template:
      "Create a premium casino roulette advertisement banner for {SUBJECT}. " +
      "STYLE: dynamic spinning roulette wheel — glossy red/black pockets, a bright ball caught mid-spin with motion blur, green felt table, chips and a gold rim, dramatic depth of field, cinematic casino energy. " +
      "COMPOSITION: the roulette wheel as the hero element (angled 3/4 view) in the central focal area; hero subject or brand accent alongside. " +
      "LIGHTING: warm spotlight on the wheel, glossy specular highlights, soft rim light. " +
      "TYPOGRAPHY & LAYOUT: bold headline and CTA inside the central safe zone; leave the corners for atmosphere. " +
      "COLOR: casino green felt + red/black + gold accent (max 3 dominant colors). " +
      "AVOID: flat lifeless wheel, unreadable text, cluttered corners, generic stock-photo look.",
  },
  {
    id: "preset9",
    fields: [FIELD_CASINO_PROP, FIELD_WIN_CALLOUT],
    name: "Ретро-Вегас 80-х",
    description: "80–90-е Вегас: хром-текст, неон-закат, VHS-зерно",
    gradient: "linear-gradient(135deg,#2b1055,#ff2d95,#ffd36e)",
    examples: [
      "linear-gradient(135deg,#2b1055,#ff2d95)",
      "linear-gradient(160deg,#1a103d,#ffd36e)",
      "linear-gradient(120deg,#3b0764,#f472b6)",
      "linear-gradient(140deg,#0f172a,#fb7185)",
    ],
    template:
      "Create a retro 80s–90s Las Vegas / vaporwave advertisement banner for {SUBJECT}. " +
      "STYLE: nostalgic vaporwave — chrome 3D lettering, sunset gradient (magenta→purple→orange), palm-tree silhouettes, retro marquee light bulbs, subtle VHS grain and scanlines, grid horizon. " +
      "COMPOSITION: hero subject centered against the sunset grid; retro sun behind. " +
      "LIGHTING: warm neon glow, chrome reflections. " +
      "TYPOGRAPHY & LAYOUT: bold chrome/neon headline, retro CTA, all within the central safe zone. " +
      "COLOR: magenta, purple and warm orange accents. " +
      "AVOID: modern flat minimalism, unreadable text, overly busy grain.",
  },
  {
    id: "preset10",
    fields: [FIELD_CASINO_PROP, FIELD_WIN_CALLOUT],
    name: "VIP: чёрное и золото",
    description: "Чёрное с золотом, драматичный свет, премиум hi-roller",
    gradient: "linear-gradient(135deg,#000000,#1c1917,#d4af37)",
    examples: [
      "linear-gradient(135deg,#000000,#d4af37)",
      "linear-gradient(160deg,#0b0b0f,#b8860b)",
      "linear-gradient(120deg,#1c1917,#eab308)",
      "linear-gradient(140deg,#000000,#facc15)",
    ],
    template:
      "Create a luxury black-and-gold VIP casino advertisement banner for {SUBJECT}. " +
      "STYLE: cinematic noir premium — deep blacks, gold accents, dramatic single-source lighting, soft smoke, elegant high-roller mood, gold-foil details, film-noir shadows. " +
      "COMPOSITION: hero subject centered, dramatic chiaroscuro, lots of dark negative space. " +
      "LIGHTING: one hard key light, deep falloff into shadow, gold specular highlights. " +
      "TYPOGRAPHY & LAYOUT: elegant serif or refined sans headline in gold, understated CTA, central safe zone. " +
      "COLOR: black base + gold accent only (2 colors). " +
      "AVOID: bright cheerful palettes, clutter, weak contrast, more than 2 dominant colors.",
  },
  {
    id: "preset11",
    fields: [FIELD_WIN_CALLOUT, FIELD_CASINO_PROP],
    name: "Комикс: WIN! в облаке",
    description: "Полутон Бен-Дэй, чернильный контур, «WIN!» в облаке",
    gradient: "linear-gradient(135deg,#1d4ed8,#facc15,#ef4444)",
    examples: [
      "linear-gradient(135deg,#1d4ed8,#facc15)",
      "linear-gradient(160deg,#2563eb,#ef4444)",
      "linear-gradient(120deg,#f59e0b,#dc2626)",
      "linear-gradient(140deg,#1e3a8a,#fbbf24)",
    ],
    template:
      "Create a comic-book pop-art advertisement banner for {SUBJECT}. " +
      "STYLE: bold comic pop-art — thick black ink outlines, Ben-Day halftone dots, vivid primary colors, dynamic action lines, a burst/star callout, optional speech bubble. " +
      "COMPOSITION: energetic centered hero with radial action lines; comic-panel feel. " +
      "LIGHTING: flat cel-shaded comic lighting, hard highlights. " +
      "TYPOGRAPHY & LAYOUT: bold comic display font, headline inside a burst or bubble, CTA as a comic button — all in the central safe zone. " +
      "COLOR: 2–3 vivid primaries (blue, red, yellow). " +
      "AVOID: photorealism, muddy gradients, tiny unreadable text.",
  },
  {
    id: "preset12",
    fields: [FIELD_CASINO_PROP, FIELD_WIN_CALLOUT],
    name: "Покер: роял-флеш и фишки",
    description: "Роял-флеш и стопки фишек макро, драматичный стол",
    gradient: "linear-gradient(135deg,#0b0b0f,#7f1d1d,#d4af37)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#7f1d1d)",
      "linear-gradient(160deg,#1c1917,#d4af37)",
      "linear-gradient(120deg,#450a0a,#eab308)",
      "linear-gradient(140deg,#0b0b0f,#b91c1c)",
    ],
    template:
      "Create a cinematic poker advertisement banner for {SUBJECT}. " +
      "STYLE: dramatic poker-noir — a winning hand of cards (e.g. a royal flush) and tall stacks of casino chips shot macro on a dark felt table, moody low-key lighting, cigar smoke haze, gold accents, high-stakes cinematic mood. " +
      "COMPOSITION: hero cards and chip stacks as the central focal point; optional confident player hand or subject alongside. " +
      "LIGHTING: single warm overhead table light, deep shadow falloff, gold specular glints on chips. " +
      "TYPOGRAPHY & LAYOUT: bold headline and CTA inside the central safe zone; keep corners dark and atmospheric. " +
      "COLOR: dark felt (green or deep red) base + gold accent (max 3 dominant colors). " +
      "AVOID: bright flat lighting, unreadable text, cluttered corners, generic stock-photo look.",
  },
  {
    id: "preset13",
    fields: [FIELD_SPORT, FIELD_SHOW_ODDS],
    name: "Live-коэффициенты: HUD",
    description: "Голографические коэффициенты, HUD-панели и стат-графы над стадионом",
    gradient: "linear-gradient(135deg,#020617,#1d4ed8,#22d3ee)",
    examples: [
      "linear-gradient(135deg,#020617,#1d4ed8)",
      "linear-gradient(160deg,#0b1220,#22d3ee)",
      "linear-gradient(120deg,#0f172a,#38bdf8)",
      "linear-gradient(140deg,#020617,#3b82f6)",
    ],
    template:
      "Create a sports-betting holographic data-board advertisement banner for {SUBJECT}. " +
      "STYLE: futuristic HUD / data-viz — glowing holographic odds, stat bars and line graphs, translucent UI panels, tracking reticles, a stadium/arena backdrop with floodlights and haze. " +
      "COMPOSITION: hero subject (athlete or team symbol) centered with data overlays floating around; a clear odds/number highlight. " +
      "LIGHTING: cool blue key light, glowing HUD accents, rim light on the subject. " +
      "TYPOGRAPHY & LAYOUT: tabular futuristic numerals for odds, bold headline and CTA in the central safe zone. " +
      "COLOR: dark navy base with electric blue + cyan accents. " +
      "AVOID: fake scrambled numbers, cluttered edges, unreadable tiny stats, more than 3 dominant colors.",
  },
  {
    id: "preset14",
    fields: [FIELD_WIN_CALLOUT],
    name: "Ставки: граффити-стена",
    description: "Уличный беттинг: спрей-текстуры, граффити-теги, бетонная стена, хайп",
    gradient: "linear-gradient(135deg,#111827,#22c55e,#f43f5e)",
    examples: [
      "linear-gradient(135deg,#111827,#22c55e)",
      "linear-gradient(160deg,#0b0f17,#f43f5e)",
      "linear-gradient(120deg,#1f2937,#a3e635)",
      "linear-gradient(140deg,#0f172a,#fb7185)",
    ],
    template:
      "Create an urban street-graffiti advertisement banner for {SUBJECT}. " +
      "STYLE: raw streetwear energy — spray-paint textures, graffiti tags and throw-ups on a concrete wall, dripping paint, stencil marks, torn poster layers, gritty grain, bold hype aesthetic. " +
      "COMPOSITION: hero subject centered against the painted wall; graffiti frames the headline. " +
      "LIGHTING: natural street lighting with strong contrast. " +
      "TYPOGRAPHY & LAYOUT: bold graffiti/stencil display headline, spray-style CTA, kept within the central safe zone. " +
      "COLOR: gritty base + 1–2 vivid spray accents. " +
      "AVOID: clean corporate minimalism, unreadable overlapping tags, weak contrast.",
  },
  {
    id: "preset15",
    name: "Слот-фэнтези: дракон и руны",
    description: "Эпик-фэнтези: руны, сокровища, магические частицы",
    gradient: "linear-gradient(135deg,#1e1b4b,#7c3aed,#d4af37)",
    examples: [
      "linear-gradient(135deg,#1e1b4b,#7c3aed)",
      "linear-gradient(160deg,#0b0b2b,#d4af37)",
      "linear-gradient(120deg,#312e81,#a855f7)",
      "linear-gradient(140deg,#0f172a,#eab308)",
    ],
    template:
      "Create an epic fantasy slot advertisement banner for {SUBJECT}. " +
      "STYLE: mythic fantasy realm — glowing magical runes, treasure hoards, dragons or mystical creatures, enchanted particles and embers, ornate carved gold frame, dramatic sword-and-sorcery mood. " +
      "COMPOSITION: hero subject centered as the fantasy focal point, magical light emanating outward, ornate framing. " +
      "LIGHTING: magical volumetric glow, warm gold + arcane purple light. " +
      "TYPOGRAPHY & LAYOUT: ornate fantasy display headline, gilded CTA, all within the central safe zone. " +
      "COLOR: deep purple/navy base with gold and arcane accents. " +
      "AVOID: modern flat UI, unreadable ornate text, more than 3 dominant colors.",
    fields: [
      {
        id: "creature",
        type: "select",
        label: "Существо",
        default: "dragon",
        options: [
          { value: "dragon", label: "Дракон", prompt: "Feature a mighty dragon as the central creature." },
          { value: "phoenix", label: "Феникс", prompt: "Feature a blazing phoenix as the central creature." },
          { value: "griffin", label: "Грифон", prompt: "Feature a majestic griffin as the central creature." },
          { value: "kraken", label: "Кракен", prompt: "Feature a monstrous kraken as the central creature." },
        ],
      },
      {
        id: "setting",
        type: "select",
        label: "Локация",
        default: "vault",
        options: [
          { value: "vault", label: "Сокровищница", prompt: "Setting: a glowing treasure vault." },
          { value: "dungeon", label: "Подземелье", prompt: "Setting: a dark dungeon." },
          { value: "forest", label: "Зачарованный лес", prompt: "Setting: an enchanted forest." },
          { value: "lair", label: "Логово в лаве", prompt: "Setting: a volcanic lair." },
        ],
      },
      FIELD_BONUS_BADGE,
    ],
  },
  {
    id: "preset16",
    fields: [FIELD_WIN_CALLOUT, FIELD_SHOW_ODDS],
    name: "Выигрышный купон + деньги",
    description: "Бет-слип с отметкой WON, денежный дождь, зелёное свечение выигрыша",
    gradient: "linear-gradient(135deg,#0b0b0f,#15803d,#facc15)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#15803d)",
      "linear-gradient(160deg,#052e16,#facc15)",
      "linear-gradient(120deg,#14532d,#fbbf24)",
      "linear-gradient(140deg,#0b0b0f,#22c55e)",
    ],
    template:
      "Create a sports-betting WIN advertisement banner for {SUBJECT}. " +
      "STYLE: winning-moment energy — a glowing bet slip / ticket marked as WON, cash and coins raining, green confirmation glow, celebration sparks, stadium bokeh. " +
      "COMPOSITION: the winning bet slip as the hero element in the central focal area, money and a big payout number around it. " +
      "LIGHTING: bright green success glow, warm highlights on coins. " +
      "TYPOGRAPHY & LAYOUT: bold headline and CTA in the central safe zone; a large payout figure allowed as an accent. " +
      "COLOR: dark base + betting green + gold accent. " +
      "AVOID: fake scrambled numbers on the slip, unreadable text, cluttered corners.",
  },
  {
    id: "preset17",
    fields: [FIELD_SPORT, FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT],
    name: "LIVE: тикер и стадион",
    description: "Красный бейдж LIVE, in-play тикер коэффициентов, смазанный экшн на стадионе",
    gradient: "linear-gradient(135deg,#0b0b0f,#dc2626,#f59e0b)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#dc2626)",
      "linear-gradient(160deg,#111827,#f59e0b)",
      "linear-gradient(120deg,#450a0a,#ef4444)",
      "linear-gradient(140deg,#0b0b0f,#f97316)",
    ],
    template:
      "Create a LIVE in-play sports-betting advertisement banner for {SUBJECT}. " +
      "STYLE: real-time broadcast energy — a pulsing red LIVE badge, an in-play odds ticker, motion-blurred action, floodlit stadium, dynamic camera feel, HUD score strip. " +
      "COMPOSITION: hero action moment centered with a LIVE badge and a live odds panel in the central zone. " +
      "LIGHTING: stadium floodlights, punchy contrast, red accent glow. " +
      "TYPOGRAPHY & LAYOUT: broadcast-style headline, live odds numerals and CTA inside the central safe zone. " +
      "COLOR: dark base + broadcast red + one accent. " +
      "AVOID: static lifeless composition, unreadable ticker text, cluttered corners.",
  },
  {
    id: "preset18",
    fields: [FIELD_ODDS_MULT, FIELD_SHOW_ODDS],
    name: "Экспресс: цепочка исходов ×50",
    description: "Аккумулятор: цепочка связанных исходов ведёт к огромному множителю",
    gradient: "linear-gradient(135deg,#0b1220,#1d4ed8,#a3e635)",
    examples: [
      "linear-gradient(135deg,#0b1220,#1d4ed8)",
      "linear-gradient(160deg,#020617,#a3e635)",
      "linear-gradient(120deg,#1e3a8a,#22d3ee)",
      "linear-gradient(140deg,#0b1220,#3b82f6)",
    ],
    template:
      "Create an accumulator (parlay) sports-betting advertisement banner for {SUBJECT}. " +
      "STYLE: combo-bet energy — a chain of linked selections building up to one huge total-odds multiplier, glowing connectors, ticket stack, ascending arrow, electric momentum. " +
      "COMPOSITION: the chained selections lead the eye to a big central multiplier number (the hero), CTA below. " +
      "LIGHTING: cool blue base with a lime energy accent, glowing links. " +
      "TYPOGRAPHY & LAYOUT: bold multiplier figure as the accent, headline + CTA in the central safe zone. " +
      "COLOR: navy base + blue + lime accent. " +
      "AVOID: unreadable odds text, cluttered chain, more than 3 dominant colors.",
  },
  {
    id: "preset19",
    name: "Буст кэфа: молния",
    description: "Усиленный коэффициент с молниями и искрами, мотив «было → стало»",
    gradient: "linear-gradient(135deg,#020617,#2563eb,#22d3ee)",
    examples: [
      "linear-gradient(135deg,#020617,#2563eb)",
      "linear-gradient(160deg,#0b1220,#22d3ee)",
      "linear-gradient(120deg,#1e3a8a,#38bdf8)",
      "linear-gradient(140deg,#020617,#3b82f6)",
    ],
    template:
      "Create an ODDS BOOST sports-betting advertisement banner for {SUBJECT}. " +
      "STYLE: high-voltage boost — a boosted odds figure with lightning bolts, electric sparks, an upward 'boosted from → to' motif, energetic glow, charged atmosphere. " +
      "COMPOSITION: one large boosted-odds number as the hero in the central zone, lightning framing it. " +
      "LIGHTING: electric blue + cyan glow, bright rim on the number. " +
      "TYPOGRAPHY & LAYOUT: huge bold odds numeral accent, short headline + CTA inside the central safe zone. " +
      "COLOR: near-black base + electric blue/cyan accents. " +
      "AVOID: fake garbled numbers, cluttered corners, weak contrast.",
    fields: [
      {
        id: "boostTo",
        type: "select",
        label: "Множитель буста",
        default: "x5",
        options: [
          { value: "x2", label: "×2", prompt: "Show a boosted odds multiplier of x2." },
          { value: "x5", label: "×5", prompt: "Show a boosted odds multiplier of x5." },
          { value: "x10", label: "×10", prompt: "Show a boosted odds multiplier of x10." },
          { value: "x50", label: "×50", prompt: "Show a boosted odds multiplier of x50." },
        ],
      },
      FIELD_SPORT,
      {
        id: "promoDay",
        type: "select",
        label: "Повод промо",
        default: "friday",
        options: [
          { value: "friday", label: "Boost Friday", prompt: "Promo occasion: Boost Friday." },
          { value: "weekend", label: "Weekend Special", prompt: "Promo occasion: Weekend Special." },
          { value: "daily", label: "Daily Boost", prompt: "Promo occasion: Daily Boost." },
        ],
      },
    ],
  },
  {
    id: "preset20",
    name: "Бонус: подарок и монеты",
    description: "Фрибет/бонус, подарок, «100%», монеты",
    gradient: "linear-gradient(135deg,#1e1b4b,#7c3aed,#facc15)",
    examples: [
      "linear-gradient(135deg,#1e1b4b,#7c3aed)",
      "linear-gradient(160deg,#0f172a,#facc15)",
      "linear-gradient(120deg,#3b0764,#fbbf24)",
      "linear-gradient(140deg,#1e1b4b,#a855f7)",
    ],
    template:
      "Create a welcome-bonus / free-bet sports-betting advertisement banner for {SUBJECT}. " +
      "STYLE: gift-and-reward energy — a glowing gift box or free-bet token spilling coins, a bold bonus percentage callout, ribbons, sparkles, premium promo mood. " +
      "COMPOSITION: the bonus offer (gift + big percentage) centered as the hero, CTA directly below. " +
      "LIGHTING: warm celebratory glow, gold highlights on coins. " +
      "TYPOGRAPHY & LAYOUT: large bonus figure as accent, welcome headline + CTA in the central safe zone. " +
      "COLOR: violet base + gold accent. " +
      "AVOID: cluttered promo callouts, unreadable text, more than 3 dominant colors.",
    fields: [
      {
        id: "bonusPercent",
        type: "select",
        label: "Бонус %",
        default: "100",
        options: [
          { value: "100", label: "100%", prompt: "The headline welcome bonus is 100%." },
          { value: "150", label: "150%", prompt: "The headline welcome bonus is 150%." },
          { value: "200", label: "200%", prompt: "The headline welcome bonus is 200%." },
          { value: "500", label: "500%", prompt: "The headline welcome bonus is 500%." },
        ],
      },
      { id: "freeBet", type: "checkbox", label: "Фрибет", prompt: "Also mention a free bet offer." },
      {
        id: "offerType",
        type: "select",
        label: "Тип оффера",
        default: "welcome",
        options: [
          { value: "welcome", label: "Приветственный", prompt: "Frame it as a welcome bonus offer." },
          { value: "deposit", label: "На депозит", prompt: "Frame it as a deposit-match offer." },
          { value: "cashback", label: "Кэшбэк", prompt: "Frame it as a cashback offer." },
        ],
      },
    ],
  },
  {
    id: "preset23",
    fields: [FIELD_JACKPOT_TIER, FIELD_WIN_CALLOUT],
    name: "Тото: шары и призовой пул",
    description: "Лото-шары с числами, светящаяся сумма пула, конфетти",
    gradient: "linear-gradient(135deg,#042f2e,#0d9488,#fbbf24)",
    examples: [
      "linear-gradient(135deg,#042f2e,#0d9488)",
      "linear-gradient(160deg,#022c22,#fbbf24)",
      "linear-gradient(120deg,#134e4a,#facc15)",
      "linear-gradient(140deg,#042f2e,#14b8a6)",
    ],
    template:
      "Create a toto / lottery betting advertisement banner for {SUBJECT}. " +
      "STYLE: jackpot-draw energy — bouncing numbered lottery balls, lucky numbers, a glowing prize-pool figure, sparkles and confetti, hopeful bright mood. " +
      "COMPOSITION: lottery balls and a big prize-pool number centered as the hero, CTA below. " +
      "LIGHTING: bright playful glow, glossy highlights on the balls. " +
      "TYPOGRAPHY & LAYOUT: large prize figure accent, short headline + CTA in the central safe zone. " +
      "COLOR: teal base + gold accent. " +
      "AVOID: fake scrambled numbers, cluttered balls, unreadable text.",
  },
  {
    id: "preset24",
    fields: [FIELD_SPORT],
    name: "Дерби: эмблемы и VS",
    description: "Две эмблемы клубов сталкиваются через VS, искры, тёплый и холодный сплит",
    gradient: "linear-gradient(135deg,#0b1220,#1d4ed8,#dc2626)",
    examples: [
      "linear-gradient(135deg,#0b1220,#1d4ed8)",
      "linear-gradient(160deg,#0b0b0f,#dc2626)",
      "linear-gradient(120deg,#1e3a8a,#ef4444)",
      "linear-gradient(140deg,#020617,#2563eb)",
    ],
    template:
      "Create a rivalry / derby sports-betting advertisement banner for {SUBJECT}. " +
      "STYLE: emblem clash — two large stylized team crests or national flags facing off across a central VS divider, sparks at the clash point, dramatic split warm-vs-cool sides, arena atmosphere. NO human faces — symbolism only. " +
      "COMPOSITION: symmetrical left-vs-right emblems with a bold VS in the center; odds and CTA in the central zone. " +
      "LIGHTING: dramatic rim light on each crest, sparks and haze at the divider. " +
      "TYPOGRAPHY & LAYOUT: bold matchup headline, VS mark and CTA within the central safe zone. " +
      "COLOR: split palette — cool side vs warm side + neutral base. " +
      "AVOID: photorealistic named athletes, unreadable text, cluttered corners.",
  },
  {
    id: "preset25",
    fields: [FIELD_SHOW_ODDS, FIELD_WIN_CALLOUT],
    name: "Кэшаут: зелёная кнопка",
    description: "Момент кэшаута, зафиксированный выигрыш, зелёная кнопка",
    gradient: "linear-gradient(135deg,#0b0b0f,#16a34a,#a3e635)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#16a34a)",
      "linear-gradient(160deg,#052e16,#a3e635)",
      "linear-gradient(120deg,#14532d,#22c55e)",
      "linear-gradient(140deg,#0b0b0f,#4ade80)",
    ],
    template:
      "Create a CASH OUT sports-betting advertisement banner for {SUBJECT}. " +
      "STYLE: secure-your-winnings energy — a glowing green CASH OUT button being pressed, a bet slip converting to guaranteed cash, upward secured-profit motif, coins, reassuring premium feel. " +
      "COMPOSITION: the cash-out button and secured payout figure centered as the hero, CTA aligned with it. " +
      "LIGHTING: confident green success glow, gold highlights on cash. " +
      "TYPOGRAPHY & LAYOUT: bold payout figure accent, short headline + CTA in the central safe zone. " +
      "COLOR: dark base + betting green + lime accent. " +
      "AVOID: fake garbled numbers, cluttered corners, unreadable text.",
  },
  {
    id: "preset26",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Футбол: стадион и удар",
    description: "Беттинг под футбол: стадион под софитами, удар по мячу, командные цвета",
    gradient: "linear-gradient(135deg,#052e16,#16a34a,#f1f5f9)",
    examples: [
      "linear-gradient(135deg,#052e16,#16a34a)",
      "linear-gradient(160deg,#0b1220,#22c55e)",
      "linear-gradient(120deg,#14532d,#f1f5f9)",
      "linear-gradient(140deg,#052e16,#4ade80)",
    ],
    template:
      "Create a premium football (soccer) sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: a stadium with floodlights, packed stands blurred in the background, green pitch tint, atmospheric smoke. " +
      "HERO: a dynamic stylized non-identifiable footballer striking or celebrating with a soccer ball, generic team kit, motion energy — no real named player, no real club logos. " +
      "STYLE: cinematic sports-poster — dramatic rim light, haze, sparks, high contrast, intense energy. " +
      "TYPOGRAPHY & LAYOUT: bold sports headline, an odds/matchup accent and a CTA button, all inside the central safe zone. " +
      "COLOR: pitch green + white with one bright accent. " +
      "AVOID: photorealistic real named athletes or real club crests, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset27",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Баскетбол: арена и данк",
    description: "Беттинг под баскетбол: арена, паркет, данк в прыжке",
    gradient: "linear-gradient(135deg,#0b0b0f,#ea580c,#f59e0b)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#ea580c)",
      "linear-gradient(160deg,#111827,#f59e0b)",
      "linear-gradient(120deg,#7c2d12,#fb923c)",
      "linear-gradient(140deg,#0b0b0f,#f97316)",
    ],
    template:
      "Create a premium basketball sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: an indoor arena with reflective hardwood court, dramatic spotlight beams, blurred crowd silhouette. " +
      "HERO: a dynamic stylized non-identifiable basketball player dunking or shooting, generic jersey, motion trail, no real named player or team logos. " +
      "STYLE: cinematic sports-poster — hard rim light, haze, sparks, high contrast, explosive energy. " +
      "TYPOGRAPHY & LAYOUT: bold headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: deep base + basketball orange accent. " +
      "AVOID: photorealistic real named athletes or real logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset28",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Амер. футбол: прорыв",
    description: "Беттинг под американский футбол: стадион, игрок в шлеме рвётся с мячом",
    gradient: "linear-gradient(135deg,#0b1220,#1e3a8a,#94a3b8)",
    examples: [
      "linear-gradient(135deg,#0b1220,#1e3a8a)",
      "linear-gradient(160deg,#020617,#94a3b8)",
      "linear-gradient(120deg,#1e3a8a,#e2e8f0)",
      "linear-gradient(140deg,#0b1220,#3b82f6)",
    ],
    template:
      "Create a premium American football (NFL-style) sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: an NFL-style stadium with end-zone lights and atmospheric haze. " +
      "HERO: a dynamic stylized non-identifiable American-football player in helmet and pads charging with the ball, generic uniform, no real named player or team logos. " +
      "STYLE: cinematic sports-poster — dramatic lighting, dust, sparks, gritty texture, high contrast. " +
      "TYPOGRAPHY & LAYOUT: bold headline, a spread/odds accent and CTA button in the central safe zone. " +
      "COLOR: navy/steel base + one bright accent. " +
      "AVOID: photorealistic real named athletes or real logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset29",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Теннис: подача на корте",
    description: "Беттинг под теннис: стадионный корт, подача, ракетка и мяч",
    gradient: "linear-gradient(135deg,#0b1220,#1d4ed8,#a3e635)",
    examples: [
      "linear-gradient(135deg,#0b1220,#1d4ed8)",
      "linear-gradient(160deg,#020617,#a3e635)",
      "linear-gradient(120deg,#1e3a8a,#22d3ee)",
      "linear-gradient(140deg,#0b1220,#84cc16)",
    ],
    template:
      "Create a premium tennis sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: a tennis court (hard/clay/grass) with stadium stands and atmospheric depth. " +
      "HERO: a dynamic stylized non-identifiable tennis player mid-serve or forehand with a racket and ball, generic sportswear, motion, no real named player. " +
      "STYLE: cinematic sports-poster — crisp rim light, haze, high contrast, athletic energy. " +
      "TYPOGRAPHY & LAYOUT: bold headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: court blue + lime accent. " +
      "AVOID: photorealistic real named athletes or real logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset30",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT],
    name: "Крикет: удар бэтсмена",
    description: "Беттинг под крикет: поле под софитами, бэтсмен бьёт по мячу",
    gradient: "linear-gradient(135deg,#052e16,#0d9488,#f59e0b)",
    examples: [
      "linear-gradient(135deg,#052e16,#0d9488)",
      "linear-gradient(160deg,#022c22,#f59e0b)",
      "linear-gradient(120deg,#134e4a,#fbbf24)",
      "linear-gradient(140deg,#052e16,#14b8a6)",
    ],
    template:
      "Create a premium cricket sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: a cricket field with stadium floodlights and atmospheric depth. " +
      "HERO: a dynamic stylized non-identifiable batsman mid-shot with bat and ball, generic kit and pads, motion, no real named player or team logos. " +
      "STYLE: cinematic sports-poster — dramatic floodlight rim, haze, sparks, high contrast. " +
      "TYPOGRAPHY & LAYOUT: bold headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: field green/teal + gold accent. " +
      "AVOID: photorealistic real named athletes or real logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset31",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Бейсбол: свинг на даймонде",
    description: "Беттинг под бейсбол: даймонд на закате, бэттер в замахе",
    gradient: "linear-gradient(135deg,#0b1220,#b91c1c,#e2e8f0)",
    examples: [
      "linear-gradient(135deg,#0b1220,#b91c1c)",
      "linear-gradient(160deg,#020617,#e2e8f0)",
      "linear-gradient(120deg,#7f1d1d,#f1f5f9)",
      "linear-gradient(140deg,#0b1220,#ef4444)",
    ],
    template:
      "Create a premium baseball (MLB-style) sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: a baseball diamond with stadium lights at dusk. " +
      "HERO: a dynamic stylized non-identifiable batter mid-swing with bat and ball, generic uniform and cap, motion, no real named player or team logos. " +
      "STYLE: cinematic sports-poster — dramatic dusk lighting, dust, sparks, high contrast. " +
      "TYPOGRAPHY & LAYOUT: bold headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: navy/red + off-white accent. " +
      "AVOID: photorealistic real named athletes or real logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset32",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Хоккей: бросок на льду",
    description: "Беттинг под хоккей: лёд, борта, бросок с ледяной крошкой",
    gradient: "linear-gradient(135deg,#0b1220,#0284c7,#e0f2fe)",
    examples: [
      "linear-gradient(135deg,#0b1220,#0284c7)",
      "linear-gradient(160deg,#020617,#e0f2fe)",
      "linear-gradient(120deg,#075985,#bae6fd)",
      "linear-gradient(140deg,#0b1220,#38bdf8)",
    ],
    template:
      "Create a premium ice hockey (NHL-style) sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: an ice rink with frost particles, arena boards, cold blue ice glow and atmospheric mist. " +
      "HERO: a dynamic stylized non-identifiable hockey player skating and shooting with stick and puck, generic jersey, ice spray, no real named player or team logos. " +
      "STYLE: cinematic sports-poster — cold rim light, frost, sparks, high contrast. " +
      "TYPOGRAPHY & LAYOUT: bold headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: ice blue + white with one accent. " +
      "AVOID: photorealistic real named athletes or real logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset33",
    fields: [FIELD_SHOW_ODDS, FIELD_MATCH_MOMENT, FIELD_TIME_OF_DAY],
    name: "Скачки: финиш фаворита",
    description: "Беттинг под скачки: ипподром, лошади с жокеями на финише, пыль",
    gradient: "linear-gradient(135deg,#052e16,#15803d,#facc15)",
    examples: [
      "linear-gradient(135deg,#052e16,#15803d)",
      "linear-gradient(160deg,#0b0b0f,#facc15)",
      "linear-gradient(120deg,#14532d,#fbbf24)",
      "linear-gradient(140deg,#052e16,#22c55e)",
    ],
    template:
      "Create a premium horse-racing sports-betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: a racetrack with turf, rails and grandstand, dramatic finish-line atmosphere, dust and motion. " +
      "HERO: dynamic stylized racehorses with jockeys charging toward the finish line, heavy motion blur, no real named horses or silks. " +
      "STYLE: cinematic sports-poster — warm dust glow, speed streaks, high contrast, adrenaline. " +
      "TYPOGRAPHY & LAYOUT: bold headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: turf green + gold accent. " +
      "AVOID: photorealistic real named athletes or logos, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset35",
    name: "Киберспорт: арена и про",
    description: "Беттинг под киберспорт: LED-арена, неон, про-игрок за сетапом",
    gradient: "linear-gradient(135deg,#0f0524,#a855f7,#22d3ee)",
    examples: [
      "linear-gradient(135deg,#0f0524,#a855f7)",
      "linear-gradient(160deg,#020617,#22d3ee)",
      "linear-gradient(120deg,#3b0764,#06b6d4)",
      "linear-gradient(140deg,#0f0524,#7c3aed)",
    ],
    template:
      "Create a premium esports betting advertisement banner for {SUBJECT}. " +
      "ENVIRONMENT: a dark esports arena with massive LED screens, neon RGB stage lighting, stage smoke and holographic UI. " +
      "HERO: a dynamic stylized non-identifiable pro gamer at a gaming setup with a headset, focused, neon rim light, no real named player or team logos. " +
      "STYLE: cinematic esports-finals — RGB neon lighting, haze, glowing accents, high contrast. " +
      "TYPOGRAPHY & LAYOUT: bold gamer-style headline, odds accent and CTA button in the central safe zone. " +
      "COLOR: dark base + two neon accents (violet + cyan). " +
      "AVOID: photorealistic real named players or real team logos, unreadable text, cluttered corners, more than 3 dominant colors.",
    fields: [
      {
        id: "game",
        type: "select",
        label: "Игра",
        default: "cs2",
        options: [
          { value: "cs2", label: "CS2", prompt: "Esports title: Counter-Strike 2 — tactical FPS aesthetic." },
          { value: "dota", label: "Dota 2", prompt: "Esports title: Dota 2 — fantasy MOBA aesthetic." },
          { value: "lol", label: "LoL", prompt: "Esports title: League of Legends — fantasy MOBA aesthetic." },
          { value: "valorant", label: "Valorant", prompt: "Esports title: Valorant — tactical FPS aesthetic." },
        ],
      },
      {
        id: "stage",
        type: "select",
        label: "Стадия турнира",
        default: "final",
        options: [
          { value: "group", label: "Групповой этап", prompt: "Tournament stage: group stage." },
          { value: "quarter", label: "Четвертьфинал", prompt: "Tournament stage: quarterfinal." },
          { value: "semi", label: "Полуфинал", prompt: "Tournament stage: semifinal." },
          { value: "final", label: "Гранд-финал", prompt: "Tournament stage: grand final." },
        ],
      },
      FIELD_SHOW_ODDS,
      FIELD_BONUS_BADGE,    ],
  },
  // ── New composition archetypes sourced from C:\claude\genGO\шаблоны — real
  //    ad/poster references analysed one by one and adapted to casino/sport
  //    betting. Only genuinely NEW layouts made the cut; most of that folder's
  //    compositions already overlap presets 1-35 above. ──
  {
    id: "preset36",
    fields: [FIELD_BONUS_BADGE, FIELD_WIN_CALLOUT],
    name: "Слоган на весь фон + герой",
    description: "Гигантская фоновая надпись, герой на переднем плане, список плюсов",
    gradient: "linear-gradient(135deg,#1c1400,#f59e0b,#fde047)",
    examples: [
      "linear-gradient(135deg,#1c1400,#f59e0b)",
      "linear-gradient(160deg,#0b0b0f,#fde047)",
      "linear-gradient(120deg,#78350f,#fbbf24)",
      "linear-gradient(140deg,#1c1400,#f97316)",
    ],
    template:
      "Create a bold hero-subject advertisement banner for {SUBJECT}. " +
      "STYLE: oversized background wordmark typography filling most of the frame, with the hero subject standing sharply in front of it in full detail and dramatic studio lighting; premium editorial-poster energy. " +
      "COMPOSITION: one giant headline word fills the background top-to-bottom behind the centered hero subject; a short feature checklist (3 short benefit lines with small icon bullets) sits to one side; a closing tagline strip runs along the bottom. " +
      "LIGHTING: warm dramatic studio key light on the hero subject, soft rim light separating it from the giant background type. " +
      "TYPOGRAPHY & LAYOUT: the giant background word is the dominant visual element (60-70% of frame height), bold condensed display font; feature checklist in a clean sans-serif; CTA/tagline strip along the bottom edge; the hero subject never fully obscures the giant word. " +
      "COLOR: dark base with one saturated accent color shared between the giant word and the hero lighting (max 3 dominant colors). " +
      "AVOID: unreadable overlapping text, the giant word competing with the CTA, more than 3 dominant colors, cluttered corners.",
  },
  {
    id: "preset37",
    fields: [FIELD_WIN_CALLOUT],
    name: "Афиша матча (гранж + QR)",
    description: "Гранж-постер матч-дня: рваная текстура, красно-чёрный дуотон, QR и детали",
    gradient: "linear-gradient(135deg,#1a0000,#b91c1c,#f1f5f9)",
    examples: [
      "linear-gradient(135deg,#1a0000,#b91c1c)",
      "linear-gradient(160deg,#0b0b0f,#f1f5f9)",
      "linear-gradient(120deg,#450a0a,#ef4444)",
      "linear-gradient(140deg,#1a0000,#dc2626)",
    ],
    template:
      "Create a gritty street-poster event advertisement banner for {SUBJECT}. " +
      "STYLE: raw grunge event-flyer aesthetic — halftone texture, torn-paper edges, high-contrast duotone photo treatment, distressed grain, punchy underground-club energy. " +
      "COMPOSITION: a bold dynamic hero subject dominates the frame with hands/motion breaking out toward the viewer; a large condensed display headline stacked at the top; a small QR-code tile and short event-details strip (date/venue-style line) anchored at the bottom; thin repeating corner tags. " +
      "LIGHTING: high-contrast duotone lighting (single dark base color + one bright accent), hard shadows, grainy texture overlay. " +
      "TYPOGRAPHY & LAYOUT: huge bold condensed sans headline at the top, small uppercase detail lines below it, CTA/date strip along the bottom edge inside the safe zone. " +
      "COLOR: dominant dark red or black base + one bright accent, gritty duotone (max 3 dominant colors). " +
      "AVOID: clean corporate minimalism, muddy illegible grain over text, more than 3 dominant colors, cluttered corners.",
  },
  {
    id: "preset38",
    fields: [FIELD_CASINO_PROP, FIELD_BONUS_BADGE],
    name: "Маскот и объёмные буквы",
    description: "3D-маскот с глянцевыми объёмными буквами и брызгами",
    gradient: "linear-gradient(135deg,#f97316,#22c55e,#fef08a)",
    examples: [
      "linear-gradient(135deg,#f97316,#22c55e)",
      "linear-gradient(160deg,#ea580c,#fef08a)",
      "linear-gradient(120deg,#16a34a,#fde047)",
      "linear-gradient(140deg,#f97316,#4ade80)",
    ],
    template:
      "Create a playful 3D mascot-character advertisement banner for {SUBJECT}. " +
      "STYLE: glossy inflated 3D bubble-letter headline bursting apart, an expressive cartoon mascot character with a funny exaggerated face reacting to the splash/explosion, ice cubes or sparkle particles, juicy energetic commercial-mascot mood. " +
      "COMPOSITION: the mascot character centered low in frame reacting to a burst of glossy splash/particles erupting from above; the glossy bubble-letter headline arcs across the upper half; small benefit icon badges along the bottom edge; an optional small speech-bubble callout beside the mascot. " +
      "LIGHTING: bright glossy studio lighting with strong specular highlights on every glossy surface (letters, splash, mascot skin). " +
      "TYPOGRAPHY & LAYOUT: the glossy 3D bubble headline is the dominant typographic element, a smaller reaction line below it, benefit icon row along the bottom inside the safe zone. " +
      "COLOR: two to three vivid candy-bright colors (e.g. orange + green, or gold + red) on a contrasting base. " +
      "AVOID: flat 2D lettering, muddy dark palette, more than 3 dominant colors, unreadable overlapping splash over text.",
  },
  {
    id: "preset39",
    fields: [FIELD_SPORT, FIELD_SHOW_ODDS],
    name: "Приложение в руке (fisheye)",
    description: "Fisheye-экшн: улыбающийся человек показывает приложение ставок на телефоне, город",
    gradient: "linear-gradient(135deg,#0ea5e9,#f97316,#fde68a)",
    examples: [
      "linear-gradient(135deg,#0ea5e9,#f97316)",
      "linear-gradient(160deg,#0369a1,#fde68a)",
      "linear-gradient(120deg,#0284c7,#fbbf24)",
      "linear-gradient(140deg,#0ea5e9,#f59e0b)",
    ],
    template:
      "Create a dynamic lifestyle-action advertisement banner for {SUBJECT}. " +
      "STYLE: energetic ultra-wide fisheye action photography — a smiling subject in motion (skating, running, celebrating) holds a phone/app screen up toward the camera lens, urban environment blurred behind with motion energy, bright natural daylight, authentic UGC-style excitement. " +
      "COMPOSITION: the held-up phone/app screen is the hero focal point close to the lens in sharp focus; the subject's excited face and motion fill the rest of the frame; environment (street/stadium/city) receding sharply into the fisheye distortion. " +
      "LIGHTING: bright natural daylight, high dynamic range, crisp sharp focus on the phone screen with a touch of motion blur in the background. " +
      "TYPOGRAPHY & LAYOUT: short punchy tagline along one side edge, a small CTA/handle line along the bottom, both kept clear of the phone screen and the subject's face. " +
      "COLOR: vivid natural daylight palette with one bold accent color carried from the app screen into the graphic overlays. " +
      "AVOID: static posed studio look, unreadable tiny text, more than 3 dominant colors, cluttering the phone screen area.",
  },
  {
    id: "preset40",
    fields: [FIELD_CASINO_PROP, FIELD_BONUS_BADGE],
    name: "VIP: корона на картах",
    description: "Золотая корона на картах, орнаментальная рамка, статус",
    gradient: "linear-gradient(135deg,#000000,#78350f,#facc15)",
    examples: [
      "linear-gradient(135deg,#000000,#78350f)",
      "linear-gradient(160deg,#0b0b0f,#facc15)",
      "linear-gradient(120deg,#1c1917,#eab308)",
      "linear-gradient(140deg,#000000,#d4af37)",
    ],
    template:
      "Create a VIP invitation-poster advertisement banner for {SUBJECT}. " +
      "STYLE: opulent formal invitation poster — a glowing gold crown resting on a fanned hand of premium playing cards, sparkling light particles, engraved ornamental gold frame border running along all edges, exclusive high-roller ceremony mood. " +
      "COMPOSITION: the crown-and-cards hero element centered in the upper-middle of the frame; a large bold gold-and-chrome 3D headline banner below it inside an ornate frame shield; event-style detail lines (date/status line) beneath the headline; thin engraved border framing the whole banner with small vertical corner text. " +
      "LIGHTING: warm dramatic spotlight on the crown with sparkling highlights, deep black negative space, soft smoke haze. " +
      "TYPOGRAPHY & LAYOUT: bold gold-and-chrome 3D display headline as the dominant element inside its ornate frame, a smaller detail line below it, thin uppercase micro-text tracking the outer border. " +
      "COLOR: black base with gold/chrome accent only (max 2 dominant colors). " +
      "AVOID: bright cheerful palettes, cluttered center, unreadable ornate text, more than 2 dominant colors.",
  },
  // ── Second pass over C:\claude\genGO\шаблоны — went through every remaining
  //    reference image; these are the additional archetypes that were
  //    genuinely new (real casino ads this time: Handikap, Hugobet, Tombet,
  //    GG, Indibet, SosaBet). ──
  {
    id: "preset41",
    fields: [FIELD_WIN_CALLOUT, FIELD_BONUS_BADGE],
    name: "Слот-символ 777 крупно",
    description: "Гигантский глянцевый слот-символ в свете софитов, техно-акценты",
    gradient: "linear-gradient(135deg,#020617,#0ea5e9,#facc15)",
    examples: [
      "linear-gradient(135deg,#020617,#0ea5e9)",
      "linear-gradient(160deg,#0b1220,#facc15)",
      "linear-gradient(120deg,#0369a1,#fde047)",
      "linear-gradient(140deg,#020617,#38bdf8)",
    ],
    template:
      "Create a premium slot-machine hero-symbol advertisement banner for {SUBJECT}. " +
      "STYLE: a single giant glossy chrome-and-glass slot symbol (e.g. a lucky 7, bell or gem) rendered as a dimensional 3D object, radiant backlight beams, fine tech-particle sparkles, sleek modern casino-tech energy. " +
      "COMPOSITION: the oversized slot symbol dominates the center of the frame as the sole hero element, radial light rays behind it, a bold bonus-percentage badge floating beside it. " +
      "LIGHTING: cool blue rim light with a warm gold key light on the symbol's glossy surfaces, sharp specular highlights. " +
      "TYPOGRAPHY & LAYOUT: bold headline above the symbol, supporting text and CTA below, all inside the central safe zone. " +
      "COLOR: deep navy base with electric blue and gold accents (max 3 dominant colors). " +
      "AVOID: flat lifeless symbol, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset42",
    fields: [FIELD_CASINO_PROP, FIELD_BONUS_BADGE],
    name: "Маскот-король на троне",
    description: "Маскот в короне на троне, монеты, бонус крупным планом",
    gradient: "linear-gradient(135deg,#022c22,#15803d,#facc15)",
    examples: [
      "linear-gradient(135deg,#022c22,#15803d)",
      "linear-gradient(160deg,#052e16,#facc15)",
      "linear-gradient(120deg,#14532d,#fbbf24)",
      "linear-gradient(140deg,#022c22,#22c55e)",
    ],
    template:
      "Create a regal mascot-character advertisement banner for {SUBJECT}. " +
      "STYLE: a charismatic 3D-rendered animal or character mascot dressed in royal regalia (crown, fur-trimmed robe, jewelry) sitting confidently on an ornate gem-studded throne or standing in a commanding pose, surrounded by stacks of gold coins, premium storybook-royalty mood. " +
      "COMPOSITION: the mascot fills the right or center of the frame as the hero; a bold bonus-percentage callout and headline occupy the opposite side; a slim feature/benefit strip runs along the bottom. " +
      "LIGHTING: warm regal spotlight on the mascot and throne, soft glow on the gold coins. " +
      "TYPOGRAPHY & LAYOUT: bold headline stacked to one side, a large bonus figure as a strong accent, short feature strip inside the bottom safe zone. " +
      "COLOR: deep green or navy base with gold accent (max 3 dominant colors). " +
      "AVOID: photorealistic real-brand mascots, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset43",
    fields: [FIELD_CASINO_PROP],
    name: "Промокод на телефоне (флэт)",
    description: "Флэт-цвет фон, промокод на телефоне, кости и фишки",
    gradient: "linear-gradient(135deg,#f97316,#fb923c,#fed7aa)",
    examples: [
      "linear-gradient(135deg,#f97316,#fb923c)",
      "linear-gradient(160deg,#ea580c,#fed7aa)",
      "linear-gradient(120deg,#c2410c,#fdba74)",
      "linear-gradient(140deg,#f97316,#fdba74)",
    ],
    template:
      "Create a clean flat-color promo advertisement banner for {SUBJECT}. " +
      "STYLE: minimal flat-color studio flat-lay — a solid vivid background color with no scene or texture, a phone or card propped up showing a promo code, dice and casino chips arranged neatly beside it with soft studio shadows, bold minimal product-shot energy. " +
      "COMPOSITION: a huge bold flat headline figure (bonus amount) at the top; the phone/promo-code card and the dice/chips flat-lay arranged in the lower half as the hero objects. " +
      "LIGHTING: soft even studio lighting, clean soft shadows beneath each object, no dramatic effects. " +
      "TYPOGRAPHY & LAYOUT: massive bold flat sans-serif headline at the top, a small promo-code label on the card itself, both inside the central safe zone. " +
      "COLOR: one single vivid flat background color + black/white text (max 2 dominant colors). " +
      "AVOID: busy backgrounds, gradients, textures, more than 2 dominant colors, unreadable small text.",
  },
  {
    id: "preset44",
    fields: [FIELD_BONUS_BADGE, FIELD_WIN_CALLOUT],
    name: "Ведущая и карточки игр",
    description: "Ведущая с телефоном и парящими карточками игр вокруг",
    gradient: "linear-gradient(135deg,#020617,#1d4ed8,#38bdf8)",
    examples: [
      "linear-gradient(135deg,#020617,#1d4ed8)",
      "linear-gradient(160deg,#0b1220,#38bdf8)",
      "linear-gradient(120deg,#1e3a8a,#22d3ee)",
      "linear-gradient(140deg,#020617,#2563eb)",
    ],
    template:
      "Create a games-showcase advertisement banner for {SUBJECT}. " +
      "STYLE: an excited presenter holding a phone toward the camera, several glowing game-thumbnail cards fanned out floating around her in the air, a bright glowing ring of light beneath her feet, energetic premium casino-app-launch mood. " +
      "COMPOSITION: the presenter centered holding the phone at chest height; 4-6 floating game-tile cards arranged in an arc around her upper body; a bold bonus-percentage headline anchored at the bottom. " +
      "LIGHTING: cool blue key light with a warm rim light on the presenter, glowing highlights on the floating cards and ring. " +
      "TYPOGRAPHY & LAYOUT: bold bonus headline and CTA along the bottom safe zone, floating cards kept clear of the presenter's face. " +
      "COLOR: deep navy/blue base with one bright accent (max 3 dominant colors). " +
      "AVOID: real branded game titles or logos on the cards, unreadable tiny card text, more than 3 dominant colors, cluttered corners.",
  },
  {
    id: "preset45",
    fields: [FIELD_BONUS_BADGE, FIELD_CASINO_PROP],
    name: "Маскот доставляет бонус",
    description: "Маскот доставляет бонус-посылку через дверной глазок",
    gradient: "linear-gradient(135deg,#022c22,#166534,#4ade80)",
    examples: [
      "linear-gradient(135deg,#022c22,#166534)",
      "linear-gradient(160deg,#052e16,#4ade80)",
      "linear-gradient(120deg,#14532d,#22c55e)",
      "linear-gradient(140deg,#022c22,#16a34a)",
    ],
    template:
      "Create a bonus-delivery advertisement banner for {SUBJECT}. " +
      "STYLE: a friendly 3D-rendered mascot character in a branded jacket and sunglasses delivering a branded gift box, framed through a round door/peephole vignette with a blurred casino floor (slot machines, gaming tables) glowing behind; a branded delivery van visible in the background; playful premium mood. " +
      "COMPOSITION: the mascot holding the gift box fills the center of the round frame; a bold glowing bonus-percentage badge sits to one side; a slim feature-icon strip runs along the very bottom outside the round frame. " +
      "LIGHTING: warm interior glow from the casino floor behind, soft rim light on the mascot, subtle vignette darkening the round frame's edge. " +
      "TYPOGRAPHY & LAYOUT: a short punchy headline (e.g. announcing a delivery/gift) near the bottom of the frame, a bold bonus figure as the accent, feature-icon strip and CTA in the bottom safe zone. " +
      "COLOR: dark base with one bright accent color for the glow and badges (max 3 dominant colors). " +
      "AVOID: photorealistic real-brand mascots, unreadable text, cluttered corners, more than 3 dominant colors.",
  },
  {
    id: "preset46",
    fields: [FIELD_CASINO_PROP, FIELD_BONUS_BADGE],
    name: "Приз в витрине + промокод",
    description: "Приз в стеклянной витрине, промокод-баннер, свет подиума",
    gradient: "linear-gradient(135deg,#0b0b0f,#f97316,#1c1917)",
    examples: [
      "linear-gradient(135deg,#0b0b0f,#f97316)",
      "linear-gradient(160deg,#1c1917,#fb923c)",
      "linear-gradient(120deg,#0b0b0f,#ea580c)",
      "linear-gradient(140deg,#1c1917,#f97316)",
    ],
    template:
      "Create a museum-display prize advertisement banner for {SUBJECT}. " +
      "STYLE: a glossy 3D glass-and-metal display case on a lit pedestal presenting a premium prize (a coin, chip or trophy) under dramatic museum-style spotlighting, subtle floor reflections, a bold promo-code banner tag above the case, a glowing runway-text strip along the ground. " +
      "COMPOSITION: one or two display cases centered as the hero, pedestal bases anchored to the ground; the promo-code banner sits above them; the glowing floor text runs along the very bottom edge. " +
      "LIGHTING: dramatic spotlight from above each case, soft reflections on the pedestal surface, dark surrounding vignette. " +
      "TYPOGRAPHY & LAYOUT: the promo-code/headline banner is the dominant text element near the top, the glowing bottom strip is a secondary accent, both inside the central safe zone. " +
      "COLOR: near-black base with one bright accent color (max 3 dominant colors). " +
      "AVOID: cluttered background, unreadable text, more than 3 dominant colors, flat lifeless case.",
  },
  // preset47–preset101 — third batch (Sep 2026), see src/lib/presetsBatch3.ts.
  ...PRESETS_BATCH_3,
  // preset102–preset194 — fourth batch (Nov 2026), see src/lib/presetsBatch4.ts.
  ...PRESETS_BATCH_4,
];

// Generated 3:2 preview banners live in public/previews/<id>.webp —
// scripts/gen-previews.mjs writes PNGs, scripts/optimize-previews.mjs turns
// them into 768px WebP (run it after every generation batch). Presets without
// a file keep their gradient fallback.
for (const p of PRESETS) {
  if (!p.preview) p.preview = `/previews/${p.id}.webp`;
}

// Templates grouped into categories. Each category is an accordion: collapsed
// shows just "Label (N)" + chevron; expanding reveals a grid of all its
// templates so the user consciously picks one (no implicit default preview).
type Category = {
  id: string;
  label: string;
  presetIds: string[];
};

export const CATEGORIES: Category[] = [
  {
    id: "gambling",
    label: "Gambling",
    presetIds: [
      "preset1",
      "preset2",
      "preset6",
      "preset7",
      "preset8",
      "preset9",
      "preset10",
      "preset11",
      "preset12",
      "preset15",
      "preset3",
      "preset20",
      "preset25",
      "preset36",
      "preset38",
      "preset40",
      "preset41",
      "preset42",
      "preset43",
      "preset44",
      "preset45",
      "preset46",
      "preset47", "preset48", "preset49", "preset50", "preset51", "preset52", "preset53", "preset54", "preset56", "preset57", "preset58", "preset60", "preset61", "preset62", "preset63", "preset64", "preset66", "preset67", "preset68", "preset69", "preset70", "preset72", "preset73", "preset74", "preset75", "preset77", "preset78", "preset80", "preset83", "preset84", "preset85", "preset87", "preset88", "preset89", "preset90", "preset91", "preset93", "preset94", "preset95", "preset96", "preset97", "preset98", "preset99", "preset100", "preset101",
      ...BATCH_4_GAMBLING_IDS,
    ],
  },
  {
    id: "sport",
    label: "Sport",
    presetIds: [
      "preset4",
      "preset5",
      "preset13",
      "preset26",
      "preset27",
      "preset28",
      "preset29",
      "preset30",
      "preset31",
      "preset32",
      "preset33",
      "preset35",
      "preset14",
      "preset16",
      "preset17",
      "preset18",
      "preset19",
      "preset23",
      "preset24",
      "preset37",
      "preset39",
      "preset59", "preset55", "preset65", "preset71", "preset76", "preset79", "preset81", "preset82", "preset86", "preset92",
      ...BATCH_4_SPORT_IDS,
    ],
  },
];

const PRESET_BY_ID = new Map(PRESETS.map((p) => [p.id, p]));

type Props = {
  value: string;
  onChange: (id: string) => void;
};

// Two gallery layouts, picked via the "Вид" toggle:
// - "grid2": 2-per-row, thumbnail + truncated name (compact default).
// - "grid1": 1-per-row, bigger thumbnail + full (non-truncated) name.
// (A third "list" row layout — small thumbnail + full description inline —
// was tried and dropped: not wanted, full description stays tooltip-only.)
type PresetLayout = "grid2" | "grid1";

function PresetTile({
  preset,
  selected,
  onSelect,
  layout,
}: {
  preset: Preset;
  selected: boolean;
  onSelect: () => void;
  layout: PresetLayout;
}) {
  const t = useT();
  const pt = usePresetText();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onSelect}
          className={`group relative flex flex-col gap-1.5 overflow-hidden rounded-lg border p-1.5 text-left transition ${
            selected
              ? "border-accent-green shadow-[0_0_30px_rgba(198,255,61,0.16)]"
              : "border-border hover:bg-[var(--bg-surface-hover)]"
          }`}
        >
          <div
            className={`w-full rounded-md bg-cover bg-center ${
              layout === "grid1" ? "aspect-[16/10]" : "aspect-[4/3]"
            }`}
            style={
              preset.preview
                ? { backgroundImage: `url(${preset.preview})` }
                : { background: preset.gradient }
            }
          />
          <p className={`text-xs font-medium ${layout === "grid1" ? "" : "truncate"}`}>
            {pt.name(preset)}
          </p>
          {preset.isNew && !selected && (
            <span className="absolute left-1.5 top-1.5 rounded-full bg-accent-green px-1.5 py-0.5 text-[9px] font-semibold uppercase leading-none tracking-wide text-on-accent">
              {t("banner.presets.new")}
            </span>
          )}
          {selected && (
            <span className="absolute right-1.5 top-1.5 rounded-full bg-accent-green p-0.5 text-on-accent">
              <Check size={10} />
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[220px] text-left">
        <p className="font-medium">{pt.name(preset)}</p>
        <p className="mt-0.5 text-muted-foreground">{pt.desc(preset)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

// One thumbnail in the collapsed rail. No name label — there's no room at
// 72px, so the tooltip carries the name/description instead.
function RailTile({
  preset,
  selected,
  onSelect,
}: {
  preset: Preset;
  selected: boolean;
  onSelect: () => void;
}) {
  const pt = usePresetText();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected ? "true" : undefined}
          className={`relative w-12 shrink-0 overflow-hidden rounded-lg border p-0.5 transition ${
            selected
              ? "border-accent-green shadow-[0_0_20px_rgba(198,255,61,0.16)]"
              : "border-transparent hover:border-border"
          }`}
        >
          <div
            className="aspect-[4/3] w-full rounded-md bg-cover bg-center"
            style={
              preset.preview
                ? { backgroundImage: `url(${preset.preview})` }
                : { background: preset.gradient }
            }
          />
          {selected ? (
            <span className="absolute right-0.5 top-0.5 rounded-full bg-accent-green p-0.5 text-on-accent">
              <Check size={8} />
            </span>
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" className="max-w-[220px] text-left">
        <p className="font-medium">{pt.name(preset)}</p>
        <p className="mt-0.5 text-muted-foreground">{pt.desc(preset)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

// Search + category filtering live on the full-page catalog
// (/banner/templates, see BannerTemplateCatalog). This in-editor sidebar only
// switches between templates and links back to the catalog.
export const BANNER_TEMPLATES_ROUTE = "/banner/templates";

export function PresetSidebar({ value, onChange }: Props) {
  const t = useT();
  // Каталог общий: из «Слоёв» он должен вернуть в «Слои», а не в баннер-генератор.
  const pathname = usePathname();
  const templatesHref = pathname?.startsWith("/banner-layers") ? "/banner-layers/templates" : BANNER_TEMPLATES_ROUTE;
  // Which category tab is showing. Opens on the tab that contains the
  // selected template, so coming from the catalog shows the right group.
  const [activeTab, setActiveTab] = useState<string>(
    () => CATEGORIES.find((c) => c.presetIds.includes(value))?.id ?? CATEGORIES[0]?.id ?? "",
  );
  const [viewMode, setViewMode] = useState<PresetLayout>("grid2");
  // Desktop-only collapse: folds the picker into a narrow rail that still
  // shows WHICH template is selected (thumbnail + check), so the settings /
  // result columns get the width back without losing that context. Mobile
  // keeps the full picker — there it's its own full-screen tab.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem("dw_templates_collapsed") === "1");
    } catch {
      /* ignore */
    }
  }, []);
  const toggleCollapsed = () =>
    setCollapsed((c) => {
      const next = !c;
      try {
        window.localStorage.setItem("dw_templates_collapsed", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });

  // For each category, resolve its presets (in defined order). Categories
  // with nothing in them are hidden entirely.
  const groups = useMemo(
    () =>
      CATEGORIES.map((cat) => ({
        ...cat,
        presets: cat.presetIds
          .map((id) => PRESET_BY_ID.get(id))
          .filter((p): p is Preset => Boolean(p)),
      })).filter((cat) => cat.presets.length > 0),
    [],
  );

  const activeGroup = groups.find((g) => g.id === activeTab) ?? groups[0];
  // Shown in the collapsed rail.
  const selectedPreset = PRESET_BY_ID.get(value) ?? null;
  // Rail strip: every OTHER template, in the same category order as the
  // expanded gallery (the selected one is pinned above it).
  const railPresets = useMemo(
    () =>
      CATEGORIES.flatMap((cat) =>
        cat.presetIds
          .map((id) => PRESET_BY_ID.get(id))
          .filter((p): p is Preset => Boolean(p) && p!.id !== value),
      ),
    [value],
  );

  return (
    <TooltipProvider delayDuration={200}>
    <aside
      className={`flex w-full min-w-0 flex-col overflow-hidden border-border bg-panel max-lg:h-[calc(100dvh-4rem)] lg:h-full lg:rounded-2xl lg:border ${
        collapsed
          ? "lg:w-[72px] lg:min-w-0 lg:flex-none"
          : "lg:w-auto lg:min-w-[220px] lg:flex-[2]"
      }`}
    >
      {/* Collapsed rail (desktop only) — expand button, the selected template
          pinned on top (so it's always visible without scrolling), then every
          other template below as a scrollable strip, so you can switch without
          expanding the picker at all. */}
      {collapsed ? (
        <div className="hidden min-h-0 lg:flex lg:flex-col lg:items-center lg:py-3">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={t("banner.presets.expand")}
            title={t("banner.presets.expand")}
            className="mb-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
          >
            <PanelLeftOpen className="h-5 w-5" />
          </button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href={templatesHref}
                aria-label={t("banner.presets.toCatalog")}
                className="mb-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
              >
                <LayoutGrid className="h-5 w-5" />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right">{t("banner.presets.toCatalog")}</TooltipContent>
          </Tooltip>
          {selectedPreset ? (
            <div className="mb-2 shrink-0 border-b border-border pb-3">
              <RailTile preset={selectedPreset} selected onSelect={() => onChange(selectedPreset.id)} />
            </div>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto">
            {railPresets.map((p) => (
              <RailTile key={p.id} preset={p} selected={false} onSelect={() => onChange(p.id)} />
            ))}
          </div>
        </div>
      ) : null}

      <div
        className={`flex min-h-0 flex-1 flex-col ${collapsed ? "lg:hidden" : ""}`}
      >
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <h2 className="flex-1 ds-h4">{t("banner.app.tabTemplates")}</h2>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={t("banner.presets.collapse")}
          title={t("banner.presets.collapse")}
          className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-white/5 hover:text-foreground lg:flex"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>
      {/* Where the search box used to be: the way back to the full-page
          catalog (the only place with search + filters now). */}
      <div className="px-4 pb-2 pt-2">
        <Link
          href={templatesHref}
          className="flex h-12 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground transition hover:border-accent-green/40 hover:bg-white/5"
        >
          <ArrowLeft size={16} className="shrink-0 text-accent-green" />
          <span className="min-w-0 flex-1 truncate">{t("banner.presets.toCatalog")}</span>
        </Link>
      </div>
      <div className="flex items-center gap-1.5 px-4 pb-1.5 pt-2">
        <span className="ds-caption shrink-0">{t("banner.presets.view")}</span>
        <div className="ml-auto flex rounded-lg border border-border p-0.5">
          {(
            [
              ["grid2", t("banner.presets.grid2"), Grid2x2],
              ["grid1", t("banner.presets.grid1"), Square],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              aria-label={label}
              aria-pressed={viewMode === id}
              title={label}
              className={`flex items-center justify-center rounded-md px-2 py-1 transition ${
                viewMode === id
                  ? "bg-white/10 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon size={14} />
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-2">
        {groups.length > 0 && (
          <>
            {/* Category tabs — Gambling / Sport / etc. Exactly one showing at
                a time, always expanded (no accordion click needed to see
                templates).
                One bordered strip split into equal segments (same
                segmented-control pattern as the "Вид" toggle above) reads
                as tabs and always fits, instead of separate pill buttons
                that can overflow/wrap at the sidebar's real width. */}
            <div className="mb-2.5 flex rounded-lg border border-border p-0.5">
              {groups.map((cat) => {
                const isActive = activeGroup?.id === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveTab(cat.id)}
                    aria-selected={isActive}
                    className={`flex flex-1 items-center justify-center gap-1 truncate rounded-md px-2 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[var(--lime-tint)] text-accent-green"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {cat.label}
                    <span className={isActive ? "font-normal text-accent-green/70" : "font-normal text-muted-foreground"}>
                      ({cat.presets.length})
                    </span>
                  </button>
                );
              })}
            </div>
            {activeGroup && (
              <div
                className={`grid gap-2 ${
                  viewMode === "grid1" ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                {activeGroup.presets.map((p) => (
                  <PresetTile
                    key={p.id}
                    preset={p}
                    selected={value === p.id}
                    onSelect={() => onChange(p.id)}
                    layout={viewMode}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
      </div>
    </aside>
    </TooltipProvider>
  );
}
