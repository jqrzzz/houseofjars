import { Block, Prose, TickList } from "@/components/page/Block";
import { PageHeader } from "@/components/page/PageHeader";
import { PageJsonLd } from "@/components/PageJsonLd";
import { formatAddress, identity, whatsappUrl } from "@/content/identity";
import { PRIVACY_UPDATED, privacy } from "@/content/privacy";
import { formatDate } from "@/content/text";
import { onlineBookingConfigured } from "@/lib/booking/config";
import { pageMetadata } from "@/lib/metadata";
import { pages } from "@/lib/site";

export const metadata = pageMetadata(pages.privacy);

export default function PrivacyPage() {
  const { email, phone } = identity.contact;
  // With online booking, /book has two forms that send through this website: a booking request and a message.
  // Without it, /book (like /trips) only writes the guest's message out for their own WhatsApp or mail app.
  const online = onlineBookingConfigured();
  const handOff = online
    ? { title: "When you send us a trip", text: "The trips page writes your request out and opens it in WhatsApp or your email app." }
    : {
        title: "When you send us your dates or a trip",
        text: "The booking page and the trips page write your message out and open it in WhatsApp or your email app.",
      };
  const contact = (
    <>
      <a href={`mailto:${email.value}`}>{email.value}</a> or{" "}
      <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer">
        WhatsApp {phone.value.display}
        <span className="visually-hidden"> (opens in a new tab)</span>
      </a>
    </>
  );

  return (
    <>
      <PageHeader
        eyebrow="Privacy"
        title="Privacy notice"
        lede={`What the booking page${online ? ", the trips page" : ""} and Shadow, our AI concierge, collect, how we count visits, why, who handles it and how to ask us to delete it. Last updated ${formatDate(PRIVACY_UPDATED)}.`}
      />

      <Block id="who" title="Who we are">
        <Prose>
          <p>
            {identity.fullName.value}, {formatAddress()}. For anything about your data, contact us at {contact}.
          </p>
        </Prose>
      </Block>

      <Block id="collect" title="What we collect, and why">
        <Prose>
          {online ? (
            <>
              <h3>When you request a booking</h3>
              <TickList
                items={[
                  "Your name.",
                  "Your email address, your WhatsApp or phone number, or both, and how you would like us to reply.",
                  "Your dates, the number of guests and the beds you chose.",
                  "Your arrival time and a message, if you give them.",
                ]}
              />
              <p>
                We use these only to confirm and arrange your stay. Your browser keeps your booking reference and the
                dates of your stay (not your contact details) in session storage, so the confirmation stays on screen if
                you reload the page; it clears them when you close the tab.
              </p>

              <h3>When you send a message from the booking page</h3>
              <TickList
                items={[
                  "Your name.",
                  "Your email address, your WhatsApp or phone number, or both, and how you would like us to reply.",
                  "Your dates, number of guests and bed preference, if you give them.",
                  "Your message.",
                ]}
              />
              <p>We use these only to answer you and to arrange your stay.</p>
            </>
          ) : null}

          {online ? (
            <>
              <h3>When you book a trip seat by card</h3>
              <p>
                Where the trips page offers booking a bus, minivan or train seat by card, it sends Shadow Check-in, the
                house’s own system:
              </p>
              <TickList
                items={[
                  "Your name and email address, where your ticket and receipt go.",
                  "Your phone number, whether you are staying with us and a note, if you give them.",
                  "The departure, the date, the number of travellers, the price you were shown and the terms you agreed to.",
                ]}
              />
              <p>
                We use these only to book your seat with the bus or train company, answer you and send your ticket and
                receipt. You then pay on the page of our payment company, Stripe, which holds your card until the team
                confirms your seat. Your card details go straight to Stripe: they never touch this website, and the team
                never sees your card number. For your receipt the house keeps only the kind of card and its last four
                digits. Stripe handles your card details under its own privacy policy. The page you come back to shows
                only your trip and its booking reference, never your name or contact details.
              </p>
            </>
          ) : null}

          <h3>{handOff.title}</h3>
          <p>
            {handOff.text} Nothing passes through this website: WhatsApp or your mail provider handles the message
            under its own terms, and the team reads it there.
          </p>

          <h3>When you talk to Shadow</h3>
          <p>
            The questions you type are sent to our server and to Anthropic, which writes Shadow’s replies. The website
            does not save the conversation: it stays in your browser tab until you close it.
          </p>
          {online ? (
            <p>
              If you ask Shadow about free beds, our server looks up your dates and the number of guests in the
              house’s booking system, just as the booking form does. Nothing else goes with them, and nothing is booked.
            </p>
          ) : null}
          <p>
            If you ask Shadow to pass a message to the team, he shows you exactly what would be sent: your name, how to
            reach you, your message and, if you give them, your dates, number of guests and bed preference, plus a
            sentence or two summing up what you asked. Nothing is sent until you tick the box and press Send. He never
            sends the whole conversation.
          </p>

          <h3>Your IP address</h3>
          <p>
            Our server keeps it in memory for a short time, to stop{" "}
            {online ? "the booking and message forms, Shadow and the page counter" : "Shadow and the page counter"} being
            flooded with requests, and does not save it. Like any website, the server hosting this one may also record it
            in short-term logs.
          </p>

          <h3>Counting visits, without tracking you</h3>
          <p>
            To see how the website is used, our server counts each page it shows. With the first page of a visit it also
            counts where you came from, by name only (a search engine, an AI assistant such as ChatGPT, a booking site,
            or another website’s address; never what you searched for or the page you were on), your country as our
            host works it out from your IP address, and whether you use a phone, tablet or computer. Conversations with
            Shadow are counted the same way: how many, never what was said. These become daily totals in Shadow
            Check-in, the house’s own system, with nothing that could identify you: no IP address, no cookie and no
            identifier, so a visit cannot be linked to you or to another visit. If your browser sends Do Not Track or
            Global Privacy Control, nothing is counted.
          </p>

          <h3>No cookies or trackers</h3>
          <p>
            The website sets no cookies and uses no advertising trackers or outside analytics services. Your browser
            keeps your conversation with Shadow in session storage, which it clears when you close the tab. It also
            remembers your Day or Evening and Still choices (in local storage), and that you have seen the opening
            curtain this visit (in session storage); these stay on your device.
          </p>

          <h3>Please don’t send</h3>
          <p>
            Passport numbers, card details or other sensitive information in a message or to Shadow. The website doesn’t
            need them, and the team will see your passport at check-in.
          </p>
        </Prose>
      </Block>

      <Block id="consent" title="Your consent" tone="cream">
        <Prose>
          <p>
            Nothing you type {online ? "into the booking forms or to Shadow" : "to Shadow"} reaches the team until you
            tick the box to say you agree to this notice. Laos’ Law on Electronic Data Protection (No. 25/NA, 2017) asks
            for consent before personal data is collected and used, and this is how we ask for it.
          </p>
          <p>You can withdraw your consent at any time by asking us to delete your details.</p>
        </Prose>
      </Block>

      <Block id="processors" title="Who handles your data">
        <Prose>
          <p>
            {online
              ? "Booking requests, trip bookings and messages you send on this website"
              : "Messages you send through Shadow"}{" "}
            reach the team through Shadow Check-in, the system the house uses to run the front desk, which also keeps the
            website’s daily visit counts. Shadow Check-in is hosted by Vercel and Supabase.
          </p>
          {online ? (
            <p>
              Stripe takes card payments for trips booked by card, and Shadow Check-in sends your ticket and receipt by
              email.
            </p>
          ) : null}
          <p>
            Anthropic processes your conversations with Shadow to write his replies. The team may also use Shadow
            Check-in’s assistant, which Anthropic runs, to help draft an answer to your message; a person on the team
            reads and sends every reply.
          </p>
          <p>
            These services use servers outside Laos, so your details are transferred abroad when you{" "}
            {online ? "use the booking and message forms, book a trip by card or talk to Shadow" : "talk to Shadow"}.
          </p>
          <p>We don’t sell your details or use them for advertising.</p>
        </Prose>
      </Block>

      <Block id="retention" title="How long we keep it">
        <Prose>
          <p>{privacy.retention.value}</p>
          {online ? (
            <p>
              For a trip booked by card: if your seat is not confirmed, we delete your details within 90 days. For a
              confirmed trip we keep the booking for our accounts, and remove your name, your contact details and the
              card’s last four digits one year after the day of travel. You can ask us to remove them sooner.
            </p>
          ) : null}
        </Prose>
      </Block>

      <Block id="choices" title="Your choices">
        <Prose>
          <p>
            You can ask to see the details we hold about you, to correct them or to delete them. Contact us at{" "}
            {contact}, and we will reply as soon as we can.
          </p>
          <p>If this notice changes, we will update the date at the top.</p>
        </Prose>
      </Block>
      <PageJsonLd path={pages.privacy.path} />
    </>
  );
}
