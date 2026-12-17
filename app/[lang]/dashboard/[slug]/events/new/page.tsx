import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import EventEditor, { type EventInput } from "@/components/dashboard/EventEditor";
import { call, currentUser, sessionToken, venueName } from "@/lib/customer";
import type { EventList } from "@/lib/events";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";

export const metadata: Metadata = {
  title: "New Event",
  robots: { index: false, follow: false },
};

/** A new event: once created it opens as its own page, with the guest list. */
export default async function NewEventPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;

  const me = await currentUser();
  if (!me) redirect(localizedPath(lang, "/login"));
  const business = me.businesses.find((b) => b.slug === slug);
  if (!business) notFound();
  const list = localizedPath(lang, `/dashboard/${slug}/events`);
  if (business.role === "frontdesk") redirect(list);

  const token = await sessionToken();
  // Only for the venue's today and currency.
  const { today, currency } = await call<EventList>(`/businesses/${slug}/events?when=upcoming`, { token });
  const venue = await venueName(slug);

  async function save(input: EventInput) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    let id: number;
    try {
      ({ id } = await call<{ id: number }>(`/businesses/${slug}/events`, { method: "POST", body: input, token: t }));
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not create that event." };
    }
    redirect(`${list}/${id}`);
  }

  return (
    <>
      <PageHeader title="New Event" sub={venue} back={list} />
      <div className="page-body">
        <section className="group-box" aria-labelledby="ev-new-h" style={{ maxWidth: "48rem" }}>
          <h2 id="ev-new-h">Details and Tickets</h2>
          <EventEditor event={null} today={today} currency={currency} save={save} />
        </section>
      </div>
    </>
  );
}
