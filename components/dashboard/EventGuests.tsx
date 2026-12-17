"use client";

import { useMemo, useState, useTransition } from "react";

import {
  BOOKING_STATE,
  SOURCE_LABEL,
  eventMoney,
  type EventBooking,
  type EventBookingStatus,
  type VenueEvent,
} from "@/lib/events";

/**
 * An event's guest list: who booked, how many tickets, and the door.
 *
 * Check In is one click per booking, and undoes the same way. The search box
 * takes a name, an email, a phone number or the reference on the guest's
 * confirmation. Sell at the Door adds a booking there and then: a name and
 * how many of each ticket, paid at the desk.
 */
export default function EventGuests({
  event,
  bookings,
  currency,
  setStatus,
  sell,
}: {
  event: VenueEvent;
  bookings: EventBooking[];
  currency: string;
  setStatus: (id: number, status: EventBookingStatus) => Promise<{ error?: string }>;
  sell: (input: {
    guest: { name: string; email: string; phone: string };
    lines: { ticketId: number; qty: number }[];
  }) => Promise<{ error?: string; reference?: string }>;
}) {
  const [find, setFind] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [selling, setSelling] = useState(false);
  const [guest, setGuest] = useState({ name: "", email: "", phone: "" });
  const [qty, setQty] = useState<Record<number, number>>({});
  const [sold, setSold] = useState("");

  const open = event.state !== "cancelled" && event.state !== "finished";
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!q) return bookings;
    return bookings.filter((b) =>
      [b.name, b.email, b.phone, b.reference].some((v) => v && v.toLowerCase().includes(q))
    );
  }, [bookings, find]);

  const ticketsWanted = Object.values(qty).reduce((n, v) => n + (v || 0), 0);
  const totalMinor = event.tickets.reduce((n, t) => n + (qty[t.id] || 0) * t.priceMinor, 0);

  function act(id: number, status: EventBookingStatus) {
    setError("");
    start(async () => {
      const result = await setStatus(id, status);
      if (result?.error) setError(result.error);
    });
  }

  function onSell(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    start(async () => {
      const result = await sell({
        guest,
        lines: Object.entries(qty)
          .filter(([, n]) => n > 0)
          .map(([ticketId, n]) => ({ ticketId: Number(ticketId), qty: n })),
      });
      if (result?.error) {
        setError(result.error);
        return;
      }
      setSold(`${guest.name}: ${ticketsWanted} ticket${ticketsWanted === 1 ? "" : "s"}, ${result.reference}`);
      setGuest({ name: "", email: "", phone: "" });
      setQty({});
      setSelling(false);
    });
  }

  return (
    <div className="ev-guests">
      <div className="ev-guests-bar">
        <input
          type="search"
          className="desk-find"
          placeholder="Find a name, phone or reference"
          aria-label="Find a guest"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        {open && !selling ? (
          <button type="button" className="btn" disabled={event.left === 0} onClick={() => setSelling(true)}>
            Sell at the Door
          </button>
        ) : null}
      </div>

      {sold ? (
        <p className="ev-said" role="status">
          Sold. {sold}
        </p>
      ) : null}
      {error ? (
        <p className="ev-said is-bad" role="alert">
          {error}
        </p>
      ) : null}

      {selling ? (
        <form className="ev-sell" onSubmit={onSell}>
          <div className="ev-sell-who">
            <label>
              <span>Name</span>
              <input
                value={guest.name}
                maxLength={120}
                required
                autoFocus
                onChange={(e) => setGuest({ ...guest, name: e.target.value })}
              />
            </label>
            <label>
              <span>Phone</span>
              <input value={guest.phone} maxLength={24} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} />
            </label>
            <label>
              <span>Email</span>
              <input
                type="email"
                value={guest.email}
                maxLength={254}
                onChange={(e) => setGuest({ ...guest, email: e.target.value })}
              />
            </label>
          </div>
          <div className="ev-sell-tickets">
            {event.tickets.map((t) => (
              <label key={t.id}>
                <span>
                  {t.name} · {eventMoney(t.priceMinor, currency)}
                  {t.left < 10 ? ` · ${t.left} left` : ""}
                </span>
                <input
                  type="number"
                  min={0}
                  max={t.left}
                  value={qty[t.id] ?? 0}
                  disabled={t.left === 0}
                  onChange={(e) => setQty({ ...qty, [t.id]: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>
            ))}
          </div>
          <div className="ev-sell-go">
            <span>
              {ticketsWanted === 0
                ? "Pick how many tickets"
                : `${ticketsWanted} ticket${ticketsWanted === 1 ? "" : "s"} · ${
                    totalMinor === 0 ? "Free" : `${eventMoney(totalMinor, currency)} to take`
                  }`}
            </span>
            <button type="button" className="btn btn-quiet" onClick={() => setSelling(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-go" disabled={pending || ticketsWanted === 0 || !guest.name.trim()}>
              Sell
            </button>
          </div>
        </form>
      ) : null}

      {bookings.length === 0 ? (
        <p className="admin-empty">Nobody has booked yet.</p>
      ) : shown.length === 0 ? (
        <p className="admin-empty">Nobody matches that.</p>
      ) : (
        <div className="admin-scroll">
          <table className="admin-table is-middle">
            <thead>
              <tr>
                <th>Guest</th>
                <th>Tickets</th>
                <th>Reference</th>
                <th>From</th>
                <th className="num">Total</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} className={b.status === "cancelled" ? "is-muted" : undefined}>
                  <td className="primary">
                    {b.name}
                    {b.phone || b.email ? <span className="ev-contact">{b.phone || b.email}</span> : null}
                  </td>
                  <td>{b.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</td>
                  <td className="mono">{b.reference}</td>
                  <td>{SOURCE_LABEL[b.source] ?? b.source}</td>
                  <td className="num">{eventMoney(b.totalMinor, currency)}</td>
                  <td>
                    <span className="bp-pill" data-tone={BOOKING_STATE[b.status].tone}>
                      {BOOKING_STATE[b.status].label}
                    </span>
                  </td>
                  <td className="ev-acts">
                    {b.status === "confirmed" ? (
                      <>
                        <button type="button" className="btn btn-go" disabled={pending} onClick={() => act(b.id, "checked_in")}>
                          Check In
                        </button>
                        <button
                          type="button"
                          className="btn btn-quiet"
                          disabled={pending}
                          onClick={() => {
                            if (window.confirm(`Cancel ${b.name}'s ${b.tickets} ticket${b.tickets === 1 ? "" : "s"}? Their places go back on sale.`))
                              act(b.id, "cancelled");
                          }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : b.status === "checked_in" ? (
                      <button type="button" className="btn btn-quiet" disabled={pending} onClick={() => act(b.id, "confirmed")}>
                        Undo Check In
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
