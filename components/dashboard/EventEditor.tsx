"use client";

import { useState, useTransition } from "react";

import type { EventStatus, VenueEvent } from "@/lib/events";

import styles from "./MarketListing.module.css";

export interface EventInput {
  title: string;
  day: string;
  startsAt: string;
  endsAt: string;
  description: string;
  capacity: number;
  status: EventStatus;
  tickets: { id: number | null; name: string; priceMinor: number; limit: number | null }[];
}

interface TicketRow {
  key: string;
  id: number | null;
  name: string;
  price: string;
  limit: string;
}

interface Draft {
  title: string;
  day: string;
  startsAt: string;
  endsAt: string;
  description: string;
  capacity: string;
  status: EventStatus;
  tickets: TicketRow[];
}

function fromEvent(event: VenueEvent | null, today: string): Draft {
  if (!event) {
    return {
      title: "",
      day: today,
      startsAt: "19:00",
      endsAt: "",
      description: "",
      capacity: "50",
      status: "draft",
      tickets: [{ key: "n0", id: null, name: "General", price: "0", limit: "" }],
    };
  }
  return {
    title: event.title,
    day: event.day,
    startsAt: event.startsAt,
    endsAt: event.endsAt ?? "",
    description: event.description,
    capacity: String(event.capacity),
    status: event.status,
    tickets: event.tickets.map((t) => ({
      key: `t${t.id}`,
      id: t.id,
      name: t.name,
      price: String(t.priceMinor / 100),
      limit: t.limit === null ? "" : String(t.limit),
    })),
  };
}

function toInput(d: Draft): EventInput {
  return {
    title: d.title,
    day: d.day,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    description: d.description,
    capacity: Number(d.capacity),
    status: d.status,
    tickets: d.tickets.map((t) => ({
      id: t.id,
      name: t.name,
      priceMinor: Math.round(Number(t.price || 0) * 100),
      limit: t.limit.trim() === "" ? null : Number(t.limit),
    })),
  };
}

/**
 * An event's details and its ticket types: the Edit View's form.
 *
 * Save is the one way to keep changes, disabled until something differs from
 * what was saved, and quiet when it works. A new event saves as a Draft unless
 * the status says otherwise: nobody can book it until it is On Sale.
 *
 * Ticket prices are typed in the venue's currency and kept in minor units. A
 * ticket type somebody has booked cannot be removed — its limit is how to stop
 * selling it — and the server says so if it is tried.
 */
export default function EventEditor({
  event,
  today,
  currency,
  readOnly = false,
  save,
  remove,
}: {
  event: VenueEvent | null;
  today: string;
  currency: string;
  readOnly?: boolean;
  save: (input: EventInput) => Promise<{ error?: string }>;
  remove?: () => Promise<{ error?: string }>;
}) {
  const [draft, setDraft] = useState<Draft>(() => fromEvent(event, today));
  const [saved, setSaved] = useState<Draft>(draft);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [counter, setCounter] = useState(1);

  const dirty = event === null || JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError("");
  };
  // Sold is read from the event as it is now, not the draft: it moves while
  // the page is open (a door sale, a booking online), and Save never sends it.
  const soldOf = (t: TicketRow) => (t.id ? (event?.tickets.find((x) => x.id === t.id)?.sold ?? 0) : 0);
  const setTicket = (key: string, patch: Partial<TicketRow>) =>
    set({ tickets: draft.tickets.map((t) => (t.key === key ? { ...t, ...patch } : t)) });

  function onSave() {
    start(async () => {
      const result = await save(toInput(draft));
      if (result?.error) setError(result.error);
      else setSaved(draft);
    });
  }

  function onRemove() {
    if (!remove) return;
    if (!window.confirm(`Delete ${draft.title || "this event"}? This cannot be undone.`)) return;
    start(async () => {
      const result = await remove();
      if (result?.error) setError(result.error);
    });
  }

  return (
    <fieldset className={styles.stack} disabled={readOnly || pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <label className={styles.field}>
        Name
        <input
          value={draft.title}
          maxLength={120}
          placeholder="Live Jazz on the Deck"
          onChange={(e) => set({ title: e.target.value })}
          required
        />
      </label>

      <div className={styles.row3}>
        <label className={styles.field}>
          Day
          <input type="date" value={draft.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
        <label className={styles.field}>
          Starts
          <input type="time" value={draft.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
        </label>
        <label className={styles.field}>
          Ends
          <input type="time" value={draft.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
        </label>
      </div>

      <div className={styles.row2}>
        <label className={styles.field}>
          Places
          <input
            type="number"
            min={1}
            max={100000}
            value={draft.capacity}
            onChange={(e) => set({ capacity: e.target.value })}
          />
          <span className={styles.hint}>Every ticket takes one place, whatever its type.</span>
        </label>
        <label className={styles.field}>
          Status
          <select value={draft.status} onChange={(e) => set({ status: e.target.value as EventStatus })}>
            <option value="draft">Draft</option>
            <option value="on_sale">On Sale</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <span className={styles.hint}>
            {draft.status === "draft"
              ? "Being set up: guests cannot see or book it."
              : draft.status === "on_sale"
                ? "Guests can see it and book until it is full or over."
                : "Off sale. Bookings already taken are kept on the guest list."}
          </span>
        </label>
      </div>

      <label className={styles.field}>
        About
        <textarea
          rows={4}
          maxLength={4000}
          value={draft.description}
          placeholder="Who is playing, what to expect, what is included, dress code."
          onChange={(e) => set({ description: e.target.value })}
        />
      </label>

      <fieldset className={styles.fieldset}>
        <legend>Tickets</legend>
        <table className="admin-table is-middle ev-tickets">
          <thead>
            <tr>
              <th>Ticket Type</th>
              <th>Price ({currency})</th>
              <th>Limit</th>
              <th className="num">Sold</th>
              {readOnly ? null : <th aria-label="Remove" />}
            </tr>
          </thead>
          <tbody>
            {draft.tickets.map((t) => (
              <tr key={t.key}>
                <td>
                  <input
                    aria-label="Ticket type"
                    value={t.name}
                    maxLength={60}
                    placeholder="General"
                    onChange={(e) => setTicket(t.key, { name: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`${t.name || "Ticket"} price`}
                    type="number"
                    min={0}
                    step="any"
                    value={t.price}
                    onChange={(e) => setTicket(t.key, { price: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`${t.name || "Ticket"} limit`}
                    type="number"
                    min={1}
                    value={t.limit}
                    placeholder="No limit"
                    onChange={(e) => setTicket(t.key, { limit: e.target.value })}
                  />
                </td>
                <td className="num">{soldOf(t)}</td>
                {readOnly ? null : (
                  <td>
                    <button
                      type="button"
                      className="btn btn-quiet"
                      disabled={draft.tickets.length === 1 || soldOf(t) > 0}
                      title={soldOf(t) > 0 ? "Booked already: set a limit to stop selling it" : undefined}
                      onClick={() => set({ tickets: draft.tickets.filter((x) => x.key !== t.key) })}
                    >
                      Remove
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.hint} style={{ margin: 0 }}>
          Price 0 for a free ticket. A limit caps that type, like 20 Early Bird; the event&apos;s places cap them all.
        </p>
        {readOnly ? null : (
          <div>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={draft.tickets.length >= 10}
              onClick={() => {
                setCounter((n) => n + 1);
                set({
                  tickets: [...draft.tickets, { key: `n${counter}`, id: null, name: "", price: "0", limit: "" }],
                });
              }}
            >
              Add Ticket Type
            </button>
          </div>
        )}
      </fieldset>

      {readOnly ? null : (
        <div className={styles.actions}>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          {remove && event && event.sold === 0 && event.state !== "finished" ? (
            <button type="button" className="btn btn-quiet" onClick={onRemove}>
              Delete
            </button>
          ) : null}
          <button type="button" className="btn btn-go" disabled={!dirty || pending} onClick={onSave}>
            {pending ? "Saving…" : event ? "Save" : "Create Event"}
          </button>
        </div>
      )}
    </fieldset>
  );
}
