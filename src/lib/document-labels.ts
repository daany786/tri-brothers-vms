import type { IssuedDocType } from "@prisma/client";

export const DOCUMENT_TYPE_LABEL: Record<IssuedDocType, string> = {
  INVOICE: "Invoice",
  RECEIPT: "Receiving document",
  PAYMENT: "Payment document",
};

export function documentPartyLabel(type: IssuedDocType) {
  if (type === "INVOICE") return "Bill to / customer";
  if (type === "PAYMENT") return "Paid to";
  return "Received from";
}

export function documentAmountLabel(type: IssuedDocType) {
  return type === "PAYMENT" ? "Amount paid" : "Amount received";
}
