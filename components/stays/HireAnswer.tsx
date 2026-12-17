"use client";

import { useState, useTransition } from "react";

import styles from "./stays.module.css";

/**
 * The customer's buttons on their request: Accept Price when a price is
 * waiting on them, and Cancel, which asks first because the business is told.
 */
export default function HireAnswer({
  canAccept,
  canCancel,
  acceptLabel,
  cancelLabel,
  confirmCancel,
  accept,
  cancel,
}: {
  canAccept: boolean;
  canCancel: boolean;
  acceptLabel: string;
  cancelLabel: string;
  confirmCancel: string;
  accept: () => Promise<{ error?: string }>;
  cancel: () => Promise<{ error?: string }>;
}) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function run(fn: () => Promise<{ error?: string }>) {
    start(async () => {
      const result = await fn();
      setError(result?.error ?? "");
    });
  }

  return (
    <>
      <div className={styles.answer}>
        {canCancel ? (
          <button
            type="button"
            className="btn btn-quiet"
            disabled={pending}
            onClick={() => {
              if (window.confirm(confirmCancel)) run(cancel);
            }}
          >
            {cancelLabel}
          </button>
        ) : null}
        {canAccept ? (
          <button type="button" className="btn btn-go" disabled={pending} onClick={() => run(accept)}>
            {acceptLabel}
          </button>
        ) : null}
      </div>
      {error && (
        <p className={styles.error} role="alert" style={{ textAlign: "center" }}>
          {error}
        </p>
      )}
    </>
  );
}
