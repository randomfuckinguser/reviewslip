import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import { call, currentUser, sessionToken, venueName } from "@/lib/customer";
import { EVENT_STATE, eventDay, eventMoney, type EventList, type VenueEvent } from "@/lib/events";
import { isLocale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";

export const metadata: Metadata = {
  title: "Events",
  robots: { index: false, follow: false },
};

/**
 * The venue's events: what is coming up, soonest first, then what is past.
 *
 * A row opens the event: its details and tickets, and the guest list where
 * the desk sells at the door and checks people in. Front Desk sees the list
 * and the guest lists; setting events up is the owner's and Full Access's.
 */
export default async function EventsPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();

  const me = await currentUser();
  if (!me) redirect(localizedPath(lang, "/login"));
  const business = me.businesses.find((b) => b.slug === slug);
  if (!business) notFound();
  const desk = business.role === "frontdesk";

  const token = await sessionToken();
  const { events, currency, today } = await call<EventList>(`/businesses/${slug}/events`, { token });
  const venue = await venueName(slug);
  const here = localizedPath(lang, `/dashboard/${slug}/events`);
  const upcoming = events.filter((e) => e.day >= today);
  const past = events.filter((e) => e.day < today);

  function table(rows: VenueEvent[], empty: string) {
    if (rows.length === 0) return <p className="admin-empty">{empty}</p>;
    return (
      <div className="admin-scroll">
        <table className="admin-table is-middle">
          <thead>
            <tr>
              <th>Day</th>
              <th>Time</th>
              <th>Event</th>
              <th>Status</th>
              <th className="num">Sold</th>
              <th className="num">Checked In</th>
              <th className="num">Takings</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>{eventDay(e.day)}</td>
                <td>
                  {e.startsAt}
                  {e.endsAt ? `–${e.endsAt}` : ""}
                </td>
                <td className="primary">
                  <Link href={`${here}/${e.id}`}>{e.title}</Link>
                </td>
                <td>
                  <span className="bp-pill" data-tone={EVENT_STATE[e.state].tone}>
                    {EVENT_STATE[e.state].label}
                  </span>
                </td>
                <td className="num">
                  {e.sold} of {e.capacity}
                </td>
                <td className="num">{e.checkedIn}</td>
                <td className="num">{e.revenueMinor ? eventMoney(e.revenueMinor, currency) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        tour="events"
        title="Events"
        sub={`${venue} · ${upcoming.length} coming up`}
        back={localizedPath(lang, `/dashboard/${slug}`)}
      >
        {desk ? null : (
          <Link className="btn btn-go" href={`${here}/new`}>
            New Event
          </Link>
        )}
      </PageHeader>
      <div className="page-body ev-list">
        <section className="container is-table" aria-labelledby="ev-up-h" data-tour="ev-list">
          <div className="container-head">
            <div>
              <h2 id="ev-up-h">
                Coming Up <span className="count">({upcoming.length})</span>
              </h2>
              <p className="container-desc">
                Gigs, quiz nights, classes, parties: anything guests book a place at. Guests book on your
                Reviewslip page, your own website and your booking link. A row opens the event and its guest list.
              </p>
            </div>
          </div>
          {table(
            upcoming,
            desk ? "Nothing coming up." : "Nothing coming up. New Event sets one up, with its tickets and prices."
          )}
        </section>

        {past.length > 0 && (
          <section className="container is-table" aria-labelledby="ev-past-h">
            <div className="container-head">
              <div>
                <h2 id="ev-past-h">
                  Past <span className="count">({past.length})</span>
                </h2>
              </div>
            </div>
            {table(past, "")}
          </section>
        )}
      </div>
    </>
  );
}
