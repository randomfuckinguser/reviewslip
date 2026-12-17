import Link from "next/link";

import type { Locale } from "@/lib/i18n/config";
import type { PublicEvent } from "@/lib/events";
import { eventTime, type EventsText } from "@/lib/events-text";
import { fill, money } from "@/lib/stays-format";

import styles from "./stays.module.css";

/**
 * A venue's events as a list of cards: the date large on the left, the name,
 * the time and the price, and how many are left once it is nearly full.
 * Used on the venue's page and its What's On page, inside an embed too.
 */
export default function EventCards({
  events,
  currency,
  lang,
  e,
  href,
}: {
  events: PublicEvent[];
  currency: string;
  lang: Locale;
  e: EventsText;
  href: (id: number) => string;
}) {
  return (
    <ul className={styles.eventList}>
      {events.map((ev) => {
        const date = new Date(`${ev.day}T12:00:00Z`);
        const soldOut = ev.state === "sold_out";
        return (
          <li key={ev.id}>
            <Link href={href(ev.id)} className={styles.eventCard}>
              <span className={styles.eventDate} aria-hidden>
                <span className={styles.eventMonth}>
                  {date.toLocaleDateString(lang, { timeZone: "UTC", month: "short" })}
                </span>
                <span className={styles.eventDay}>{date.getUTCDate()}</span>
              </span>
              <span className={styles.eventInfo}>
                <span className={styles.eventTitle}>{ev.title}</span>
                <span className={styles.eventMeta}>
                  {date.toLocaleDateString(lang, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })} ·{" "}
                  {eventTime(ev.startsAt, ev.endsAt)}
                </span>
              </span>
              <span className={styles.eventPrice}>
                {soldOut ? (
                  <span className={styles.eventSoldOut}>{e.soldOut}</span>
                ) : (
                  <>
                    <span>
                      {ev.fromMinor === null || ev.fromMinor === 0
                        ? e.free
                        : ev.tickets.length > 1
                          ? fill(e.from, { price: money(ev.fromMinor, currency, lang) })
                          : money(ev.fromMinor, currency, lang)}
                    </span>
                    {ev.left <= 10 ? <span className={styles.eventLeft}>{fill(e.left, { n: ev.left })}</span> : null}
                  </>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
