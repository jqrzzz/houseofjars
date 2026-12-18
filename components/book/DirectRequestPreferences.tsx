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
          <label className={styles.check}>
            <input type="checkbox" checked={needsLateCheckIn} disabled={!!fields.arrival} onChange={(event) => choose({ late: event.target.checked })} />
            {overnight ? "Arriving overnight" : `Arriving after ${cutoff}`}
          </label>
        </div>
      </div>
      <div aria-live="polite">
        {afterHold && <p>We hold unpaid bookings until 15:00 on check-in day. Contact reception in advance to secure your stay.</p>}
        {needsLateCheckIn && <p>Book before {cutoff} and confirm your arrival time with reception. JUU, our night guard, helps with late check-in for existing bookings.</p>}
        {overnight && <p>Check which night to book with reception if you arrive after midnight.</p>}
      </div>
    </>
  );
}
