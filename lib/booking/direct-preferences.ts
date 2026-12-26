interface Preferences {
  arrival: string;
  late: boolean;
  lower: boolean;
}

/**
 * Times are on the guest's Vientiane clock. A specified time takes priority
 * over the late-arrival checkbox. For overnight arrivals, ask the desk to
 * clarify the booking date rather than silently shifting the chosen night.
 */
export function directPreferences({ arrival, late, lower }: Preferences, cutoff: string) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(arrival) ? arrival : "";
  const overnight = !!time && time < "07:00";
  const needsLateCheckIn = time ? time > cutoff || overnight : late;
  const afterHold = needsLateCheckIn || time > "15:00";
  const message = [
    time ? `I expect to arrive around ${time} Vientiane time.` : late && `I expect to arrive after ${cutoff}.`,
    overnight && "Which night should I book for this arrival?",
    needsLateCheckIn
      ? `I know last check-in is at ${cutoff}. Could you confirm late check-in and tell me how to secure my booking?`
      : afterHold && "How can I secure my booking for this arrival time?",
    lower && "Could I have a lower pod if available?",
  ].filter(Boolean).join(" ");
  return { needsLateCheckIn, afterHold, overnight, message };
}
