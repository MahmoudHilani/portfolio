"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Work } from "@/lib/works";
import { Interpreter } from "./interpreter";
import styles from "./sheet.module.css";

export function Sheet({ work, onClose }: { work: Work; onClose: () => void }) {
  useEffect(() => {
    const root = document.documentElement;
    root.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      className={styles.sheet}
      role="dialog"
      aria-modal="true"
      aria-label={work.title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button type="button" className={styles.close} onClick={onClose}>
        Close
      </button>
      <Interpreter />
      <a className={styles.action} href={work.href} target="_blank" rel="noreferrer">
        {work.action}
        <svg className={styles.arrow} viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 8 8 2M3 2h5v5" fill="none" stroke="currentColor" strokeWidth="1.25" />
        </svg>
      </a>
    </div>,
    document.body,
  );
}
