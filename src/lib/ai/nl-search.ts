import type { VoucherListFilters } from "@/lib/vouchers";
import { endOfDay, startOfDay } from "@/lib/utils";
import {
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from "date-fns";

const MONTHS: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

export function parseNaturalLanguageQuery(query: string): VoucherListFilters & {
  interpreted: string;
} {
  const q = query.trim();
  const lower = q.toLowerCase();
  const filters: VoucherListFilters = {};
  const notes: string[] = [];
  const now = new Date();

  if (/pending approval|pending/.test(lower)) {
    filters.status = "PENDING_APPROVAL";
    notes.push("status: pending approval");
  } else if (/approved/.test(lower)) {
    filters.status = "APPROVED";
    notes.push("status: approved");
  } else if (/rejected/.test(lower)) {
    filters.status = "REJECTED";
    notes.push("status: rejected");
  } else if (/posted|quickbooks/.test(lower)) {
    filters.status = "POSTED";
    notes.push("status: posted");
  } else if (/draft/.test(lower)) {
    filters.status = "DRAFT";
    notes.push("status: draft");
  }

  if (/payment/.test(lower)) filters.type = "PAYMENT";
  else if (/receipt/.test(lower)) filters.type = "RECEIPT";
  else if (/contra/.test(lower)) filters.type = "CONTRA";
  else if (/journal/.test(lower)) filters.type = "JOURNAL";

  if (/today/.test(lower)) {
    filters.from = startOfDay(now).toISOString();
    filters.to = endOfDay(now).toISOString();
    notes.push("date: today");
  } else if (/yesterday/.test(lower)) {
    const y = subDays(now, 1);
    filters.from = startOfDay(y).toISOString();
    filters.to = endOfDay(y).toISOString();
    notes.push("date: yesterday");
  } else if (/this week/.test(lower)) {
    filters.from = startOfWeek(now, { weekStartsOn: 1 }).toISOString();
    filters.to = endOfDay(now).toISOString();
    notes.push("date: this week");
  } else if (/this month/.test(lower)) {
    filters.from = startOfMonth(now).toISOString();
    filters.to = endOfDay(now).toISOString();
    notes.push("date: this month");
  }

  const monthMatch = lower.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/,
  );
  if (monthMatch && !filters.from) {
    const month = MONTHS[monthMatch[1]];
    const yearMatch = lower.match(/\b(20\d{2})\b/);
    const year = yearMatch ? Number(yearMatch[1]) : now.getFullYear();
    const from = new Date(year, month, 1);
    const to = new Date(year, month + 1, 0, 23, 59, 59, 999);
    filters.from = from.toISOString();
    filters.to = to.toISOString();
    notes.push(`date: ${monthMatch[1]} ${year}`);
  }

  const above = lower.match(
    /(?:above|over|greater than|more than|>\s*)([0-9,]+(?:\.\d+)?)/,
  );
  const amount = above?.[1]?.replace(/,/g, "");
  if (amount) {
    filters.q = amount;
    notes.push(`amount: ${amount}`);
  } else {
    const leftover = q
      .replace(
        /show|find|vouchers?|expenses?|from|in|pending|approvals?|approved|rejected|posted|draft|today|yesterday|this week|this month|above|over|greater than|more than|payment|receipt|contra|journal/gi,
        " ",
      )
      .replace(
        /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|20\d{2})\b/gi,
        " ",
      )
      .replace(/[0-9,]+(?:\.\d+)?/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (leftover.length > 1) {
      filters.q = leftover;
      notes.push(`search: ${leftover}`);
    }
  }

  if (/-(\d+)\s*month/.test(lower) || /last month/.test(lower)) {
    const last = subMonths(now, 1);
    filters.from = startOfMonth(last).toISOString();
    filters.to = endOfDay(new Date(last.getFullYear(), last.getMonth() + 1, 0)).toISOString();
    notes.push("date: last month");
  }

  return {
    ...filters,
    interpreted: notes.length ? notes.join(" · ") : `keyword search: ${q}`,
  };
}
