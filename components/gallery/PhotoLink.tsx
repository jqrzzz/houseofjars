"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { photos, type HousePhoto } from "@/content/photos";
import { ChevronIcon, CloseIcon } from "@/components/ui/icons";
import { gallery, groups, nextIndex, swipeStep, type PhotoKey } from "./gallery";
import styles from "./PhotoLink.module.css";

interface PhotoLinkProps {
  start: PhotoKey;
  href?: string;
  className?: string;
  children: ReactNode;
}

/** Each link still takes guests to a real photo or the gallery when scripts are unavailable. */
export function PhotoLink({ start, href, className, children }: PhotoLinkProps) {
  const opener = useRef<HTMLAnchorElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <a
        ref={opener}
        href={href ?? photos[start].src}
        className={className ?? styles.thumbnail}
        aria-haspopup="dialog"
        onClick={(event) => {
          if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          if (!window.HTMLDialogElement?.prototype.showModal) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </a>
      {open && createPortal(
        <PhotoViewer start={start} onClose={() => {
          setOpen(false);
          opener.current?.focus({ preventScroll: true });
        }} />,
        document.body,
      )}
    </>
  );
}

function PhotoViewer({ start, onClose }: { start: PhotoKey; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [index, setIndex] = useState(() => gallery.findIndex(({ key }) => key === start));
  const { key, name } = gallery[index]!;
  const photo = photos[key];
  const step = (by: 1 | -1) => setIndex((current) => nextIndex(current, by));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.viewer}
      aria-label="House photos"
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowLeft") step(-1);
        else if (event.key === "ArrowRight") step(1);
        else if (event.key === "Home") setIndex(0);
        else if (event.key === "End") setIndex(gallery.length - 1);
        else return;
        event.preventDefault();
      }}
    >
      <div className={styles.header}>
        <strong>House of Jars</strong>
        <button type="button" aria-label="Close photos" onClick={() => dialog.current?.close()}>
          <CloseIcon />
        </button>
        <div role="group" aria-label="Jump to a photo category" className={styles.categories}>
          {groups.map((group) => (
            <button
              key={group.name}
              type="button"
              aria-current={name === group.name ? "true" : undefined}
              onClick={() => setIndex(gallery.findIndex((item) => item.name === group.name))}
            >
              {group.name}
            </button>
          ))}
        </div>
      </div>

      <div
        className={styles.stage}
        onPointerDown={(event) => {
          drag.current = null;
          // Preserve the browser’s own pinch-to-zoom and pan while zoomed.
          if (event.target instanceof HTMLAnchorElement) return;
          if (!event.isPrimary || event.button !== 0 || (window.visualViewport?.scale ?? 1) > 1) return;
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerUp={(event) => {
          const from = drag.current;
          drag.current = null;
          if (from?.id !== event.pointerId) return;
          const by = swipeStep(event.clientX - from.x, event.clientY - from.y);
          if (by) step(by);
        }}
      >
        <FullPhoto key={key} photo={photo} />
      </div>

      <div className={styles.controls}>
        <button type="button" aria-label="Previous photo" onClick={() => step(-1)}>
          <ChevronIcon left />
        </button>
        <p aria-live="polite" aria-atomic="true">
          <span>{index + 1} / {gallery.length}</span>
          {photo.caption}
        </p>
        <button type="button" aria-label="Next photo" onClick={() => step(1)}>
          <ChevronIcon />
        </button>
      </div>
    </dialog>
  );
}

function FullPhoto({ photo }: { photo: HousePhoto }) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  if (state === "error") return <a href={photo.src}>Open original photo</a>;
  return (
    <>
      {state === "loading" && <span>Loading photo…</span>}
      <Image
        fill
        src={photo.src}
        alt={photo.alt}
        draggable={false}
        sizes="100vw"
        loading="eager"
        className={state === "loaded" ? styles.ready : undefined}
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
      />
    </>
  );
}
