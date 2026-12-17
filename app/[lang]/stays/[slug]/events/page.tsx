import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import EmbedFrame from "@/components/stays/EmbedFrame";
import EventCards from "@/components/stays/EventCards";
import styles from "@/components/stays/stays.module.css";
import type { PublicEvent, PublicVenueRef } from "@/lib/events";
import { eventsText } from "@/lib/events-text";
import { isLocale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { market } from "@/lib/market";
import { embedFrom, fill, withEmbed } from "@/lib/stays-format";

interface WhatsOn {
  venue: PublicVenueRef;
  currency: string;
  events: PublicEvent[];
}

async function load(slug: string): Promise<WhatsOn | null> {
  try {
    return await market<WhatsOn>(`/venues/${encodeURIComponent(slug)}/events`);
  } catch (err) {
    if ((err as { status?: number }).status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: PageProps<"/[lang]/stays/[slug]/events">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLocale(lang)) return {};
  const data = await load(slug);
  if (!data) return {};
  return {
    title: `${eventsText(lang).whatsOn} · ${data.venue.name}`,
    ...(data.venue.listed ? {} : { robots: { index: false, follow: false } }),
  };
}

/**
 * What's on at a venue: its events on sale, soonest first. The page the Events
 * embed shows, and the one to link to from a menu or a social profile.
 */
export default async function WhatsOnPage({ params, searchParams }: PageProps<"/[lang]/stays/[slug]/events">) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const e = eventsText(lang);
  const embed = embedFrom((await searchParams) ?? {});
  const data = await load(slug);
  if (!data) notFound();
  const { venue, events, currency } = data;

  return (
    <EmbedFrame embed={embed}>
      <div className={`wrap ${styles.page}`}>
        {!embed.on && (
          <nav className={styles.crumbs} aria-label="Breadcrumb">
            <Link href={localizedPath(lang, `/stays/${venue.slug}`)}>{venue.name}</Link>
            <span aria-hidden>›</span>
            <span>{e.whatsOn}</span>
          </nav>
        )}
        <h1 className={styles.h1}>{e.whatsOn}</h1>
        <p className={styles.muted} style={{ margin: "0.25rem 0 1.25rem" }}>
          {fill(e.whatsOnLede, { venue: venue.name })}
        </p>
        {events.length === 0 ? (
          <p className={styles.empty}>{e.noEvents}</p>
        ) : (
          <EventCards
            events={events}
            currency={currency}
            lang={lang}
            e={e}
            href={(id) => withEmbed(localizedPath(lang, `/stays/${venue.slug}/events/${id}`), embed)}
          />
        )}
      </div>
    </EmbedFrame>
  );
}
