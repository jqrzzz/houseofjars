import { fact } from "./fact";
import { sources } from "./sources";

export const identity = {
  name: fact("House of Jars", sources.booking, {
    note: 'Listed as "House Of Jars" on Booking.com and "House of jars Hostel" on Google.',
  }),
  fullName: fact("House of Jars Hostel, Vientiane", sources.google),

  address: {
    street: fact("005/4, Unit 2, Khun Bu Lom Rd", sources.booking),
    village: fact("Ban Anou", sources.booking),
    district: fact("Chanthabouly District", sources.booking),
    city: fact("Vientiane Capital", sources.booking),
    country: fact("Laos", sources.booking),
  },

  contact: {
    phone: fact(
      { display: "+856 20 23 978 946", e164: "+8562023978946" },
      sources.booking,
      { note: "The site also offers this number for WhatsApp." },
    ),
    email: fact("houseofjarslaos@gmail.com", sources.booking),
  },

  links: {
    booking: fact("https://www.booking.com/hotel/la/house-of-jars.html", sources.booking),
    agoda: fact("https://www.agoda.com/house-of-jars/hotel/vientiane-la.html", sources.agoda),
    tripadvisor: fact(
      "https://www.tripadvisor.com/Hotel_Review-g293950-d27469992-Reviews-House_Of_Jars-Vientiane_Vientiane_Prefecture.html",
      sources.tripadvisor,
    ),
    facebook: fact("https://www.facebook.com/p/House-of-Jars-Laos-61553402555538/", sources.facebook),
  },

  /*
   * No owner on the site: the house speaks as a brand, by the owner's wish
   * (4 October 2026). Never name or picture the owner, here or in Shadow's
   * answers.
   */

  /** Why the house is called House of Jars. */
  nameStory: fact(
    "The name nods to the Plain of Jars, the fields of ancient stone jars in the north of Laos.",
    sources.assumption,
    { note: "Assumed from the name. The house to confirm, or tell us the real story." },
  ),
  markStory: fact("The arch in our mark is the house itself: the front of the building, drawn simply.", sources.team, {
    confirmed: true,
  }),
} as const;

/** One-line postal address, e.g. for footers and structured data. */
export function formatAddress(): string {
  const a = identity.address;
  return [a.street, a.village, a.district, a.city, a.country].map((f) => f.value).join(", ");
}

/** The address in three lines, for the footer and contact cards. */
export function addressLines(): string[] {
  const a = identity.address;
  return [a.street.value, `${a.village.value}, ${a.district.value}`, `${a.city.value}, ${a.country.value}`];
}

/** Search by the Google listing name until the team confirms an entrance pin. */
export const mapsSearch = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${identity.fullName.value}, ${identity.address.country.value}`)}`;

/** WhatsApp click-to-chat link for the house's number. */
export function whatsappUrl(): string {
  return `https://wa.me/${identity.contact.phone.value.e164.replace(/\D/g, "")}`;
}
