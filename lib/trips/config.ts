import { onlineBookingConfigured, testPaymentsAllowed } from "../booking/config";

/*
 * Trips by card switch on with the same two settings as online booking
 * (SHADOW_API_URL and SHADOW_INQUIRY_KEY, read when the site is built for the
 * page, on every request for the routes), and then only while Shadow's
 * catalogue says "online": true. A catalogue that says "test": true is offered
 * only where BOOKING_TEST_PAYMENTS is "on" (a preview or a demo): on the live
 * site a test payment would book a seat nobody paid for.
 */

/** Whether this build may show the card block on /trips (it still waits for Shadow to say trips are sold online). */
export function tripsByCardConfigured(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return onlineBookingConfigured(env);
}

export { testPaymentsAllowed };

/** The page the payment page sends the guest back to: Shadow adds ?trip=<id>. Never chosen by the browser. */
export function tripReturnUrl(siteUrl: string): string {
  return `${siteUrl}/trips/booking`;
}
