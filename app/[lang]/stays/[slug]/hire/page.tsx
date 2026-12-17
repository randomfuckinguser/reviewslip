import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import EmbedFrame from "@/components/stays/EmbedFrame";
import HireRequestForm, { type HireFormValues, type HireRequestState } from "@/components/stays/HireRequestForm";
import styles from "@/components/stays/stays.module.css";
import type { PublicHire } from "@/lib/hire";
import { hireText } from "@/lib/hire-text";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { market } from "@/lib/market";
import { embedFrom, fill, money, withEmbed } from "@/lib/stays-format";
import { staysText } from "@/lib/stays-text";

async function load(slug: string): Promise<PublicHire | null> {
  try {
    return await market<PublicHire>(`/venues/${encodeURIComponent(slug)}/hire`);
  } catch (err) {
    if ((err as { status?: number }).status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: PageProps<"/[lang]/stays/[slug]/hire">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLocale(lang)) return {};
  const page = await load(slug);
  if (!page) return {};
  return {
    title: fill(hireText(lang).bookUs, { business: page.business.name }),
    description: (page.intro || page.about).slice(0, 160) || undefined,
    ...(page.business.listed ? {} : { robots: { index: false, follow: false } }),
  };
}

/**
 * A business's hire page: what it does and offers, and the request form.
 * Sending lands on the request's own page, which the customer's email links
 * back to; the business answers from its dashboard.
 */
export default async function HireRequestPage({ params, searchParams }: PageProps<"/[lang]/stays/[slug]/hire">) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const t = staysText(locale);
  const h = hireText(locale);
  const embed = embedFrom((await searchParams) ?? {});
  const page = await load(slug);
  if (!page) notFound();
  const name = page.business.name;

  async function send(_state: HireRequestState, form: FormData): Promise<HireRequestState> {
    "use server";
    const values = Object.fromEntries(
      [
        "firstDay", "lastDay", "startsAt", "endsAt", "occasion", "place", "audience", "packageId", "message",
        "name", "organisation", "email", "phone",
      ].map((k) => [k, String(form.get(k) ?? "")])
    ) as unknown as HireFormValues;
    let made: { reference: string; key: string | null };
    try {
      made = await market(`/venues/${encodeURIComponent(slug)}/hire`, {
        method: "POST",
        body: {
          firstDay: values.firstDay,
          lastDay: values.lastDay,
          startsAt: values.startsAt,
          endsAt: values.endsAt,
          occasion: values.occasion,
          place: values.place,
          audience: values.audience,
          packageId: values.packageId,
          message: values.message,
          contact: { name: values.name, organisation: values.organisation, email: values.email, phone: values.phone },
          channel: embed.on ? "website" : "marketplace",
        },
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Something went wrong.", values };
    }
    redirect(withEmbed(localizedPath(locale, `/stays/hire/${made.reference}?k=${encodeURIComponent(made.key ?? "")}`), embed));
  }

  return (
    <EmbedFrame embed={embed}>
      <div className={`wrap ${styles.page}`}>
        <h1 className={styles.h1}>{fill(h.bookUs, { business: name })}</h1>
        <p className={styles.muted} style={{ margin: "0.25rem 0 1.25rem" }}>
          {fill(h.lede, { business: name })}
        </p>

        <div className={styles.checkout}>
          <HireRequestForm
            action={send}
            page={page}
            lang={locale}
            t={t}
            h={h}
            agree={fill(h.agree, { business: name })}
          />

          <aside className={styles.summary} aria-labelledby="hire-about">
            <div className={styles.summaryBody}>
              <h2 className={styles.boxTitle} id="hire-about">
                {name}
              </h2>
              {page.business.place ? <p className={styles.muted} style={{ margin: 0 }}>{page.business.place}</p> : null}
              {page.intro || page.about ? (
                <p className={styles.about} style={{ margin: 0, whiteSpace: "pre-line" }}>
                  {page.intro || page.about}
                </p>
              ) : null}
              {page.packages.length ? (
                <>
                  <h3 className={styles.boxTitle} style={{ margin: "0.25rem 0 0" }}>{h.packages}</h3>
                  <ul className={styles.packageList}>
                    {page.packages.map((p) => (
                      <li key={p.id} className={styles.package}>
                        <span className={styles.packageHead}>
                          <span>{p.name}</span>
                          {p.fromMinor ? <span>{fill(h.from, { price: money(p.fromMinor, page.currency, locale) })}</span> : null}
                        </span>
                        {p.description ? <p>{p.description}</p> : null}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              <p className={styles.note} style={{ margin: 0 }}>
                {fill(h.payDirect, { business: name })}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </EmbedFrame>
  );
}
