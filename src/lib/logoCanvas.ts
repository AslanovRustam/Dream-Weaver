// Логотип из файла на канвасе (браузер): та же геометрия, что у сервера (logoComposite.ts).
import {
  inkBox,
  plateBox,
  plateRadius,
  PLATE_FILL,
  SHADOW_FILL,
  shadowBlur,
  type Frac,
  type LogoLayer,
  type LogoTreat,
} from "./logoLayer";

async function load(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** Мастер без логотипа: на место знака — пиксели, которые под ним были. Не вышло — сам мастер. */
export async function stripLogo(
  master: string,
  layer: Pick<LogoLayer, "patch" | "patchBox"> | null | undefined,
): Promise<string> {
  if (!layer?.patch || !layer.patchBox || !master.startsWith("data:")) return master;
  try {
    const [m, p] = await Promise.all([load(master), load(layer.patch)]);
    const c = document.createElement("canvas");
    c.width = m.naturalWidth;
    c.height = m.naturalHeight;
    const g = c.getContext("2d")!;
    g.drawImage(m, 0, 0);
    const b = layer.patchBox;
    g.drawImage(
      p,
      Math.round(b.x * c.width),
      Math.round(b.y * c.height),
      Math.round(b.w * c.width),
      Math.round(b.h * c.height),
    );
    return c.toDataURL("image/jpeg", 0.93);
  } catch {
    return master;
  }
}

/** Знак в рамке b (пиксели) — с тенью или подложкой. */
export function drawLogo(
  g: CanvasRenderingContext2D,
  img: CanvasImageSource,
  b: { x: number; y: number; w: number; h: number },
  treat: LogoTreat,
) {
  g.save();
  if (treat.kind === "plate") {
    const p = plateBox(b, 1, 1);
    g.fillStyle = PLATE_FILL[treat.tone];
    g.beginPath();
    g.roundRect(p.x, p.y, p.w, p.h, plateRadius(p.w, p.h));
    g.fill();
  } else if (treat.kind === "shadow") {
    g.shadowColor = SHADOW_FILL[treat.tone];
    g.shadowBlur = shadowBlur(b.h) * 1.4;
  }
  g.imageSmoothingQuality = "high";
  g.drawImage(img, b.x, b.y, b.w, b.h);
  g.restore();
}

/** Логотип мастера отдельной вырезкой — для пересборки: рамка вместе с тенью/подложкой. */
export async function logoPiece(
  src: string,
  box: Frac,
  treat: LogoTreat,
  W: number,
  H: number,
): Promise<{ box: Frac; src: string }> {
  const img = await load(src);
  const ink = inkBox(box, treat, W, H);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(ink.w * W));
  c.height = Math.max(1, Math.round(ink.h * H));
  const g = c.getContext("2d")!;
  drawLogo(
    g,
    img,
    { x: (box.x - ink.x) * W, y: (box.y - ink.y) * H, w: box.w * W, h: box.h * H },
    treat,
  );
  return { box: ink, src: c.toDataURL("image/png") };
}
