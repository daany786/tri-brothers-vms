import { PrismaClient } from "@prisma/client";

const engine = process.env.DATABASE_URL?.startsWith("file:") ? "sqlite" : "postgres";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaEngine?: string;
};

if (globalForPrisma.prisma && globalForPrisma.prismaEngine !== engine) {
  void globalForPrisma.prisma.$disconnect();
  globalForPrisma.prisma = undefined;
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaEngine = engine;
}

