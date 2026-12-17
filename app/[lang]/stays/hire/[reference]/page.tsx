import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";

import EmbedFrame from "@/components/stays/EmbedFrame";
import HireAnswer from "@/components/stays/HireAnswer";
import styles from "@/components/stays/stays.module.css";
import type { HireView } from "@/lib/hire";
import { hireText, hireTime } from "@/lib/hire-text";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { localizedPath } from "@/lib/i18n/routing";
import { market } from "@/lib/market";
import { contactLinks, day, embedFrom, fill, money, withEmbed } from "@/lib/stays-format";
import { staysText } from "@/lib/stays-text";

export async function generateMetadata({ params }: PageProps<"/[lang]/stays/hire/[reference]">): Promise<Metadata> {
  const { lang, reference } = await params;
  return {
    title: isLocale(lang) ? `${hireText(lang).reference} ${reference.toUpperCase().slice(0, 12)}` : undefined,
    robots: { index: false, follow: false },
  };
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

/**
 * A hire request, for the customer who sent it: where sending lands and where
 * every email links. Opened by reference and key, like a room booking; a
 * wrong key is the same not-found as a reference that does not exist.
 *
 * A price waiting on them has Accept Price; anything still open or booked
 * can be cancelled.
 */
export default async function HireStatusPage({ params, searchParams }: PageProps<"/[lang]/stays/hire/[reference]">) {
  const { lang, reference } = await params;
  if (!isLocale(lang)) notFound();
  const locale: Locale = lang;
  const t = staysText(locale);
  const h = hireText(locale);
  const query = (await searchParams) ?? {};
  const key = one(query.k);
  const embed = embedFrom(query);
  const path = `/hire-requests/${encodeURIComponent(reference)}?k=${encodeURIComponent(key)}`;

  let view: HireView;
  try {
    view = await market<HireView>(path);
  } catch (err) {
    if ((err as { status?: number }).status === 404) notFound();
    throw err;
  }

  const business = view.business.name;
  const here = localizedPath(locale, `/stays/hire/${view.reference}`);

  async function answer(action: "accept" | "cancel", expectPriceMinor: number | null) {
    "use server";
    try {
      await market(path, { method: "POST", body: { action, expectPriceMinor } });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      const changed = (err as { priceMinor?: number }).priceMinor;
      return { error: typeof changed === "number" ? `${message} ${money(changed, view.currency, locale)}` : message };
    }
    revalidatePath(here);
    return {};
  }
  async function accept() {
    "use server";
    return answer("accept", view.priceMinor);
  }
  async function cancel() {
    "use server";
    return answer("cancel", null);
  }

  const heading = {
    requested: h.requested,
    quoted: fill(h.quoted, { business }),
    confirmed: h.confirmed,
    declined: fill(h.declined, { business }),
    cancelled: view.cancelledBy === "business" ? fill(h.cancelledByThem, { business }) : h.cancelledByYou,
    done: h.done,
    expired: h.expired,
  }[view.state];
  const lede = {
    requested: fill(h.requestedLede, { business }),
    quoted: h.quotedLede,
    confirmed: fill(h.confirmedLede, { business }),
  }[view.state as "requested" | "quoted" | "confirmed"];
  const good = view.state === "requested" || view.state === "quoted" || view.state === "confirmed";
  const canCancel = good;
  const days =
    view.lastDay !== view.firstDay
      ? `${day(view.firstDay, locale, true)} – ${day(view.lastDay, locale, true)}`
      : day(view.firstDay, locale, true);
  const time = hireTime(view.startsAt, view.endsAt);
  const links = contactLinks(view.business.contact);
  const again = withEmbed(localizedPath(locale, `/stays/${view.business.slug}/hire`), embed);

  return (
    <EmbedFrame embed={embed}>
      <div className={`wrap ${styles.page}`}>
        <div className={styles.confirmed}>
          <div className={styles.confirmedHead}>
            {view.state === "confirmed" && (
              <span className={styles.tick}>
                <Check size={22} aria-hidden />
              </span>
            )}
            <h1 className={styles.h1}>{heading}</h1>
            {lede ? (
              <p className={styles.muted} style={{ margin: 0 }}>
                {lede}
              </p>
            ) : null}
            <span className={styles.muted} style={{ fontSize: "0.85rem", marginTop: "0.5rem" }}>
              {h.reference}
            </span>
            <span className={styles.reference}>{view.reference}</span>
          </div>

          {view.reply ? (
            <div className={styles.box}>
              <h2 className={styles.boxTitle}>{fill(h.theyWrote, { business })}</h2>
              <p className={styles.said}>{view.reply}</p>
            </div>
          ) : null}

          <div className={styles.box}>
            <h2 className={styles.boxTitle}>{view.occasion}</h2>
            <dl className={styles.lines}>
              <div>
                <dt>{h.when}</dt>
                <dd>{time ? `${days} · ${time}` : days}</dd>
              </div>
              <div>
                <dt>{h.where}</dt>
                <dd>{view.place}</dd>
              </div>
              {view.packageName ? (
                <div>
                  <dt>{h.package}</dt>
                  <dd>{view.packageName}</dd>
                </div>
              ) : null}
              {view.audience ? (
                <div>
                  <dt>{h.people}</dt>
                  <dd>{view.audience}</dd>
                </div>
              ) : null}
              <div>
                <dt>{t.fullName}</dt>
                <dd>{view.name}</dd>
              </div>
            </dl>
            {view.priceMinor !== null && view.state !== "declined" ? (
              <dl className={`${styles.lines} ${styles.totalLine}`}>
                <div>
                  <dt>{h.price}</dt>
                  <dd>{money(view.priceMinor, view.currency, locale)}</dd>
                </div>
              </dl>
            ) : null}
            {view.message ? (
              <>
                <span className={styles.hint}>{h.yourMessage}</span>
                <p className={styles.said}>{view.message}</p>
              </>
            ) : null}
            <p className={styles.note} style={{ margin: 0 }}>
              {fill(h.payDirect, { business })}
            </p>
          </div>

          {canCancel ? (
            <HireAnswer
              canAccept={view.state === "quoted"}
              canCancel={canCancel}
              acceptLabel={h.acceptPrice}
              cancelLabel={view.state === "confirmed" ? h.cancelBooking : h.cancelRequest}
              confirmCancel={fill(h.confirmCancel, { business })}
              accept={accept}
              cancel={cancel}
            />
          ) : (
            <p style={{ textAlign: "center", margin: 0 }}>
              <Link href={again}>{h.newRequest}</Link>
            </p>
          )}

          {(links.phone || links.email || links.whatsapp || links.line) && (
            <div className={styles.box}>
              <h2 className={styles.boxTitle}>{business}</h2>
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
