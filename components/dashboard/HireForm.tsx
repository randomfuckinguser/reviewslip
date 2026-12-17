"use client";

import { useState, useTransition } from "react";

import { parsePrice, priceInput, type HirePackage, type HireRequest } from "@/lib/hire";

import styles from "./MarketListing.module.css";

export interface HireInput {
  firstDay: string;
  lastDay: string;
  startsAt: string;
  endsAt: string;
  occasion: string;
  place: string;
  audience: number | null;
  packageId: number | null;
  message: string;
  contact: { name: string; organisation: string; email: string; phone: string };
  /** Only for a new booking: the price agreed, if one was. */
  priceMinor?: number | null;
}

type Draft = Omit<HireInput, "audience" | "packageId" | "priceMinor"> & {
  audience: string;
  packageId: string;
  price: string;
};

function fromRequest(r: HireRequest | null, today: string): Draft {
  return {
    firstDay: r?.firstDay ?? today,
    lastDay: r && r.lastDay !== r.firstDay ? r.lastDay : "",
    startsAt: r?.startsAt ?? "",
    endsAt: r?.endsAt ?? "",
    occasion: r?.occasion ?? "",
    place: r?.place ?? "",
    audience: r?.audience ? String(r.audience) : "",
    packageId: r?.packageId ? String(r.packageId) : "",
    message: r?.message ?? "",
    contact: {
      name: r?.name ?? "",
      organisation: r?.organisation ?? "",
      email: r?.email ?? "",
      phone: r?.phone ?? "",
    },
    price: priceInput(r?.priceMinor ?? null),
  };
}

/**
 * A hire job's details: the day or days, the times, what and where, and who it
 * is for. The same form takes a booking by phone (New Booking, with the price
 * agreed) and corrects a request after a call.
 *
 * `split` lays the event and the contact side by side, for a full-width box.
 */
export default function HireForm({
  request,
  packages,
  today,
  currency,
  split = false,
  save,
}: {
  request: HireRequest | null;
  packages: HirePackage[];
  today: string;
  currency: string;
  split?: boolean;
  save: (input: HireInput) => Promise<{ error?: string }>;
}) {
  const [draft, setDraft] = useState<Draft>(() => fromRequest(request, today));
  const [saved, setSaved] = useState<Draft>(draft);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const isNew = request === null;
  const closed = request?.status === "declined" || request?.status === "cancelled";
  const dirty = isNew || JSON.stringify(draft) !== JSON.stringify(saved);

  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError("");
  };
  const setContact = (patch: Partial<Draft["contact"]>) => set({ contact: { ...draft.contact, ...patch } });

  function onSave() {
    const price = parsePrice(draft.price);
    if (isNew && Number.isNaN(price)) {
      setError("The price has to be a number, like 15000.");
      return;
    }
    const input: HireInput = {
      firstDay: draft.firstDay,
      lastDay: draft.lastDay || draft.firstDay,
      startsAt: draft.startsAt,
      endsAt: draft.endsAt,
      occasion: draft.occasion,
      place: draft.place,
      audience: draft.audience ? Number(draft.audience) : null,
      packageId: draft.packageId ? Number(draft.packageId) : null,
      message: draft.message,
      contact: draft.contact,
      ...(isNew ? { priceMinor: price } : {}),
    };
    start(async () => {
      const result = await save(input);
      if (result?.error) setError(result.error);
      else setSaved(draft);
    });
  }

  return (
    <div className={`hire-form${split ? " is-split" : ""}`}>
      <fieldset className={styles.stack} disabled={pending || closed} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <legend>The Event</legend>
        <label className={styles.field}>
          What Is It
          <input
            value={draft.occasion}
            maxLength={120}
            placeholder="Wedding reception, music festival"
            onChange={(e) => set({ occasion: e.target.value })}
            required
          />
        </label>
        <label className={styles.field}>
          Where
          <input
            value={draft.place}
            maxLength={200}
            placeholder="The venue, or the address"
            onChange={(e) => set({ place: e.target.value })}
            required
          />
        </label>
        <div className={styles.row2}>
          <label className={styles.field}>
            Day
            <input type="date" value={draft.firstDay} onChange={(e) => set({ firstDay: e.target.value })} />
          </label>
          <label className={styles.field}>
            Last Day
            <input
              type="date"
              value={draft.lastDay}
              min={draft.firstDay}
              onChange={(e) => set({ lastDay: e.target.value })}
            />
            <span className={styles.hint}>Empty for one day.</span>
          </label>
        </div>
        <div className={styles.row2}>
          <label className={styles.field}>
            From
            <input type="time" value={draft.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
          </label>
          <label className={styles.field}>
            Until
            <input type="time" value={draft.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
          </label>
        </div>
        <div className={styles.row2}>
          <label className={styles.field}>
            People
            <input
              type="number"
              min={1}
              max={1000000}
              value={draft.audience}
              onChange={(e) => set({ audience: e.target.value })}
            />
          </label>
          <label className={styles.field}>
            Package
            <select value={draft.packageId} onChange={(e) => set({ packageId: e.target.value })}>
              <option value="">None</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {request?.packageId === null && request.packageName ? (
                <option value="" disabled>
                  {request.packageName} (removed)
                </option>
              ) : null}
            </select>
          </label>
        </div>
        <label className={styles.field}>
          Message
          <textarea
            rows={3}
            maxLength={2000}
            value={draft.message}
            placeholder="What they need, power, access, set-up time"
            onChange={(e) => set({ message: e.target.value })}
          />
        </label>
      </fieldset>

      <fieldset className={styles.stack} disabled={pending || closed} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <legend>Who For</legend>
        <div className={styles.row2}>
          <label className={styles.field}>
            Name
            <input
              value={draft.contact.name}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => setContact({ name: e.target.value })}
              required
            />
          </label>
          <label className={styles.field}>
            Organisation
            <input
              value={draft.contact.organisation}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => setContact({ organisation: e.target.value })}
            />
          </label>
        </div>
        <div className={styles.row2}>
          <label className={styles.field}>
            Email
            <input
              type="email"
              value={draft.contact.email}
              maxLength={254}
              autoComplete="off"
              onChange={(e) => setContact({ email: e.target.value })}
            />
          </label>
          <label className={styles.field}>
            Phone
            <input
              type="tel"
              value={draft.contact.phone}
              maxLength={24}
              autoComplete="off"
              placeholder="+66 81 234 5678"
              onChange={(e) => setContact({ phone: e.target.value })}
            />
          </label>
        </div>
        {isNew ? (
          <label className={styles.field}>
            Price ({currency})
            <input
              inputMode="decimal"
              value={draft.price}
              placeholder="Agreed price, if there is one"
              onChange={(e) => set({ price: e.target.value })}
            />
            <span className={styles.hint}>Booked straight away: its days are held, and no email goes out.</span>
          </label>
        ) : (
          <p className={styles.hint} style={{ margin: 0 }}>
            With an email address, they hear by email when you answer.
          </p>
        )}
      </fieldset>

      {closed ? null : (
        <div className={`${styles.actions} hire-form-end`}>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <button type="button" className="btn btn-go" disabled={!dirty || pending} onClick={onSave}>
            {pending ? "Saving…" : isNew ? "Book It" : "Save"}
          </button>
        </div>
      )}
    </div>
  );
}
