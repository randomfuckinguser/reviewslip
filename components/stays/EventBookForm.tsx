"use client";

import { useActionState, useState } from "react";

import type { Locale } from "@/lib/i18n/config";
import type { PublicEvent } from "@/lib/events";
import { fill, money } from "@/lib/stays-format";
import type { EventsText } from "@/lib/events-text";
import type { StaysText } from "@/lib/stays-text";

import styles from "./stays.module.css";

export interface EventBookState {
  error?: string;
  values?: { name: string; email: string; phone: string; requests: string };
}

/**
 * How many of each ticket, who they are for, and Confirm.
 *
 * The same guest fields as a room's checkout. A server action does the
 * booking, so it works with JavaScript off; the total is worked out here as
 * the guest picks, and sent with the booking so a price changed meanwhile is
 * refused with the new one rather than charged.
 */
export default function EventBookForm({
  action,
  event,
  currency,
  lang,
  t,
  e,
  agree,
  hidden,
}: {
  action: (state: EventBookState, data: FormData) => Promise<EventBookState>;
  event: PublicEvent;
  currency: string;
  lang: Locale;
  t: StaysText;
  e: EventsText;
  agree: string;
  hidden: Record<string, string>;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [qty, setQty] = useState<Record<string, number>>(() =>
    // One of the first ticket to start: most bookings are one or two of one kind.
    event.tickets.length === 1 && event.tickets[0].left > 0 ? { [event.tickets[0].id]: 1 } : {}
  );
  const v = state.values;
  const picked = qty;
  const count = Object.values(picked).reduce((n, q) => n + q, 0);
  const totalMinor = event.tickets.reduce((n, tk) => n + (picked[tk.id] || 0) * tk.priceMinor, 0);
  const maxFor = (left: number) => Math.min(left, event.left, 20);

  return (
    <form action={submit} className={styles.form}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="expectTotalMinor" value={totalMinor} />

      <h2 className={styles.h2} style={{ margin: 0 }}>{e.tickets}</h2>
      <div className={styles.ticketRows}>
        {event.tickets.map((tk) => (
          <div key={tk.id} className={styles.ticketRow}>
            <span className={styles.ticketName}>
              <strong>{tk.name}</strong>
              <span>
                {tk.priceMinor === 0 ? e.free : money(tk.priceMinor, currency, lang)}
                {tk.left === 0 ? ` · ${e.soldOut}` : tk.left <= 10 ? ` · ${fill(e.left, { n: tk.left })}` : ""}
              </span>
            </span>
            <label>
              <select
                aria-label={`${e.quantity}: ${tk.name}`}
                className={styles.input}
                name={`qty-${tk.id}`}
                value={picked[tk.id] ?? 0}
                disabled={tk.left === 0}
                onChange={(ev) => setQty({ ...picked, [tk.id]: Number(ev.target.value) })}
              >
                {Array.from({ length: maxFor(tk.left) + 1 }, (_, n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ))}
      </div>
      <dl className={`${styles.lines} ${styles.totalLine}`}>
        <div>
          <dt>{t.total}</dt>
          <dd>{totalMinor === 0 ? (count ? e.free : "—") : money(totalMinor, currency, lang)}</dd>
        </div>
      </dl>

      <h2 className={styles.h2} style={{ margin: "0.5rem 0 0" }}>{e.yourDetails}</h2>
      <label className={styles.label}>
        {t.fullName}
        <input className={styles.input} name="name" autoComplete="name" required maxLength={120} defaultValue={v?.name} />
      </label>
      <div className={styles.formRow}>
        <label className={styles.label}>
          {t.email}
          <input className={styles.input} name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={v?.email} />
        </label>
        <label className={styles.label}>
          {t.phone}
          <input className={styles.input} name="phone" type="tel" autoComplete="tel" required maxLength={24} placeholder="+66 81 234 5678" defaultValue={v?.phone} />
          <span className={styles.hint}>{t.phoneHint}</span>
        </label>
      </div>
      <label className={styles.label}>
        {t.requests}
        <textarea className={styles.input} name="requests" rows={2} maxLength={1000} defaultValue={v?.requests} />
      </label>

      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}

      <p className={styles.note} style={{ margin: 0 }}>{agree}</p>
      <button type="submit" className="btn btn-go" disabled={pending || count === 0}>
        {pending ? t.confirming : count === 0 ? e.pickTickets.replace(/[.。]$/, "") : t.confirm}
      </button>
    </form>
  );
}
