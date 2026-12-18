import { addressLines, formatAddress, mapsSearch } from "@/content/identity";
import { CopyButton } from "./CopyButton";
import styles from "./DriverAddress.module.css";

/** The address set large, to show a taxi or tuk-tuk driver, with a copy button. Printed, it fills the page's width. */
export function DriverAddress({ label = "The address, to show a driver" }: { label?: string }) {
  return (
    <div className={styles.card}>
      <p className={styles.label}>{label}</p>
      <address className={styles.address}>
        {addressLines().map((line) => (
          <span key={line}>{line}</span>
        ))}
      </address>
      <div className={styles.actions}>
        <CopyButton value={formatAddress()} what="address" />
        <a href={mapsSearch} target="_blank" rel="noopener noreferrer">
          Find House of Jars on Google Maps<span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}
