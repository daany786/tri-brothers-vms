const DB_NAME = "vms-pdf-folder";
const STORE = "handles";
const KEY = "directory";

export type SavePdfMode = "folder" | "download" | "cancelled" | "blocked";

export function pdfFileName(journalNumber: string) {
  const clean = journalNumber.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${clean || "voucher"}.pdf`;
}

export function pdfRangeFileName(startNumber: string, endNumber: string) {
  if (startNumber === endNumber) return pdfFileName(startNumber);
  const start = startNumber.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "start";
  const end = endNumber.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "end";
  return `${start} - ${end}.pdf`;
}

function fallbackDownload(blob: Blob, fileName: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function isBlockedLocationError(error: unknown) {
  if (!(error instanceof Error)) return false;
  if (isAbort(error)) return false;
  const name = error.name;
  const msg = error.message.toLowerCase();
  return (
    name === "NotAllowedError" ||
    name === "SecurityError" ||
    name === "NotFoundError" ||
    name === "InvalidStateError" ||
    name === "TypeError" ||
    msg.includes("system") ||
    msg.includes("not allowed") ||
    msg.includes("permission") ||
    msg.includes("access") ||
    msg.includes("cannot") ||
    msg.includes("denied")
  );
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getStoredDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function storeDirectory(handle: FileSystemDirectoryHandle) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(handle, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStoredDirectory() {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* ignore */
  }
}

async function ensurePermission(handle: FileSystemDirectoryHandle) {
  const withPerm = handle as FileSystemDirectoryHandle & {
    queryPermission?: (opts: { mode: string }) => Promise<PermissionState>;
    requestPermission?: (opts: { mode: string }) => Promise<PermissionState>;
  };
  if (withPerm.queryPermission) {
    const current = await withPerm.queryPermission({ mode: "readwrite" });
    if (current === "granted") return true;
  }
  if (withPerm.requestPermission) {
    const next = await withPerm.requestPermission({ mode: "readwrite" });
    return next === "granted";
  }
  return true;
}

async function writePdf(dir: FileSystemDirectoryHandle, blob: Blob, fileName: string) {
  const file = await dir.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function savePdfWithFolderMemory(
  blob: Blob,
  fileName: string,
): Promise<SavePdfMode> {
  const picker = (
    window as Window & {
      showDirectoryPicker?: (opts?: {
        id?: string;
        mode?: string;
      }) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;

  if (!picker) {
    fallbackDownload(blob, fileName);
    return "download";
  }

  let dir = await getStoredDirectory();
  if (dir && !(await ensurePermission(dir))) {
    await clearStoredDirectory();
    dir = null;
  }

  if (!dir) {
    try {
      dir = await picker({ id: "voucher-pdfs", mode: "readwrite" });
    } catch (error) {
      fallbackDownload(blob, fileName);
      return isAbort(error) ? "cancelled" : "blocked";
    }
  }

  try {
    await writePdf(dir, blob, fileName);
    await storeDirectory(dir);
    return "folder";
  } catch (error) {
    await clearStoredDirectory();
    fallbackDownload(blob, fileName);
    if (isAbort(error)) return "cancelled";
    if (isBlockedLocationError(error)) return "blocked";
    return "blocked";
  }
}
