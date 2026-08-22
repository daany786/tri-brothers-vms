import { ActivityAction, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

type Db = Prisma.TransactionClient | typeof prisma;

export async function logActivity(
  input: {
    action: ActivityAction;
    userId?: string | null;
    voucherId?: string | null;
    ipAddress?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
  db: Db = prisma,
) {
  await db.activityLog.create({
    data: {
      action: input.action,
      userId: input.userId ?? undefined,
      voucherId: input.voucherId ?? undefined,
      ipAddress: input.ipAddress ?? undefined,
      metadata: input.metadata ?? undefined,
    },
  });
}

