import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { prisma } from "@/lib/db";
import { getCompany, getSettings, parseJournalSequence } from "@/lib/settings";
import { formatMoney, formatNumber, formatDate } from "@/lib/utils";
import { logActivity } from "@/lib/activity";
import { voucherInclude } from "@/lib/vouchers";
import { flattenLogoForPdf } from "@/lib/flatten-logo";
import { absoluteUploadPath } from "@/lib/storage";
import { PDFDocument as PdfLibDocument, StandardFonts } from "pdf-lib";

const TYPE_LABEL: Record<string, string> = {
  JOURNAL: "Journal Voucher",
  PAYMENT: "Payment Voucher",
  RECEIPT: "Receipt Voucher",
  CONTRA: "Contra Voucher",
};

const BUNDLED_LOGO = path.join(process.cwd(), "public/branding/tri-logo.png");

const NAVY = "#0f2744";
const GOLD = "#c5a46e";
const MUTED = "#5b6b7c";
const INK = "#122033";
const RULE = "#d7dee8";

type PdfDoc = PDFKit.PDFDocument;
type VoucherPdf = NonNullable<Awaited<ReturnType<typeof loadVoucher>>>;
type VoucherEntry = VoucherPdf["entries"][number];

type Box = {
  left: number;
  top: number;
  width: number;
  height: number;
  pageW: number;
};

type PdfAssets = {
  companyName: string;
  companyLine: string;
  currency: string;
  logo: Buffer | null;
};

async function loadVoucher(voucherId: string) {
  return prisma.voucher.findUnique({
    where: { id: voucherId },
    include: voucherInclude,
  });
}

function createPortraitDoc() {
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
  return { doc, done };
}

async function loadAssets(): Promise<PdfAssets> {
  const [company, settings] = await Promise.all([getCompany(), getSettings()]);
  const logo = await loadLogo(company.logoKey);
  return {
    companyName: company.name,
    companyLine: company.address || company.phone || "",
    currency: settings.currency,
    logo,
  };
}

export async function buildVoucherPdf(
  voucherId: string,
  userId?: string,
  opts?: { includeAttachments?: boolean },
) {
  const voucher = await loadVoucher(voucherId);
  if (!voucher || voucher.isDeleted) {
    throw new Error("Voucher not found");
  }

  const assets = await loadAssets();
  const qr = await QRCode.toDataURL(voucher.id, { margin: 1, width: 96 });
  const qrImage = Buffer.from(qr.split(",")[1], "base64");

  const { doc, done } = createPortraitDoc();
  let remaining = [...voucher.entries];
  let continuation = false;
  let pages = 0;

  while (true) {
    if (pages > 0) doc.addPage({ size: "A4", layout: "portrait", margin: 0 });
    pages += 1;
    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const box: Box = {
      left: 28,
      top: 0,
      width: pageW - 56,
      height: pageH - 18,
      pageW,
    };
    remaining = drawVoucherInBox(doc, voucher, box, remaining, {
      assets,
      qrImage,
      compact: false,
      fullBleed: true,
      continuation,
    });
    continuation = true;
    if (!remaining.length) break;
  }

  doc.end();
  let pdf = await done;

  if (opts?.includeAttachments && voucher.attachments.length) {
    pdf = await appendAttachments(pdf, voucher.attachments);
  }

  await logActivity({
    action: "PDF_GENERATED",
    userId,
    voucherId,
    metadata: {
      journalNumber: voucher.journalNumber,
      pages,
      attachments: Boolean(opts?.includeAttachments && voucher.attachments.length),
    },
  });

  return { pdf, fileName: `${voucher.journalNumber}.pdf` };
}

export async function buildCombinedVoucherPdf(ids: string[], userId?: string) {
  const found = await prisma.voucher.findMany({
    where: { id: { in: ids }, isDeleted: false },
    include: voucherInclude,
  });
  const byId = new Map(found.map((v) => [v.id, v]));
  const vouchers = ids
    .map((id) => byId.get(id))
    .filter((v): v is VoucherPdf => Boolean(v));
  if (!vouchers.length) {
    throw new Error("No vouchers found");
  }

  const assets = await loadAssets();
  const qrImages = new Map<string, Buffer>();
  await Promise.all(
    vouchers.map(async (voucher) => {
      const qr = await QRCode.toDataURL(voucher.id, { margin: 1, width: 72 });
      qrImages.set(voucher.id, Buffer.from(qr.split(",")[1], "base64"));
    }),
  );

  const { doc, done } = createPortraitDoc();
  let slot = 0;
  let pageIndex = 0;

  function slotBox(): Box {
    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const marginX = 22;
    const marginY = 16;
    const gap = 12;
    const innerH = pageH - marginY * 2;
    const height = (innerH - gap) / 2;
    return {
      left: marginX,
      top: marginY + slot * (height + gap),
      width: pageW - marginX * 2,
      height,
      pageW,
    };
  }

  for (const voucher of vouchers) {
    let remaining = [...voucher.entries];
    let continuation = false;
    do {
      if (slot === 0 && pageIndex > 0) {
        doc.addPage({ size: "A4", layout: "portrait", margin: 0 });
      }
      if (slot === 0) pageIndex += 1;
      const box = slotBox();
      if (slot === 1) {
        const cutY = box.top - 6;
        doc
          .moveTo(22, cutY)
          .lineTo(doc.page.width - 22, cutY)
          .dash(3, { space: 3 })
          .strokeColor("#9aa8b8")
          .lineWidth(0.6)
          .stroke()
          .undash();
      }
      remaining = drawVoucherInBox(doc, voucher, box, remaining, {
        assets,
        qrImage: qrImages.get(voucher.id) ?? null,
        compact: true,
        fullBleed: false,
        continuation,
      });
      continuation = true;
      slot = slot === 0 ? 1 : 0;
    } while (remaining.length);
  }

  doc.end();
  const pdf = await done;

  for (const voucher of vouchers) {
    await logActivity({
      action: "PDF_GENERATED",
      userId,
      voucherId: voucher.id,
      metadata: { journalNumber: voucher.journalNumber, combined: true },
    });
  }

  const ordered = [...vouchers].sort((a, b) => {
    const as = parseJournalSequence(a.journalNumber) ?? 0;
    const bs = parseJournalSequence(b.journalNumber) ?? 0;
    if (as !== bs) return as - bs;
    return a.journalNumber.localeCompare(b.journalNumber);
  });
  const start = ordered[0].journalNumber;
  const end = ordered[ordered.length - 1].journalNumber;
  const fileName =
    start === end ? `${start}.pdf` : `${start} - ${end}.pdf`;

  return { pdf, fileName };
}

function drawVoucherInBox(
  doc: PdfDoc,
  voucher: VoucherPdf,
  box: Box,
  remaining: VoucherEntry[],
  opts: {
    assets: PdfAssets;
    qrImage: Buffer | null;
    compact: boolean;
    fullBleed: boolean;
    continuation: boolean;
  },
) {
  const pad = opts.compact ? 6 : 0;
  const left = box.left + pad;
  const width = box.width - pad * 2;
  const right = left + width;
  const bottomLimit = box.top + box.height - (opts.compact ? 6 : 4);

  if (!opts.fullBleed) {
    doc
      .roundedRect(box.left, box.top, box.width, box.height, 4)
      .lineWidth(0.8)
      .strokeColor("#c5d0de")
      .stroke();
  }

  const headerBottom = drawHeader(doc, {
    left,
    top: box.top + pad,
    width,
    pageW: box.pageW,
    companyName: opts.assets.companyName,
    companyLine: opts.assets.companyLine,
    voucherTitle: `${TYPE_LABEL[voucher.type] ?? "Voucher"}${opts.continuation ? " (cont.)" : ""}`,
    logo: opts.assets.logo,
    compact: opts.compact,
    fullBleed: opts.fullBleed,
  });

  const boxH = opts.compact ? 26 : 34;
  const boxW = width / 3;
  const metaY = headerBottom + (opts.compact ? 8 : 12);
  drawMetaBox(
    doc,
    left,
    metaY,
    boxW - 6,
    boxH,
    "Voucher No.",
    voucher.journalNumber,
    opts.compact,
  );
  drawMetaBox(
    doc,
    left + boxW,
    metaY,
    boxW - 6,
    boxH,
    "Date",
    formatDate(voucher.date),
    opts.compact,
  );
  drawMetaBox(
    doc,
    left + boxW * 2,
    metaY,
    boxW,
    boxH,
    "Folio No.",
    voucher.folioNumber || "—",
    opts.compact,
  );

  let y = metaY + boxH + (opts.compact ? 8 : 12);
  lineText(doc, "NARRATION", left, y, {
    width,
    font: "Helvetica-Bold",
    size: opts.compact ? 7 : 8,
    color: MUTED,
  });
  y += opts.compact ? 10 : 12;
  const narrationHeight = opts.compact ? 18 : 28;
  wrapText(doc, voucher.narration || "—", left, y, {
    width,
    height: narrationHeight,
    font: "Helvetica",
    size: opts.compact ? 8 : 10,
    color: INK,
  });
  y += narrationHeight + (opts.compact ? 6 : 10);

  const debitW = opts.compact ? 78 : 90;
  const creditW = opts.compact ? 78 : 90;
  const folioW = opts.compact ? 52 : 58;
  const particularsW = width - folioW - debitW - creditW;
  const cols = {
    part: left,
    folio: left + particularsW,
    debit: left + particularsW + folioW,
    credit: left + particularsW + folioW + debitW,
  };

  const rowH = opts.compact ? 16 : 22;
  const headerH = opts.compact ? 16 : 20;
  const totalH = opts.compact ? 18 : 22;
  const signatureBlock = opts.compact ? 40 : 56;
  const qrSize = opts.compact ? 28 : 44;

  const tableTop = y;
  drawTableHeader(doc, cols, left, y, width, particularsW, headerH, debitW, creditW, folioW);
  y += headerH;

  const reserved = totalH + signatureBlock + 4;
  const available = bottomLimit - y - reserved;
  const maxRows = Math.max(1, Math.floor(available / rowH));
  const emptyFill = opts.continuation
    ? Math.min(remaining.length, maxRows)
    : Math.min(opts.compact ? 4 : 8, maxRows);
  const rowsThisPage = Math.min(maxRows, Math.max(remaining.length, emptyFill));
  const drawn = remaining.slice(0, rowsThisPage);
  const leftover = remaining.slice(rowsThisPage);

  for (let i = 0; i < rowsThisPage; i += 1) {
    const entry = drawn[i];
    drawRow(doc, left, y, width, rowH, i);
    if (entry) {
      writeEntry(doc, entry, cols, particularsW, y, rowH, debitW, creditW, opts.compact);
    }
    y += rowH;
  }

  drawColumnRules(doc, cols, tableTop, y);

  if (leftover.length) {
    lineText(doc, "Continued", left, y + 4, {
      font: "Helvetica-Oblique",
      size: 7,
      color: MUTED,
    });
    return leftover;
  }

  const debitTotal = voucher.entries.reduce((s, e) => s + Number(e.debit), 0);
  const creditTotal = voucher.entries.reduce((s, e) => s + Number(e.credit), 0);

  doc.rect(left, y, width, totalH).fill("#eef3f9");
  lineText(doc, "TOTAL", cols.part + 8, y + (opts.compact ? 5 : 6), {
    font: "Helvetica-Bold",
    size: opts.compact ? 8 : 9,
    color: NAVY,
  });
  lineText(doc, formatNumber(debitTotal), cols.debit, y + (opts.compact ? 5 : 6), {
    width: debitW - 8,
    align: "right",
    font: "Helvetica-Bold",
    size: opts.compact ? 8 : 9,
    color: NAVY,
  });
  lineText(doc, formatNumber(creditTotal), cols.credit, y + (opts.compact ? 5 : 6), {
    width: creditW - 8,
    align: "right",
    font: "Helvetica-Bold",
    size: opts.compact ? 8 : 9,
    color: NAVY,
  });
  y += totalH + (opts.compact ? 10 : 14);

  const sigW = Math.min(200, (width - qrSize - 24) / 2);
  drawSignature(doc, left, y, sigW, "Prepared by", voucher.preparedBy.name, opts.compact);
  drawSignature(
    doc,
    left + sigW + 16,
    y,
    sigW,
    "Approved by",
    voucher.approvedBy?.name ?? "",
    opts.compact,
  );
  if (opts.qrImage) {
    doc.image(opts.qrImage, right - qrSize, y, { width: qrSize, height: qrSize });
  }
  lineText(
    doc,
    `${formatMoney(debitTotal, opts.assets.currency)}  ·  ${voucher.journalNumber}`,
    left,
    bottomLimit - 2,
    { width: width - qrSize - 8, font: "Helvetica", size: 7, color: MUTED },
  );

  return leftover;
}

async function embedAttachmentImage(
  out: PdfLibDocument,
  bytes: Buffer,
  mime: string,
) {
  const tryPngFirst = mime.includes("png");
  try {
    return tryPngFirst ? await out.embedPng(bytes) : await out.embedJpg(bytes);
  } catch {
    return tryPngFirst ? await out.embedJpg(bytes) : await out.embedPng(bytes);
  }
}

async function appendAttachments(
  voucherPdf: Buffer,
  attachments: VoucherPdf["attachments"],
) {
  const out = await PdfLibDocument.load(voucherPdf);
  const font = await out.embedFont(StandardFonts.Helvetica);

  for (const attachment of attachments) {
    let bytes: Buffer;
    try {
      bytes = await readFile(absoluteUploadPath(attachment.storageKey));
    } catch {
      continue;
    }

    const mime = attachment.mimeType.toLowerCase();
    try {
      if (mime === "application/pdf" || attachment.fileName.toLowerCase().endsWith(".pdf")) {
        const src = await PdfLibDocument.load(bytes, { ignoreEncryption: true });
        const copied = await out.copyPages(src, src.getPageIndices());
        for (const page of copied) out.addPage(page);
        continue;
      }

      const image = await embedAttachmentImage(out, bytes, mime);
      const page = out.addPage([595.28, 841.89]);
      const { width, height } = page.getSize();
      const top = 28;
      page.drawText(attachment.fileName, {
        x: 24,
        y: height - 22,
        size: 9,
        font,
      });
      const maxW = width - 48;
      const maxH = height - top - 36;
      const scale = Math.min(maxW / image.width, maxH / image.height, 1);
      const w = image.width * scale;
      const h = image.height * scale;
      page.drawImage(image, {
        x: (width - w) / 2,
        y: height - top - 20 - h,
        width: w,
        height: h,
      });
    } catch {
      const page = out.addPage([595.28, 841.89]);
      page.drawText(`Attachment could not be added: ${attachment.fileName}`, {
        x: 40,
        y: page.getHeight() - 60,
        size: 11,
        font,
      });
    }
  }

  return Buffer.from(await out.save());
}

async function loadLogo(logoKey: string | null) {
  const candidates = [
    logoKey ? absoluteUploadPath(logoKey) : null,
    BUNDLED_LOGO,
  ].filter((p): p is string => Boolean(p));

  for (const filePath of candidates) {
    try {
      const raw = await readFile(filePath);
      return flattenLogoForPdf(raw);
    } catch {
      /* try next */
    }
  }
  return null;
}

function drawHeader(
  doc: PdfDoc,
  opts: {
    left: number;
    top: number;
    width: number;
    pageW: number;
    companyName: string;
    companyLine: string;
    voucherTitle: string;
    logo: Buffer | null;
    compact: boolean;
    fullBleed: boolean;
  },
) {
  const headerH = opts.compact ? 40 : 58;
  const barX = opts.fullBleed ? 0 : opts.left - 4;
  const barW = opts.fullBleed ? opts.pageW : opts.width + 8;

  doc.rect(barX, opts.top, barW, headerH).fill("#ffffff");
  doc.rect(barX, opts.top + headerH, barW, opts.compact ? 2 : 3).fill(GOLD);
  doc.rect(barX, opts.top + headerH + (opts.compact ? 2 : 3), barW, 1).fill(NAVY);

  let textLeft = opts.left;
  if (opts.logo) {
    const logoH = opts.compact ? 30 : 46;
    const logoW = Math.round(logoH * (777 / 499));
    doc.image(opts.logo, opts.left, opts.top + 5, { height: logoH, width: logoW });
    textLeft = opts.left + logoW + 10;
  }

  lineText(doc, opts.companyName, textLeft, opts.top + (opts.compact ? 8 : 12), {
    width: opts.width - (textLeft - opts.left) - 120,
    font: "Helvetica-Bold",
    size: opts.compact ? 11 : 16,
    color: NAVY,
  });
  if (opts.companyLine) {
    lineText(doc, opts.companyLine, textLeft, opts.top + (opts.compact ? 22 : 34), {
      width: opts.width - (textLeft - opts.left) - 120,
      font: "Helvetica",
      size: opts.compact ? 7 : 8,
      color: MUTED,
    });
  }

  lineText(doc, opts.voucherTitle, opts.left, opts.top + (opts.compact ? 10 : 16), {
    width: opts.width,
    align: "right",
    font: "Helvetica-Bold",
    size: opts.compact ? 10 : 14,
    color: NAVY,
  });

  return opts.top + headerH + 3;
}

function drawTableHeader(
  doc: PdfDoc,
  cols: { part: number; folio: number; debit: number; credit: number },
  left: number,
  y: number,
  width: number,
  particularsW: number,
  headerH: number,
  debitW: number,
  creditW: number,
  folioW: number,
) {
  doc.rect(left, y, width, headerH).fill(NAVY);
  const ty = y + (headerH - 8) / 2;
  lineText(doc, "PARTICULARS", cols.part + 8, ty, {
    width: particularsW - 16,
    font: "Helvetica-Bold",
    size: 8,
    color: "#ffffff",
  });
  lineText(doc, "FOLIO", cols.folio, ty, {
    width: folioW,
    align: "center",
    font: "Helvetica-Bold",
    size: 8,
    color: "#ffffff",
  });
  lineText(doc, "DEBIT", cols.debit, ty, {
    width: debitW - 8,
    align: "right",
    font: "Helvetica-Bold",
    size: 8,
    color: "#ffffff",
  });
  lineText(doc, "CREDIT", cols.credit, ty, {
    width: creditW - 8,
    align: "right",
    font: "Helvetica-Bold",
    size: 8,
    color: "#ffffff",
  });
}

function drawRow(
  doc: PdfDoc,
  left: number,
  y: number,
  width: number,
  rowH: number,
  index: number,
) {
  if (index % 2 === 1) doc.rect(left, y, width, rowH).fill("#f6f8fb");
  doc.rect(left, y, width, rowH).lineWidth(0.5).strokeColor(RULE).stroke();
}

function writeEntry(
  doc: PdfDoc,
  entry: VoucherEntry,
  cols: { part: number; folio: number; debit: number; credit: number },
  particularsW: number,
  y: number,
  rowH: number,
  debitW: number,
  creditW: number,
  compact: boolean,
) {
  const debit = Number(entry.debit);
  const credit = Number(entry.credit);
  const hasDesc = Boolean(entry.description) && !compact;
  lineText(doc, entry.account.name, cols.part + 8, y + (hasDesc ? 2 : rowH / 2 - 5), {
    width: particularsW - 16,
    font: "Helvetica-Bold",
    size: compact ? 8 : 9,
    color: INK,
  });
  if (hasDesc) {
    lineText(doc, entry.description ?? "", cols.part + 8, y + 12, {
      width: particularsW - 16,
      font: "Helvetica",
      size: 7,
      color: MUTED,
    });
  }
  lineText(doc, debit ? formatNumber(debit) : "", cols.debit, y + rowH / 2 - 5, {
    width: debitW - 8,
    align: "right",
    font: "Helvetica",
    size: compact ? 8 : 9,
    color: INK,
  });
  lineText(doc, credit ? formatNumber(credit) : "", cols.credit, y + rowH / 2 - 5, {
    width: creditW - 8,
    align: "right",
    font: "Helvetica",
    size: compact ? 8 : 9,
    color: INK,
  });
}

function drawColumnRules(
  doc: PdfDoc,
  cols: { folio: number; debit: number; credit: number },
  top: number,
  bottom: number,
) {
  doc
    .moveTo(cols.folio, top)
    .lineTo(cols.folio, bottom)
    .moveTo(cols.debit, top)
    .lineTo(cols.debit, bottom)
    .moveTo(cols.credit, top)
    .lineTo(cols.credit, bottom)
    .strokeColor("#c5d0de")
    .lineWidth(0.5)
    .stroke();
}

function drawMetaBox(
  doc: PdfDoc,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  compact: boolean,
) {
  doc.roundedRect(x, y, w, h, 3).lineWidth(1).strokeColor("#c5d0de").stroke();
  lineText(doc, label, x + 8, y + (compact ? 3 : 5), {
    font: "Helvetica",
    size: 7,
    color: "#6b7c8f",
  });
  lineText(doc, value, x + 8, y + (compact ? 12 : 16), {
    font: "Helvetica-Bold",
    size: compact ? 9 : 11,
    color: INK,
  });
}

function drawSignature(
  doc: PdfDoc,
  x: number,
  y: number,
  w: number,
  label: string,
  name: string,
  compact: boolean,
) {
  lineText(doc, label, x, y, { font: "Helvetica", size: compact ? 7 : 8, color: "#6b7c8f" });
  if (name) {
    lineText(doc, name, x, y + (compact ? 10 : 12), {
      font: "Helvetica-Bold",
      size: compact ? 8 : 10,
      color: INK,
    });
  }
  doc
    .moveTo(x, y + (compact ? 26 : 36))
    .lineTo(x + w, y + (compact ? 26 : 36))
    .strokeColor(NAVY)
    .lineWidth(0.8)
    .stroke();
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
  opts: {
    width: number;
    height: number;
    font?: string;
    size?: number;
    color?: string;
  },
) {
  doc
    .font(opts.font ?? "Helvetica")
    .fontSize(opts.size ?? 10)
    .fillColor(opts.color ?? INK);
  doc.text(text, x, y, {
    width: opts.width,
    height: opts.height,
    ellipsis: true,
    lineBreak: true,
  });
}
