declare global {
  var __vmsAuthBootId: string | undefined;
}

/** New id each time the Node process starts, so a previous login cookie is rejected. */
export function getAuthBootId() {
  if (process.env.AUTH_BOOT_ID?.trim()) return process.env.AUTH_BOOT_ID.trim();
  globalThis.__vmsAuthBootId ??= `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return globalThis.__vmsAuthBootId;
}
