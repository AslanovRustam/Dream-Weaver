// Своё у каждой механики в простом режиме: примеры ТЗ и решения, которые нужны
// и форме (apply), и плану с ценой (строки до запуска) — считаются из плана одинаково.
import { tzExample, type TzExample } from "@/components/simple/TzInputBox";
import type { MatchSport, PrizeType } from "@/lib/matchLogic";
import { matchPrize, matchSport } from "./match";
import { offerParts, type MechanicPlan } from "./plan";

export const MECHANIC_EXAMPLES: Record<"wheel" | "slot" | "crash" | "match", TzExample[]> = {
  wheel: ["deposit", "halloween", "march8"].map((id) => tzExample(`simple.examples.wheel.${id}`)),
  slot: ["freespins", "xmas", "brazil"].map((id) => tzExample(`simple.examples.slot.${id}`)),
  crash: ["rocket", "plane", "uzbekistan"].map((id) => tzExample(`simple.examples.crash.${id}`)),
  match: ["ucl", "hockey", "ufc"].map((id) => tzExample(`simple.examples.match.${id}`)),
};

/** Слот: выигрыши по попыткам — части оффера дословно; без оффера — бонус от копирайтера. */
export function slotAttempts(p: MechanicPlan): string[] {
  const parts = offerParts(p.offer);
  return parts.length ? parts : [p.scene.win || ""];
}

/** Матч: команды, событие, вид спорта, приз — из плана. */
export function matchDecisions(p: MechanicPlan, cur: { sport: MatchSport }) {
  const home = (p.scene.home ?? "").trim();
  const away = (p.scene.away ?? "").trim();
  const prize: { type: PrizeType; amount: string; currency: string } | null = matchPrize(p.offer);
  return {
    teams: home && away ? { home, away } : null,
    event: (p.scene.event ?? "").trim(),
    sport: matchSport(`${p.scene.sport ?? ""} ${p.u.job.summary} ${home} ${away}`, cur.sport),
    prize,
    terms: (p.scene.terms ?? "").trim(),
  };
}
