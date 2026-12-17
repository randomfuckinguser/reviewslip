import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import EmbedFrame from "@/components/stays/EmbedFrame";
import EventBookForm, { type EventBookState } from "@/components/stays/EventBookForm";
import styles from "@/components/stays/stays.module.css";
import type { PublicEvent, PublicVenueRef } from "@/lib/events";
import { eventTime, eventsText } from "@/lib/events-text";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { market } from "@/lib/market";
import { day, embedFrom, fill, money, withEmbed } from "@/lib/stays-format";
import { staysText } from "@/lib/stays-text";

interface EventPageData {
  venue: PublicVenueRef;
  currency: string;
  event: PublicEvent;
}

async function load(slug: string, id: string): Promise<EventPageData | null> {
  if (!/^\d{1,9}$/.test(id)) return null;
  try {
    return await market<EventPageData>(`/venues/${encodeURIComponent(slug)}/events/${id}`);
  } catch (err) {
    if ((err as { status?: number }).status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: PageProps<"/[lang]/stays/[slug]/events/[id]">): Promise<Metadata> {
  const { lang, slug, id } = await params;
  if (!isLocale(lang)) return {};
  const data = await load(slug, id);
  if (!data) return {};
  return {
    title: `${data.event.title} · ${data.venue.name}`,
    description: data.event.description.slice(0, 160) || undefined,
    ...(data.venue.listed ? {} : { robots: { index: false, follow: false } }),
  };
}

/**
 * One event: what it is and when, and its tickets with the guest's details
 * beside them. Booking lands on the tickets page, with the reference and the
 * QR code the desk checks at the door.
 *
 * A cancelled or finished event still opens, so an old link says what
 * happened instead of not-found; it just has nothing to book.
 */
export default async function EventPage({ params, searchParams }: PageProps<"/[lang]/stays/[slug]/events/[id]">) {
  const { lang, slug, id } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const t = staysText(locale);
  const e = eventsText(locale);
  const embed = embedFrom((await searchParams) ?? {});
  const data = await load(slug, id);
  if (!data) notFound();
  const { venue, event, currency } = data;

  const whatsOn = withEmbed(localizedPath(lang, `/stays/${venue.slug}/events`), embed);
  const bookable = event.state === "on_sale";

  async function reserve(_state: EventBookState, form: FormData): Promise<EventBookState> {
    "use server";
    const values = {
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      phone: String(form.get("phone") ?? ""),
      requests: String(form.get("requests") ?? ""),
    };
    const lines = [...form.entries()]
      .filter(([k]) => k.startsWith("qty-"))
      .map(([k, v]) => ({ ticketId: Number(k.slice(4)), qty: Number(v) }))
      .filter((l) => l.qty > 0);
    let booked: { reference: string; key: string | null };
    try {
      booked = await market(`/venues/${encodeURIComponent(slug)}/events/${id}/bookings`, {
        method: "POST",
        body: {
          lines,
          guest: values,
          expectTotalMinor: Number(form.get("expectTotalMinor")),
          channel: embed.on ? "website" : "marketplace",
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      const changed = (err as { totalMinor?: number }).totalMinor;
      return {
        error: typeof changed === "number" ? `${message} ${money(changed, currency, locale)}` : message,
        values,
      };
    }
    redirect(
      withEmbed(
        localizedPath(locale, `/stays/tickets/${booked.reference}?k=${encodeURIComponent(booked.key ?? "")}`),
        embed
      )
    );
  }

  return (
    <EmbedFrame embed={embed}>
      <div className={`wrap ${styles.page}`}>
        <nav className={styles.crumbs} aria-label="Breadcrumb">
          {embed.on ? null : (
            <>
              <Link href={localizedPath(lang, `/stays/${venue.slug}`)}>{venue.name}</Link>
              <span aria-hidden>›</span>
            </>
          )}
          <Link href={whatsOn}>{e.whatsOn}</Link>
          <span aria-hidden>›</span>
          <span>{event.title}</span>
        </nav>
        <h1 className={styles.h1}>{event.title}</h1>
        <p className={styles.muted} style={{ margin: "0.25rem 0 1.25rem" }}>
          {day(event.day, lang, true)} · {eventTime(event.startsAt, event.endsAt)} · {venue.name}
        </p>

        <div className={styles.checkout}>
          {bookable ? (
            <EventBookForm
              action={reserve}
              event={event}
              currency={currency}
              lang={locale}
              t={t}
              e={e}
              agree={fill(e.agree, { venue: venue.name })}
              hidden={{}}
            />
          ) : (
            <div className={styles.form}>
              <p className={styles.empty} style={{ margin: 0 }}>
                {event.state === "cancelled"
                  ? e.eventCancelled
                  : event.state === "finished"
                    ? e.eventFinished
                    : e.soldOut}
              </p>
              <Link href={whatsOn}>{e.allEvents}</Link>
            </div>
          )}

          <aside className={styles.summary} aria-labelledby="event-about">
            <div className={styles.summaryBody}>
              <h2 className={styles.boxTitle} id="event-about">
                {venue.name}
              </h2>
              <dl className={styles.lines}>
                <div>
                  <dt>{e.when}</dt>
                  <dd>
                    {day(event.day, lang, true)} · {eventTime(event.startsAt, event.endsAt)}
                  </dd>
                </div>
                <div>
                  <dt>{e.tickets}</dt>
                  <dd>
                    {event.fromMinor === null || event.fromMinor === 0
                      ? e.free
                      : event.tickets.length > 1
                        ? fill(e.from, { price: money(event.fromMinor, currency, lang) })
                        : money(event.fromMinor, currency, lang)}
                  </dd>
                </div>
              </dl>
              {event.description ? (
                <p className={styles.about} style={{ margin: 0, whiteSpace: "pre-line" }}>
                  {event.description}
                </p>
              ) : null}
              <p className={styles.note} style={{ margin: 0 }}>
                {event.fromMinor ? e.payAtVenue : e.nothingToPay}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </EmbedFrame>
  );
}
