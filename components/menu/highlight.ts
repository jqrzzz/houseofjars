/*
 * Highlight links for the menu card's island (MenuCard.tsx): a link that ends
 * #:~:text=… ("a text fragment", what Chrome's "Copy link to highlight" makes
 * and search results sometimes use) leads to words on the page, not to an
 * element. This reads which words. Pure, with no DOM, so it is unit-tested.
 */

/** Text as a highlight link's words are matched: lower case, each run of white space one space. */
export const plain = (text: string | null) => (text ?? "").toLowerCase().replace(/\s+/g, " ");

/**
 * The words a highlight link starts at, as `plain` text, or "" when there are
 * none to go by. `entry` is the address the visit began at, as the browser
 * recorded it (the navigation entry's name): it still carries the directive,
 * #:~:text=prefix-,start,end,-suffix, which location.hash never shows. That
 * record is this page's only when the visit began here: after a link followed
 * inside the site it is still the first page's, so its path must be `path`.
 */
export function highlightStart(entry: string | undefined, path: string): string {
  try {
    const url = new URL(entry ?? "");
    const start = /:~:text=([^&]*)/.exec(url.hash)?.[1]?.split(",").find((part) => !part.endsWith("-"));
    return start && url.pathname === path ? plain(decodeURIComponent(start)) : "";
  } catch {
    return "";
  }
}
