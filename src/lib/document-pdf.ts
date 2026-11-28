import PDFDocument from "pdfkit";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { prisma } from "@/lib/db";
import { getCompany, getSettings } from "@/lib/settings";
import { formatDate, formatNumber } from "@/lib/utils";
import { flattenLogoForPdf } from "@/lib/flatten-logo";
import { absoluteUploadPath } from "@/lib/storage";
import { logActivity } from "@/lib/activity";
import { amountInWords } from "@/lib/amount-words";
import { DOCUMENT_TYPE_LABEL } from "@/lib/document-labels";
import { documentInclude } from "@/lib/documents";

const BUNDLED_LOGO = path.join(process.cwd(), "public/branding/tri-logo.png");
const INK = "#2a3326";
const MUTED = "#5b6b7c";
const RULE = "#d7dee8";
const BAND = "#f4f5f3";

type PdfDoc = PDFKit.PDFDocument;

async function loadDocument(id: string) {
  return prisma.issuedDocument.findUnique({
    where: { id },
    include: documentInclude,
  });
}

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

function createA4Doc() {
  const chunks: Buffer[] = [];
  const doc = new PDFDocument({
    size: "A4",
    layout: "portrait",
    margin: 0,
    autoFirstPage: true,
  });
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return { doc, done };
}

function lineText(
  doc: PdfDoc,
  text: string,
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
    .fontSize(opts.size ?? 10)
    .fillColor(opts.color ?? INK);
  doc.text(text, x, y, {
    width: opts.width,
    align: opts.align ?? "left",
    lineBreak: false,
    ellipsis: true,
  });
}

function wrapText(
  doc: PdfDoc,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  size = 10,
) {
  doc.font("Helvetica").fontSize(size).fillColor(INK);
  doc.text(text, x, y, { width, height, lineBreak: true });
}

function drawHeader(
  doc: PdfDoc,
  opts: {
    companyName: string;
    address: string;
    phone: string;
    title: string;
    logo: Buffer | null;
  },
) {
  const pageW = doc.page.width;
  const left = 40;
  const width = pageW - 80;
  doc.rect(0, 0, pageW, doc.page.height).fill("#ffffff");

  let textLeft = left;
  if (opts.logo) {
    doc.image(opts.logo, left - 4, 16, { fit: [110, 58] });
    textLeft = left + 108;
  }

  lineText(doc, opts.companyName, textLeft, 24, {
    width: width - (textLeft - left),
    font: "Helvetica-Bold",
    size: 18,
    color: INK,
  });
  let infoY = 48;
  if (opts.address) {
    doc.font("Helvetica").fontSize(8).fillColor(MUTED);
    doc.text(opts.address, textLeft, infoY, {
      width: width - (textLeft - left),
      height: 24,
      lineBreak: true,
    });
    infoY += 22;
  }
  if (opts.phone) {
    lineText(doc, opts.phone, textLeft, infoY, {
      width: width - (textLeft - left),
      font: "Helvetica",
      size: 8,
      color: MUTED,
    });
    infoY += 14;
  }

  const titleTop = Math.max(infoY + 10, 88);
  doc
    .moveTo(left, titleTop)
    .lineTo(left + width, titleTop)
    .strokeColor(RULE)
    .lineWidth(1)
    .stroke();
  lineText(doc, opts.title.toUpperCase(), left, titleTop + 10, {
    width,
    align: "center",
    font: "Helvetica-Bold",
    size: 16,
    color: INK,
  });
  doc
    .moveTo(left, titleTop + 34)
    .lineTo(left + width, titleTop + 34)
    .strokeColor(INK)
    .lineWidth(1.2)
    .stroke();
  return titleTop + 50;
}

function drawMeta(
  doc: PdfDoc,
  left: number,
  y: number,
  width: number,
  rows: [string, string][],
) {
  const colW = width / rows.length;
  rows.forEach(([label, value], i) => {
    const x = left + i * colW;
    doc.roundedRect(x, y, colW - 8, 36, 3).lineWidth(1).strokeColor(RULE).stroke();
    lineText(doc, label, x + 8, y + 6, { font: "Helvetica", size: 7, color: MUTED });
    lineText(doc, value || "—", x + 8, y + 18, {
      width: colW - 20,
      font: "Helvetica-Bold",
      size: 11,
      color: INK,
    });
  });
  return y + 48;
}

function drawSignature(doc: PdfDoc, y: number, left: number, width: number, leftLabel: string, rightLabel: string) {
  const gap = 48;
  const colW = (width - gap) / 2;
  doc.moveTo(left, y).lineTo(left + colW, y).strokeColor(INK).lineWidth(0.9).stroke();
  doc
    .moveTo(left + colW + gap, y)
    .lineTo(left + width, y)
    .strokeColor(INK)
    .lineWidth(0.9)
    .stroke();
  lineText(doc, leftLabel, left, y + 8, { width: colW, font: "Helvetica", size: 9, color: MUTED });
  lineText(doc, rightLabel, left + colW + gap, y + 8, {
    width: colW,
    font: "Helvetica",
    size: 9,
    color: MUTED,
  });
}

export async function buildIssuedDocumentPdf(id: string, userId?: string) {
  const document = await loadDocument(id);
  if (!document || document.isDeleted) {
    throw new Error("Document not found");
  }

  const [company, settings] = await Promise.all([getCompany(), getSettings()]);
  const logo = await loadLogo(company.logoKey);
  const { doc, done } = createA4Doc();
  const left = 40;
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const width = pageW - 80;
  const title = DOCUMENT_TYPE_LABEL[document.type];
  let y = drawHeader(doc, {
    companyName: company.name,
    address: company.address,
    phone: company.phone,
    title,
    logo,
  });

  y = drawMeta(doc, left, y, width, [
    [`${title} No.`, document.number],
    ["Date", formatDate(document.date)],
    ["Reference", document.reference || "—"],
  ]);

  if (document.type === "INVOICE") {
    lineText(doc, "BILL TO", left, y, { font: "Helvetica-Bold", size: 8, color: MUTED });
    y += 14;
    lineText(doc, document.partyName, left, y, { font: "Helvetica-Bold", size: 13, color: INK });
    y += 18;
    if (document.partyAddress) {
      wrapText(doc, document.partyAddress, left, y, width * 0.6, 32, 9);
      y += 28;
    }
    if (document.partyPhone) {
      lineText(doc, document.partyPhone, left, y, { font: "Helvetica", size: 9, color: MUTED });
      y += 16;
    }

    const qtyW = 70;
    const rateW = 90;
    const amtW = 100;
    const descW = width - qtyW - rateW - amtW;
    const headerH = 22;
    doc.rect(left, y, width, headerH).fill(BAND);
    doc.rect(left, y, width, headerH).lineWidth(0.8).strokeColor(RULE).stroke();
    lineText(doc, "DESCRIPTION", left + 8, y + 6, { font: "Helvetica-Bold", size: 8, color: INK });
    lineText(doc, "QTY", left + descW, y + 6, {
      width: qtyW - 8,
      align: "right",
      font: "Helvetica-Bold",
      size: 8,
      color: INK,
    });
    lineText(doc, "RATE", left + descW + qtyW, y + 6, {
      width: rateW - 8,
      align: "right",
      font: "Helvetica-Bold",
      size: 8,
      color: INK,
    });
    lineText(doc, "AMOUNT", left + descW + qtyW + rateW, y + 6, {
      width: amtW - 8,
      align: "right",
      font: "Helvetica-Bold",
      size: 8,
      color: INK,
    });
    y += headerH;

    const rows = document.lines.length ? document.lines : [{ description: "—", quantity: 0, rate: 0, amount: 0 }];
    const minRows = Math.max(rows.length, 6);
    for (let i = 0; i < minRows; i += 1) {
      const rowH = 22;
      if (i % 2 === 1) doc.rect(left, y, width, rowH).fill("#f6f8fb");
      doc.rect(left, y, width, rowH).lineWidth(0.5).strokeColor(RULE).stroke();
      const line = rows[i];
      if (line) {
        lineText(doc, line.description || "—", left + 8, y + 6, {
          width: descW - 12,
          font: "Helvetica",
          size: 9,
        });
        if (line.description) {
          lineText(doc, formatNumber(Number(line.quantity)), left + descW, y + 6, {
            width: qtyW - 8,
            align: "right",
            size: 9,
          });
          lineText(doc, formatNumber(Number(line.rate)), left + descW + qtyW, y + 6, {
            width: rateW - 8,
            align: "right",
            size: 9,
          });
          lineText(doc, formatNumber(Number(line.amount)), left + descW + qtyW + rateW, y + 6, {
            width: amtW - 8,
            align: "right",
            font: "Helvetica-Bold",
            size: 9,
          });
        }
      }
      y += rowH;
    }

    const totalW = 220;
    doc.rect(left + width - totalW, y + 8, totalW, 32).fill(BAND);
    doc.rect(left + width - totalW, y + 8, totalW, 32).lineWidth(0.8).strokeColor(RULE).stroke();
    lineText(doc, "TOTAL", left + width - totalW + 10, y + 17, {
      font: "Helvetica-Bold",
      size: 10,
      color: INK,
    });
    lineText(
      doc,
      `${settings.currency} ${formatNumber(Number(document.amount))}`,
      left + width - totalW,
      y + 17,
      {
        width: totalW - 10,
        align: "right",
        font: "Helvetica-Bold",
        size: 12,
        color: INK,
      },
    );
    y += 52;
  } else {
    const paidOut = document.type === "PAYMENT";
    lineText(doc, paidOut ? "PAID TO" : "RECEIVED FROM", left, y, {
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    y += 14;
    doc.roundedRect(left, y, width, 54, 4).lineWidth(1).strokeColor(RULE).stroke();
    lineText(doc, document.partyName, left + 14, y + 18, {
      width: width - 28,
      font: "Helvetica-Bold",
      size: 16,
      color: INK,
    });
    y += 70;

    doc.roundedRect(left, y, width, 86, 4).fill(BAND);
    doc.roundedRect(left, y, width, 86, 4).lineWidth(0.8).strokeColor(RULE).stroke();
    lineText(doc, paidOut ? "AMOUNT PAID" : "AMOUNT RECEIVED", left + 16, y + 16, {
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    lineText(doc, `${settings.currency} ${formatNumber(Number(document.amount))}`, left + 16, y + 34, {
      font: "Helvetica-Bold",
      size: 22,
      color: INK,
    });
    lineText(doc, amountInWords(Number(document.amount)), left + 16, y + 62, {
      width: width - 32,
      font: "Helvetica-Oblique",
      size: 9,
      color: MUTED,
    });
    y += 104;

    if (document.paymentMethod) {
      lineText(doc, `Payment method: ${document.paymentMethod}`, left, y, {
        font: "Helvetica",
        size: 10,
        color: INK,
      });
      y += 18;
    }
  }

  if (document.narration) {
    lineText(doc, document.type === "INVOICE" ? "NOTES" : "PARTICULARS", left, y, {
      font: "Helvetica-Bold",
      size: 8,
      color: MUTED,
    });
    y += 14;
    wrapText(doc, document.narration, left, y, width, 48, 10);
    y += 56;
  }

  const sigY = Math.max(y + 40, pageH - 120);
  const leftSig =
    document.type === "INVOICE"
      ? "Authorized signature / TRI Brothers"
      : document.type === "PAYMENT"
        ? "Paid by / TRI Brothers"
        : "Received by / TRI Brothers";
  const rightSig =
    document.type === "INVOICE"
      ? "Customer signature"
      : document.type === "PAYMENT"
        ? "Receiver's signature"
        : "Payer signature";
  drawSignature(doc, sigY, left, width, leftSig, rightSig);

  lineText(
    doc,
    `Prepared by ${document.preparedBy.name}`,
    left,
    pageH - 36,
    { font: "Helvetica", size: 8, color: MUTED },
  );
  lineText(doc, "A4 document", left, pageH - 36, {
    width,
    align: "right",
    font: "Helvetica",
    size: 8,
    color: MUTED,
  });

  doc.end();
  const pdf = await done;
  await logActivity({
    action: "PDF_GENERATED",
    userId,
    metadata: {
      kind: "issued-document",
      type: document.type,
      number: document.number,
      documentId: document.id,
    },
  });
  return { pdf, fileName: `${document.number}.pdf` };
}
