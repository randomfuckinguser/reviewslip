"use client";

import { useActionState, useState } from "react";

import type { Locale } from "@/lib/i18n/config";
import { daysOf, type PublicHire } from "@/lib/hire";
import type { HireText } from "@/lib/hire-text";
import { day, fill } from "@/lib/stays-format";
import type { StaysText } from "@/lib/stays-text";

import styles from "./stays.module.css";

export interface HireFormValues {
  firstDay: string;
  lastDay: string;
  startsAt: string;
  endsAt: string;
  occasion: string;
  place: string;
  audience: string;
  packageId: string;
  message: string;
  name: string;
  organisation: string;
  email: string;
  phone: string;
}

export interface HireRequestState {
  error?: string;
  values?: HireFormValues;
}

/**
 * The hire request: the event (what, where, when, how many, a package), then
 * who is asking. A server action sends it, so it works with JavaScript off;
 * with it on, a day already booked is flagged as soon as it is picked, before
 * anyone types the rest.
 */
export default function HireRequestForm({
  action,
  page,
  lang,
  t,
  h,
  agree,
}: {
  action: (state: HireRequestState, data: FormData) => Promise<HireRequestState>;
  page: PublicHire;
  lang: Locale;
  t: StaysText;
  h: HireText;
  agree: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const v = state.values;
  const [firstDay, setFirstDay] = useState(v?.firstDay ?? "");
  const [lastDay, setLastDay] = useState(v?.lastDay ?? "");

  const held = new Set(page.busy.flatMap((b) => daysOf(b.firstDay, b.lastDay)));
  const picked = firstDay ? daysOf(firstDay, lastDay && lastDay >= firstDay ? lastDay : firstDay).slice(0, 31) : [];
  const clash = picked.find((d) => held.has(d));
  const soon = [...held].filter((d) => d >= page.today).sort().slice(0, 6);

  return (
    <form action={submit} className={styles.form}>
      <h2 className={styles.h2} style={{ margin: 0 }}>{h.yourEvent}</h2>
      <label className={styles.label}>
        {h.occasion}
        <input className={styles.input} name="occasion" required maxLength={120} defaultValue={v?.occasion} />
        <span className={styles.hint}>{h.occasionHint}</span>
      </label>
      <label className={styles.label}>
        {h.place}
        <input className={styles.input} name="place" required maxLength={200} defaultValue={v?.place} />
        <span className={styles.hint}>{h.placeHint}</span>
      </label>
      <div className={styles.formRow}>
        <label className={styles.label}>
          {h.firstDay}
          <input
            className={styles.input}
            type="date"
            name="firstDay"
            required
            min={page.today}
            value={firstDay}
            onChange={(e) => setFirstDay(e.target.value)}
          />
        </label>
        <label className={styles.label}>
          <span>{h.lastDay} <span className={styles.hint}>({h.optional})</span></span>
          <input
            className={styles.input}
            type="date"
            name="lastDay"
            min={firstDay || page.today}
            value={lastDay}
            onChange={(e) => setLastDay(e.target.value)}
          />
          <span className={styles.hint}>{h.lastDayHint}</span>
        </label>
      </div>
      {clash ? (
        <p className={styles.error} role="alert" style={{ margin: 0 }}>
          {fill(h.booked, { day: day(clash, lang, true) })}
        </p>
      ) : soon.length ? (
        <p className={styles.hint} style={{ margin: 0 }}>
          {fill(h.bookedDays, { days: soon.map((d) => day(d, lang)).join(", ") })}
        </p>
      ) : null}
      <div className={styles.formRow}>
        <label className={styles.label}>
          <span>{h.startsAt} <span className={styles.hint}>({h.optional})</span></span>
          <input className={styles.input} type="time" name="startsAt" defaultValue={v?.startsAt} />
        </label>
        <label className={styles.label}>
          <span>{h.endsAt} <span className={styles.hint}>({h.optional})</span></span>
          <input className={styles.input} type="time" name="endsAt" defaultValue={v?.endsAt} />
        </label>
      </div>
      <div className={styles.formRow}>
        <label className={styles.label}>
          <span>{h.audience} <span className={styles.hint}>({h.optional})</span></span>
          <input className={styles.input} type="number" name="audience" min={1} max={1000000} defaultValue={v?.audience} />
        </label>
        {page.packages.length ? (
          <label className={styles.label}>
            {h.package}
            <select className={styles.input} name="packageId" defaultValue={v?.packageId ?? ""}>
              <option value="">{h.notSure}</option>
              {page.packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <label className={styles.label}>
        <span>{h.message} <span className={styles.hint}>({h.optional})</span></span>
        <textarea className={styles.input} name="message" rows={3} maxLength={2000} defaultValue={v?.message} />
      </label>

      <h2 className={styles.h2} style={{ margin: "0.5rem 0 0" }}>{h.yourDetails}</h2>
      <div className={styles.formRow}>
        <label className={styles.label}>
          {t.fullName}
          <input className={styles.input} name="name" autoComplete="name" required maxLength={120} defaultValue={v?.name} />
        </label>
        <label className={styles.label}>
          <span>{h.organisation} <span className={styles.hint}>({h.optional})</span></span>
          <input className={styles.input} name="organisation" autoComplete="organization" maxLength={120} defaultValue={v?.organisation} />
        </label>
      </div>
      <div className={styles.formRow}>
        <label className={styles.label}>
          {t.email}
          <input className={styles.input} name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={v?.email} />
        </label>
        <label className={styles.label}>
          {t.phone}
          <input
            className={styles.input}
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            maxLength={24}
            placeholder="+66 81 234 5678"
            defaultValue={v?.phone}
          />
        </label>
      </div>

      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}

      <p className={styles.note} style={{ margin: 0 }}>{agree}</p>
      <button type="submit" className="btn btn-go" disabled={pending || Boolean(clash)}>
        {pending ? h.sending : h.send}
      </button>
    </form>
  );
}
