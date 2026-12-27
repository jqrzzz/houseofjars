import Link from "next/link";
import { whatsappUrl } from "@/content/identity";
import type { ChatMessage } from "@/lib/concierge/chat";
import { pages } from "@/lib/site";
import { HouseIcon } from "../ui/HouseIcon";
import styles from "./ConciergePanel.module.css";

/**
 * An answer can suggest a next step, but it never supplies a button's destination.
 * Keep these links separate from the signed transcript. In particular, opening
 * WhatsApp starts at the house number without forwarding any conversation.
 */
export function ReplyActions({ message, onNavigate }: { message: ChatMessage; onNavigate: () => void }) {
  if (message.role !== "assistant" || message.state !== "final" || message.truncated || message.cards?.length) {
    return null;
  }
  const text = message.content.replace(/[-‑–]/g, " ");
  const booking = /\b(?:per night|direct rate|book direct(?:ly)?|booking page|book a (?:bed|pod)|lower bunk)\b/i.test(text)
    || (/\b(?:availability|your dates)\b/i.test(text) && !/\b(?:trains?|tickets?|bus|tours?)\b/i.test(text));
  const arrival = /\b(?:our address|Khun Bu Lom|front door|entrance|from Wattay|arrival guide|google maps|getting here)\b/i.test(text)
    || /\b(?:late check in|night guard|check in (?:is|starts|from))\b/i.test(text);
  const contact = /\b(?:whatsapp|wa\.me|let us know|arrange (?:late check in|[a-z ]*details) with reception|(?:ask|message|contact|check with) (?:the |our )?(?:team|reception|us))\b/i.test(text);
  if (!arrival && !booking && !contact) return null;

  return (
    <div className={styles.replyActions}>
      {arrival ? (
        <Link href={pages.arrival.path} onClick={onNavigate}>
          <HouseIcon name="location" /> Directions &amp; check-in
        </Link>
      ) : null}
      {booking ? (
        <Link href={pages.book.path} onClick={onNavigate}>
          <HouseIcon name="bed" /> Book direct
        </Link>
      ) : null}
      {contact ? (
        <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer">
          <HouseIcon name="whatsapp" /> WhatsApp
          <span className="visually-hidden"> the team (opens in a new tab)</span>
        </a>
      ) : null}
    </div>
  );
}
