export function isSqlite() {
  const url = process.env.DATABASE_URL ?? "";
  return url.startsWith("file:") || process.env.DB_PROVIDER === "sqlite";
}

export function containsCI(value: string) {
  if (isSqlite()) return { contains: value };
  return { contains: value, mode: "insensitive" as const };
}

export function equalsCI(value: string) {
  if (isSqlite()) return { equals: value };
  return { equals: value, mode: "insensitive" as const };
}
