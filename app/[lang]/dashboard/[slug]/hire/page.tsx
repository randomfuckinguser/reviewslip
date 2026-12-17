import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import { call, currentUser, sessionToken, venueName } from "@/lib/customer";
import {
  HIRE_STATE,
  hireDays,
  hireMoney,
  hireTimes,
  SOURCE_LABEL,
  type HireList,
  type HireRequest,
  type HireSettings,
} from "@/lib/hire";
import { isLocale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";

export const metadata: Metadata = {
  title: "Hire",
  robots: { index: false, follow: false },
};

/**
 * People booking the business to come to their event: the requests waiting
 * on an answer, the jobs booked, and the rest.
 *
 * A row opens the request, where the business accepts it, sends a price or
 * declines. New Booking is for a job taken by phone.
 */
export default async function HirePage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();

  const me = await currentUser();
  if (!me) redirect(localizedPath(lang, "/login"));
  const business = me.businesses.find((b) => b.slug === slug);
  if (!business) notFound();
  // Front Desk sees the list and the requests; answering them is the owner's.
  const desk = business.role === "frontdesk";

  const token = await sessionToken();
  const [{ requests, currency }, settings] = await Promise.all([
    call<HireList>(`/businesses/${slug}/hire`, { token }),
    call<HireSettings>(`/businesses/${slug}/hire/settings`, { token }),
  ]);
  const venue = await venueName(slug);
  const here = localizedPath(lang, `/dashboard/${slug}/hire`);

  const open = requests.filter((r) => r.state === "requested" || r.state === "quoted");
  const booked = requests.filter((r) => r.state === "confirmed");
  const closed = requests.filter((r) => !open.includes(r) && !booked.includes(r)).reverse().slice(0, 50);

  function table(rows: HireRequest[], { status = true, from = false } = {}) {
    return (
      <div className="admin-scroll">
        <table className="admin-table is-middle">
          <thead>
            <tr>
              <th>Day</th>
              <th>Time</th>
              <th>Event</th>
              <th>Where</th>
              <th>Who</th>
              {from ? <th>From</th> : null}
              {status ? <th>Status</th> : null}
              <th className="num">Price</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.state === "declined" || r.state === "cancelled" || r.state === "expired" ? "is-muted" : undefined}>
                <td>{hireDays(r.firstDay, r.lastDay)}</td>
                <td>{hireTimes(r.startsAt, r.endsAt) || "—"}</td>
                <td className="primary">
                  <Link href={`${here}/${r.id}`}>{r.occasion}</Link>
                </td>
                <td>{r.place}</td>
                <td>{r.organisation ? `${r.name}, ${r.organisation}` : r.name}</td>
                {from ? <td>{SOURCE_LABEL[r.source] ?? r.source}</td> : null}
                {status ? (
                  <td>
                    <span className="bp-pill" data-tone={HIRE_STATE[r.state].tone}>
                      {HIRE_STATE[r.state].label}
                    </span>
                  </td>
                ) : null}
                <td className="num">{r.priceMinor === null ? "—" : hireMoney(r.priceMinor, currency)}</td>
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
        tour="hire"
        title="Hire"
        sub={`${venue} · ${open.length} waiting · ${booked.length} booked`}
        back={localizedPath(lang, `/dashboard/${slug}`)}
      >
        {desk ? null : (
          <>
            <Link className="btn" href={`${here}/settings`}>
              Hire Settings
            </Link>
            <Link className="btn btn-go" href={`${here}/new`}>
              New Booking
            </Link>
          </>
        )}
      </PageHeader>
      <div className="page-body hire-list">
        {settings.enabled || desk ? null : (
          <p className="hire-clash">
            Your hire page is off, so nobody can send you a request yet.{" "}
            <Link href={`${here}/settings`}>Hire Settings</Link> turns it on, with what you offer. Jobs you take by
            phone go in with New Booking either way.
          </p>
        )}

        <section className="container is-table" aria-labelledby="hire-open-h" data-tour="hire-open">
          <div className="container-head">
            <div>
              <h2 id="hire-open-h">
                Requests <span className="count">({open.length})</span>
              </h2>
              <p className="container-desc">
                Waiting on you, or on the customer to accept your price. A row opens the request.
              </p>
            </div>
          </div>
          {open.length ? table(open, { from: true }) : <p className="admin-empty">No requests waiting.</p>}
        </section>

        <section className="container is-table" aria-labelledby="hire-booked-h" data-tour="hire-booked">
          <div className="container-head">
            <div>
              <h2 id="hire-booked-h">
                Booked <span className="count">({booked.length})</span>
              </h2>
              <p className="container-desc">Confirmed jobs, soonest first. Their days are held on your hire page.</p>
            </div>
          </div>
          {booked.length ? table(booked, { status: false }) : <p className="admin-empty">Nothing booked yet.</p>}
        </section>

        {closed.length > 0 && (
          <section className="container is-table" aria-labelledby="hire-closed-h">
            <div className="container-head">
              <div>
                <h2 id="hire-closed-h">
                  Past and Closed <span className="count">({closed.length})</span>
                </h2>
              </div>
            </div>
            {table(closed)}
          </section>
        )}
      </div>
    </>
  );
}
