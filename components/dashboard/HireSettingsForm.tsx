"use client";

import { X } from "lucide-react";
import { useState, useTransition } from "react";

import { parsePrice, priceInput, type HireSettings } from "@/lib/hire";

import styles from "./MarketListing.module.css";

export interface HireSettingsInput {
  enabled: boolean;
  intro: string;
  packages: { id: number | null; name: string; description: string; fromMinor: number | null }[];
}

interface Row {
  key: string;
  id: number | null;
  name: string;
  description: string;
  price: string;
}

/**
 * Hire Settings: whether the hire page takes requests, what it says, and the
 * packages a customer can pick from. Two boxes side by side, one Save.
 */
export default function HireSettingsForm({
  initial,
  pageUrl,
  save,
}: {
  initial: HireSettings;
  /** The public hire page, to open and share. */
  pageUrl: string;
  save: (input: HireSettingsInput) => Promise<{ error?: string }>;
}) {
  const start0 = {
    enabled: initial.enabled,
    intro: initial.intro,
    rows: initial.packages.map(
      (p): Row => ({ key: `p${p.id}`, id: p.id, name: p.name, description: p.description, price: priceInput(p.fromMinor) })
    ),
  };
  const [draft, setDraft] = useState(start0);
  const [saved, setSaved] = useState(start0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [counter, setCounter] = useState(1);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const set = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError("");
  };
  const setRow = (key: string, patch: Partial<Row>) =>
    set({ rows: draft.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });

  function onSave() {
    const packages: HireSettingsInput["packages"] = [];
    for (const r of draft.rows) {
      const fromMinor = parsePrice(r.price);
      if (Number.isNaN(fromMinor)) {
        setError(`${r.name || "A package"}'s price has to be a number, like 15000.`);
        return;
      }
      packages.push({ id: r.id, name: r.name, description: r.description, fromMinor });
    }
    start(async () => {
      const result = await save({ enabled: draft.enabled, intro: draft.intro, packages });
      if (result?.error) setError(result.error);
      else setSaved(draft);
    });
  }

  return (
    <>
      <section className="group-box" aria-labelledby="hire-page-h">
        <h2 id="hire-page-h">Hire Page</h2>
        <fieldset className={styles.stack} disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <label className={styles.toggle}>
            <input type="checkbox" checked={draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
            <span>
              <strong>Take Hire Requests</strong>
              <span className={styles.hint}>
                People book you to come to their event: they send the day, the place and what it is for, and you
                accept, send a price or decline.
              </span>
            </span>
          </label>
          <label className={styles.field}>
            What You Do
            <textarea
              rows={5}
              maxLength={2000}
              value={draft.intro}
              placeholder="A 6 × 8 m mobile stage with sound and lights, set up and run by our crew anywhere in the north."
              onChange={(e) => set({ intro: e.target.value })}
            />
            <span className={styles.hint}>At the top of your hire page, above the request form.</span>
          </label>
          <p className={styles.hint} style={{ margin: 0 }}>
            {saved.enabled ? (
              <>
                Your hire page:{" "}
                <a href={pageUrl} target="_blank" rel="noopener">
                  {pageUrl.replace(/^https?:\/\//, "")}
                </a>
                . Share the link, or put the form on your own website with the code below.
              </>
            ) : (
              "Once it is on and saved, your hire page has a link to share and code for your own website."
            )}
          </p>
        </fieldset>
      </section>

      <section className="group-box" aria-labelledby="hire-packages-h">
        <h2 id="hire-packages-h">Packages</h2>
        <fieldset className={styles.stack} disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <p className={styles.hint} style={{ margin: 0 }}>
            What a customer can pick from, each with a starting price. Optional: without any, they describe what
            they need.
          </p>
          {draft.rows.length ? (
            <ul className="hire-packages">
              {draft.rows.map((r) => (
                <li key={r.key}>
                  <input
                    aria-label="Package name"
                    value={r.name}
                    maxLength={80}
                    placeholder="Stage, sound and lights"
                    onChange={(e) => setRow(r.key, { name: e.target.value })}
                  />
                  <input
                    aria-label={`${r.name || "Package"}: from price`}
                    inputMode="decimal"
                    value={r.price}
                    placeholder="From price"
                    onChange={(e) => setRow(r.key, { price: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${r.name || "this package"}`}
                    title="Remove"
                    onClick={() => set({ rows: draft.rows.filter((x) => x.key !== r.key) })}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                  <textarea
                    aria-label={`${r.name || "Package"}: description`}
                    rows={2}
                    maxLength={500}
                    value={r.description}
                    placeholder="What is included"
                    onChange={(e) => setRow(r.key, { description: e.target.value })}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          <div>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={draft.rows.length >= 12}
              onClick={() => {
                setCounter((n) => n + 1);
                set({ rows: [...draft.rows, { key: `n${counter}`, id: null, name: "", description: "", price: "" }] });
              }}
            >
              Add Package
            </button>
          </div>
        </fieldset>
      </section>

      <div className={`${styles.actions} wide`}>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn-go" disabled={!dirty || pending} onClick={onSave}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </>
  );
}
