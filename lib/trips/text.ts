import { MAX_NAME, MAX_NOTE } from "./types";

/**
 * What a guest reads about each problem with a trip booking, written once for
 * the server's answers and the form's own checks. Browser-safe.
 */
export const tripText = {
  option: "Please choose a departure.",
  optionRefused: "This departure can’t be booked by card just now. Please choose another, or ask the team.",
  date: "Please choose a date.",
  dateRefused: "This date can’t be booked by card. Please choose a later date, or ask the team.",
  travellers: "Please choose how many are travelling.",
  travellersRefused: "Card booking can’t take this many travellers. For a group, please ask the team.",
  name: "Please tell us your name.",
  nameLong: `Please keep your name under ${MAX_NAME} characters.`,
  email: "Please give your email address: your ticket and receipt go there.",
  emailCheck: "Please check your email address.",
  phone: "Please check your WhatsApp or phone number.",
  note: `Please keep your note under ${MAX_NOTE} characters.`,
  agree: "Please tick the box to agree to the terms.",
  checkForm: "Please check your booking and try again.",
} as const;

/**
 * The owner's rule of 13 December 2026 (docs/TRIPS_API.md, "Rules of the
 * trade"): the card price is the desk price plus the house's mark-up, for the
 * card company, the currency exchange, taxes and the handling. The mark-up is
 * the owner's setting in Shadow Check-in and can change, so the page names no
 * figure: the two prices sit side by side for every departure.
 */
export const CARD_COSTS_MORE = "much more than the price at the desk";
