"use client";

import { useRef, useState, type ReactNode } from "react";
import buttons from "@/components/ui/button.module.css";
import { CloseIcon } from "@/components/ui/icons";
import styles from "./arrival.module.css";

/** Keep the address and photo in the server-rendered guide even without scripting. */
export function DriverView({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`${buttons.button} ${buttons.primary} ${styles.showDriver}`}
        aria-haspopup="dialog"
        onClick={() => {
          if (!dialog.current?.showModal) return;
          dialog.current.showModal();
          setOpen(true);
        }}
      >
        Show your driver
      </button>
      <dialog ref={dialog} className={styles.viewer} aria-label="Show your driver" onClose={() => setOpen(false)}>
        <div className={styles.viewerBar}>
          <button
            type="button"
            className={`${buttons.button} ${buttons.secondary} ${buttons.small}`}
            aria-label="Close driver view"
            onClick={() => dialog.current?.close()}
          >
            <CloseIcon /> Close
          </button>
        </div>
        {open && <div className={styles.viewerContent}>{children}</div>}
      </dialog>
    </>
  );
}
