/**
 * A venue's events as the review app's API returns them (venueevents.js there):
 * the dashboard's Events screens, Today, the calendar and the public pages.
 */

/** What the owner sets. */
export type EventStatus = "draft" | "on_sale" | "cancelled";
/** What the event is, read off it: Sold Out and Finished are never stored. */
export type EventState = "draft" | "on_sale" | "sold_out" | "finished" | "cancelled";
export type EventBookingStatus = "confirmed" | "checked_in" | "cancelled";

export interface EventTicket {
  id: number;
  name: string;
  priceMinor: number;
  limit: number | null;
  sold: number;
  left: number;
}

export interface VenueEvent {
  id: number;
  title: string;
  /** YYYY-MM-DD, the venue's own day. */
  day: string;
  /** HH:MM, the venue's own time. */
  startsAt: string;
  endsAt: string | null;
  description: string;
  capacity: number;
  status: EventStatus;
  state: EventState;
  sold: number;
  left: number;
  checkedIn: number;
  revenueMinor: number;
  fromMinor: number | null;
  tickets: EventTicket[];
}

export interface EventBookingLine {
  ticketId: number;
  name: string;
  qty: number;
  unitMinor: number;
}

export interface EventBooking {
  id: number;
  reference: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: EventBookingStatus;
  /** website, marketplace or desk. */
  source: string;
  totalMinor: number;
  notes: string;
  tickets: number;
  lines: EventBookingLine[];
  createdAt: string;
  checkedInAt: string | null;
}

export interface EventList {
  today: string;
  currency: string;
  events: VenueEvent[];
}

export interface EventDetail {
  today: string;
  currency: string;
  event: VenueEvent;
  bookings: EventBooking[];
}

/** An event for its public page: nothing about who booked it. */
export interface PublicEvent {
  id: number;
  title: string;
  day: string;
  startsAt: string;
  endsAt: string | null;
  description: string;
  state: EventState;
  left: number;
  fromMinor: number | null;
  tickets: { id: number; name: string; priceMinor: number; left: number }[];
}

export interface PublicVenueRef {
  slug: string;
  name: string;
  listed: boolean;
}

export interface TicketsView {
  reference: string;
  status: EventBookingStatus;
  guestName: string;
  totalMinor: number;
  currency: string;
  lines: { name: string; qty: number; unitMinor: number }[];
  event: { id: number; title: string; day: string; startsAt: string; endsAt: string | null; cancelled: boolean };
  venue: { slug: string; name: string; contact: { phone: string; email: string; line: string; whatsapp: string } };
}

/** Labels and pill tones for the dashboard. */
export const EVENT_STATE: Record<EventState, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "muted" },
  on_sale: { label: "On Sale", tone: "good" },
  sold_out: { label: "Sold Out", tone: "info" },
  finished: { label: "Finished", tone: "muted" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export const BOOKING_STATE: Record<EventBookingStatus, { label: string; tone: string }> = {
  confirmed: { label: "Booked", tone: "info" },
  checked_in: { label: "Checked In", tone: "good" },
  cancelled: { label: "Cancelled", tone: "bad" },
};

export const SOURCE_LABEL: Record<string, string> = {
  website: "Your Website",
  marketplace: "Reviewslip",
  desk: "Desk",
};

/** "Fri 18 Dec 2026" from "2026-12-18", for the dashboard. */
export function eventDay(iso: string, withYear = true): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** "THB 1,500", or "Free". */
export function eventMoney(minor: number, currency: string): string {
  if (minor === 0) return "Free";
  const whole = minor % 100 === 0;
  return `${currency} ${(minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}
