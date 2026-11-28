import type { ActivityAction } from "@prisma/client";

export const ACTIVITY_LABEL: Record<ActivityAction, string> = {
  VOUCHER_CREATED: "Voucher created",
  VOUCHER_UPDATED: "Voucher updated",
  VOUCHER_DELETED: "Voucher deleted",
  PDF_GENERATED: "PDF generated",
  PDF_DOWNLOADED: "PDF downloaded",
  VOUCHER_SUBMITTED: "Submitted for approval",
  VOUCHER_APPROVED: "Approved",
  VOUCHER_REJECTED: "Rejected",
  VOUCHER_POSTED: "Posted to QuickBooks",
  EXPORT_RETRY: "Export retried",
  ACCOUNT_CREATED: "Account created",
  ACCOUNT_DELETED: "Account deleted",
  SETTINGS_UPDATED: "Settings updated",
  USER_CREATED: "User created",
  USER_UPDATED: "User updated",
};
