import { z } from "zod";

export const voucherTypes = [
  "JOURNAL",
  "PAYMENT",
  "RECEIPT",
  "CONTRA",
] as const;

export const voucherStatuses = [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "POSTED",
] as const;

export const entrySchema = z
  .object({
    id: z.string().optional(),
    accountId: z.string().optional().nullable(),
    accountName: z.string().min(1, "Account is required"),
    description: z.string().optional().default(""),
    debit: z.coerce.number().min(0).default(0),
    credit: z.coerce.number().min(0).default(0),
    costCenterId: z.string().optional().nullable(),
    projectId: z.string().optional().nullable(),
  })
  .superRefine((entry, ctx) => {
    if (entry.debit > 0 && entry.credit > 0) {
      ctx.addIssue({
        code: "custom",
        message: "A line cannot have both debit and credit",
        path: ["debit"],
      });
    }
  });

export const voucherFormSchema = z
  .object({
    id: z.string().optional(),
    date: z.string().min(1),
    type: z.enum(voucherTypes),
    referenceNumber: z.string().optional().nullable(),
    folioNumber: z.string().optional().nullable(),
    journalNumber: z.string().optional().nullable(),
    narration: z.string().optional().default(""),
    vendorName: z.string().optional().nullable(),
    entries: z.array(entrySchema).min(2, "At least two lines are required"),
    submitForApproval: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    const journal = data.journalNumber?.trim();
    if (journal && !/^(?:JV-)?\d+\s*[-–]?\s*[A-Za-z]*$/i.test(journal)) {
      ctx.addIssue({
        code: "custom",
        message:
          "Journal number must be digits, optionally followed by letters (e.g. 000123 or 000123A)",
        path: ["journalNumber"],
      });
    }
    const filled = data.entries.filter(
      (e) => e.accountName.trim() && (e.debit > 0 || e.credit > 0),
    );
    if (filled.length < 2) {
      ctx.addIssue({
        code: "custom",
        message: "Enter at least two debit/credit lines",
        path: ["entries"],
      });
    }
    const debit = filled.reduce((s, e) => s + e.debit, 0);
    const credit = filled.reduce((s, e) => s + e.credit, 0);
    if (Math.abs(debit - credit) > 0.009) {
      ctx.addIssue({
        code: "custom",
        message: "Debit and Credit totals must match.",
        path: ["entries"],
      });
    }
  });

export type VoucherFormInput = z.infer<typeof voucherFormSchema>;
export type EntryInput = z.infer<typeof entrySchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export const issuedDocTypes = ["INVOICE", "RECEIPT", "PAYMENT"] as const;

export const issuedDocumentLineSchema = z.object({
  description: z.string().optional().default(""),
  quantity: z.coerce.number().min(0).default(0),
  rate: z.coerce.number().min(0).default(0),
  amount: z.coerce.number().min(0).default(0),
});

export const issuedDocumentSchema = z
  .object({
    id: z.string().optional(),
    type: z.enum(issuedDocTypes),
    number: z.string().optional().nullable(),
    date: z.string().min(1),
    partyName: z.string().min(1, "Name is required"),
    partyAddress: z.string().optional().default(""),
    partyPhone: z.string().optional().default(""),
    reference: z.string().optional().nullable(),
    narration: z.string().optional().default(""),
    amount: z.coerce.number().min(0).default(0),
    paymentMethod: z.string().optional().default(""),
    lines: z.array(issuedDocumentLineSchema).optional().default([]),
  })
  .superRefine((data, ctx) => {
    if ((data.type === "RECEIPT" || data.type === "PAYMENT") && data.amount <= 0) {
      ctx.addIssue({
        code: "custom",
        message: data.type === "PAYMENT" ? "Enter the amount paid" : "Enter the amount received",
        path: ["amount"],
      });
    }
    if (data.type === "INVOICE") {
      const filled = (data.lines ?? []).filter(
        (line) => line.description.trim() && line.amount > 0,
      );
      if (!filled.length && data.amount <= 0) {
        ctx.addIssue({
          code: "custom",
          message: "Add at least one invoice line",
          path: ["lines"],
        });
      }
    }
  });

export type IssuedDocumentInput = z.infer<typeof issuedDocumentSchema>;

export const accountSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"]),
  code: z.string().optional(),
  isCash: z.boolean().optional(),
  isBank: z.boolean().optional(),
});

export const numberingSchema = z.object({
  journalPrefix: z.string().max(8).optional().default(""),
  journalPadding: z.coerce.number().int().min(3).max(10),
  currency: z.string().min(3).max(3),
  largeAmountThreshold: z.coerce.number().min(0),
});

export const companySchema = z.object({
  name: z.string().min(1),
  address: z.string().optional().default(""),
  phone: z.string().optional().default(""),
  email: z.string().optional().default(""),
  taxId: z.string().optional().default(""),
});

export const userSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6).optional(),
  role: z.enum(["ADMIN", "MANAGER", "ACCOUNTANT", "VIEWER"]),
  isActive: z.boolean().optional().default(true),
});
