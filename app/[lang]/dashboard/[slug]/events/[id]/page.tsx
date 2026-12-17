import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import EventEditor, { type EventInput } from "@/components/dashboard/EventEditor";
import EventGuests from "@/components/dashboard/EventGuests";
import { call, currentUser, sessionToken, venueName } from "@/lib/customer";
import {
  EVENT_STATE,
  eventDay,
  eventMoney,
  type EventBookingStatus,
  type EventDetail,
} from "@/lib/events";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Event",
  robots: { index: false, follow: false },
};

/**
 * One event: its details and tickets beside how it is selling, then the guest
 * list with the door (check-in and tickets sold at the desk).
 *
 * Front Desk sees the details without changing them, and works the door.
 */
export default async function EventPage({
  params,
}: {
  params: Promise<{ lang: string; slug: string; id: string }>;
}) {
  const { lang, slug, id } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  if (!/^\d+$/.test(id)) notFound();

  const me = await currentUser();
  if (!me) redirect(localizedPath(lang, "/login"));
  const business = me.businesses.find((b) => b.slug === slug);
  if (!business) notFound();
  const desk = business.role === "frontdesk";

  const token = await sessionToken();
  let data: EventDetail;
  try {
    data = await call<EventDetail>(`/businesses/${slug}/events/${id}`, { token });
  } catch (err) {
    if ((err as { status?: number }).status === 404) notFound();
    throw err;
  }
  const venue = await venueName(slug);
  const list = localizedPath(lang, `/dashboard/${slug}/events`);
  const here = `${list}/${id}`;
  const { event, bookings, currency, today } = data;
  const publicPath = localizedPath(lang, `/stays/${slug}/events/${id}`);

  async function save(input: EventInput) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      await call(`/businesses/${slug}/events/${id}`, { method: "PUT", body: input, token: t });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not save that." };
    }
    revalidatePath(here);
    return {};
  }

  async function remove() {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      await call(`/businesses/${slug}/events/${id}`, { method: "DELETE", token: t });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not delete that." };
    }
    revalidatePath(list);
    redirect(list);
  }

  async function setStatus(bookingId: number, status: EventBookingStatus) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      await call(`/businesses/${slug}/event-bookings/${bookingId}/status`, {
        method: "POST",
        body: { status },
        token: t,
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not change that." };
    }
    revalidatePath(here);
    return {};
  }

  async function sell(input: {
    guest: { name: string; email: string; phone: string };
    lines: { ticketId: number; qty: number }[];
  }) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      const made = await call<{ reference: string }>(`/businesses/${slug}/events/${id}/bookings`, {
        method: "POST",
        body: input,
        token: t,
      });
      revalidatePath(here);
      return { reference: made.reference };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not sell those." };
    }
  }

  const state = EVENT_STATE[event.state];
  const live = bookings.filter((b) => b.status !== "cancelled");
  const sharable = event.status !== "draft";

  return (
    <>
      <PageHeader
        title={event.title}
        sub={`${venue} · ${eventDay(event.day)}, ${event.startsAt}${event.endsAt ? `–${event.endsAt}` : ""}`}
        back={list}
      >
        {sharable ? (
          <a className="btn" href={publicPath} target="_blank" rel="noopener">
            View Event Page
          </a>
        ) : null}
      </PageHeader>
      <div className="page-body cols">
          <section className="group-box" aria-labelledby="ev-details-h">
            <h2 id="ev-details-h">Details and Tickets</h2>
            <EventEditor
              event={event}
              today={today}
              currency={currency}
              readOnly={desk}
              save={save}
              remove={desk ? undefined : remove}
            />
          </section>

          <section className="group-box" aria-labelledby="ev-glance-h">
            <h2 id="ev-glance-h">At a Glance</h2>
            <dl className="ev-glance">
              <div>
                <dt>Status</dt>
                <dd>
                  <span className="bp-pill" data-tone={state.tone}>
                    {state.label}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Sold</dt>
                <dd>
                  {event.sold} of {event.capacity} · {event.left} left
                </dd>
              </div>
              <div>
                <dt>Checked In</dt>
                <dd>
                  {event.checkedIn} of {event.sold}
                </dd>
              </div>
              <div>
                <dt>Bookings</dt>
                <dd>{live.length}</dd>
              </div>
              <div>
                <dt>Takings</dt>
                <dd>{event.revenueMinor ? eventMoney(event.revenueMinor, currency) : "—"}</dd>
              </div>
            </dl>
            <meter
              className="ev-meter"
              min={0}
              max={event.capacity}
              value={event.sold}
              aria-label={`${event.sold} of ${event.capacity} places sold`}
            />
            {event.tickets.length > 1 ? (
              <ul className="ev-types">
                {event.tickets.map((t) => (
                  <li key={t.id}>
                    <span>{t.name}</span>
                    <span>
                      {t.sold} sold{t.limit !== null ? ` of ${t.limit}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <h3 className="ev-share-h">Share</h3>
            {sharable ? (
              <p className="ev-share">
                Guests book at{" "}
                <a href={publicPath} target="_blank" rel="noopener">
                  {`${SITE_URL.replace(/^https?:\/\//, "")}${publicPath}`}
                </a>
                . To show it on your own website, use On Your Website in Online Booking and choose this event.
              </p>
            ) : (
              <p className="ev-share">Set the status to On Sale and guests can book it from its page and your website.</p>
            )}
          </section>

        <section className="container is-table wide" aria-labelledby="ev-guests-h">
          <div className="container-head">
            <div>
              <h2 id="ev-guests-h">
                Guest List <span className="count">({live.length})</span>
              </h2>
              <p className="container-desc">
                Everyone booked, from your website, Reviewslip and the desk. Check people in at the door by name or the
                reference on their confirmation.
              </p>
            </div>
          </div>
          <EventGuests event={event} bookings={bookings} currency={currency} setStatus={setStatus} sell={sell} />
        </section>
      </div>
    </>
  );
}
