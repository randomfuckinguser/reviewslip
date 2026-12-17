import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import HireForm, { type HireInput } from "@/components/dashboard/HireForm";
import HireReply, { type HireAction } from "@/components/dashboard/HireReply";
import { call, currentUser, sessionToken } from "@/lib/customer";
import { HIRE_STATE, hireDays, hireMoney, hireTimes, SOURCE_LABEL, type HireDetail } from "@/lib/hire";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";

export const metadata: Metadata = {
  title: "Hire Request",
  robots: { index: false, follow: false },
};

/** "17 Dec 2026, 14:05" in the business's own zone. */
function stamp(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * One request: its details (to correct after a call) beside the answer, with
 * a warning when a booked job is on any of the same days.
 */
export default async function HireRequestPage({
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
  if (!me.businesses.some((b) => b.slug === slug)) notFound();

  const token = await sessionToken();
  let data: HireDetail;
  try {
    data = await call<HireDetail>(`/businesses/${slug}/hire/${id}`, { token });
  } catch (err) {
    if ((err as { status?: number }).status === 404) notFound();
    throw err;
  }
  const list = localizedPath(lang, `/dashboard/${slug}/hire`);
  const here = `${list}/${id}`;
  const { request: r, clashes, packages, currency, today } = data;
  const state = HIRE_STATE[r.state];

  async function save(input: HireInput) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      await call(`/businesses/${slug}/hire/${id}`, { method: "PUT", body: input, token: t });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not save that." };
    }
    revalidatePath(here);
    return {};
  }

  async function act(action: HireAction, priceMinor: number | null, note: string) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      await call(`/businesses/${slug}/hire/${id}/reply`, {
        method: "POST",
        body: { action, priceMinor, note },
        token: t,
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not do that." };
    }
    revalidatePath(here);
    revalidatePath(list);
    return {};
  }

  const times = hireTimes(r.startsAt, r.endsAt);

  return (
    <>
      <PageHeader title={r.occasion} sub={`${r.organisation || r.name} · ${hireDays(r.firstDay, r.lastDay)}${times ? `, ${times}` : ""}`} back={list} />
      <div className="page-body cols">
        <section className="group-box" aria-labelledby="hire-details-h">
          <h2 id="hire-details-h">Request</h2>
          <HireForm request={r} packages={packages} today={today} currency={currency} save={save} />
        </section>

        <section className="group-box hire-answer" aria-labelledby="hire-reply-h">
          <h2 id="hire-reply-h">Your Answer</h2>
          <dl className="hire-glance">
            <div>
              <dt>Status</dt>
              <dd>
                <span className="bp-pill" data-tone={state.tone}>
                  {state.label}
                </span>
              </dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd className="mono">{r.reference}</dd>
            </div>
            <div>
              <dt>From</dt>
              <dd>{SOURCE_LABEL[r.source] ?? r.source}</dd>
            </div>
            <div>
              <dt>Received</dt>
              <dd>{stamp(r.createdAt)}</dd>
            </div>
            {r.status === "cancelled" ? (
              <div>
                <dt>Cancelled By</dt>
                <dd>{r.cancelledBy === "customer" ? "The customer" : "You"}</dd>
              </div>
            ) : null}
            {r.priceMinor !== null ? (
              <div>
                <dt>{r.status === "quoted" ? "Price Sent" : "Price"}</dt>
                <dd>{hireMoney(r.priceMinor, currency)}</dd>
              </div>
            ) : null}
          </dl>

          {clashes.length > 0 && r.status !== "declined" && r.status !== "cancelled" ? (
            <p className="hire-clash" role="note">
              Already booked on {clashes.length === 1 ? "one of these days" : "these days"}:{" "}
              {clashes.map((c, i) => (
                <span key={c.id}>
                  {i > 0 ? "; " : ""}
                  <Link href={`${list}/${c.id}`}>{c.occasion}</Link> ({hireDays(c.firstDay, c.lastDay)})
                </span>
              ))}
              .
            </p>
          ) : null}

          <HireReply key={`${r.status}-${r.priceMinor}-${r.reply}`} request={r} currency={currency} act={act} />
        </section>
      </div>
    </>
  );
}
