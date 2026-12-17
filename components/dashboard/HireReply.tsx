"use client";

import { useState, useTransition } from "react";

import { parsePrice, priceInput, type HireRequest } from "@/lib/hire";

import styles from "./MarketListing.module.css";

export type HireAction = "accept" | "quote" | "decline" | "cancel";

/**
 * The business's answer to a request: a price and a note, then Accept (booked
 * now), Send Price (booked once they accept it) or Decline. A booked job keeps
 * the price and note to change, and Cancel Booking.
 *
 * Everything but a change to a booked job's price or note emails the customer
 * (when there is an email address), so the buttons say what happens.
 */
export default function HireReply({
  request,
  currency,
  act,
}: {
  request: HireRequest;
  currency: string;
  act: (action: HireAction, priceMinor: number | null, note: string) => Promise<{ error?: string }>;
}) {
  const [price, setPrice] = useState(priceInput(request.priceMinor));
  const [note, setNote] = useState(request.reply);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const open = request.state === "requested" || request.state === "quoted";
  const booked = request.state === "confirmed";
  const tells = request.email ? " They get an email." : "";

  function run(action: HireAction) {
    const minor = parsePrice(price);
    if (Number.isNaN(minor)) {
      setError("The price has to be a number, like 15000.");
      return;
    }
    if (action === "quote" && minor === null) {
      setError("Add the price to send.");
      return;
    }
    if (action === "cancel" && !window.confirm(`Cancel this booking?${tells} Its days are free again.`)) return;
    if (action === "decline" && !window.confirm(`Decline this request?${tells}`)) return;
    start(async () => {
      const result = await act(action, minor, note);
      setError(result?.error ?? "");
    });
  }

  if (!open && !booked) {
    return request.reply ? (
      <div className={styles.stack}>
        <span className={styles.hint}>What you wrote</span>
        <p className="hire-said">{request.reply}</p>
      </div>
    ) : null;
  }

  return (
    <fieldset className={styles.stack} disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <label className={styles.field}>
        Price ({currency})
        <input
          inputMode="decimal"
          value={price}
          placeholder={open ? "What you would charge" : ""}
          onChange={(e) => {
            setPrice(e.target.value);
            setError("");
          }}
        />
      </label>
      <label className={styles.field}>
        Note to Them
        <textarea
          rows={3}
          maxLength={2000}
          value={note}
          placeholder={open ? "What the price covers, what you need on the day, or why you cannot make it" : ""}
          onChange={(e) => {
            setNote(e.target.value);
            setError("");
          }}
        />
        <span className={styles.hint}>
          {open
            ? "Accept books it now. Send Price books it once they accept the price. Either way they see the note."
            : "Saving a new price or note sends no email."}
        </span>
      </label>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className="hire-acts">
        {open ? (
          <>
            <button type="button" className="btn btn-quiet hire-acts-gap" onClick={() => run("decline")}>
              Decline
            </button>
            <button type="button" className="btn" onClick={() => run("quote")}>
              {request.state === "quoted" ? "Send New Price" : "Send Price"}
            </button>
            <button type="button" className="btn btn-go" onClick={() => run("accept")}>
              Accept
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-quiet hire-acts-gap" onClick={() => run("cancel")}>
              Cancel Booking
            </button>
            <button
              type="button"
              className="btn btn-go"
              disabled={price === priceInput(request.priceMinor) && note === request.reply}
              onClick={() => run("accept")}
            >
              Save
            </button>
          </>
        )}
      </div>
    </fieldset>
  );
}
