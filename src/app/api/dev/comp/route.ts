// DEV ONLY: стенд композиций (/dev/compositions) сохраняет сюда результаты прогонов —
// public/_dev_comp/<name>, чтобы пересобирать раскладку без новой генерации.
// В production не отвечает.
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

const DIR = path.join(process.cwd(), "public", "_dev_comp");
const dev = () => process.env.NODE_ENV === "development";

export async function GET() {
  if (!dev()) return new Response("Not found", { status: 404 });
  const files = await readdir(DIR).catch(() => [] as string[]);
  return Response.json({ files: files.sort() });
}

export async function POST(request: Request) {
  if (!dev()) return new Response("Not found", { status: 404 });
  const { name, data, dataUrl } = (await request.json()) as { name?: string; data?: unknown; dataUrl?: string };
  if (!name || !/^[\w.-]{1,80}$/.test(name)) return Response.json({ error: "bad name" }, { status: 400 });
  await mkdir(DIR, { recursive: true });
  if (dataUrl) {
    const comma = dataUrl.indexOf(",");
    if (comma < 0 || !/^data:image\/(png|jpeg|webp);base64$/.test(dataUrl.slice(0, comma)))
      return Response.json({ error: "bad image" }, { status: 400 });
    await writeFile(path.join(DIR, name), Buffer.from(dataUrl.slice(comma + 1), "base64"));
  } else {
    await writeFile(path.join(DIR, name), JSON.stringify(data));
  }
  return Response.json({ ok: true });
}
