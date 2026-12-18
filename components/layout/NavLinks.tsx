"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./SiteHeader.module.css";

interface NavProps {
  items: readonly { path: string; nav: string }[];
  label?: string;
}

export function NavLinks({ items, label }: NavProps) {
  const pathname = usePathname();
  return (
    <>
      {label && <p className={styles.group} aria-hidden="true">{label}</p>}
      <ul role="list" className={label ? styles.mobileLinks : styles.links} aria-label={label}>
        {items.map(({ path, nav }) => (
          <li key={path}>
            <Link href={path} className={label ? styles.mobileLink : styles.link} aria-current={pathname === path ? "page" : undefined}>
              {nav}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
