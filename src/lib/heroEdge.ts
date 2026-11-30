// Срезы персонажа: на вырезке рука или плечо упирается в край картинки, и внутри баннера
// виден ровный вертикальный срез. Короткий срез (кисть, локоть) скругляем дугой — он читается
// как обычный контур; длинный (плечо, корпус) гасим к краю. Низ не трогаем: персонаж стоит
// на нижнем крае баннера.

export type HeroCuts = { left: boolean; right: boolean };

/** Порог «персонаж есть» и доля высоты, с которой срез считается длинным. */
const SOLID = 60;
const LONG = 0.32;

/** Срезы по строкам левого или правого края: [y0, y1). */
function runs(d: Uint8ClampedArray | Uint8Array, w: number, h: number, right: boolean): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let y = 0; y <= h; y++) {
    const on = y < h && d[(y * w + (right ? w - 1 : 0)) * 4 + 3] > SOLID;
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      out.push([start, y]);
      start = -1;
    }
  }
  // Точка касания обрезанной по контуру вырезки — не срез.
  return out.filter(([a, b]) => b - a >= Math.max(8, h * 0.04));
}

/** Правит альфу на месте; возвращает, с каких сторон остался длинный срез. null — срезов нет. */
export function softenHeroCuts(d: Uint8ClampedArray | Uint8Array, w: number, h: number): HeroCuts | null {
  const cuts: HeroCuts = { left: false, right: false };
  let hit = false;
  for (const right of [false, true]) {
    for (const [a, b] of runs(d, w, h, right)) {
      hit = true;
      const len = b - a;
      const mid = (a + b) / 2;
      // До нижнего угла: вниз срез продолжается за край баннера, закруглять там нечего.
      const toBottom = b >= h - 2;
      const long = len > h * LONG;
      if (long) cuts[right ? "right" : "left"] = true;
      const scale = (k: number, x: number, y: number) => {
        const i = (y * w + (right ? w - 1 - x : x)) * 4 + 3;
        d[i] = Math.round(d[i] * k);
      };
      if (long || toBottom) {
        // Мягкий край; у концов среза сходит на нет, чтобы не было ступеньки.
        const band = Math.min(w * 0.06, len * 0.25);
        const tail = Math.max(4, band);
        for (let y = Math.max(0, Math.floor(a - tail)); y < Math.min(h, b + tail); y++) {
          const t = y < a ? 1 - (a - y) / tail : y >= b ? 1 - (y - b) / tail : 1;
          const bw = band * t;
          for (let x = 0; x < bw; x++) {
            const u = (x + 0.5) / bw;
            scale(u * u * (3 - 2 * u), x, y);
          }
        }
        continue;
      }
      // Дуга: посередине касается края, концами садится на живой контур выше и ниже среза —
      // встык, без ступеньки.
      const contour = (y: number) => {
        for (let x = 0; x < w; x++) if (d[(y * w + (right ? w - 1 - x : x)) * 4 + 3] > SOLID) return x;
        return w;
      };
      const anchor = (from: number, dir: 1 | -1) => {
        let y = from;
        let x = 0;
        for (let m = 0; m < len * 0.3; m++) {
          const yy = from + dir * m;
          if (yy < 0 || yy >= h) break;
          const c = contour(yy);
          if (c > len * 0.1) break;
          [y, x] = [yy, c];
        }
        return { y, x };
      };
      const top = anchor(a, -1);
      const bot = anchor(b - 1, 1);
      const feather = Math.max(1.5, w * 0.003);
      for (let y = top.y; y <= bot.y; y++) {
        const end = y < mid ? top : bot;
        const t = (y - mid) / (end.y - mid || 1);
        const edge = end.x * t * t;
        for (let x = 0; x < Math.min(w, edge + feather); x++) {
          const k = Math.max(0, Math.min(1, (x + 0.5 - edge + feather) / (2 * feather)));
          if (k < 1) scale(k, x, y);
        }
      }
    }
  }
  return hit ? cuts : null;
}
