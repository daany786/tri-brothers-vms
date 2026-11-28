import { prisma } from "@/lib/db";
import { generateNarration, suggestAccounts } from "@/lib/ai/suggest";
import { toNumber } from "@/lib/utils";

export type OcrResult = {
  rawText: string;
  vendorName?: string;
  amount?: number;
  invoiceDate?: string;
  invoiceNumber?: string;
  narration: string;
  debitAccountName?: string;
  creditAccountName?: string;
  reason: string;
};

export async function extractInvoice(buffer: Buffer, mimeType: string): Promise<OcrResult> {
  const rawText = await readText(buffer, mimeType);
  const parsed = parseInvoiceText(rawText);
  const suggestion = await suggestAccounts({
    narration: parsed.vendorName ?? rawText.slice(0, 200),
    vendorName: parsed.vendorName,
    voucherType: "PAYMENT",
  });
  const narration = generateNarration({
    vendorName: parsed.vendorName,
    invoiceNumber: parsed.invoiceNumber,
    invoiceDate: parsed.invoiceDate,
    amount: parsed.amount,
  });

  await prisma.aiExtraction.create({
    data: {
      rawText: rawText.slice(0, 20000),
      vendorName: parsed.vendorName,
      amount: parsed.amount,
      invoiceDate: parsed.invoiceDate ? new Date(parsed.invoiceDate) : undefined,
      invoiceNumber: parsed.invoiceNumber,
      narration,
    },
  });

  return {
    rawText,
    ...parsed,
    narration,
    debitAccountName: suggestion.debitAccountName,
    creditAccountName: suggestion.creditAccountName,
    reason: suggestion.reason,
  };
}

async function readText(buffer: Buffer, mimeType: string): Promise<string> {
  if (process.env.OPENAI_API_KEY && mimeType.startsWith("image/")) {
    try {
      return await extractWithOpenAI(buffer, mimeType);
    } catch {
      // fall through to local OCR
    }
  }

  if (mimeType === "application/pdf") {
    const asLatin = buffer.toString("latin1");
    const textMatches = [...asLatin.matchAll(/\(([\x20-\x7E]{4,})\)/g)].map(
      (m) => m[1],
    );
    if (textMatches.join(" ").length > 20) {
      return textMatches.join("\n");
    }
  }

  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng", undefined, {
      cachePath: `${process.env.VMS_DATA_DIR || process.cwd()}/tesseract-cache`,
    });
    const result = await worker.recognize(buffer);
    await worker.terminate();
    return result.data.text;
  } catch {
    return buffer.toString("utf8").slice(0, 5000);
  }
}

async function extractWithOpenAI(buffer: Buffer, mimeType: string) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract vendor name, invoice number, invoice date (YYYY-MM-DD), and total amount from this invoice. Return plain text.",
            },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${buffer.toString("base64")}`,
              },
            },
          ],
        },
      ],
    }),
  });
  const json = await res.json();
  return String(json.choices?.[0]?.message?.content ?? "");
}

export function parseInvoiceText(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const invoiceNumber =
    matchGroup(text, /(?:invoice|inv|bill)\s*(?:no\.?|number|#)\s*[:.]?\s*([A-Z0-9-\/]+)/i) ??
    undefined;

  const dateRaw =
    matchGroup(text, /(\d{4}-\d{2}-\d{2})/) ??
    matchGroup(text, /(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/);

  const amountCandidates = [...text.matchAll(/(?:rs\.?|pkr|total|amount|grand total)[^\d]{0,12}([\d,]+\.\d{2}|\d{1,3}(?:,\d{3})+)/gi)];
  const amounts = amountCandidates
    .map((m) => toNumber(m[1].replace(/,/g, "")))
    .filter((n) => n > 0);
  const amount = amounts.length ? Math.max(...amounts) : undefined;

  const skip = /invoice|total|date|amount|bill|tax|qty|description/i;
  const vendorName = lines.find((l) => l.length > 3 && !skip.test(l) && !/^\d/.test(l));

  return {
    vendorName,
    invoiceNumber,
    invoiceDate: normalizeDate(dateRaw),
    amount,
  };
}

function matchGroup(text: string, re: RegExp) {
  return text.match(re)?.[1];
}

function normalizeDate(raw?: string) {
  if (!raw) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parts = raw.split(/[\/.-]/).map(Number);
  if (parts.length !== 3) return undefined;
  const [a, b, c] = parts;
  const year = c < 100 ? 2000 + c : c;
  const date = a > 12 ? new Date(year, b - 1, a) : new Date(year, a - 1, b);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString().slice(0, 10);
}
