"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A <details> disclosure for the phone menu: works without JavaScript. With
 * it, the menu also closes after client-side navigation, on Escape (focus
 * goes back to the menu button), on a tap outside it, and when keyboard focus
 * moves on past it, so the next control is never hidden under the open panel.
 * Its two bars cross into a close mark, and the panel unfolds and folds away
 * (SiteHeader.module.css).
 */
export function MobileMenu({ className, summaryClassName, children }: { className?: string; summaryClassName?: string; children: ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const details = ref.current;
    if (!open || !details) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      details.open = false;
      details.querySelector("summary")?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    // Only when focus lands somewhere else on the page. Without a new target it is a tap on blank space inside the
    // panel, or the window losing focus: the menu stays open (a tap outside is the pointerdown's job).
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget instanceof Node && !details.contains(event.relatedTarget)) details.open = false;
    };
    // Choosing this very page won't change the pathname. Don't leave the menu over it.
    const onCurrentPage = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[aria-current="page"]')) {
        details.open = false;
        details.querySelector("summary")?.focus();
      }
    };
    // A menu left open through a resize would also keep Shadow's dock hidden.
    const desktop = window.matchMedia("(min-width: 60rem)");
    const onResize = () => {
      if (desktop.matches) details.open = false;
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    details.addEventListener("focusout", onFocusOut);
    details.addEventListener("click", onCurrentPage);
    desktop.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      details.removeEventListener("focusout", onFocusOut);
      details.removeEventListener("click", onCurrentPage);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  return (
    <details
      ref={ref}
      className={className}
      onToggle={(event) => {
        const menu = event.currentTarget;
        if (menu.open) menu.querySelector("nav")?.scrollTo(0, 0);
        setOpen(menu.open);
      }}
    >
      <summary className={summaryClassName}>
        <span className="visually-hidden">Menu</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" width="24" height="24">
          <path data-bar="top" d="M4 8h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <path data-bar="bottom" d="M4 16h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      </summary>
      {children}
    </details>
  );
}
