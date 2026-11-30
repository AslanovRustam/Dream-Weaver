/**
 * High-level storage layer. Path generation + URL building + image upload.
 * Sits on top of uploader.ts.
 *
 * Layout on the FTP server:
 *   /public_html/dream-weaver/{userIdShort}/{YYYY-MM}/{publicId}_{YYYYMMDD}_{random}.{ext}
 *
 * - userIdShort: first 8 chars of the auth.users.id (UUID) — enough to
 *   keep users isolated without leaking the full ID in URLs.
 * - publicId: separate uuid stored on generations.public_id, never the
 *   serial generations.id (which would leak activity volume).
 * - random suffix: 8 chars, anti-guess (URLs are public — see HANDOVER §5).
 */
import { createHash, randomBytes } from "node:crypto";
import { uploadFile, deleteFiles } from "./uploader";

// asset — результаты серверной очереди: фон, персонажи и иконки лендинга.
export type ImageKind = "master" | "resize" | "asset";
export type ImageFormat = "png" | "jpg";

export interface UploadResult {
  url: string;
  ftpPath: string;
  filename: string;
}

function getBasePath(): string {
  const p = process.env.FTP_BASE_PATH;
  if (!p) throw new Error("FTP_BASE_PATH must be set");
  return p.replace(/\/+$/, "");
}

function getBaseUrl(): string {
  const u = process.env.FTP_BASE_URL;
  if (!u) throw new Error("FTP_BASE_URL must be set");
  return u.replace(/\/+$/, "");
}

function shortUserId(userId: string): string {
  return userId.replace(/-/g, "").slice(0, 8);
}

function monthFolder(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}

function dateStamp(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
}

function randomSuffix(): string {
  return randomBytes(4).toString("hex");
}

export interface BuildPathArgs {
  userId: string;
  publicId: string;
  kind: ImageKind;
  format: ImageFormat;
  width?: number;
  height?: number;
}

export function buildPath(args: BuildPathArgs): { ftpPath: string; url: string; filename: string } {
  const base = getBasePath();
  const baseUrl = getBaseUrl();
  const user = shortUserId(args.userId);
  const month = monthFolder();
  const date = dateStamp();
  const suffix = randomSuffix();

  const dims = args.width && args.height ? `_${args.width}x${args.height}` : "";
  const filename = `${args.kind}_${args.publicId}_${date}${dims}_${suffix}.${args.format}`;

  const ftpPath = `${base}/${user}/${month}/${filename}`;
  const url = `${baseUrl}/${user}/${month}/${filename}`;

  return { ftpPath, url, filename };
}

/**
 * Upload an image buffer to FTP. Returns URL + path + filename.
 * Callers store these in generations.{image_url, ftp_path, filename}.
 */
export async function uploadImage(buffer: Buffer, args: BuildPathArgs): Promise<UploadResult> {
  const { ftpPath, url, filename } = buildPath(args);
  await uploadFile(buffer, ftpPath);
  return { url, ftpPath, filename };
}

/**
 * Слой баннера (подложка, фон, персонаж, слово-надпись): путь — хеш содержимого.
 * Ссылки лежат в манифесте карточки (form_snapshot.banner_layers); повторная
 * загрузка того же слоя не плодит копий.
 */
export async function uploadLayerAsset(buffer: Buffer, format: ImageFormat): Promise<{ url: string }> {
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 40);
  const file = `${hash}.${format}`;
  await uploadFile(buffer, `${getBasePath()}/layers/${file}`);
  return { url: `${getBaseUrl()}/layers/${file}` };
}

/**
 * Картинка для письма: путь — хеш содержимого.
 *
 * Письмо уходит на почтовый сервис и живёт в ящиках годами, поэтому картинки
 * в нём — публичные ссылки, а не base64 (его Gmail и Outlook не показывают).
 * Адрес по хешу делает загрузку идемпотентной: одно и то же лого или значок
 * магазина из сотни писем лежит одним файлом, и повторная выгрузка письма не
 * плодит копий. Хеш длинный — по адресу картинку не угадать.
 */
export async function uploadEmailAsset(buffer: Buffer, format: ImageFormat): Promise<{ url: string }> {
  const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 40);
  const file = `${hash}.${format}`;
  await uploadFile(buffer, `${getBasePath()}/email/${file}`);
  return { url: `${getBaseUrl()}/email/${file}` };
}

/**
 * Delete all files of a card from FTP. Used by retention cron and
 * by hard-delete after grace period.
 */
export async function deleteCardFiles(ftpPaths: string[]): Promise<void> {
  await deleteFiles(ftpPaths);
}

/**
 * Decode a data URL (data:image/png;base64,...) into a Buffer + format.
 * Generation handlers receive images as base64 strings — this is the bridge.
 */
export function decodeDataUrl(dataUrl: string): { buffer: Buffer; format: ImageFormat } {
  // Регулярку — только на заголовок: `(.+)$` по телу в несколько МБ падала с
  // «Maximum call stack size exceeded», и большой мастер не попадал в Историю.
  const comma = dataUrl.indexOf(",");
  const match = comma > 0 ? /^data:image\/(png|jpe?g|webp);base64$/i.exec(dataUrl.slice(0, comma)) : null;
  if (!match) {
    // Fallback: treat as plain base64, assume PNG
    return { buffer: Buffer.from(dataUrl, "base64"), format: "png" };
  }
  const ext = match[1].toLowerCase();
  const format: ImageFormat = ext === "png" ? "png" : "jpg";
  return { buffer: Buffer.from(dataUrl.slice(comma + 1), "base64"), format };
}

/**
 * Видеоролик (MP4) раздела «Видеореклама»: путь как у картинок пользователя —
 * своя папка и месяц, имя со случайным хвостом (ссылки публичные).
 */
export async function uploadVideo(buffer: Buffer, userId: string, publicId: string): Promise<UploadResult> {
  const filename = `video_${publicId}_${dateStamp()}_${randomSuffix()}.mp4`;
  const rel = `${shortUserId(userId)}/${monthFolder()}/${filename}`;
  const ftpPath = `${getBasePath()}/${rel}`;
  await uploadFile(buffer, ftpPath);
  return { url: `${getBaseUrl()}/${rel}`, ftpPath, filename };
}

/** Ссылка ведёт в наше хранилище (туда, куда пишет FTP)? */
export function isStorageUrl(url: string): boolean {
  try {
    return url.startsWith(`${getBaseUrl()}/`);
  } catch {
    return false;
  }
}
