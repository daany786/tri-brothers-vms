import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const UPLOAD_ROOT = path.join(process.env.VMS_DATA_DIR || process.cwd(), "uploads");

const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);

export function isAllowedAttachment(mimeType: string) {
  return ALLOWED_MIME.has(mimeType);
}

export async function saveUpload(file: File, folder = "attachments") {
  if (!isAllowedAttachment(file.type)) {
    throw new Error("Only PDF, JPG, JPEG, and PNG files are allowed.");
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error("File is larger than 12MB.");
  }

  const ext = extensionFor(file.type, file.name);
  const key = `${folder}/${randomUUID()}${ext}`;
  const fullPath = path.join(UPLOAD_ROOT, key);
  await mkdir(path.dirname(fullPath), { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(fullPath, buffer);

  return {
    storageKey: key,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  };
}

export async function readUpload(storageKey: string) {
  const fullPath = path.join(UPLOAD_ROOT, storageKey);
  return readFile(fullPath);
}

export function absoluteUploadPath(storageKey: string) {
  return path.join(UPLOAD_ROOT, storageKey);
}

export async function deleteUpload(storageKey: string) {
  try {
    await unlink(path.join(UPLOAD_ROOT, storageKey));
  } catch {
    // ignore missing files
  }
}

function extensionFor(mimeType: string, originalName: string) {
  if (mimeType === "application/pdf") return ".pdf";
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return ".jpg";
  const ext = path.extname(originalName);
  return ext || "";
}
