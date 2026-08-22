import { AccountType } from "@prisma/client";

export function inferAccountType(name: string): AccountType {
  const n = name.toLowerCase();
  if (/(cash|bank|advance|receivable|stock|inventory|asset)/.test(n)) {
    return "ASSET";
  }
  if (/(payable|loan|liability|overdraft)/.test(n)) return "LIABILITY";
  if (/(capital|equity|drawing|retained)/.test(n)) return "EQUITY";
  if (/(sales|income|revenue|discount received)/.test(n)) return "INCOME";
  return "EXPENSE";
}
