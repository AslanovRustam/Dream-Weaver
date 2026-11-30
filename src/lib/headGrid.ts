// Где на подложке голова героя (сервер): зрение по сетке. Координаты «на глаз» у модели
// съезжают (вместо головы — весь торс), а в какой клетке макушка и подбородок, она видит.
import sharp from "sharp";

import { digit } from "./logoSpot";
import { extractUsage, recordUsage } from "./usage";

const MODEL = "gpt-5.4-mini";
const N = 10;

const SYSTEM = [
  `The image has a ${N}x${N} grid drawn over it. Columns are numbered 1..${N} left to right (yellow numbers along the top), rows 1..${N} top to bottom (cyan numbers along the left edge).`,
  "For EVERY character (person, mascot, cartoon, animal, god) report the HEAD ONLY: from the top of the hair / hat / crown / horns down to the chin, from ear to ear.",
  "Do NOT include the neck, shoulders, torso, hands or objects held in front of the body.",
  "top: row number where the top of the hair is; chin: row number where the chin is; left / right: column numbers of the two sides of the head.",
  "Use one decimal for the position inside the cell: 4.0 = the upper / left line of cell 4, 4.5 = its middle, 4.9 = almost the next line.",
  'Return strict JSON: {"heads": [{"top": number, "chin": number, "left": number, "right": number}]}; an empty list when there are no characters.',
].join("\n");

/** Копия картинки с сеткой и номерами. */
export async function gridSheet(image: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(image).resize(1024, 1024, { fit: "inside" }).toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const cw = W / N, ch = H / N;
  const s = Math.max(4, Math.min(cw, ch) * 0.15);
  const num = (n: number, x: number, y: number, color: string) => {
    const ds = String(n).split("").map(Number);
    const w = s * 1.7 * ds.length + s * 0.6;
    return (
      `<rect x="${x}" y="${y}" width="${w}" height="${s * 3}" fill="${color}"/>` +
      ds.map((d, i) => digit(d, x + s * 0.6 + i * s * 1.7, y + s * 0.5, s)).join("")
    );
  };
  const parts: string[] = [];
  for (let i = 1; i < N; i++)
    for (const [c, sw] of [["#000", 3], ["#fff", 1.5]] as const)
      parts.push(`<path d="M${cw * i} 0V${H}M0 ${ch * i}H${W}" stroke="${c}" stroke-opacity=".6" stroke-width="${sw}"/>`);
  for (let i = 0; i < N; i++) {
    parts.push(num(i + 1, cw * (i + 0.5) - s, 2, "#ffe600"));
    parts.push(num(i + 1, 2, ch * (i + 0.5) - s * 1.5, "#00e5ff"));
    // Повтор у правого края: по строкам удобнее считать с обеих сторон.
    parts.push(num(i + 1, W - s * 4.4, ch * (i + 0.5) - s * 1.5, "#00e5ff"));
  }
  return sharp(data)
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${parts.join("")}</svg>`) }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

/** Головы героев — рамки в долях кадра; null — зрение не ответило. */
export async function findHeads(
  image: Buffer,
  apiKey: string,
  userId: string,
): Promise<[number, number, number, number][] | null> {
  try {
    const sheet = await gridSheet(image);
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${sheet.toString("base64")}`, detail: "high" } }],
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const data = await res.json();
    if (!res.ok) return null;
    await recordUsage(userId, { model: MODEL, feature: "head-grid", type: "llm", ...extractUsage(data, MODEL) });
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
      heads?: { top?: unknown; chin?: unknown; left?: unknown; right?: unknown }[];
    };
    return (parsed.heads ?? [])
      .map((h) => [h.left, h.top, h.right, h.chin].map((v) => Math.min(1, Math.max(0, (Number(v) - 1) / N))))
      .filter((b) => b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1])
      .map(([x, y, r, b]): [number, number, number, number] => [x, y, r - x, b - y]);
  } catch {
    return null;
  }
}
