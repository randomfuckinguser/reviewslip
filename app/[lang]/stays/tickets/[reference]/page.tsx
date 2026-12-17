import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";

import EmbedFrame from "@/components/stays/EmbedFrame";
import styles from "@/components/stays/stays.module.css";
import type { TicketsView } from "@/lib/events";
import { eventTime, eventsText } from "@/lib/events-text";
import { isLocale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { market } from "@/lib/market";
import { qrCode } from "@/lib/qr";
import { contactLinks, day, embedFrom, money, withEmbed } from "@/lib/stays-format";
import { staysText } from "@/lib/stays-text";

export async function generateMetadata({ params }: PageProps<"/[lang]/stays/tickets/[reference]">): Promise<Metadata> {
  const { lang, reference } = await params;
  return {
    title: isLocale(lang) ? `${staysText(lang).reference} ${reference.toUpperCase().slice(0, 12)}` : undefined,
    robots: { index: false, follow: false },
  };
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

/**
 * A guest's tickets: where booking lands and where the email's link goes.
 * Opened by reference and key, like a room booking; a wrong key is the same
 * not-found as a reference that does not exist.
 *
 * The QR code holds the reference alone, which is what the desk's search box
 * on the guest list takes: scanned or typed, it finds the booking.
 */
export default async function TicketsPage({ params, searchParams }: PageProps<"/[lang]/stays/tickets/[reference]">) {
  const { lang, reference } = await params;
  if (!isLocale(lang)) notFound();
  const t = staysText(lang);
  const e = eventsText(lang);
  const query = (await searchParams) ?? {};
  const key = one(query.k);
  const embed = embedFrom(query);

  let view: TicketsView;
  try {
    view = await market<TicketsView>(`/tickets/${encodeURIComponent(reference)}?k=${encodeURIComponent(key)}`);
  } catch (err) {
    if ((err as { status?: number }).status === 404) notFound();
    throw err;
  }

  const cancelled = view.status === "cancelled" || view.event.cancelled;
  const qr = qrCode(view.reference);
  const links = contactLinks(view.venue.contact);
  const eventHref = withEmbed(localizedPath(lang, `/stays/${view.venue.slug}/events/${view.event.id}`), embed);

  return (
    <EmbedFrame embed={embed}>
      <div className={`wrap ${styles.page}`}>
        <div className={styles.confirmed}>
          <div className={styles.confirmedHead}>
            {!cancelled && (
              <span className={styles.tick}>
                <Check size={22} aria-hidden />
              </span>
            )}
            <h1 className={styles.h1}>
              {view.event.cancelled ? e.eventCancelled : cancelled ? e.ticketsCancelled : e.ticketsBooked}
            </h1>
            {!cancelled && (
              <p className={styles.muted} style={{ margin: 0 }}>
                {e.ticketsLede}
              </p>
            )}
            <span className={styles.muted} style={{ fontSize: "0.85rem", marginTop: "0.5rem" }}>
              {t.reference}
            </span>
            <span className={styles.reference}>{view.reference}</span>
            {!cancelled && (
              <svg
                className={styles.qr}
                viewBox={`-2 -2 ${qr.count + 4} ${qr.count + 4}`}
                role="img"
                aria-label={`${t.reference} ${view.reference}`}
                shapeRendering="crispEdges"
              >
                <path d={qr.path} fill="#000" />
              </svg>
            )}
            {view.status === "checked_in" && <span className={styles.tag}>{e.checkedIn}</span>}
          </div>

          <div className={styles.box}>
            <h2 className={styles.boxTitle}>
              <Link href={eventHref}>{view.event.title}</Link>
            </h2>
            <dl className={styles.lines}>
              <div>
                <dt>{e.when}</dt>
                <dd>
                  {day(view.event.day, lang, true)} · {eventTime(view.event.startsAt, view.event.endsAt)}
                </dd>
              </div>
              <div>
                <dt>{e.tickets}</dt>
                <dd>{view.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</dd>
              </div>
              <div>
                <dt>{t.fullName}</dt>
                <dd>{view.guestName}</dd>
              </div>
            </dl>
            <dl className={`${styles.lines} ${styles.totalLine}`}>
              <div>
                <dt>{t.total}</dt>
                <dd>{view.totalMinor === 0 ? e.free : money(view.totalMinor, view.currency, lang)}</dd>
              </div>
            </dl>
            <p className={styles.note} style={{ margin: 0 }}>
              {view.totalMinor === 0 ? e.nothingToPay : e.payAtVenue}
            </p>
          </div>

          {(links.phone || links.email || links.whatsapp || links.line) && (
            <div className={styles.box}>
              <h2 className={styles.boxTitle}>{view.venue.name}</h2>
              <div className={styles.contactButtons}>
                {links.phone && <a className="btn btn-quiet" href={links.phone}><Phone size={15} aria-hidden /> {t.call}</a>}
                {links.line && <a className="btn btn-quiet" href={links.line} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} aria-hidden /> {t.line}</a>}
                {links.whatsapp && <a className="btn btn-quiet" href={links.whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} aria-hidden /> {t.whatsapp}</a>}
                {links.email && <a className="btn btn-quiet" href={links.email}><Mail size={15} aria-hidden /> {t.email}</a>}
              </div>
            </div>
          )}
        </div>
      </div>
    </EmbedFrame>
  );
}
