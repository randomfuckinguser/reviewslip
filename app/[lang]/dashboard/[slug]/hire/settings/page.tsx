import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import PageHeader from "@/components/app-shell/PageHeader";
import EmbedBuilder from "@/components/dashboard/EmbedBuilder";
import HireSettingsForm, { type HireSettingsInput } from "@/components/dashboard/HireSettingsForm";
import { call, currentUser, sessionToken, venueName } from "@/lib/customer";
import type { HireSettings } from "@/lib/hire";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Hire Settings",
  robots: { index: false, follow: false },
};

/**
 * Whether people can send hire requests, what the hire page says and offers,
 * and the code that puts the request form on the business's own website.
 */
export default async function HireSettingsPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;

  const me = await currentUser();
  if (!me) redirect(localizedPath(lang, "/login"));
  const business = me.businesses.find((b) => b.slug === slug);
  if (!business) notFound();

  const token = await sessionToken();
  const settings = await call<HireSettings>(`/businesses/${slug}/hire/settings`, { token });
  const venue = await venueName(slug);
  const list = localizedPath(lang, `/dashboard/${slug}/hire`);
  const here = `${list}/settings`;
  const pagePath = localizedPath(lang, `/stays/${slug}/hire`);

  async function save(input: HireSettingsInput) {
    "use server";
    const t = await sessionToken();
    if (!t) redirect(localizedPath(locale, "/login"));
    try {
      await call(`/businesses/${slug}/hire/settings`, { method: "PUT", body: input, token: t });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not save that." };
    }
    revalidatePath(here);
    revalidatePath(list);
    return {};
  }

  return (
    <>
      <PageHeader
        title="Hire Settings"
        sub={`${venue} · ${settings.enabled ? "Taking hire requests" : "Not taking hire requests"}`}
        back={list}
      >
        {settings.enabled ? (
          <a className="btn" href={pagePath} target="_blank" rel="noopener">
            View Hire Page
          </a>
        ) : null}
      </PageHeader>
      <div className="page-body cols">
        <HireSettingsForm initial={settings} pageUrl={`${SITE_URL}${pagePath}`} save={save} />

        {settings.enabled ? (
          <section className="group-box wide" aria-labelledby="hire-embed-h">
            <h2 id="hire-embed-h">On Your Website</h2>
            <EmbedBuilder slug={slug} siteUrl={SITE_URL} rooms={null} hire />
          </section>
        ) : null}
      </div>
    </>
  );
}
