"use client";

import { useState } from "react";

import { LOCALES } from "@/lib/i18n/config";

import styles from "./MarketListing.module.css";

type Kind = "page" | "button" | "link";
type Theme = "light" | "dark" | "auto";

const KINDS: { id: Kind; label: string; hint: string }[] = [
  {
    id: "page",
    label: "Booking Page",
    hint:
      "Your rooms or events, prices and booking as part of a page on your website. Paste it where they should go: a Custom HTML block on WordPress, an Embed element on Wix, a Code block on Squarespace.",
  },
  {
    id: "button",
    label: "Book Now Button",
    hint:
      "A button that opens booking over your page, so guests never leave your website. For the menu bar, a room's own page, or anywhere short of space. Paste it where the button should be.",
  },
  {
    id: "link",
    label: "Link",
    hint:
      "For anywhere that takes a link but not code: Facebook, Instagram, LINE, your Google Business Profile, an email signature.",
  },
];

/**
 * On Your Website: the code a venue pastes into its own website, or the link it
 * puts anywhere else, so guests book with it there. Bookings land on the
 * calendar marked as from the website. public/embed.js reads what this writes;
 * the options here are its data- attributes.
 */
export default function EmbedBuilder({
  slug,
  siteUrl,
  rooms,
  events = [],
}: {
  slug: string;
  siteUrl: string;
  rooms: { id: number; name: string }[];
  /** Events on sale, for an embed or link to one of them. */
  events?: { id: number; title: string; day: string }[];
}) {
  const [kind, setKind] = useState<Kind>("page");
  // "" every room type, "room:4" one, "events" What's On, "event:7" one event.
  const [show, setShow] = useState("");
  const room = show.startsWith("room:") ? show.slice(5) : "";
  const eventId = show.startsWith("event:") ? show.slice(6) : "";
  const eventsPath = show === "events" ? "/events" : eventId ? `/events/${eventId}` : "";
  const [lang, setLang] = useState("");
  const [theme, setTheme] = useState<Theme>("light");
  const [accent, setAccent] = useState("");
  const [copied, setCopied] = useState(false);

  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accent.trim())
    ? `#${accent.trim().replace(/^#/, "").toLowerCase()}`
    : "";
  const prefix = lang && lang !== "en" ? `/${lang}` : "";

  const attrs = [
    "data-reviewslip-booking",
    `data-venue="${slug}"`,
    kind === "button" ? 'data-mode="button"' : "",
    room ? `data-room="${room}"` : "",
    show === "events" ? 'data-show="events"' : "",
    eventId ? `data-event="${eventId}"` : "",
    lang ? `data-lang="${lang}"` : "",
    hex ? `data-accent="${hex}"` : "",
    theme !== "light" ? `data-theme="${theme}"` : "",
  ].filter(Boolean);
  const code =
    kind === "link"
      ? `${siteUrl}${prefix}/stays/${slug}${eventsPath}${room ? `#room-${room}` : ""}`
      : `<div ${attrs.join(" ")}></div>\n<script src="${siteUrl}/embed.js" async></script>`;

  // What the guest sees, on this site, so it works before anything is live.
  const query = new URLSearchParams({ embed: "1", venue: slug });
  if (room) query.set("onlyroom", room);
  if (hex) query.set("accent", hex.slice(1));
  if (theme !== "light") query.set("theme", theme);
  const preview =
    kind === "link"
      ? `${prefix}/stays/${slug}${eventsPath}${room ? `#room-${room}` : ""}`
      : `${prefix}/stays/${slug}${eventsPath}?${query}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an old browser, or permission refused): the box is
      // selectable, so the code can still be copied by hand.
    }
  }

  return (
    <div className={styles.stack}>
      <div className={styles.row2}>
        <label className={styles.field}>
          What to Add
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Show
          <select value={show} onChange={(e) => setShow(e.target.value)}>
            <optgroup label="Rooms">
              <option value="">All Room Types</option>
              {rooms.map((r) => (
                <option key={r.id} value={`room:${r.id}`}>
                  {r.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Events">
              <option value="events">What&apos;s On: Every Event</option>
              {events.map((ev) => (
                <option key={ev.id} value={`event:${ev.id}`}>
                  {ev.title} ({ev.day})
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>

      <p className={styles.hint} style={{ margin: 0 }}>
        {KINDS.find((k) => k.id === kind)!.hint}
      </p>

      <div className={kind === "link" ? undefined : styles.row3}>
        <label className={styles.field}>
          Language
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            {kind !== "link" && <option value="">Match the Website</option>}
            {kind === "link" && <option value="">English</option>}
            {LOCALES.filter((l) => kind !== "link" || l.code !== "en").map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        {kind !== "link" && (
          <>
            <label className={styles.field}>
              Theme
              <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="auto">Match the Guest</option>
              </select>
            </label>
            <label className={styles.field}>
              Button Colour
              <span className={styles.colour}>
                <input
                  type="color"
                  aria-label="Pick the button colour"
                  value={hex.length === 7 ? hex : "#1f4fa3"}
                  onChange={(e) => setAccent(e.target.value)}
                />
                <input value={accent} maxLength={7} placeholder="Default" onChange={(e) => setAccent(e.target.value)} />
              </span>
            </label>
          </>
        )}
      </div>

      <textarea
        readOnly
        rows={kind === "link" ? 1 : 3}
        aria-label={kind === "link" ? "Booking link" : "Code to paste"}
        className={styles.code}
        value={code}
        onFocus={(e) => e.currentTarget.select()}
      />

      <div className={styles.actions}>
        <a className="btn btn-quiet" href={preview} target="_blank" rel="noreferrer">
          Preview
        </a>
        <button type="button" className="btn btn-go" onClick={copy}>
          {copied ? "Copied" : kind === "link" ? "Copy Link" : "Copy Code"}
        </button>
      </div>
    </div>
  );
}
