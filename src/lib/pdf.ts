import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { getCompany, getSettings } from "@/lib/settings";
import { formatMoney, formatNumber } from "@/lib/utils";
import { logActivity } from "@/lib/activity";
import { voucherInclude } from "@/lib/vouchers";
import { readFile } from "node:fs/promises";
import { absoluteUploadPath } from "@/lib/storage";

const TYPE_LABEL: Record<string, string> = {
  JOURNAL: "Journal Voucher",
  PAYMENT: "Payment Voucher",
  RECEIPT: "Receipt Voucher",
  CONTRA: "Contra Voucher",
};

export async function buildVoucherPdf(voucherId: string, userId?: string) {
  const voucher = await prisma.voucher.findUnique({
    where: { id: voucherId },
    include: voucherInclude,
  });
  if (!voucher || voucher.isDeleted) {
    throw new Error("Voucher not found");
  }

  const [company, settings] = await Promise.all([getCompany(), getSettings()]);
  const qr = await QRCode.toDataURL(voucher.id, { margin: 1, width: 120 });

  const chunks: Buffer[] = [];
  const doc = new PDFDocument({ size: "A4", margin: 42 });
  doc.on("data", (c: Buffer) => chunks.push(c));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const primary = "#1d4ed8";
  doc.rect(0, 0, doc.page.width, 8).fill(primary);

  if (company.logoKey) {
    try {
      const logo = await readFile(absoluteUploadPath(company.logoKey));
      doc.image(logo, 42, 24, { height: 42 });
    } catch {
      drawInitials(doc, company.name, 42, 24);
    }
  } else {
    drawInitials(doc, company.name, 42, 24);
  }

  doc
    .fillColor("#0f172a")
    .font("Helvetica-Bold")
    .fontSize(16)
    .text(company.name, 96, 28, { width: 280 });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor("#475569")
    .text(company.address || "", 96, 48, { width: 280 });

  doc
    .fillColor(primary)
    .font("Helvetica-Bold")
    .fontSize(14)
    .text(TYPE_LABEL[voucher.type] ?? "Voucher", 360, 28, {
      width: 190,
      align: "right",
    });
  doc
    .fillColor("#0f172a")
    .font("Helvetica-Bold")
    .fontSize(12)
    .text(voucher.journalNumber, 360, 48, { width: 190, align: "right" });
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#475569")
    .text(`Date: ${voucher.date.toISOString().slice(0, 10)}`, 360, 64, {
      width: 190,
      align: "right",
    });

  doc.moveTo(42, 88).lineTo(553, 88).strokeColor("#cbd5e1").stroke();

  let y = 100;
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9).text("Narration", 42, y);
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#334155")
    .text(voucher.narration || "—", 42, y + 14, { width: 400 });
  y = doc.y + 8;
  if (voucher.referenceNumber) {
    doc
      .font("Helvetica")
      .fillColor("#475569")
      .text(`Reference: ${voucher.referenceNumber}`, 42, y);
    y += 16;
  }

  y += 6;
  const cols = { acc: 42, desc: 210, debit: 400, credit: 480 };
  doc.rect(42, y, 511, 22).fill("#eff6ff");
  doc.fillColor("#1e3a8a").font("Helvetica-Bold").fontSize(8);
  doc.text("Account", cols.acc + 6, y + 7, { width: 160 });
  doc.text("Description", cols.desc, y + 7, { width: 170 });
  doc.text("Debit", cols.debit, y + 7, { width: 70, align: "right" });
  doc.text("Credit", cols.credit, y + 7, { width: 70, align: "right" });
  y += 22;

  let debitTotal = 0;
  let creditTotal = 0;
  doc.font("Helvetica").fontSize(8).fillColor("#0f172a");
  for (const [i, entry] of voucher.entries.entries()) {
    const debit = Number(entry.debit);
    const credit = Number(entry.credit);
    debitTotal += debit;
    creditTotal += credit;
    if (i % 2 === 1) doc.rect(42, y, 511, 20).fill("#f8fafc");
    doc.fillColor("#0f172a");
    doc.text(entry.account.name, cols.acc + 6, y + 6, { width: 160 });
    doc.text(entry.description || "", cols.desc, y + 6, { width: 170 });
    doc.text(debit ? formatNumber(debit) : "", cols.debit, y + 6, {
      width: 70,
      align: "right",
    });
    doc.text(credit ? formatNumber(credit) : "", cols.credit, y + 6, {
      width: 70,
      align: "right",
    });
    y += 20;
  }

  doc.rect(42, y, 511, 22).fill("#f1f5f9");
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(8);
  doc.text("Total", cols.desc, y + 7, { width: 170 });
  doc.text(formatNumber(debitTotal), cols.debit, y + 7, {
    width: 70,
    align: "right",
  });
  doc.text(formatNumber(creditTotal), cols.credit, y + 7, {
    width: 70,
    align: "right",
  });
  y += 36;

  doc.font("Helvetica").fontSize(8).fillColor("#475569");
  doc.text(`Prepared by: ${voucher.preparedBy.name}`, 42, y);
  doc.text(
    `Approved by: ${voucher.approvedBy?.name ?? "________________"}`,
    230,
    y,
  );
  doc.text(`Status: ${voucher.status.replaceAll("_", " ")}`, 420, y);
  y += 36;

  doc.font("Helvetica").fontSize(8).fillColor("#64748b");
  doc.text("Prepared signature", 42, y);
  doc.text("Approved signature", 230, y);
  doc.moveTo(42, y + 28).lineTo(170, y + 28).strokeColor("#94a3b8").stroke();
  doc.moveTo(230, y + 28).lineTo(360, y + 28).stroke();

  const qrImage = Buffer.from(qr.split(",")[1], "base64");
  doc.image(qrImage, 470, y - 8, { width: 64, height: 64 });
  doc
    .fontSize(7)
    .text("Scan for voucher ID", 458, y + 58, { width: 90, align: "center" });

  doc
    .fontSize(7)
    .fillColor("#94a3b8")
    .text(
      `${company.name} · ${formatMoney(debitTotal, settings.currency)} · Generated by VMS`,
      42,
      800,
      { width: 510, align: "center" },
    );

  doc.end();
  const pdf = await done;

  await logActivity({
    action: "PDF_GENERATED",
    userId,
    voucherId,
    metadata: { journalNumber: voucher.journalNumber },
  });

  return { pdf, fileName: `${voucher.journalNumber}.pdf` };
}

function drawInitials(
  doc: PDFKit.PDFDocument,
  name: string,
  x: number,
  y: number,
) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  doc.roundedRect(x, y, 42, 42, 6).fill("#1d4ed8");
  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(14)
    .text(initials || "V", x, y + 14, { width: 42, align: "center" });
}
