import PDFDocument from "pdfkit";
import path from "node:path";
import { readFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import { getCompany, getSettings } from "@/lib/settings";
import { trialBalance } from "@/lib/reports";
import { formatDate, formatNumber } from "@/lib/utils";
import { flattenLogoForPdf } from "@/lib/flatten-logo";
import { absoluteUploadPath } from "@/lib/storage";

const BUNDLED_LOGO = path.join(process.cwd(), "public/branding/tri-logo.png");
const INK = "#2a3326";
const MUTED = "#5b6b7c";
const RULE = "#d7dee8";
const BAND = "#f4f5f3";

type PdfDoc = PDFKit.PDFDocument;
type TrialRow = Awaited<ReturnType<typeof trialBalance>>[number];

async function loadLogo(logoKey: string | null) {
  const candidates = [
    logoKey ? absoluteUploadPath(logoKey) : null,
    BUNDLED_LOGO,
  ].filter((p): p is string => Boolean(p));
  for (const filePath of candidates) {
    try {
      return flattenLogoForPdf(await readFile(filePath));
    } catch {
      /* try next */
    }
  }
  return null;
}

function periodFileStamp(from: Date, to: Date) {
  return `${formatDate(from)}-to-${formatDate(to)}`;
}

export async function buildTrialBalancePdf(from: Date, to: Date) {
  const [rows, settings, company] = await Promise.all([
    trialBalance(from, to),
    getSettings(),
    getCompany(),
  ]);
  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);
  const logo = await loadLogo(company.logoKey);
  const chunks: Buffer[] = [];
  const doc = new PDFDocument({
    size: "A4",
    layout: "portrait",
    margin: 0,
    autoFirstPage: true,
    bufferPages: true,
  });
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = 40;
  const pageW = doc.page.width;
  const width = pageW - 80;
  const cols = {
    code: left,
    name: left + 70,
    type: left + 300,
    debit: left + width - 150,
    credit: left + width - 70,
  };
  const colW = {
    code: 66,
    name: 220,
    type: 80,
    debit: 76,
    credit: 70,
  };

  function text(
    value: string,
    x: number,
    y: number,
    opts: {
      width?: number;
      align?: "left" | "center" | "right";
      font?: string;
      size?: number;
      color?: string;
    } = {},
  ) {
    doc
      .font(opts.font ?? "Helvetica")
      .fontSize(opts.size ?? 9)
      .fillColor(opts.color ?? INK);
    doc.text(value, x, y, {
      width: opts.width,
      align: opts.align ?? "left",
      lineBreak: false,
      ellipsis: true,
    });
  }

  function drawChrome(firstPage: boolean) {
    doc.rect(0, 0, pageW, doc.page.height).fill("#ffffff");
    let textLeft = left;
    if (firstPage && logo) {
      doc.image(logo, left - 4, 18, { fit: [96, 50] });
      textLeft = left + 100;
    }
    const headerTop = firstPage ? 22 : 24;
    text(company.name || "TRI Brothers", textLeft, headerTop, {
      width: width - (textLeft - left),
      font: "Helvetica-Bold",
      size: 16,
    });
    if (firstPage && company.address) {
      doc.font("Helvetica").fontSize(8).fillColor(MUTED);
      doc.text(company.address, textLeft, headerTop + 22, {
        width: width - (textLeft - left),
        height: 22,
        lineBreak: true,
      });
    }
    const titleY = firstPage ? 78 : 48;
    doc
      .moveTo(left, titleY)
      .lineTo(left + width, titleY)
      .strokeColor(RULE)
      .lineWidth(1)
      .stroke();
    text("TRIAL BALANCE", left, titleY + 8, {
      width,
      align: "center",
      font: "Helvetica-Bold",
      size: 14,
    });
    text(`From ${formatDate(from)} to ${formatDate(to)}  ·  ${settings.currency}`, left, titleY + 28, {
      width,
      align: "center",
      size: 9,
      color: MUTED,
    });
    const tableTop = titleY + 48;
    doc.rect(left, tableTop, width, 20).fill(BAND);
    text("Code", cols.code + 4, tableTop + 5, {
      width: colW.code,
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    text("Account", cols.name, tableTop + 5, {
      width: colW.name,
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    text("Type", cols.type, tableTop + 5, {
      width: colW.type,
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    text("Debit", cols.debit, tableTop + 5, {
      width: colW.debit,
      align: "right",
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    text("Credit", cols.credit, tableTop + 5, {
      width: colW.credit,
      align: "right",
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    return tableTop + 24;
  }

  function ensureRow(y: number, firstPage: boolean) {
    if (y <= doc.page.height - 56) return y;
    doc.addPage();
    return drawChrome(firstPage);
  }

  let y = drawChrome(true);
  rows.forEach((row, index) => {
    y = ensureRow(y, false);
    if (index % 2 === 1) {
      doc.rect(left, y - 3, width, 18).fill("#fafafa");
    }
    text(row.account.code, cols.code + 4, y, { width: colW.code, size: 8 });
    text(row.account.name, cols.name, y, { width: colW.name, size: 9 });
    text(row.account.type, cols.type, y, { width: colW.type, size: 8, color: MUTED });
    text(row.debit ? formatNumber(row.debit) : "", cols.debit, y, {
      width: colW.debit,
      align: "right",
      size: 9,
    });
    text(row.credit ? formatNumber(row.credit) : "", cols.credit, y, {
      width: colW.credit,
      align: "right",
      size: 9,
    });
    y += 18;
  });

  y = ensureRow(y + 4, false);
  doc
    .moveTo(left, y)
    .lineTo(left + width, y)
    .strokeColor(INK)
    .lineWidth(1)
    .stroke();
  y += 8;
  text("Total", cols.name, y, { width: colW.name, font: "Helvetica-Bold", size: 10 });
  text(formatNumber(debit), cols.debit, y, {
    width: colW.debit,
    align: "right",
    font: "Helvetica-Bold",
    size: 10,
  });
  text(formatNumber(credit), cols.credit, y, {
    width: colW.credit,
    align: "right",
    font: "Helvetica-Bold",
    size: 10,
  });

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    text(`Page ${i + 1} of ${range.count}`, left, doc.page.height - 28, {
      width,
      align: "center",
      size: 8,
      color: MUTED,
    });
  }

  doc.end();
  const pdf = await done;
  return {
    pdf,
    fileName: `trial-balance-${periodFileStamp(from, to)}.pdf`,
  };
}

export async function buildTrialBalanceExcel(from: Date, to: Date) {
  const [rows, settings, company] = await Promise.all([
    trialBalance(from, to),
    getSettings(),
    getCompany(),
  ]);
  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = company.name || "TRI Brothers";
  const sheet = workbook.addWorksheet("Trial balance");
  sheet.columns = [
    { header: "Code", key: "code", width: 14 },
    { header: "Account", key: "name", width: 36 },
    { header: "Type", key: "type", width: 14 },
    { header: "Debit", key: "debit", width: 16 },
    { header: "Credit", key: "credit", width: 16 },
  ];

  sheet.spliceRows(1, 0, [company.name || "TRI Brothers"], ["Trial balance"], [
    `From ${formatDate(from)} to ${formatDate(to)}  (${settings.currency})`,
  ], []);
  sheet.mergeCells("A1:E1");
  sheet.mergeCells("A2:E2");
  sheet.mergeCells("A3:E3");
  sheet.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF2A3326" } };
  sheet.getCell("A2").font = { bold: true, size: 12 };
  sheet.getCell("A3").font = { italic: true, color: { argb: "FF5B6B7C" } };

  const headerRow = sheet.getRow(5);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF2A3326" },
  };

  rows.forEach((row: TrialRow) => {
    const added = sheet.addRow({
      code: row.account.code,
      name: row.account.name,
      type: row.account.type,
      debit: row.debit || null,
      credit: row.credit || null,
    });
    added.getCell("debit").numFmt = "#,##0.00";
    added.getCell("credit").numFmt = "#,##0.00";
  });

  const total = sheet.addRow({
    code: "",
    name: "Total",
    type: "",
    debit,
    credit,
  });
  total.font = { bold: true };
  total.getCell("debit").numFmt = "#,##0.00";
  total.getCell("credit").numFmt = "#,##0.00";

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    fileName: `trial-balance-${periodFileStamp(from, to)}.xlsx`,
  };
}
