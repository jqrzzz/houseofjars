import { BookingCard } from "@/components/BookingCard";
import { PageHeader } from "@/components/page/PageHeader";
import { PageJsonLd } from "@/components/PageJsonLd";
import { ReadNext } from "@/components/guide/ReadNext";
import { faqFor } from "@/content/faq";
import { onlineBookingConfigured } from "@/lib/booking/config";
import { pageMetadata } from "@/lib/metadata";
import { pages } from "@/lib/site";
import { FaqList } from "./FaqList";

export const metadata = pageMetadata(pages.faq);

export default function FaqPage() {
  // Only the answers for this build go to the browser or its search.
  const groups = faqFor(onlineBookingConfigured()).map(({ title, entries }) => ({
    title,
    entries: entries.map(({ id, question, answer }) => ({ id, question, answer })),
  }));
  return (
    <>
      <PageHeader
        eyebrow="Questions"
        morph="faq"
        title="Questions and answers"
        lede="Plain answers about staying at House of Jars. If yours isn’t here, ask Shadow or message the team."
      />

      <FaqList groups={groups} />

      <ReadNext paths={["/guides/from-wattay-airport", "/guides/lao-digital-immigration-form", "/guides/quiet-hostel-vientiane"]} />
      <BookingCard />
      <PageJsonLd path={pages.faq.path} />
    </>
  );
}
