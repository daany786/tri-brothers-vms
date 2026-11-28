import { prisma } from "@/lib/db";
import { buildVoucherWhere, type VoucherListFilters } from "@/lib/vouchers";
import { formatDate } from "@/lib/utils";
import ExcelJS from "exceljs";

export async function exportVouchersCsv(filters: VoucherListFilters) {
  const rows = await loadExportRows(filters);
  const header = [
    "Journal Number",
    "Date",
    "Type",
    "Status",
    "Reference",
    "Narration",
    "Account",
    "Description",
    "Debit",
    "Credit",
    "Prepared By",
  ];
  const lines = [
    header.join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ];
  return lines.join("\n");
}

export async function exportVouchersExcel(filters: VoucherListFilters) {
  const rows = await loadExportRows(filters);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Vouchers");
  sheet.columns = [
    { header: "Journal Number", width: 16 },
    { header: "Date", width: 12 },
    { header: "Type", width: 12 },
    { header: "Status", width: 18 },
    { header: "Reference", width: 16 },
    { header: "Narration", width: 40 },
    { header: "Account", width: 24 },
    { header: "Description", width: 24 },
    { header: "Debit", width: 14 },
    { header: "Credit", width: 14 },
    { header: "Prepared By", width: 18 },
  ];
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

async function loadExportRows(filters: VoucherListFilters) {
  const vouchers = await prisma.voucher.findMany({
    where: buildVoucherWhere(filters),
    include: {
      preparedBy: { select: { name: true } },
      entries: { include: { account: true }, orderBy: { lineNumber: "asc" } },
    },
    orderBy: [{ date: "desc" }, { journalNumber: "desc" }],
    take: 5000,
  });

  return vouchers.flatMap((v) =>
    v.entries.map((e) => [
      v.journalNumber,
      formatDate(v.date),
      v.type,
      v.status,
      v.referenceNumber ?? "",
      v.narration,
      e.account.name,
      e.description,
      Number(e.debit),
      Number(e.credit),
      v.preparedBy.name,
    ]),
  );
}

function csvEscape(value: string | number) {
  const s = String(value ?? "");
  if (/[",\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}
