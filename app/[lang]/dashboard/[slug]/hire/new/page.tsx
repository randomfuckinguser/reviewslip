import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import HireForm, { type HireInput } from "@/components/dashboard/HireForm";
import { call, currentUser, sessionToken, venueName } from "@/lib/customer";
import type { HireSettings } from "@/lib/hire";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { todayAt } from "@/lib/nights";

export const metadata: Metadata = {
  title: "New Booking",
  robots: { index: false, follow: false },
};

/** A job taken by phone or in person: booked as soon as it is saved. */
export default async function NewHirePage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;

  const me = await currentUser();
  if (!me) redirect(localizedPath(lang, "/login"));
  if (!me.businesses.some((b) => b.slug === slug)) notFound();

  const token = await sessionToken();
  const settings = await call<HireSettings>(`/businesses/${slug}/hire/settings`, { token });
  const venue = await venueName(slug);
  const list = localizedPath(lang, `/dashboard/${slug}/hire`);

  async function create(input: HireInput) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    let made: { id: number };
    try {
      made = await call<{ id: number }>(`/businesses/${slug}/hire`, { method: "POST", body: input, token: t });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not book that." };
    }
    revalidatePath(list);
    redirect(`${list}/${made.id}`);
  }

  return (
    <>
      <PageHeader title="New Booking" sub={`${venue} · taken by phone or in person`} back={list} />
      <div className="page-body cols">
        <section className="group-box wide" aria-labelledby="hire-new-h">
          <h2 id="hire-new-h">Booking</h2>
          <HireForm
            request={null}
            packages={settings.packages}
            today={todayAt("Asia/Bangkok")}
            currency={settings.currency}
            split
            save={create}
          />
        </section>
      </div>
    </>
  );
}
