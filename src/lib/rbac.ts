import { Role } from "@prisma/client";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  ACCOUNTANT: "Accountant",
  VIEWER: "Viewer",
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export type Permission =
  | "voucher:read"
  | "voucher:create"
  | "voucher:edit"
  | "voucher:approve"
  | "voucher:export"
  | "voucher:post"
  | "account:manage"
  | "settings:manage"
  | "users:manage"
  | "reports:read";

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [
    "voucher:read",
    "voucher:create",
    "voucher:edit",
    "voucher:approve",
    "voucher:export",
    "voucher:post",
    "account:manage",
    "settings:manage",
    "users:manage",
    "reports:read",
  ],
  MANAGER: [
    "voucher:read",
    "voucher:create",
    "voucher:edit",
    "voucher:approve",
    "voucher:export",
    "voucher:post",
    "account:manage",
    "reports:read",
  ],
  ACCOUNTANT: [
    "voucher:read",
    "voucher:create",
    "voucher:edit",
    "voucher:export",
    "account:manage",
    "reports:read",
  ],
  VIEWER: ["voucher:read", "reports:read"],
};
