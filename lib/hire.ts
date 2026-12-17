/**
 * Hire requests as the review app's API returns them (hire.js there): people
 * booking the business to come to them, and the business's answers. The
 * dashboard's Hire screens, Today, the calendar and the public pages.
 */

/** What is stored. */
export type HireStatus = "requested" | "quoted" | "confirmed" | "declined" | "cancelled";
/** What the request is, read off it: Done and Expired come from the dates. */
export type HireState = HireStatus | "done" | "expired";

export interface HireRequest {
  id: number;
  reference: string;
  status: HireStatus;
  state: HireState;
  /** website, marketplace or desk. */
  source: string;
  /** YYYY-MM-DD, the business's own days. */
  firstDay: string;
  lastDay: string;
  /** HH:MM, or null when not given. */
  startsAt: string | null;
  endsAt: string | null;
  occasion: string;
  place: string;
  audience: number | null;
  packageId: number | null;
  packageName: string | null;
  message: string;
  name: string;
  organisation: string | null;
  email: string | null;
  phone: string | null;
  priceMinor: number | null;
  reply: string;
  cancelledBy: "customer" | "business" | null;
  createdAt: string;
  repliedAt: string | null;
  confirmedAt: string | null;
}

export interface HirePackage {
  id: number;
  name: string;
  description: string;
  fromMinor: number | null;
}

export interface HireList {
  today: string;
  currency: string;
  requests: HireRequest[];
}

export interface HireDetail {
  today: string;
  currency: string;
  request: HireRequest;
  /** Confirmed jobs on any of the same days. */
  clashes: HireRequest[];
  packages: HirePackage[];
}

export interface HireSettings {
  enabled: boolean;
  intro: string;
  currency: string;
  packages: HirePackage[];
}

/** The hire page: nothing about who booked the busy days. */
export interface PublicHire {
  business: { slug: string; name: string; place: string; listed: boolean };
  today: string;
  currency: string;
  intro: string;
  about: string;
  packages: HirePackage[];
  busy: { firstDay: string; lastDay: string }[];
}

/** A request as its customer sees it. */
export interface HireView {
  reference: string;
  status: HireStatus;
  state: HireState;
  firstDay: string;
  lastDay: string;
  startsAt: string | null;
  endsAt: string | null;
  occasion: string;
  place: string;
  audience: number | null;
  packageName: string | null;
  message: string;
  name: string;
  priceMinor: number | null;
  reply: string;
  cancelledBy: "customer" | "business" | null;
  currency: string;
  business: { slug: string; name: string; contact: { phone: string; email: string; line: string; whatsapp: string } };
}

/** Labels and pill tones for the dashboard. */
export const HIRE_STATE: Record<HireState, { label: string; tone: string }> = {
  requested: { label: "Needs a Reply", tone: "warn" },
  quoted: { label: "Price Sent", tone: "info" },
  confirmed: { label: "Booked", tone: "good" },
  done: { label: "Done", tone: "muted" },
  expired: { label: "Expired", tone: "muted" },
  declined: { label: "Declined", tone: "muted" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export const SOURCE_LABEL: Record<string, string> = {
  website: "Your Website",
  marketplace: "Reviewslip",
  desk: "You",
};

/** "Fri 18 Dec 2026" from "2026-12-18", for the dashboard. */
export function hireDay(iso: string, withYear = true): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  }).replace(",", "");
}

/** "Fri 18 Dec 2026" or "Fri 18 – Sun 20 Dec 2026". */
export function hireDays(firstDay: string, lastDay: string): string {
  if (firstDay === lastDay) return hireDay(firstDay);
  return `${hireDay(firstDay, firstDay.slice(0, 4) !== lastDay.slice(0, 4))} – ${hireDay(lastDay)}`;
}

/** "18:00–23:00", "From 18:00", or "" when no time was given. */
export function hireTimes(startsAt: string | null, endsAt: string | null): string {
  if (startsAt && endsAt) return `${startsAt}–${endsAt}`;
  if (startsAt) return `From ${startsAt}`;
  if (endsAt) return `Until ${endsAt}`;
  return "";
}

/** "THB 15,000". */
export function hireMoney(minor: number, currency: string): string {
  const whole = minor % 100 === 0;
  return `${currency} ${(minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

/** A typed price ("15000", "15,000.50") in minor units, or null when empty or not a price. */
export function parsePrice(typed: string): number | null {
  const clean = typed.replace(/[,\s]/g, "");
  if (!clean) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return NaN;
  return Math.round(Number(clean) * 100);
}

/** Minor units back to what the price box shows: "15000" or "15000.50". */
export function priceInput(minor: number | null): string {
  if (minor === null) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

/** The days a confirmed job holds, as YYYY-MM-DD. */
export function daysOf(firstDay: string, lastDay: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${firstDay}T00:00:00Z`); t <= Date.parse(`${lastDay}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}
