import { useState } from "react";
import { directPreferences } from "@/lib/booking/direct-preferences";
import styles from "./DirectRequest.module.css";

/** Loaded on the first expansion, kept mounted so closing it preserves the guest's choices. */
export default function DirectRequestPreferences({ cutoff, onChange }: { cutoff: string; onChange: (message: string) => void }) {
  const [fields, setFields] = useState({ arrival: "", late: false, lower: false });
  const choose = (change: Partial<typeof fields>) => {
    const next = { ...fields, ...change };
    setFields(next);
    onChange(directPreferences(next, cutoff).message);
  };
  const { needsLateCheckIn, afterHold, overnight } = directPreferences(fields, cutoff);
  return (
    <>
      <div className={styles.options}>
        <label className={styles.field}>
          Estimated arrival (Vientiane time)
          <input type="time" value={fields.arrival} onChange={(event) => choose({ arrival: event.target.value, late: false })} />
        </label>
        <div>
          <label className={styles.check}>
            <input type="checkbox" checked={fields.lower} onChange={(event) => choose({ lower: event.target.checked })} />
            Request a lower pod if available
          </label>
          {!fields.arrival && (
            <label className={styles.check}>
              <input type="checkbox" checked={fields.late} onChange={(event) => choose({ late: event.target.checked })} />
              Arriving after {cutoff}
            </label>
          )}
        </div>
      </div>
      <div aria-live="polite">
        {afterHold && <p>We hold unpaid bookings until 15:00 on check-in day. Contact reception in advance.</p>}
        {needsLateCheckIn && <p><strong>Last check-in is at {cutoff}.</strong> Please choose an earlier arrival if you can. If you can’t, wait for reception to confirm that JUU, our night guard, can let you in before you book travel.</p>}
        {overnight && <p>Check which night to book with reception if you arrive after midnight.</p>}
      </div>
    </>
  );
}
