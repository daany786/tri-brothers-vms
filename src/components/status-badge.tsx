import { Badge } from "@/components/ui/badge";
import type { VoucherStatus, VoucherType } from "@prisma/client";

const STATUS_VARIANT: Record<
  VoucherStatus,
  "secondary" | "warning" | "success" | "destructive" | "info"
> = {
  DRAFT: "secondary",
  PENDING_APPROVAL: "warning",
  APPROVED: "success",
  REJECTED: "destructive",
  POSTED: "info",
};

const STATUS_LABEL: Record<VoucherStatus, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending Approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  POSTED: "Posted to QuickBooks",
};

export function StatusBadge({ status }: { status: VoucherStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

const TYPE_LABEL: Record<VoucherType, string> = {
  JOURNAL: "Journal Voucher",
  PAYMENT: "Payment Voucher",
  RECEIPT: "Receipt Voucher",
  CONTRA: "Contra Voucher",
};

export function typeLabel(type: VoucherType) {
  return TYPE_LABEL[type];
}
