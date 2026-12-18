import { z } from "zod";
import { mentionsMoney } from "./guard";
import { trustedHistory } from "./history";
import type { ConciergeRequest } from "./request";
import { createSigner } from "./signing";

const response = z.strictObject({ text: z.string().trim().min(1).max(4000), checked: z.boolean(), needsTeam: z.boolean().optional() });

// Reception confirms train options case by case. If the model makes a
// definite claim either way, use the house-written answer for this topic.
function claimsTrainSales(text: string): boolean {
  return /\b(?:we|reception|our (?:team|staff)|the (?:hostel|house|team))\s+(?:(?:can|can’t|can't|cannot|do|don’t|don't|does|doesn’t|doesn't|also|not|directly)\s+)*(?:sell|sells|book|books|offer|offers)\s+(?:you |your |the )?(?:train|railway|rail) tickets?\b/i.test(text);
}

/** Only the dedicated website credential travels to Shadow. Never send the
 * browser's headers, IP address, session ID or unverified assistant text. */
export function shadowAccount(env: Readonly<Record<string, string | undefined>> = process.env, send: typeof fetch = fetch) {
  const key = env.SHADOW_CONCIERGE_KEY?.trim();
  const origin = env.SHADOW_API_URL?.trim().replace(/\/+$/, "");
  if (!key || !origin || !/^https:\/\/[a-z0-9.-]+$/i.test(origin)) return null;
  const signer = createSigner(key);
  return async (input: ConciergeRequest, signal: AbortSignal) => {
    try {
      const result = await send(`${origin}/api/public/concierge`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ messages: trustedHistory(input, signer) }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(48_000)]),
      });
      if (!result.ok) {
        console.warn("[concierge] Shadow account unavailable", result.status);
        return null;
      }
      const parsed = response.safeParse(await result.json());
      if (!parsed.success || mentionsMoney(parsed.data.text) || claimsTrainSales(parsed.data.text)) return null;
      return { ...parsed.data, sig: signer.signReply(input.session_id, parsed.data.text) };
    } catch {
      if (!signal.aborted) console.warn("[concierge] Shadow account request failed");
      return null;
    }
  };
}
