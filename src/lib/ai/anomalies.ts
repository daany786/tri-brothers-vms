export type AnomalyFlag = {
  code: "LARGE_AMOUNT" | "UNBALANCED_HINT" | "DUPLICATE" | "ONE_SIDED";
  message: string;
};

export function detectAnomalies(input: {
  amount: number;
  threshold: number;
  entries: { debit: number; credit: number }[];
  duplicates: { journalNumber: string }[];
}): AnomalyFlag[] {
  const flags: AnomalyFlag[] = [];

  if (input.amount >= input.threshold && input.threshold > 0) {
    flags.push({
      code: "LARGE_AMOUNT",
      message: `Amount ${input.amount.toLocaleString()} exceeds the unusual-entry threshold.`,
    });
  }

  if (input.duplicates.length > 0) {
    flags.push({
      code: "DUPLICATE",
      message: `Similar voucher already exists: ${input.duplicates
        .map((d) => d.journalNumber)
        .join(", ")}`,
    });
  }

  const debitLines = input.entries.filter((e) => e.debit > 0).length;
  const creditLines = input.entries.filter((e) => e.credit > 0).length;
  if (debitLines === 0 || creditLines === 0) {
    flags.push({
      code: "ONE_SIDED",
      message: "Voucher appears to have only debit or only credit lines.",
    });
  }

  return flags;
}
